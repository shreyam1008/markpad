import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from "@codemirror/commands";
import {
  HighlightStyle,
  Language,
  LRLanguage,
  StreamLanguage,
  bracketMatching,
  ensureSyntaxTree,
  foldGutter,
  foldInside,
  foldKeymap,
  foldNodeProp,
  foldService,
  foldedRanges,
  indentOnInput,
  syntaxTree,
  syntaxTreeAvailable,
  syntaxHighlighting,
  unfoldAll,
} from "@codemirror/language";
import {
  Compartment,
  EditorState,
  StateEffect,
  Transaction,
  type Extension,
  type Text,
} from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { MarkdownParser } from "@lezer/markdown";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { fileExtension } from "../workspace/documents";
import {
  collapseSourceSections,
  goToSourceLine,
  markdownBlocksFit,
  markdownSyntaxNotice,
  resizeSourceText,
  revealSourceRange,
  scrollSourceView,
  sourceReadingKeymap,
  type SourceRange,
  type SourceScroll,
} from "../workspace/source-editor";
import { FoldControls, LineJump } from "./SourceNavigation";

/**
 * The small imperative surface shared with the legacy textarea editor.
 * Keeping this contract means save-position, find, history, and formatting
 * do not need to know which editor implementation is mounted.
 */
export interface EditorHandle {
  scrollTop: number;
  readonly scrollTopForRestore?: number;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
  readonly lineHeight?: number;
  focus(): void;
  restoreScrollTop?(value: number): void;
  goToLine?(line: number): void;
  scrollSource?(action: SourceScroll): void;
  setSelectionRange(start: number, end: number): void;
  revealSelection?(): void;
  undo?(): boolean;
  redo?(): boolean;
}

interface Props {
  value: string | Text;
  path: string;
  textSize: number;
  readOnly?: boolean;
  initialCursor?: number;
  initialScrollTop?: number;
  onChange?(value: string | Text, start: number, end: number): void;
  onScroll?(): void;
  onSelectionChange?(): void;
  onHistoryAvailability?(undo: boolean, redo: boolean): void;
}

type StreamParserLoader = () => Promise<import("@codemirror/language").StreamParser<unknown>>;
type LanguageLoader = () => Promise<Extension>;

const streamLanguage =
  (load: StreamParserLoader): LanguageLoader =>
  () =>
    load().then((parser) =>
      StreamLanguage.define({
        ...parser,
        // Some CM5 legacy modes (notably JSON) emit `property`, while
        // Lezer's modern tag is `propertyName`. Mapping it here keeps the
        // lazy legacy parsers warning-free and on the shared syntax palette.
        tokenTable: { ...parser.tokenTable, property: tags.propertyName },
      }),
    );

function headingLevel(nodeName: string) {
  const match = /^(?:ATX|Setext)Heading([1-6])$/.exec(nodeName);
  return match ? Number(match[1]) : 0;
}

function parsedBlockEnd(state: EditorState, end: number): boolean {
  // Indentation and Markdown block parsers can close a node at the parse
  // frontier. Check past that line before offering a fold for the block.
  const nextLine = Math.min(state.doc.lineAt(end).to + 2, state.doc.length);
  return syntaxTree(state).length >= nextLine && syntaxTreeAvailable(state, nextLine);
}

const markdownHeadingFolds = foldService.of((state, start, end) => {
  const tree = syntaxTree(state);
  for (
    let node: typeof tree.topNode | null = tree.resolveInner(end, -1);
    node && node.from >= start;
    node = node.parent
  ) {
    const level = headingLevel(node.name);
    if (!level) continue;
    let last = node;
    for (let next = last.nextSibling; next; next = next.nextSibling) {
      const nextLevel = headingLevel(next.name);
      if (nextLevel && nextLevel <= level) {
        // A quote/list marker on the next heading's line belongs with that
        // heading. Leave both the marker and its preceding newline visible.
        const to = Math.min(last.to, state.doc.lineAt(next.from).from - 1);
        return to > end && syntaxTreeAvailable(state, next.from + 1) ? { from: end, to } : null;
      }
      last = next;
    }
    // The end of a partially parsed tree is not the end of a section.
    if (tree.length === state.doc.length && syntaxTreeAvailable(state) && last.to > end) {
      return { from: end, to: last.to };
    }
  }
  return null;
});

const suspendMarkdownSyntax = StateEffect.define<null>();

function markdownSourceLanguage(base: Language): Extension {
  const parser = (base.parser as MarkdownParser).configure({
    props: [
      foldNodeProp.add((type) => {
        const fold = type.prop(foldNodeProp);
        return fold
          ? (node, state) => (parsedBlockEnd(state, node.to) ? fold(node, state) : null)
          : undefined;
      }),
    ],
  });
  return [new Language(base.data, parser, [], base.name), markdownHeadingFolds];
}

// Load language support on first use. Production bundles these imports in one
// local entry for the desktop WebView.
const languageLoaders: Record<string, LanguageLoader> = {
  javascript: () =>
    import("@codemirror/lang-javascript").then(({ javascript }) => javascript({ jsx: true })),
  typescript: () =>
    import("@codemirror/lang-javascript").then(({ javascript }) =>
      javascript({ jsx: true, typescript: true }),
    ),
  json: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/javascript").then(({ json }) => json),
  ),
  "json-document": () => import("@codemirror/lang-json").then(({ jsonLanguage }) => jsonLanguage),
  jsonc: () => import("@shopify/lang-jsonc").then(({ jsoncLanguage }) => jsoncLanguage),
  markdown: () =>
    import("@codemirror/lang-markdown").then(({ markdownLanguage }) =>
      markdownSourceLanguage(markdownLanguage),
    ),
  yaml: () =>
    import("@codemirror/lang-yaml").then(({ yamlLanguage }) =>
      yamlLanguage.configure({
        props: [
          foldNodeProp.add({
            "Item Pair BlockLiteral": (node, state) => {
              if (!parsedBlockEnd(state, node.to)) return null;
              return { from: state.doc.lineAt(node.from).to, to: node.to };
            },
          }),
        ],
      }),
    ),
  xml: streamLanguage(() => import("@codemirror/legacy-modes/mode/xml").then(({ xml }) => xml)),
  css: streamLanguage(() => import("@codemirror/legacy-modes/mode/css").then(({ css }) => css)),
  scss: streamLanguage(() => import("@codemirror/legacy-modes/mode/css").then(({ sCSS }) => sCSS)),
  less: streamLanguage(() => import("@codemirror/legacy-modes/mode/css").then(({ less }) => less)),
  python: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/python").then(({ python }) => python),
  ),
  go: streamLanguage(() => import("@codemirror/legacy-modes/mode/go").then(({ go }) => go)),
  rust: streamLanguage(() => import("@codemirror/legacy-modes/mode/rust").then(({ rust }) => rust)),
  java: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/clike").then(({ java }) => java),
  ),
  c: streamLanguage(() => import("@codemirror/legacy-modes/mode/clike").then(({ c }) => c)),
  cpp: streamLanguage(() => import("@codemirror/legacy-modes/mode/clike").then(({ cpp }) => cpp)),
  sql: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/sql").then(({ standardSQL }) => standardSQL),
  ),
  shell: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/shell").then(({ shell }) => shell),
  ),
  powershell: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/powershell").then(({ powerShell }) => powerShell),
  ),
  ruby: streamLanguage(() => import("@codemirror/legacy-modes/mode/ruby").then(({ ruby }) => ruby)),
  toml: () =>
    import("@codemovie/lezer-toml").then(({ parser }) =>
      LRLanguage.define({
        name: "toml",
        parser: parser.configure({
          props: [
            foldNodeProp.add({
              "Array InlineTable": foldInside,
              "Table ArrayTable": (node, state) => {
                const header = node.firstChild;
                if (!header || !parsedBlockEnd(state, node.to)) return null;
                const from = state.doc.lineAt(header.from).to;
                const last = state.doc.lineAt(node.to);
                // The table can include the final line break. Keep that break
                // visible so the next table header stays on its own line.
                const to = node.to === last.from ? node.to - 1 : node.to;
                return to > from ? { from, to } : null;
              },
              "LongBasicString LongLiteralString": (node, state) => ({
                from: state.doc.lineAt(node.from).to,
                to: node.to,
              }),
            }),
          ],
        }),
        languageData: { commentTokens: { line: "#" } },
      }),
    ),
  kotlin: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/clike").then(({ kotlin }) => kotlin),
  ),
  csharp: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/clike").then(({ csharp }) => csharp),
  ),
  properties: streamLanguage(() =>
    import("@codemirror/legacy-modes/mode/properties").then(({ properties }) => properties),
  ),
};

const languageCache = new Map<string, Promise<Extension | null>>();

function loadLanguage(key: string): Promise<Extension | null> | undefined {
  const loader = languageLoaders[key];
  if (!loader) return undefined;
  const cached = languageCache.get(key);
  if (cached) return cached;
  const loaded = loader().catch(() => null);
  languageCache.set(key, loaded);
  return loaded;
}

/** Resolve a file extension to the parser family used by the editor. */
export function languageKeyForPath(path = ""): string {
  const extension = fileExtension(path);
  if (["js", "mjs", "cjs", "jsx"].includes(extension)) return "javascript";
  if (["ts", "tsx"].includes(extension)) return "typescript";
  if (["json", "jsonl", "ndjson"].includes(extension)) return "json";
  if (["md", "markdown", "mdx"].includes(extension)) return "markdown";
  if (["html", "htm", "svg", "vue", "svelte"].includes(extension)) return "xml";
  if (extension === "scss") return "scss";
  if (extension === "less") return "less";
  if (["yml", "yaml"].includes(extension)) return "yaml";
  if (["py"].includes(extension)) return "python";
  if (["rs"].includes(extension)) return "rust";
  if (["rb"].includes(extension)) return "ruby";
  if (["kt"].includes(extension)) return "kotlin";
  if (["cs"].includes(extension)) return "csharp";
  if (["h"].includes(extension)) return "c";
  if (["hpp"].includes(extension)) return "cpp";
  if (["gradle"].includes(extension)) return "groovy";
  if (["sh", "bash", "zsh", "fish"].includes(extension)) return "shell";
  if (["ps1"].includes(extension)) return "powershell";
  if (["ini", "cfg", "conf", "env", "gitignore", "editorconfig"].includes(extension)) {
    return "properties";
  }
  if (["bat", "cmd"].includes(extension)) return "shell";
  if (["patch"].includes(extension)) return "diff";
  return extension;
}

export function loadCodeLanguage(path: string) {
  return loadLanguage(languageKeyForPath(path));
}

export function languageHasSourceFolds(path: string): boolean {
  const key = languageKeyForPath(path);
  return ["jsonc", "markdown", "yaml", "toml", "javascript", "typescript"].includes(key);
}

export const codeSurfaceTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--mp-editor)",
    color: "var(--mp-syntax-text)",
    fontFamily: "var(--mp-font-code)",
    fontSize: "var(--markpad-code-size, 14px)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--mp-font-code)",
    lineHeight: "var(--mp-editor-line-height)",
  },
  ".cm-content": {
    minHeight: "100%",
    padding: "24px 28px 64px",
    caretColor: "var(--mp-accent)",
  },
  ".cm-line": {
    padding: "0",
  },
  ".cm-gutters": {
    backgroundColor: "var(--mp-editor)",
    borderRight: "1px solid var(--mp-border-soft)",
    color: "var(--mp-faint)",
    fontFamily: "var(--mp-font-code)",
    fontSize: "calc(var(--markpad-code-size, 14px) - 1px)",
    padding: "0 8px 0 14px",
  },
  ".cm-activeLine, .cm-activeLineGutter": {
    backgroundColor: "var(--mp-hover)",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "var(--mp-selected-strong) !important",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--mp-accent)",
    borderLeftWidth: "2px",
  },
  ".cm-matchingBracket": {
    backgroundColor: "var(--mp-accent-soft)",
    outline: "1px solid var(--mp-selected-border)",
  },
  ".cm-foldGutter .cm-gutterElement": {
    minWidth: "1.5em",
    textAlign: "center",
    cursor: "pointer",
  },
  ".cm-foldPlaceholder": {
    color: "var(--mp-accent)",
    backgroundColor: "var(--mp-hover)",
    borderColor: "var(--mp-border)",
  },
  ".cm-placeholder": {
    color: "var(--mp-faint)",
    fontStyle: "normal",
  },
});

const markpadHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "var(--mp-syntax-comment)",
    fontStyle: "italic",
  },
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
    ],
    color: "var(--mp-syntax-keyword)",
    fontWeight: "600",
  },
  {
    tag: [tags.string, tags.docString, tags.character, tags.attributeValue],
    color: "var(--mp-syntax-string)",
  },
  { tag: [tags.number, tags.integer, tags.float], color: "var(--mp-syntax-number)" },
  { tag: [tags.bool, tags.null, tags.atom, tags.literal], color: "var(--mp-syntax-literal)" },
  {
    tag: [tags.typeName, tags.className, tags.namespace],
    color: "var(--mp-syntax-type)",
    fontWeight: "600",
  },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.variableName)],
    color: "var(--mp-syntax-title)",
  },
  { tag: [tags.variableName, tags.local(tags.variableName)], color: "var(--mp-syntax-variable)" },
  { tag: [tags.propertyName, tags.attributeName], color: "var(--mp-syntax-attribute)" },
  {
    tag: [tags.operator, tags.arithmeticOperator, tags.logicOperator, tags.compareOperator],
    color: "var(--mp-syntax-meta)",
  },
  {
    tag: [tags.meta, tags.processingInstruction, tags.labelName, tags.macroName],
    color: "var(--mp-syntax-meta)",
  },
  {
    tag: tags.heading,
    color: "var(--mp-syntax-title)",
    fontWeight: "700",
  },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.monospace, color: "var(--mp-syntax-string)" },
  { tag: [tags.link, tags.url], color: "var(--mp-syntax-attribute)", textDecoration: "underline" },
  { tag: tags.invalid, color: "var(--mp-syntax-deletion)", textDecoration: "underline wavy" },
]);

export const codeSyntaxHighlighting = syntaxHighlighting(markpadHighlightStyle);

const clamp = (value: number, max: number) => Math.max(0, Math.min(Math.trunc(value), max));

function jsonSectionRanges(state: EditorState, tree: ReturnType<typeof syntaxTree>): SourceRange[] {
  const container = tree.topNode.getChild("Object") ?? tree.topNode.getChild("Array");
  if (!container) return [];

  const ranges: SourceRange[] = [];
  let previousLine = 0;
  for (let child = container.firstChild; child; child = child.nextSibling) {
    const value = child.name === "Property" ? child.lastChild : child;
    const range = value?.type.prop(foldNodeProp)?.(value, state);
    if (!range) continue;
    const line = state.doc.lineAt(range.from).number;
    if (line === previousLine || range.to <= state.doc.line(line).to) continue;
    ranges.push(range);
    previousLine = line;
  }
  if (ranges.length) return ranges;

  const root = container.type.prop(foldNodeProp)?.(container, state);
  return root && root.to > state.doc.lineAt(root.from).to ? [root] : [];
}

export const CodeEditor = forwardRef<EditorHandle, Props>(function CodeEditor(
  {
    value,
    path,
    textSize,
    readOnly = false,
    initialCursor = 0,
    initialScrollTop = 0,
    onChange,
    onScroll,
    onSelectionChange,
    onHistoryAvailability,
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const initialValue = useRef(value);
  const initialPath = useRef(path);
  const initialCursorRef = useRef(initialCursor);
  const initialScrollRef = useRef(initialScrollTop);
  const syncing = useRef(false);
  const renderedValue = useRef(value);
  const languageRequest = useRef(0);
  const onChangeRef = useRef(onChange);
  const onScrollRef = useRef(onScroll);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const onHistoryAvailabilityRef = useRef(onHistoryAvailability);
  const key = languageKeyForPath(path);
  const strictJSON = fileExtension(path) === "json";
  const surfaceLabel = `${key || "Plain text"} ${readOnly ? "source" : "editor"}`;
  const jsonSections = strictJSON || key === "jsonc";
  const sourceFolding = jsonSections || languageHasSourceFolds(path);
  const collapseFrame = useRef(0);
  const [sectionsReady, setSectionsReady] = useState(false);
  const [collapsing, setCollapsing] = useState(false);
  const [markdownLimited, setMarkdownLimited] = useState(false);

  onChangeRef.current = onChange;
  onScrollRef.current = onScroll;
  onSelectionChangeRef.current = onSelectionChange;
  onHistoryAvailabilityRef.current = onHistoryAvailability;

  useEffect(() => {
    const target = host.current;
    if (!target) return;
    const updateListener = EditorView.updateListener.of((update) => {
      if (
        update.transactions.some((tx) =>
          tx.effects.some((effect) => effect.is(suspendMarkdownSyntax)),
        )
      ) {
        setMarkdownLimited(true);
      }
      if (update.docChanged && !syncing.current) {
        const next =
          typeof initialValue.current === "string" ? update.state.doc.toString() : update.state.doc;
        renderedValue.current = next;
        const selection = update.state.selection.main;
        onChangeRef.current?.(next, selection.from, selection.to);
      }
      if (update.selectionSet) onSelectionChangeRef.current?.();
      if (update.docChanged) {
        onHistoryAvailabilityRef.current?.(
          undoDepth(update.state) > 0,
          redoDepth(update.state) > 0,
        );
      }
    });
    const state = EditorState.create({
      doc: initialValue.current,
      extensions: [
        codeSurfaceTheme,
        codeSyntaxHighlighting,
        lineNumbers(),
        language.current.of([]),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        bracketMatching(),
        history(),
        indentOnInput(),
        keymap.of([
          ...(readOnly ? sourceReadingKeymap : [indentWithTab]),
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.editable.of(!readOnly),
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({
          "aria-label": `${languageKeyForPath(initialPath.current) || "Plain text"} ${readOnly ? "source" : "editor"}`,
          spellcheck: "false",
          ...(readOnly ? { tabindex: "0", "aria-readonly": "true" } : {}),
        }),
        EditorView.editorAttributes.of({
          "data-editor": "codemirror",
        }),
        updateListener,
        readOnly ? drawSelection() : placeholder("Start writing…"),
      ],
    });
    const currentView = new EditorView({ state, parent: target });
    renderedValue.current = initialValue.current;
    const handleScroll = () => onScrollRef.current?.();
    currentView.scrollDOM.addEventListener("scroll", handleScroll, { passive: true });
    view.current = currentView;
    currentView.dispatch({
      selection: {
        anchor: clamp(initialCursorRef.current, currentView.state.doc.length),
      },
    });
    currentView.scrollDOM.scrollTop = Math.max(0, initialScrollRef.current);
    return () => {
      currentView.scrollDOM.removeEventListener("scroll", handleScroll);
      currentView.destroy();
      if (view.current === currentView) view.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const currentView = view.current;
    if (!currentView) return;
    if (renderedValue.current === value) return;
    syncing.current = true;
    currentView.dispatch({
      changes: { from: 0, to: currentView.state.doc.length, insert: value },
      selection: {
        anchor: clamp(currentView.state.selection.main.anchor, value.length),
        head: clamp(currentView.state.selection.main.head, value.length),
      },
      annotations: Transaction.addToHistory.of(false),
    });
    syncing.current = false;
    renderedValue.current = value;
  }, [value]);

  useEffect(() => {
    const currentView = view.current;
    if (!currentView) return;
    const request = ++languageRequest.current;
    setSectionsReady(false);
    setCollapsing(false);
    setMarkdownLimited(false);
    currentView.contentDOM.setAttribute("aria-label", surfaceLabel);
    currentView.dispatch({ effects: language.current.reconfigure([]) });
    const loaded = loadLanguage(strictJSON ? "json-document" : key);
    void loaded?.then((extension) => {
      if (!extension || request !== languageRequest.current || view.current !== currentView) return;
      const markdown = key === "markdown";
      if (markdown && !markdownBlocksFit(currentView.state.doc)) {
        setMarkdownLimited(true);
        return;
      }
      currentView.dispatch({
        effects: language.current.reconfigure([
          extension,
          sourceFolding ? [foldGutter(), keymap.of(foldKeymap)] : [],
          jsonSections ? drawSelection() : [],
          markdown
            ? EditorState.transactionExtender.of((tx) => {
                if (!tx.docChanged) return null;
                let fits = true;
                tx.changes.iterChangedRanges((_from, _to, newFrom, newTo) => {
                  if (fits) fits = markdownBlocksFit(tx.newDoc, newFrom, newTo);
                });
                return fits
                  ? null
                  : { effects: [language.current.reconfigure([]), suspendMarkdownSyntax.of(null)] };
              })
            : [],
        ]),
      });
      if (jsonSections) setSectionsReady(true);
    });
    return () => cancelAnimationFrame(collapseFrame.current);
  }, [jsonSections, key, readOnly, sourceFolding, strictJSON, surfaceLabel]);

  useLayoutEffect(() => {
    resizeSourceText(host.current, view.current, textSize);
  }, [textSize]);

  useImperativeHandle(
    ref,
    () => ({
      get scrollTop() {
        return view.current?.scrollDOM.scrollTop ?? 0;
      },
      set scrollTop(value) {
        if (view.current) view.current.scrollDOM.scrollTop = Math.max(0, value);
      },
      restoreScrollTop(value) {
        view.current?.requestMeasure({
          read: () => Math.max(0, value),
          write: (top, currentView) => {
            currentView.scrollDOM.scrollTop = top;
          },
        });
      },
      get scrollTopForRestore() {
        const currentView = view.current;
        if (!currentView) return 0;
        const top = currentView.scrollDOM.scrollTop;
        if (!foldedRanges(currentView.state).size) return top;
        // The next editor mount starts expanded. Store the reading position
        // in source lines instead of pixels measured with sections hidden.
        const padding = currentView.documentPadding.top;
        if (top <= padding) return top;
        const block = currentView.lineBlockAtHeight(top - padding);
        const line = currentView.state.doc.lineAt(block.from).number;
        return top - block.top + (line - 1) * currentView.defaultLineHeight;
      },
      get selectionStart() {
        return view.current?.state.selection.main.from ?? 0;
      },
      get selectionEnd() {
        return view.current?.state.selection.main.to ?? 0;
      },
      get clientHeight() {
        return view.current?.scrollDOM.clientHeight ?? 0;
      },
      get scrollHeight() {
        return view.current?.scrollDOM.scrollHeight ?? 0;
      },
      get lineHeight() {
        return view.current?.defaultLineHeight;
      },
      focus() {
        view.current?.focus();
      },
      goToLine(line) {
        if (view.current) goToSourceLine(view.current, line);
      },
      scrollSource(action) {
        if (view.current) scrollSourceView(view.current, action);
      },
      setSelectionRange(start, end) {
        const currentView = view.current;
        if (!currentView) return;
        const max = currentView.state.doc.length;
        currentView.dispatch({
          selection: { anchor: clamp(start, max), head: clamp(end, max) },
          scrollIntoView: false,
        });
      },
      revealSelection() {
        const currentView = view.current;
        if (!currentView) return;
        const { from, to } = currentView.state.selection.main;
        revealSourceRange(currentView, from, to);
      },
      undo() {
        const currentView = view.current;
        return currentView ? undo(currentView) : false;
      },
      redo() {
        const currentView = view.current;
        return currentView ? redo(currentView) : false;
      },
    }),
    [],
  );

  function collapseSections() {
    const currentView = view.current;
    if (!currentView || !sectionsReady) return;
    const { doc } = currentView.state;
    function step() {
      if (!currentView || view.current !== currentView || currentView.state.doc !== doc) {
        setCollapsing(false);
        return;
      }
      // The parser normally stops near the viewport. On explicit request,
      // finish in short slices so large files can still respond to input.
      const tree = ensureSyntaxTree(currentView.state, doc.length, 8);
      if (!tree) {
        collapseFrame.current = requestAnimationFrame(step);
        return;
      }
      collapseSourceSections(currentView, jsonSectionRanges(currentView.state, tree));
      setCollapsing(false);
    }
    setCollapsing(true);
    collapseFrame.current = requestAnimationFrame(step);
  }

  return (
    <>
      {jsonSections && (
        <div className="source-rail">
          <span className="source-rail-label">{strictJSON ? "JSON source" : "JSONC source"}</span>
          <FoldControls
            disabled={!sectionsReady}
            collapsing={collapsing}
            onCollapse={collapseSections}
            onExpand={() => {
              cancelAnimationFrame(collapseFrame.current);
              setCollapsing(false);
              if (view.current) unfoldAll(view.current);
            }}
          />
          <output className="source-rail-space source-rail-label">
            {collapsing ? "Finding sections…" : ""}
          </output>
          <LineJump onJump={(line) => view.current && goToSourceLine(view.current, line)} />
        </div>
      )}
      {markdownLimited && <p className="large-text-notice">{markdownSyntaxNotice}</p>}
      <div
        ref={host}
        id={readOnly ? "viewer" : "editor"}
        className={readOnly ? "large-text-buffer" : "code-editor-host w-full h-full"}
        data-language={key || "plain-text"}
        aria-label={surfaceLabel}
      />
    </>
  );
});
