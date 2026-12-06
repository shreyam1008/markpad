import { expect, test } from "bun:test";

import { smartQuote } from "../src/workspace/smart-quotes";

test("types opening and closing quotation marks and contraction apostrophes", () => {
  expect(smartQuote('"', "She said: ", 10, true)).toBe("“");
  expect(smartQuote('"', "“Hello", 6, true)).toBe("”");
  expect(smartQuote("'", "", 0, false)).toBe("‘");
  expect(smartQuote("'", "don", 3, false)).toBe("’");
  expect(smartQuote("'", "“", 1, true)).toBe("‘");
  expect(smartQuote("A", "", 0, true)).toBeUndefined();
});

test.each([
  "```\nconst text = ¦\n```",
  "~~~sh\n~~~ ¦",
  "> ~~~~js\n> const text = ¦\n> ~~~~",
  "    const text = ¦",
  "Use `echo ¦` here.",
  "[guide](guide.md ¦)",
  "[guide]: guide.md ¦",
  "<span title=¦>Hello</span>",
  "<script>\n\nconst text = ¦\n</script>",
  "---\ntitle: ¦\n---",
  "<!--\n\n literal ¦ -->",
  "Escaped Markdown \\¦",
])("keeps straight keys in Markdown syntax: %s", (fixture) => {
  expect(smartQuote('"', fixture.replace("¦", ""), fixture.indexOf("¦"), true)).toBeUndefined();
});

test("resumes smart quotes after code and frontmatter", () => {
  for (const prefix of ["~~~\ncode\n~~~\n", "---\ntitle: note\n---\n"]) {
    const line = `${prefix}She said `;
    expect(smartQuote('"', line, line.length, true)).toBe("“");
  }
});
