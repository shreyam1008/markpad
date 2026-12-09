import { Text } from "@codemirror/state";

import type { TextRows } from "../../bindings/markpad/models";

export interface TextFold {
  from: number;
  to: number;
  line: number;
  depth: number;
}

interface PreviewMetadata {
  buffered: boolean;
  firstRows: TextRows | null;
  folds: TextFold[] | null;
  canIndent: boolean;
  indented: boolean;
  notice?: string;
  revision: number;
  size: number;
  editLimit: number;
}

export type TextPreviewData = Omit<PreviewMetadata, "buffered"> & { document: Text | null };

/** Read the single JSON header line followed by raw UTF-8 source bytes. */
export async function decodeTextPreview(response: Response): Promise<TextPreviewData> {
  if (!response.ok)
    throw new Error((await response.text()).trim() || "Could not read text preview.");
  if (response.headers.get("Content-Type") !== "application/octet-stream") {
    throw new Error("The text preview returned an unexpected response.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The text preview returned no data.");
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const lines: string[] = [];
  let metadata: PreviewMetadata | undefined;
  let carry = "";
  let received = 0;

  function append(text: string) {
    let start = 0;
    if (!metadata) {
      const end = text.indexOf("\n");
      if (end < 0) {
        carry += text;
        return;
      }
      metadata = JSON.parse(carry + text.slice(0, end)) as PreviewMetadata;
      carry = "";
      start = end + 1;
    }
    let end: number;
    while ((end = text.indexOf("\n", start)) !== -1) {
      lines.push(carry + text.slice(start, end));
      carry = "";
      start = end + 1;
    }
    carry += text.slice(start);
  }

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      // A webview may coalesce reads. Bound the backing strings retained by
      // slices so a non-ASCII line doesn't widen the entire document.
      const blockSize = 64 * 1024;
      for (let offset = 0; offset < value.length; offset += blockSize) {
        append(decoder.decode(value.subarray(offset, offset + blockSize), { stream: true }));
      }
    }
    append(decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (!metadata) throw new Error("The text preview ended before its header.");
  const length = response.headers.get("Content-Length");
  if (length !== null && received !== Number(length)) {
    throw new Error("The text preview ended before all of its data arrived.");
  }
  lines.push(carry);
  const { buffered, ...details } = metadata;
  return { ...details, document: buffered ? Text.of(lines) : null };
}

export function loadTextPreview(id: string, layout: string, refresh: boolean, signal: AbortSignal) {
  const query = new URLSearchParams({ id, layout, refresh: refresh ? "1" : "0" });
  return fetch(`/__quillpane/text-preview?${query}`, {
    headers: { "X-Quillpane-Preview": "1" },
    cache: "no-store",
    signal,
  }).then(decodeTextPreview);
}
