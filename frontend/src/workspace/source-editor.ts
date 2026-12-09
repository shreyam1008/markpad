import { foldEffect, foldedRanges, unfoldEffect } from "@codemirror/language";
import { EditorSelection, type StateEffect, type Text } from "@codemirror/state";
import { EditorView, type KeyBinding } from "@codemirror/view";

export interface SourceRange {
  from: number;
  to: number;
}

export type SourceScroll = "start" | "page-up" | "page-down" | "end";

export function sourceScrollTarget(action: SourceScroll, top: number, page: number, end: number) {
  switch (action) {
    case "start":
      return 0;
    case "end":
      return end;
    case "page-up":
      return top - page;
    case "page-down":
      return top + page;
  }
}

export function scrollSourceView(view: EditorView, action: SourceScroll) {
  const pane = view.scrollDOM;
  const page = Math.max(view.defaultLineHeight, pane.clientHeight - view.defaultLineHeight);
  pane.scrollTop = sourceScrollTarget(action, pane.scrollTop, page, pane.scrollHeight);
}

const sourceScrollKeys = [
  ["Home", "start"],
  ["End", "end"],
  ["PageUp", "page-up"],
  ["PageDown", "page-down"],
] as const;

export const sourceReadingKeymap: readonly KeyBinding[] = sourceScrollKeys.map(([key, action]) => ({
  key,
  run: (view) => {
    scrollSourceView(view, action);
    return true;
  },
}));

export function resizeSourceText(host: HTMLElement | null, view: EditorView | null, size: number) {
  if (!host) return;
  const anchor = view?.scrollSnapshot();
  host.style.setProperty("--markpad-code-size", `${size}px`);
  if (anchor) view?.dispatch({ effects: anchor });
}

const markdownBlockLimit = 8 * 1024;
const markdownLineLimit = 2 * 1024;
const blankMarkdownLine = /^[\t ]*$/;
export const markdownSyntaxNotice =
  "Highlighting and folding are unavailable for long Markdown blocks.";

// A Markdown paragraph is one parse step, and long inline runs can make
// that step superlinear. Bound individual lines and runs of nonblank lines.
export function markdownBlocksFit(doc: Text, from = 0, to = doc.length): boolean {
  const first = doc.lineAt(from);
  let start = first;
  while (start.number > 1) {
    const previous = doc.line(start.number - 1);
    if (blankMarkdownLine.test(previous.text)) break;
    if (first.from - previous.from > markdownBlockLimit) return false;
    start = previous;
  }

  let offset = start.from;
  let blockLength = 0;
  for (const line of doc.iterLines(start.number)) {
    if (blankMarkdownLine.test(line)) {
      if (offset >= to) return true;
      blockLength = 0;
    } else {
      blockLength += line.length + 1;
      if (line.length > markdownLineLimit || blockLength > markdownBlockLimit) return false;
    }
    offset += line.length + 1;
  }
  return true;
}

export function revealSourceRange(view: EditorView, from: number, to = from) {
  const selection = EditorSelection.range(from, to);
  const effects: StateEffect<unknown>[] = [EditorView.scrollIntoView(selection, { y: "center" })];
  foldedRanges(view.state).between(from, to, (start, end) => {
    const reachesFold = from === to ? start <= from : start < to;
    if (reachesFold && end > from) effects.push(unfoldEffect.of({ from: start, to: end }));
  });
  view.dispatch({ selection, effects });
}

export function goToSourceLine(view: EditorView, line: number) {
  const doc = view.state.doc;
  revealSourceRange(view, doc.line(Math.min(line, doc.lines)).from);
  view.focus();
}

export function collapseSourceSections(view: EditorView, ranges: readonly SourceRange[]) {
  if (!ranges.length) return;
  const { state } = view;
  const effects: StateEffect<SourceRange>[] = [];
  const wanted = new Map(ranges.map((range) => [range.from, range]));
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    if (wanted.get(from)?.to === to) wanted.delete(from);
    else effects.push(unfoldEffect.of({ from, to }));
  });
  for (const range of wanted.values()) effects.push(foldEffect.of(range));

  // Keep an editing cursor out of collapsed text, without moving a cursor
  // that is already on a visible line.
  const { from, to } = state.selection.main;
  const hidden = ranges.find((range) => range.from <= to && range.to > from);
  view.dispatch({
    effects,
    selection: hidden ? { anchor: hidden.from - 1 } : undefined,
    scrollIntoView: !!hidden,
  });
}
