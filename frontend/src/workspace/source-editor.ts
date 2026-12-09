import { foldEffect, foldedRanges, unfoldEffect } from "@codemirror/language";
import { EditorSelection, type StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

export interface SourceRange {
  from: number;
  to: number;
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
