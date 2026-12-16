import { describe, expect, test } from "bun:test";

import { Text } from "@codemirror/state";

import { indentJSON, JSON_FORMAT_LIMIT, mapJSONSelection } from "../src/workspace/json-format";

describe("JSON indentation", () => {
  test("retains original keys, number spelling and escaped values", () => {
    expect(indentJSON('{"id":9007199254740993,"id":1.0e+5,"items":[{},[]],"text":"a,\\"b"}')).toBe(
      '{\n  "id": 9007199254740993,\n  "id": 1.0e+5,\n  "items": [\n    {},\n    []\n  ],\n  "text": "a,\\"b"\n}',
    );
    expect(indentJSON("\uFEFF [ 1 ]")).toBe("\uFEFF[\n  1\n]");
  });

  test("retains CRLF and a terminating newline while ignoring whitespace before the value", () => {
    expect(indentJSON('\r\n{"a":1}\r\n')).toBe('{\r\n  "a": 1\r\n}\r\n');
    expect(indentJSON("\n".repeat(190_000) + "[]")).toBe("[]");
  });

  test("rejects invalid input and bounds the expanded result", () => {
    expect(() => indentJSON('{"bad":}')).toThrow("invalid JSON");
    expect(() => indentJSON('"'.padEnd(JSON_FORMAT_LIMIT, "a") + '"')).toThrow("too large");
    expect(() => indentJSON("[".repeat(1_000) + "0" + "]".repeat(1_000))).toThrow("display limit");
  });

  test("tracks the selected occurrence and direction across display indentation", () => {
    const raw = '\uFEFF {"a":"a  b","a":"a  b","text":"🚀 \\"a\\"","n":1.00e+5}\n';
    const formatted = indentJSON(raw);
    for (const token of ['"a  b"', "  b", '🚀 \\"a\\"', "1.00e+5", '"n"', "}"]) {
      const from = raw.lastIndexOf(token);
      const to = formatted.lastIndexOf(token);
      const selection = { anchor: from + token.length, head: from };
      const mapped = mapJSONSelection(raw, formatted, selection);
      expect(mapped).toEqual({ anchor: to + token.length, head: to });
      expect(mapJSONSelection(formatted, raw, mapped)).toEqual(selection);
    }
  });

  test("keeps a caret before a token, and excludes added indentation from range ends", () => {
    const raw = '{"a":[12,34]}';
    const formatted = indentJSON(raw);
    const start = formatted.indexOf("34");
    expect(mapJSONSelection(raw, formatted, { anchor: 9, head: 9 })).toEqual({
      anchor: start,
      head: start,
    });
    expect(mapJSONSelection(raw, formatted, { anchor: 9, head: 11 })).toEqual({
      anchor: start,
      head: start + 2,
    });
    const indent = formatted.indexOf("    34");
    expect(mapJSONSelection(formatted, raw, { anchor: indent, head: start })).toEqual({
      anchor: 9,
      head: 9,
    });
  });

  test("maps chunked buffers with blank lines and a display-only BOM change", () => {
    const original = "\uFEFF[\n\n" + '{"id":"🌙  moon"},\n'.repeat(2000) + '{"id":"🌙  moon"}\n]';
    const pretty = indentJSON(original.slice(1));
    const a = Text.of(original.split("\n"));
    const b = Text.of(pretty.split("\n"));
    const from = original.lastIndexOf("🌙");
    const to = pretty.lastIndexOf("🌙");
    const selection = { anchor: from, head: from + 8 };
    const mapped = mapJSONSelection(a, b, selection);
    expect(mapped).toEqual({ anchor: to, head: to + 8 });
    expect(mapJSONSelection(b, original, mapped)).toEqual(selection);
  });
});
