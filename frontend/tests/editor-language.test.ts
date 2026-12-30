import { describe, expect, test } from "bun:test";

import { foldable, syntaxTree } from "@codemirror/language";
import { EditorState, Text } from "@codemirror/state";

import { languageKeyForPath, loadCodeLanguage } from "../src/components/CodeEditor";
import { markdownBlocksFit, parseLineJump } from "../src/workspace/source-editor";

test("Go to line accepts positive, one-based coordinates only where columns are available", () => {
  expect(parseLineJump(" 42:07 ", true)).toEqual({ line: 42, column: 7 });
  expect(parseLineJump("42", false)).toEqual({ line: 42, column: 1 });
  expect(parseLineJump("12:4", false)).toBeUndefined();
  for (const value of ["0", "", "1:0", "2:", "1.5", "-1:1", ":4", "1:2:3", "1:9007199254740992"]) {
    expect(parseLineJump(value, true)).toBeUndefined();
  }
});

async function parsed(path: string, doc: string) {
  const extension = await loadCodeLanguage(path);
  expect(extension).toBeTruthy();
  return EditorState.create({ doc, extensions: extension ?? [] });
}

function foldAt(state: EditorState, line: number) {
  const { from, to } = state.doc.line(line);
  return foldable(state, from, to);
}

describe("source editor language routing", () => {
  test("uses the rich parser for JavaScript families", () => {
    expect(languageKeyForPath("src/app.js")).toBe("javascript");
    expect(languageKeyForPath("src/component.tsx")).toBe("typescript");
    expect(languageKeyForPath("package.json")).toBe("json");
  });

  test("routes common editable source extensions to lazy modes", () => {
    expect(languageKeyForPath("main.py")).toBe("python");
    expect(languageKeyForPath("server.go")).toBe("go");
    expect(languageKeyForPath("query.sql")).toBe("sql");
    expect(languageKeyForPath("theme.scss")).toBe("scss");
    expect(languageKeyForPath("config.yaml")).toBe("yaml");
  });

  test("keeps aliases for static-only and C-family source files", () => {
    expect(languageKeyForPath("Dockerfile")).toBe("dockerfile");
    expect(languageKeyForPath("native.cpp")).toBe("cpp");
    expect(languageKeyForPath("Main.java")).toBe("java");
  });

  test("keeps unknown extensions editable as plain source", () => {
    expect(languageKeyForPath("notes.nim")).toBe("nim");
    expect(languageKeyForPath("README")).toBe("readme");
  });

  test("folds JSONC with leading and nested comments and trailing commas", async () => {
    const state = await parsed(
      "config.jsonc",
      '// header\n{\n  "table": {\n    /* } */\n    "value": true,\n  },\n}\n',
    );
    expect(syntaxTree(state).toString()).not.toContain("⚠");
    const fold = foldAt(state, 3);
    expect(fold).toBeTruthy();
    expect(state.sliceDoc(fold!.from, fold!.to)).toContain("/* } */");
  });

  test("folds the named source structures without mistaking literal text for one", async () => {
    const markdown = await parsed(
      "README.md",
      "# Section\n\n```md\n# literal\n```\n\nText\n\n# Next\n",
    );
    expect(foldAt(markdown, 1)?.to).toBe(markdown.doc.line(7).to);
    expect(foldAt(markdown, 3)).toBeTruthy();
    expect(foldAt(markdown, 4)).toBeNull();

    const yaml = await parsed(
      "test.yml",
      "section:\n  content: |\n    key: literal\n  items:\n    - value\n",
    );
    expect(foldAt(yaml, 1)?.to).toBe(yaml.doc.line(5).to);
    expect(foldAt(yaml, 3)).toBeNull();

    const toml = await parsed(
      "test.toml",
      '[root."key]"] # table\nitems = [\n  1, 2\n]\nlabel = """\n[literal]\n"""\n[[next]]\nvalue = 1\n',
    );
    expect(syntaxTree(toml).toString()).not.toContain("⚠");
    expect(foldAt(toml, 1)?.to).toBe(toml.doc.line(7).to);
    expect(foldAt(toml, 2)).toBeTruthy();
    expect(foldAt(toml, 6)).toBeNull();
    expect(foldAt(toml, 8)).toBeTruthy();

    const js = await parsed("test.js", "function example() {\n  return 1;\n}\n");
    expect(foldAt(js, 1)).toBeTruthy();
    const ts = await parsed("test.ts", "interface Options {\n  enabled: boolean;\n}\n");
    expect(foldAt(ts, 1)).toBeTruthy();
  });

  test("bounds Markdown parsing even when an edit joins two individually short paragraphs", () => {
    const block = Array.from({ length: 5 }, () => "text ".repeat(200));
    const doc = Text.of([...block, "", ...block]);
    expect(markdownBlocksFit(doc)).toBe(true);
    const blank = doc.line(block.length + 1);
    const joined = doc.replace(blank.from, blank.from + 1, Text.empty);
    expect(markdownBlocksFit(joined, blank.from, blank.from)).toBe(false);
  });

  test("never folds a partial TOML table or Markdown blockquote", async () => {
    const toml = '[main]\nkey = "value"\n' + "# lorem\n".repeat(4_000) + "another = true\n";
    const quote = "> opening\n>\n" + "> lorem\n>\n".repeat(3_000) + "> closing\n";
    for (const [path, text] of [
      ["long.toml", toml],
      ["long.md", quote],
    ] as const) {
      const state = await parsed(path, text);
      const fold = foldAt(state, 1);
      if (fold) expect(fold.to).toBe(state.doc.length - 1);
    }
  });

  test("keeps the next Markdown heading on its own quoted line", async () => {
    const state = await parsed("notes.md", "> # First\n> body\n> # Second\n> tail\n");
    const fold = foldAt(state, 1);
    expect(fold?.to).toBe(state.doc.line(2).to);
    expect(fold && state.sliceDoc(fold.to)).toStartWith("\n> # Second");
  });

  test("bounds single Markdown lines that can be expensive to parse", () => {
    expect(markdownBlocksFit(Text.of(["text " + " ".repeat(60_000) + "end"]))).toBe(false);
    expect(
      markdownBlocksFit(Text.of(["text " + "*".repeat(20_000) + "a" + "*".repeat(20_000)])),
    ).toBe(false);
  });
});
