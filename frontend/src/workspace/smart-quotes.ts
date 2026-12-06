function markdownAllowsQuotes(source: string, position: number) {
  const before = source.slice(0, position);
  const lineStart = before.lastIndexOf("\n") + 1;
  const linePrefix = before.slice(lineStart);
  if (/^(?:[ \t]*>[ \t]?)*(?: {4}| {0,3}\t)/.test(linePrefix)) return false;
  if ((/\\+$/.exec(linePrefix)?.[0].length ?? 0) % 2 !== 0) return false;

  const frontmatter = /^(?:\uFEFF)?(---|\+\+\+)[ \t]*\r?\n/.exec(before);
  if (frontmatter) {
    const terminator =
      frontmatter[1] === "---" ? /^(?:---|\.\.\.)[ \t]*\r?\n/m : /^\+\+\+[ \t]*\r?\n/m;
    if (!terminator.test(before.slice(frontmatter[0].length))) return false;
  }

  if (before.lastIndexOf("<!--") > before.lastIndexOf("-->")) return false;
  let rawTag = "";
  for (const [, closing, tag] of before.matchAll(
    /<(\/?)(pre|code|script|style|textarea)\b[^>]*>/gi,
  )) {
    if (!closing) rawTag = tag.toLowerCase();
    else if (tag.toLowerCase() === rawTag) rawTag = "";
  }
  if (rawTag) return false;

  // Track fence runs without lexing or rendering the whole document on a keystroke.
  let fence = "";
  let proseStart = 0;
  const fences = /^[ \t]*(?:>[ \t]*)*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)?(`{3,}|~{3,})([^\n]*)/gm;
  if (fences.test(linePrefix)) return false;
  const earlierLines = before.slice(0, lineStart);
  if (earlierLines.includes("```") || earlierLines.includes("~~~")) {
    for (const match of earlierLines.matchAll(fences)) {
      const [, marker, info] = match;
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length && !info.trim()) {
        fence = "";
        proseStart = match.index + match[0].length;
      }
    }
  }
  if (fence) return false;

  // Leave literal keys in paragraphs with inline code, HTML or link syntax,
  // including constructs the writer hasn't finished typing yet.
  const blank = before.lastIndexOf("\n\n");
  const paragraphStart = Math.max(proseStart, blank < 0 ? 0 : blank + 2);
  const nextBreak = source.indexOf("\n\n", position);
  const paragraph = source.slice(paragraphStart, nextBreak < 0 ? source.length : nextBreak);
  return !/[`<]|\]\(|^[ \t]*\[[^\]\n]+\]:/m.test(paragraph);
}

export function smartQuote(key: string, source: string, position: number, markdown: boolean) {
  if ((key !== "'" && key !== '"') || (markdown && !markdownAllowsQuotes(source, position))) return;
  const previous = source[position - 1];
  const opening = !previous || /[\s([{—–]/.test(previous) || previous === (key === "'" ? "“" : "‘");
  if (key === "'") return opening ? "‘" : "’";
  return opening ? "“" : "”";
}
