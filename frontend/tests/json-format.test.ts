import { describe, expect, test } from "bun:test";

import { indentJSON, JSON_FORMAT_LIMIT } from "../src/workspace/json-format";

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
});
