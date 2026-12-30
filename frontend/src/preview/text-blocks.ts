/** Stop at the existing syntax boundary without allocating every line. */
export function exceedsHighlightLimit(content: string): boolean {
  if (content.length > 200_000) return true;
  let lines = 1;
  let offset = -1;
  while ((offset = content.indexOf("\n", offset + 1)) >= 0) {
    if (++lines > 2_000) return true;
  }
  return false;
}

/** Keep continuous text and selection intact while letting the webview skip offscreen layout. */
export function textBlocks(content: string, targetSize = 16_384): string[] {
  const blocks: string[] = [];
  let start = 0;
  while (start < content.length) {
    const newline = content.indexOf("\n", start + targetSize);
    const end = newline < 0 ? content.length : newline + 1;
    blocks.push(content.slice(start, end));
    start = end;
  }
  return blocks;
}

export function countText(content: string) {
  let lines = content.length ? 1 : 0;
  let words = 0;
  let inWord = false;
  for (let index = 0; index < content.length; index++) {
    const code = content.charCodeAt(index);
    if (code === 10) lines++;
    const whitespace =
      code === 32 || (code >= 9 && code <= 13) || (code > 127 && /\s/u.test(content[index]));
    if (!whitespace && !inWord) words++;
    inWord = !whitespace;
  }
  return { lines, words };
}

// Stay within the disk search's 1,024-byte UTF-8 limit even for multi-byte text.
export const FIND_SELECTION_LIMIT = 256;

export function findTerm(selection: string): string {
  return selection.length <= FIND_SELECTION_LIMIT &&
    selection.trim() &&
    !/[\r\n\u2028\u2029]/.test(selection)
    ? selection
    : "";
}

/** Count all results, retaining only the next position rather than an unbounded match array. */
export function findText(
  content: string,
  query: string,
  after: number,
  backward = false,
  caseSensitive = false,
) {
  if (!query) return { count: 0, index: 0, position: -1 };
  // Match the original text so length-changing lowercasing (such as İ) can't
  // shift the selection away from the match.
  const needle = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    caseSensitive ? "gu" : "giu",
  );
  let count = 0;
  let first = -1;
  let last = -1;
  let position = -1;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = needle.exec(content)) !== null) {
    if (first < 0) first = match.index;
    last = match.index;
    if (backward ? match.index < after : position < 0 && match.index >= after) {
      position = match.index;
      index = count;
    }
    count++;
  }
  if (position >= 0) return { count, index, position };
  if (backward && count) return { count, index: count - 1, position: last };
  return { count, index: 0, position: first };
}
