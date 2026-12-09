import { expect, test } from "bun:test";

import { decodeTextPreview } from "../src/workspace/text-preview";

function previewResponse(source: string, missingBytes = 0) {
  const header = JSON.stringify({ buffered: true, revision: 3, notice: "Résumé" });
  const bytes = new TextEncoder().encode(`${header}\n${source}`);
  // Split the header, BOM, and non-BMP runes across separate reads.
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let offset = 0; offset < bytes.length - missingBytes; offset += 1) {
        controller.enqueue(bytes.subarray(offset, offset + 1));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.length) },
  });
}

test("preview decode retains the BOM, UTF-16 positions, and trailing blank lines", async () => {
  const source = '\ufeff{"🪶":"data"}\n\n';
  const preview = await decodeTextPreview(previewResponse(source));
  expect(preview.notice).toBe("Résumé");
  expect(preview.revision).toBe(3);
  expect(preview.document?.toString()).toBe(source);
  expect(preview.document?.lines).toBe(3);
  expect(preview.document?.length).toBe(source.length);
});

test("preview decode explains an incomplete response or a native open error", async () => {
  await expect(decodeTextPreview(previewResponse("line\n", 1))).rejects.toThrow(
    "ended before all of its data arrived",
  );
  await expect(
    decodeTextPreview(new Response("file changed on disk; refresh the preview\n", { status: 400 })),
  ).rejects.toThrow("file changed on disk; refresh the preview");
});
