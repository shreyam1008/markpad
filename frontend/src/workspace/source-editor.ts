import { foldEffect, foldedRanges, unfoldEffect } from "@codemirror/language";
import { EditorSelection, type StateEffect, type Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  drawSelection,
  type DecorationSet,
  type KeyBinding,
} from "@codemirror/view";

import { mapJSONSelection } from "./json-format";

export interface SourceRange {
  from: number;
  to: number;
}

export interface SourceLocation {
  anchor: number;
  head: number;
  scroll?: ReturnType<EditorView["scrollSnapshot"]>;
  folds?: DecorationSet;
}

// A mode change is navigation within one document. Preserve the direction
// of the selection as well as the viewport, including horizontal scrolling.
// If the user scrolled away from an old caret, don't let typing land offscreen.
export function sourceLocation(view: EditorView, jsonTarget?: string | Text): SourceLocation {
  const { state, scrollDOM } = view;
  const { from, to, empty } = state.selection.main;
  let { anchor, head } = state.selection.main;
  if (scrollDOM.clientHeight) {
    // DOM rectangles are in scaled viewport pixels; clientWidth, clientHeight
    // and scrollTop are unscaled. Mixing them loses edge clicks above 100%.
    const box = scrollDOM.getBoundingClientRect();
    const top = box.top - view.documentTop;
    const first = view.lineBlockAtHeight(top);
    const height = scrollDOM.clientHeight * view.scaleY;
    const last = view.lineBlockAtHeight(top + height - 1);
    const rect = empty ? view.coordsAtPos(head) : null;
    const gutter = view.dom.querySelector(".cm-gutters")?.getBoundingClientRect().right ?? box.left;
    const hidden = empty
      ? !rect ||
        rect.bottom <= box.top ||
        rect.top >= box.top + height ||
        rect.right < gutter ||
        rect.left > box.left + scrollDOM.clientWidth * view.scaleX
      : to < first.from || from > last.to;
    if (hidden) {
      const y = Math.max(box.top, view.documentTop + first.top) + view.defaultLineHeight / 2;
      head = anchor = view.posAtCoords({ x: gutter + 1, y }) ?? first.from;
    }
  }
  if (jsonTarget !== undefined) {
    const after = typeof jsonTarget === "string" ? jsonTarget.replace(/\r\n?/g, "\n") : jsonTarget;
    return mapJSONSelection(state.doc, after, { anchor, head });
  }
  return { anchor, head, scroll: view.scrollSnapshot(), folds: foldedRanges(state) };
}

// CodeMirror paints its range rectangles *behind* the lines. An opaque active
// line otherwise hides the end of a drag and all of a single-line selection.
// One mark per range also gives selected syntax tokens a readable foreground.
const selected = Decoration.mark({ class: "cm-selectedText" });
const activeLine = Decoration.line({ class: "cm-activeLine" });
export const sourceSelection = [
  drawSelection({ drawRangeCursor: false }),
  EditorView.decorations.compute(["selection", "doc"], (state) => {
    const { main, ranges } = state.selection;
    const marks = ranges
      .filter((range) => !range.empty)
      .map(({ from, to }) => selected.range(from, to));
    if (marks.length || state.readOnly) return Decoration.set(marks);
    return Decoration.set([activeLine.range(state.doc.lineAt(main.head).from)]);
  }),
];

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

export function parseLineJump(value: string, allowColumn: boolean) {
  const match = /^(\d+)(?::(\d+))?$/.exec(value.trim());
  if (!match || (!allowColumn && match[2])) return;
  const line = Number(match[1]);
  const column = Number(match[2] ?? 1);
  if (line > 0 && column > 0 && Number.isSafeInteger(line) && Number.isSafeInteger(column))
    return { line, column };
}

export function goToSourceLine(view: EditorView, line: number, column = 1) {
  const doc = view.state.doc;
  const target = doc.line(Math.min(line, doc.lines));
  // Use the same 1-based UTF-16 columns as the status bar, keeping a caret
  // requested in the middle of a surrogate pair before the whole character.
  let offset = Math.min(column - 1, target.length);
  if (offset && /[\uDC00-\uDFFF]/.test(target.text.charAt(offset))) offset--;
  revealSourceRange(view, target.from + offset);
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
