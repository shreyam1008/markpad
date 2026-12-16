// Offsets in a textarea use a single LF, even when the draft on disk uses CRLF.
export function indentMarkdown(text: string, start: number, end: number, outdent: boolean) {
  if (start === end && !outdent) {
    return { from: start, to: end, insert: "    ", start: start + 4, end: start + 4 };
  }
  const from = start ? text.lastIndexOf("\n", start - 1) + 1 : 0;
  // Ending a selection at column 1 doesn't select any of that line.
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const newline = text.indexOf("\n", last);
  const to = newline < 0 ? text.length : newline;
  const lines = text.slice(from, to).split("\n");
  let offset = from;
  let first = start;
  let final = end;
  const insert = lines
    .map((line) => {
      const next = outdent ? line.replace(/^(?:\t| {1,4})/, "") : "    " + line;
      const delta = next.length - line.length;
      if (start > offset || (start === end && start === offset)) {
        first += Math.max(delta, offset - start);
      }
      if (end >= offset) final += Math.max(delta, offset - end);
      offset += line.length + 1;
      return next;
    })
    .join("\n");
  if (outdent && insert.length === to - from) return;
  return { from, to, insert, start: first, end: final };
}

export function markdownFormat(action: string, selection: string) {
  // Mark the placeholder itself, so the next keystroke replaces it.
  function wrap(before: string, fallback: string, after = "") {
    const insert = before + (selection || fallback) + after;
    const start = selection ? insert.length : before.length;
    return { insert, start, end: selection ? start : start + fallback.length };
  }
  function lines(prefix: string | ((index: number) => string)) {
    if (!selection) return wrap(typeof prefix === "string" ? prefix : prefix(0), "item");
    let index = 0;
    const insert = selection.replace(/^(.+)$/gm, (line) => {
      const marker = typeof prefix === "string" ? prefix : prefix(index++);
      return marker + line;
    });
    return { insert, start: insert.length, end: insert.length };
  }
  switch (action) {
    case "bold":
      return wrap("**", "bold", "**");
    case "italic":
      return wrap("_", "italic", "_");
    case "strikethrough":
      return wrap("~~", "text", "~~");
    case "h1":
    case "h2":
    case "h3":
      return wrap("#".repeat(Number(action[1])) + " ", "Heading");
    case "code":
      return wrap("`", "code", "`");
    case "codeblock":
      return wrap("\n```\n", "code", "\n```\n");
    case "link":
    case "image": {
      const image = action === "image";
      const edit = wrap(image ? "![" : "[", image ? "alt" : "text", "](url)");
      if (!selection) return edit;
      return { ...edit, start: edit.insert.length - 4, end: edit.insert.length - 1 };
    }
    case "ul":
      return lines("- ");
    case "ol":
      return lines((index) => `${index + 1}. `);
    case "task":
      return lines("- [ ] ");
    case "quote":
      return selection ? lines("> ") : wrap("> ", "quote");
    case "table":
      return wrap("\n| ", "Column", " | Column |\n| --- | --- |\n| Cell | Cell |\n");
    case "hr": {
      const insert = `${selection}\n---\n`;
      return { insert, start: insert.length, end: insert.length };
    }
  }
}
