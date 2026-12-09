import { sourceLineBreak } from "./documents";

export const JSON_FORMAT_LIMIT = 200_000;
const MAX_FORMATTED_LENGTH = 1_000_000;
const tokens = /"(?:[^"\\]|\\[\s\S])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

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
