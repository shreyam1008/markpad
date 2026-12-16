import type { Text } from "@codemirror/state";

import { sourceLineBreak } from "./documents";

export const JSON_FORMAT_LIMIT = 200_000;
const MAX_FORMATTED_LENGTH = 1_000_000;
const tokens = /"(?:[^"\\]|\\[\s\S])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

// Advance through a CodeMirror tree one chunk at a time. A change of layout
// must not flatten two multi-megabyte buffers just to find one caret.
function whitespaceScanner(source: string | Text) {
  const chunks = typeof source === "string" ? undefined : source.iter();
  let chunk = typeof source === "string" ? source : "";
  let base = 0;
  return (position: number) => {
    for (;;) {
      while (position - base < chunk.length) {
        const code = chunk.charCodeAt(position - base);
        if (code !== 32 && code !== 9 && code !== 10 && code !== 13 && code !== 0xfeff)
          return position;
        position++;
      }
      if (!chunks || chunks.next().done) return position;
      base += chunk.length;
      chunk = chunks.value;
    }
  };
}

// Both formatters change whitespace only. Walk corresponding runs instead of
// looking up text (which is ambiguous for duplicate keys/values). Offsets are
// UTF-16 with a single LF, just like CodeMirror. Whitespace *inside* strings
// has identical lengths in both layouts and retains its exact offset.
export function mapJSONSelection(
  before: string | Text,
  after: string | Text,
  { anchor, head }: { anchor: number; head: number },
) {
  const skipBefore = whitespaceScanner(before);
  const skipAfter = whitespaceScanner(after);
  const start = Math.min(anchor, head);
  const end = Math.max(anchor, head);
  let from = 0;
  let to = 0;
  let mappedStart = -1;
  for (;;) {
    const a = from;
    const b = to;
    from = skipBefore(from);
    to = skipAfter(to);
    if (mappedStart < 0 && start <= from) {
      mappedStart = start === from ? to : Math.min(to, b + start - a);
    }
    if (end <= from || from === before.length || to === after.length) {
      if (mappedStart < 0) mappedStart = to;
      const mappedEnd =
        start === end
          ? mappedStart
          : end === before.length
            ? after.length
            : Math.min(to, b + end - a);
      return anchor <= head
        ? { anchor: mappedStart, head: mappedEnd }
        : { anchor: mappedEnd, head: mappedStart };
    }
    from++;
    to++;
  }
}

export function indentJSON(source: string): string {
  if (source.length > JSON_FORMAT_LIMIT) {
    throw new Error("This JSON is too large to indent here.");
  }
  const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
  const input = source.slice(bom.length);
  try {
    JSON.parse(input);
  } catch {
    throw new Error("Fix invalid JSON before indenting.");
  }
  const lineBreak = sourceLineBreak(input);
  const ending = /[\r\n]/.test(input.slice(input.trimEnd().length)) ? lineBreak : "";

  // Preserve key order, duplicate keys, escaped strings and numeric spelling.
  // Serializing a parsed object would change some of these values.
  let output = bom;
  let depth = 0;
  let previous = "";
  for (const [token] of input.matchAll(tokens)) {
    const closing = token === "}" || token === "]";
    const opened = previous === "{" || previous === "[";
    if (closing) depth--;
    const newline = (opened || previous === "," || closing) && !(opened && closing);
    const spacing = newline ? lineBreak.length + depth * 2 : Number(previous === ":");
    if (output.length + token.length + spacing + ending.length > MAX_FORMATTED_LENGTH) {
      throw new Error("Indented JSON exceeds the display limit.");
    }
    if (newline) output += lineBreak + "  ".repeat(depth);
    else if (previous === ":") output += " ";
    output += token;
    if (token === "{" || token === "[") depth++;
    previous = token;
  }
  return output + ending;
}
