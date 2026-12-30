// A separate process gives DOMPurify a real DOM before its module initializes.
// This checks sanitization and tree fidelity; native layout is tested separately.
import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  CSS: window.CSS,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  getComputedStyle: window.getComputedStyle.bind(window),
  DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer,
});
const { renderMarkdown, parseMarkdown, renderCode, escapeHTML } =
  await import("../../src/preview/render");
const { default: DOMPurify } = await import("dompurify");
const { diskSelection, previewSelection } = await import("../../src/preview/clipboard");
const {
  findPreview,
  markdownPosition,
  previewHeading,
  previewLocation,
  selectPreview,
  selectedPreviewText,
} = await import("../../src/preview/navigation");
const document = window.document;

const cases = [
  "# Small note\n\nHello **world**.\n",
  "# Large note\n\n" + "A long paragraph. ".repeat(20_000),
  Array.from(
    { length: 700 },
    (_, i) =>
      `## Section ${i}\n\n${"Text with **bold**, [reference][link] and <em>HTML</em>. ".repeat(5)}\n\n`,
  ).join("") + "\n[link]: https://example.com\n",
  Array.from(
    { length: 600 },
    (_, i) =>
      `## Table ${i}\n\n| Left | Right |\n| --- | --- |\n| text | \`code\` |\n\n- [ ] task\n- nested\n  - child\n\n`,
  ).join(""),
  "<div>\n\n" + "## Heading\n\nparagraph **bold**\n\n".repeat(4_000) + "\n</div>",
  "## Heading\n\ntext\n\n".repeat(8_000) +
    '<img src="x" onerror="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">bad</a>',
];

for (const [index, content] of cases.entries()) {
  const expected = document.createElement("div");
  expected.innerHTML = DOMPurify.sanitize(parseMarkdown(content), {
    USE_PROFILES: { html: true },
    ADD_ATTR: ["target", "rel"],
  });
  const actual = document.createElement("div");
  actual.innerHTML = renderMarkdown(content);
  assert.equal(actual.querySelector(".preview-error"), null, `case ${index}: rendered`);
  const sections = [...actual.querySelectorAll(":scope > .markdown-section")];
  if (index === 0) assert.equal(sections.length, 0, "small notes keep their tree");
  if (index === 2) assert.ok(sections.length > 1, "large flat documents are grouped");
  for (const section of sections) {
    assert.ok(section.childElementCount <= 64, "bounded section roots");
    section.replaceWith(...section.childNodes);
  }
  assert.equal(actual.innerHTML, expected.innerHTML, `case ${index}: exact sanitized tree`);
  assert.equal(
    actual.textContent,
    expected.textContent,
    `case ${index}: continuous selectable text`,
  );
}
for (const newline of ["\n", "\r\n"]) {
  const source = Array.from(
    { length: 1_106 },
    (_, i) => `const row${i} = { title: "<&script>", ready: true };`,
  ).join(newline);
  const actual = document.createElement("div");
  actual.innerHTML = renderCode(source, "source.ts");
  assert.ok(actual.querySelectorAll(".code-view-block").length > 1);
  assert.equal(actual.querySelector("script"), null);
  const expected = document.createElement("pre");
  expected.innerHTML = escapeHTML(source);
  assert.equal(actual.textContent, expected.textContent);
}
const rows = [
  { text: "one 🌎\r\n" },
  { text: "\r\n" },
  { text: "next" },
  { text: " segment\n" },
  { text: "end match here\r\n" },
];
const disk = document.createElement("section");
document.body.append(disk);
disk.innerHTML = ["one 🌎", "", "next", " segment", "end <mark>match</mark> here"]
  .map(
    (line, index) =>
      `<div class="large-text-line"><span>${index + 1}</span><code>${line}</code></div>`,
  )
  .join("");
const range = document.createRange();
range.setStart(disk.querySelector("code")!.firstChild!, 4);
range.setEnd(disk.querySelector("mark")!.firstChild!, 3);
const selection = window.getSelection();
selection.addRange(range);
assert.equal(
  diskSelection(disk as unknown as HTMLElement, rows, selection as unknown as Selection),
  "🌎\r\n\r\nnext segment\nend mat",
  "disk selections omit gutters and continuation markers while preserving newlines and marked text",
);
const pane = document.createElement("section");
const article = document.createElement("div");
pane.append(article);
document.body.append(pane);
const preview = article as unknown as HTMLElement;
const current = selection as unknown as Selection;
const markdown = "# Heading\r\n\r\nHello **target** again.\r\n\r\nHello **target** again.";
article.innerHTML = renderMarkdown(markdown);
selection.removeAllRanges();
const first = findPreview(preview, "target", false, true);
assert.equal(findPreview(preview, "TARGET", false, true, undefined, true).count, 0);
const last = findPreview(preview, "target", true, false, first.match);
assert.equal(last.index, 1, "previous wraps to the second rendered occurrence");
assert.equal(selection.rangeCount, 0, "finding must not take over the native selection");
const reversed = { anchor: last.match!.head, head: last.match!.anchor };
assert.deepEqual(
  findPreview(preview, "target", false, true, reversed).match,
  reversed,
  "refining the same Preview hit preserves the selected end",
);
assert.deepEqual(findPreview(preview, "target", false, false, reversed).match, first.match);
selectPreview(preview, last.match!);
assert.equal(selectedPreviewText(preview, current), "target");
const location = () => previewLocation(preview, markdown, current);
const index = markdown.replaceAll("\r\n", "\n").lastIndexOf("target");
assert.deepEqual(
  location(),
  { anchor: index, head: index + 6 },
  "map the right duplicate after markup and CRLF",
);
assert.deepEqual(
  markdownPosition(preview, markdown, { anchor: index + 6, head: index }, "preview"),
  { anchor: last.match!.head, head: last.match!.anchor },
  "backward source selection follows the same occurrence to Preview",
);
const text = article.querySelectorAll("strong")[1].firstChild!;
selection.collapse(text, 0);
assert.deepEqual(
  location(),
  { anchor: index, head: index },
  "the left boundary belongs to the clicked run",
);
const mixed = document.createRange();
mixed.setStart(text, 0);
mixed.setEnd(article.lastElementChild!.lastChild!, 4);
selection.removeAllRanges();
selection.addRange(mixed);
assert.equal(selectedPreviewText(preview, current), "target aga");
assert.deepEqual(
  location(),
  { anchor: index, head: index },
  "typing cannot replace hidden formatting",
);
article.innerHTML = `<b>start</b>${"a".repeat(257)}<i>end</i>`;
selection.selectAllChildren(article);
assert.equal(selectedPreviewText(preview, current), "", "large ranges never become Find queries");
selection.removeAllRanges();
for (const fixture of [
  "[first](https://example.org/target) **|target**",
  "![target](target) **|target**",
  "[first][target] **|target**\n\n[target]: https://example.org/",
  '<span title="target">|target</span>',
  "<!-- target -->\n\n**|target**",
  "Tom &amp; Jerry found |target today.",
  "Tom &amp; |target\n\nTom & target",
  "Tom&amp;|target",
  "escaped\\*|target",
  "> First line\n> |target",
]) {
  const start = fixture.indexOf("|");
  const source = fixture.replace("|", "");
  article.innerHTML = renderMarkdown(source);
  const rendered = article.textContent.indexOf("target");
  const sourceRange = { anchor: start, head: start + 6 };
  const previewRange = { anchor: rendered, head: rendered + 6 };
  assert.deepEqual(markdownPosition(preview, source, sourceRange, "preview"), previewRange, source);
  selectPreview(preview, previewRange);
  assert.deepEqual(previewLocation(preview, source, current), sourceRange, source);
}
const headings = "Intro\n\nAnother\n---\n\n## Repeat\n\n## Repeat";
article.innerHTML = renderMarkdown(headings);
assert.equal(previewHeading(preview, headings, 7), preview.querySelectorAll("h2")[2]);
article.classList.add("viewer-code");
article.innerHTML = "<pre><code>let <span>α</span> = 1;\nlet <span>β</span> = 2;</code></pre>";
selectPreview(preview, { anchor: 4, head: 16 });
assert.equal(previewSelection(pane as unknown as HTMLElement, current, "\r\n"), "α = 1;\r\nlet β");
assert.deepEqual(
  location(),
  { anchor: 4, head: 16 },
  "syntax spans don't change source coordinates",
);
const { renderMermaidDiagrams } = await import("../../src/preview/mermaid");
const invalidDiagram = "not a diagram <img src=x>";
// happy-dom can unwrap the first block during sanitization. Exercise both
// fences in the body of a note, as well as the native first-block check.
article.innerHTML = renderMarkdown(
  "# Status\n\n```mermaid\nflowchart LR\nA[Draft] --> B[Ready]\n```\n\n" +
    `\`\`\`mermaid\n${invalidDiagram}\n\`\`\``,
);
const diagrams = [...preview.querySelectorAll<HTMLElement>("[data-mermaid-diagram]")];
assert.equal(diagrams.length, 2);
await renderMermaidDiagrams(diagrams, () => true);
assert.ok(diagrams[0].querySelector("svg")?.textContent?.includes("Ready"));
assert.equal(diagrams[0].querySelector("foreignObject, script"), null);
assert.ok(diagrams[1].classList.contains("mermaid-error"));
assert.equal(diagrams[1].textContent, invalidDiagram);
assert.equal(diagrams[1].childElementCount, 0, "invalid source stays plain text");
assert.equal(article.querySelector("[aria-busy]"), null);
await window.happyDOM.close();
console.log(
  "Preview DOM: sanitization, tree fidelity, selection, source mapping, Find and Mermaid passed",
);
