import { defaultKeymap, selectAll } from "@codemirror/commands";
import { foldGutter, foldKeymap, foldState, foldService, unfoldAll } from "@codemirror/language";
import { Compartment, EditorState, type Text } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

import {
  collapseSourceSections,
  goToSourceLine,
  resizeSourceText,
  revealSourceRange,
  scrollSourceView,
  sourceReadingKeymap,
  sourceSelection,
  sourceLocation,
  type SourceLocation,
  type SourceScroll,
} from "../workspace/source-editor";
import type { TextFold } from "../workspace/text-preview";
import {
  codeReaderTheme,
  codeSurfaceTheme,
  codeSyntaxHighlighting,
  languageHasSourceFolds,
  loadCodeLanguage,
} from "./CodeEditor";
import type { useLinePosition } from "./SourceNavigation";

export interface BufferedTextHandle {
  find(
    query: string,
    start: number | undefined,
    backward: boolean,
  ): { offset: number; end: number; line: number } | undefined;
  goToLine(line: number, column: number): void;
  scroll(action: SourceScroll): void;
  collapseSections(): void;
  expandAll(): void;
  focus(): void;
  select(): void;
  location(jsonTarget?: string | Text): SourceLocation | undefined;
  readSelection(limit?: number): string;
  selectionMatch(): { offset: number; end: number; line: number } | undefined;
}

interface Props {
  content: Text;
  lineBreak?: string;
  path: string;
  folds: readonly TextFold[];
  plain?: boolean;
  textSize: number;
  position?: SourceLocation;
  positionField: ReturnType<typeof useLinePosition>;
  onLeave(position: SourceLocation): void;
}

function visibleStart(view: EditorView): number {
  const top = view.scrollDOM.getBoundingClientRect().top - view.documentTop;
  return view.lineBlockAtHeight(top).from;
}

function findInBuffer(
  doc: Text,
  query: string,
  start: number,
  end: number,
  backward: boolean,
): number {
  const cursor = doc.iterRange(start, end);
  let offset = start;
  while (!cursor.next().done) {
    if (backward) offset -= cursor.value.length;
    const found = backward ? cursor.value.lastIndexOf(query) : cursor.value.indexOf(query);
    if (found >= 0) return offset + found;
    if (!backward) offset += cursor.value.length;
  }
  return -1;
}

export const BufferedTextViewer = forwardRef<BufferedTextHandle, Props>(function BufferedTextViewer(
  {
    content,
    lineBreak = "\n",
    path,
    folds,
    plain = false,
    textSize,
    position,
    positionField,
    onLeave,
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const initialPosition = useRef(position);
  const leave = useRef(onLeave);
  useLayoutEffect(() => {
    leave.current = onLeave;
  }, [onLeave]);

  useLayoutEffect(() => {
    resizeSourceText(host.current, editor.current, textSize);
  }, [textSize]);

  useLayoutEffect(() => {
    if (!host.current) return;
    const language = new Compartment();
    const rangesByLine = new Map(folds.map((range) => [range.line, range]));
    const folding = folds.length > 0 || (!plain && languageHasSourceFolds(path));
    const saved = initialPosition.current;
    const folded = saved?.folds;
    const clamp = (pos: number) => Math.min(pos, content.length);
    const state = EditorState.create({
      doc: content,
      selection: { anchor: clamp(saved?.anchor ?? 0), head: clamp(saved?.head ?? 0) },
      extensions: [
        language.of([]),
        codeSurfaceTheme,
        codeReaderTheme,
        codeSyntaxHighlighting,
        lineNumbers(),
        sourceSelection,
        positionField.extension,
        EditorState.readOnly.of(true),
        EditorState.lineSeparator.of(lineBreak),
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({
          tabindex: "0",
          role: "textbox",
          "aria-label": "Large file preview",
          "aria-readonly": "true",
          "aria-multiline": "true",
        }),
        keymap.of(sourceReadingKeymap),
        keymap.of(folding ? [...defaultKeymap, ...foldKeymap] : defaultKeymap),
        ...(folding ? [foldGutter()] : []),
        ...(folded?.size ? [foldState.init(() => folded)] : []),
        ...(folds.length
          ? [
              foldService.of(
                (state, start) => rangesByLine.get(state.doc.lineAt(start).number) ?? null,
              ),
            ]
          : []),
      ],
    });
    positionField.update(state);
    const view = new EditorView({
      state,
      parent: host.current,
      scrollTo:
        saved?.scroll ?? (saved && EditorView.scrollIntoView(clamp(saved.head), { y: "center" })),
    });
    editor.current = view;
    const loaded = plain ? undefined : loadCodeLanguage(path);
    void loaded?.then((extension) => {
      if (extension && editor.current === view)
        view.dispatch({ effects: language.reconfigure(extension) });
    });
    return () => {
      leave.current(sourceLocation(view));
      editor.current = null;
      view.destroy();
    };
  }, [content, folds, lineBreak, path, plain, positionField]);

  useImperativeHandle(
    ref,
    () => ({
      find(query, start, backward) {
        const view = editor.current;
        if (!view) return undefined;
        const doc = view.state.doc;
        const after = start ?? visibleStart(view);
        const limit = backward ? 0 : doc.length;
        const wrap = backward ? doc.length : 0;
        let from = findInBuffer(doc, query, after, limit, backward);
        // Search from the other end without cutting a match in two at the cursor.
        if (from < 0 && after !== wrap) from = findInBuffer(doc, query, wrap, limit, backward);
        if (from < 0) return undefined;
        const end = from + query.length;
        revealSourceRange(view, from, end);
        return { offset: from, end, line: view.state.doc.lineAt(from).number };
      },
      goToLine(line, column) {
        if (editor.current) goToSourceLine(editor.current, line, column);
      },
      scroll(action) {
        if (editor.current) scrollSourceView(editor.current, action);
      },
      collapseSections() {
        const view = editor.current;
        if (!view) return;
        const sections = folds.filter((fold) => fold.depth === 1);
        collapseSourceSections(view, sections.length ? sections : folds.slice(0, 1));
      },
      expandAll() {
        if (editor.current) unfoldAll(editor.current);
      },
      focus() {
        editor.current?.focus();
      },
      select() {
        if (!editor.current) return;
        editor.current.focus();
        selectAll(editor.current);
      },
      location(jsonTarget) {
        return editor.current ? sourceLocation(editor.current, jsonTarget) : undefined;
      },
      selectionMatch() {
        const state = editor.current?.state;
        if (!state || state.selection.main.empty) return;
        const { from, to } = state.selection.main;
        return { offset: from, end: to, line: state.doc.lineAt(from).number };
      },
      readSelection(limit = Infinity) {
        const state = editor.current?.state;
        if (!state) return "";
        const { from, to } = state.selection.main;
        return to - from <= limit ? state.sliceDoc(from, to) : "";
      },
    }),
    [folds],
  );

  return <div ref={host} id="viewer" className="large-text-buffer" />;
});
