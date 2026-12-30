import { Text } from "@codemirror/state";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { PRODUCT_NAME } from "../brand";
import { shouldCoalesceLargeEdit } from "../history/edit";
import { previewSelection } from "../preview/clipboard";
import {
  findPreview,
  markdownPosition,
  previewHeading,
  previewLocation,
  previewOffsets,
  retainPreviewClick,
  selectedPreviewText,
  selectPreview,
} from "../preview/navigation";
import { isRelativeMarkdownAsset, renderCode, renderMarkdown } from "../preview/render";
import { pairedScrollTop } from "../preview/scroll";
import { exceedsHighlightLimit, FIND_SELECTION_LIMIT, findText } from "../preview/text-blocks";
import { client } from "../workspace/client";
import {
  editorStats,
  fileExtension,
  fileType,
  formatBytes,
  imageMime,
  isReadOnly,
  outlineFromMarkdown,
  sourceLineBreak,
  typeLabel,
} from "../workspace/documents";
import { DraftSync, ReadPositionSync } from "../workspace/draft-sync";
import { indentJSON, JSON_FORMAT_LIMIT } from "../workspace/json-format";
import { indentMarkdown, markdownFormat } from "../workspace/markdown-edit";
import { smartQuote } from "../workspace/smart-quotes";
import {
  sourceScrollTarget,
  type SourceLocation,
  type SourceScroll,
} from "../workspace/source-editor";
import { isTaskDocument } from "../workspace/tasks";
import type {
  NoteInfo,
  OutlineItem,
  SaveConflictInfo,
  SessionState,
  ViewMode,
} from "../workspace/types";
import { useCopyFeedback, useCopyText } from "./ClipboardFeedback";
import {
  CodeEditor,
  hasCodeLanguage,
  revertSnapshot,
  type EditorHandle,
  type EditorSnapshot,
} from "./CodeEditor";
import { ExternalChangeBanner } from "./ExternalChangeBanner";
import { FindBar } from "./FindBar";
import { Link } from "./icons";
import { SaveConflictDialog } from "./SaveConflictDialog";
import { DocumentTools, SourceReadingControls } from "./SourceNavigation";
import { TaskDocument } from "./TaskDocument";

const DRAFT_DELAY = 350;
const PREVIEW_DELAY = 120;
const HISTORY_LIMIT = 80;
const HISTORY_CHAR_LIMIT = 1_000_000;
const LOCAL_IMAGE_LIMIT = 24;
const LOCAL_IMAGE_CACHE_CHAR_LIMIT = 12 * 1024 * 1024;

function revealWrappedTextareaPosition(
  input: HTMLTextAreaElement,
  position: number,
  highlight?: HTMLElement | null,
  center = true,
) {
  const style = getComputedStyle(input);
  // Match the WebView's scaled font metrics before wrapping. Scaling the
  // unzoomed result afterwards accumulates rounding errors on long lines.
  const zoom = Number(input.closest<HTMLElement>("#app")?.style.zoom) || 1;
  const mirror = document.createElement("div");
  Object.assign(mirror.style, {
    position: "fixed",
    zoom,
    inset: "0 auto auto -10000px",
    visibility: "hidden",
    pointerEvents: "none",
    boxSizing: "border-box",
    width: `${input.clientWidth}px`,
    height: "auto",
    padding: style.padding,
    border: "0",
    whiteSpace: input.wrap === "off" ? "pre" : "pre-wrap",
    overflowWrap: style.overflowWrap,
    wordBreak: style.wordBreak,
    tabSize: style.tabSize,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontStyle: style.fontStyle,
    fontVariant: style.fontVariant,
    fontWeight: style.fontWeight,
    letterSpacing: style.letterSpacing,
    lineHeight: style.lineHeight,
  });
  mirror.textContent = input.value.slice(0, position);
  const marker = document.createElement("span");
  // Bound the number of overlay fragments for a very long pasted query.
  // The textarea's own selection still contains the entire match.
  const end = highlight ? Math.min(input.selectionEnd, position + 4096) : position + 1;
  marker.textContent = input.value.slice(position, end) || "\u200b";
  mirror.append(marker);
  // Include the rest of the word so a hit at a wrap boundary follows the
  // textarea's line break. No mirror text stays mounted after measurement.
  if (highlight) mirror.append(input.value.slice(end, end + 256));
  document.body.append(mirror);
  // A resize can rewrap hundreds of lines above the hit. Leave a visible
  // selection in place, but bring it back if the reflow pushed it offscreen.
  if (
    center ||
    marker.offsetTop + marker.offsetHeight <= input.scrollTop ||
    marker.offsetTop >= input.scrollTop + input.clientHeight
  ) {
    input.scrollTop = Math.max(0, marker.offsetTop - input.clientHeight / 3);
    if (input.wrap === "off")
      input.scrollLeft = Math.max(0, marker.offsetLeft - input.clientWidth / 3);
  }
  if (highlight) {
    // WebKit stops painting the native selection when Find takes focus.
    // Keep just the rectangles, including each fragment of a wrapped hit.
    const origin = mirror.getBoundingClientRect();
    highlight.replaceChildren(
      ...Array.from(marker.getClientRects(), (rect) => {
        const piece = document.createElement("span");
        Object.assign(piece.style, {
          left: `${(rect.left - origin.left) / zoom}px`,
          top: `${(rect.top - origin.top) / zoom}px`,
          width: `${rect.width / zoom}px`,
          height: `${rect.height / zoom}px`,
        });
        return piece;
      }),
    );
    alignTextareaHighlight(input, highlight);
  }
  mirror.remove();
}

function alignTextareaHighlight(input: HTMLTextAreaElement, highlight: HTMLElement) {
  highlight.style.transform = `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`;
}

interface EditState {
  content: string;
  start: number;
  end: number;
  backward?: boolean;
  top?: number;
  at: number;
}

type EditorSource = string | Text;

interface TabHistory {
  path?: string;
  value: string;
  lineBreak: string;
  dirty: boolean;
  baseline: string;
  baselineDirty: boolean;
  code?: EditorSnapshot;
  entries: EditState[];
  index: number;
  cost: number;
}

export interface DocumentPosition {
  mode: ViewMode;
  length: number;
  location?: SourceLocation;
  sourceTop?: number;
  indented?: boolean;
  edits?: TabHistory;
}

// Positions are cheap and live until the tab closes. Inactive Undo stacks
// share a separate character budget, newest first, across at most eight tabs.
function rememberTab(
  positions: Map<string, DocumentPosition>,
  id: string,
  position: DocumentPosition,
) {
  positions.delete(id);
  positions.set(id, position);
  let available = HISTORY_CHAR_LIMIT;
  let slots = 8;
  for (const saved of Array.from(positions.values()).reverse()) {
    if (!saved.edits) continue;
    if (!slots || saved.edits.cost > available) delete saved.edits;
    else {
      slots--;
      available -= saved.edits.cost;
    }
  }
}

function textareaLocation(input: HTMLTextAreaElement) {
  const { selectionStart, selectionEnd, selectionDirection } = input;
  return selectionDirection === "backward"
    ? { anchor: selectionEnd, head: selectionStart }
    : { anchor: selectionStart, head: selectionEnd };
}

function selectedMarkdown(input: HTMLTextAreaElement, lineBreak: string) {
  return input.value.slice(input.selectionStart, input.selectionEnd).replace(/\n/g, lineBreak);
}

// Task forms commit on blur. A keyboard command can save or unmount the
// document without ever moving focus, unlike clicking a toolbar button.
function finishTaskEdit() {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.closest(".task-edit, .task-compose-card")) field.blur();
}

function sameSource(left: EditorSource, right: EditorSource) {
  if (left === right) return true;
  return typeof left !== "string" && typeof right !== "string" && left.eq(right);
}

export interface DocumentWorkspaceHandle {
  flush(): Promise<void>;
  rememberReadingPosition(next?: ViewMode): void;
  save(): Promise<boolean>;
  saveAs(): Promise<boolean>;
  revert(): Promise<void>;
  undo(): void;
  redo(): void;
  format(action: string): void;
  findNext(query: string): { index: number; count: number };
  goToLine(line: number): void;
  getContent(): string;
}

interface Props {
  note?: NoteInfo;
  initialContent: string;
  initialLocation?: SourceLocation;
  positions?: Map<string, DocumentPosition>;
  viewMode: ViewMode;
  textSize: number;
  smartQuotes: boolean;
  themeKey: string;
  findRequest: number;
  onCloseFind(): void;
  onSession(session: SessionState): void;
  onDocument(session: SessionState, status: string): void | Promise<void>;
  onDirty(dirty: boolean): void;
  onStatus(status: string): void;
  onStats(stats: string): void;
  onOutline(outline: OutlineItem[]): void;
  onHistoryAvailability(undo: boolean, redo: boolean): void;
  onTextZoom(direction: number): void;
  onEditTaskSource(offset: number): void;
}

function Viewer({
  note,
  content,
  textSize,
}: {
  note?: NoteInfo;
  content: string;
  textSize: number;
}) {
  const type = fileType(note?.path, note?.kind);
  const [image, setImage] = useState("");
  const [imageError, setImageError] = useState("");
  const rendered = useRef<HTMLDivElement>(null);
  const localAssetPath = useRef("");
  const localAssetCache = useRef(new Map<string, string>());
  const localAssetRequests = useRef(new Map<string, Promise<string>>());
  const localAssetRejectedSize = useRef(new Map<string, number>());
  const html = useMemo(() => {
    if (type === "md") return renderMarkdown(content);
    if (type === "code") return renderCode(content, note?.path || note?.title || "");
    return "";
  }, [content, note?.path, note?.title, type]);
  // React compares this prop by identity. Replacing it on a shortcut-hint render
  // rewrites innerHTML and destroys the selection as soon as Ctrl/Cmd is pressed.
  const renderedHTML = useMemo(() => ({ __html: html }), [html]);

  useEffect(() => {
    let active = true;
    if (type === "image" && note?.path) {
      client
        .readBase64(note.path)
        .then((data) => active && setImage(data))
        .catch((error) => active && setImageError(String(error)));
    }
    return () => {
      active = false;
    };
  }, [note?.path, type]);

  useLayoutEffect(() => {
    const target = rendered.current;
    if (!target || type !== "md" || !note?.path) return;
    let active = true;
    if (localAssetPath.current !== note.path) {
      localAssetPath.current = note.path;
      localAssetCache.current.clear();
      localAssetRejectedSize.current.clear();
    }
    const groups = new Map<string, HTMLImageElement[]>();
    for (const imageNode of target.querySelectorAll<HTMLImageElement>("img[src]")) {
      const source = imageNode.getAttribute("src") ?? "";
      if (!isRelativeMarkdownAsset(source)) continue;
      imageNode.dataset.markpadLocalImage = "loading";
      imageNode.removeAttribute("src");
      const nodes = groups.get(source);
      if (nodes) nodes.push(imageNode);
      else groups.set(source, [imageNode]);
    }
    const entries = [...groups.entries()];
    const allowedEntries = entries.slice(0, LOCAL_IMAGE_LIMIT);
    const allowedSources = new Set(allowedEntries.map(([source]) => source));
    const allowedRequestKeys = new Set(allowedEntries.map(([source]) => `${note.path}\0${source}`));
    for (const source of localAssetCache.current.keys()) {
      if (!allowedSources.has(source)) localAssetCache.current.delete(source);
    }
    for (const requestKey of localAssetRejectedSize.current.keys()) {
      if (!allowedRequestKeys.has(requestKey)) localAssetRejectedSize.current.delete(requestKey);
    }
    for (const [, nodes] of entries.slice(LOCAL_IMAGE_LIMIT)) {
      for (const node of nodes) {
        node.dataset.markpadLocalImage = "error";
        node.title = `${PRODUCT_NAME} previews up to ${LOCAL_IMAGE_LIMIT} local images per note`;
      }
    }
    void (async () => {
      let budgetExhausted = false;
      let cachedSize = [...localAssetCache.current.values()].reduce(
        (total, dataURL) => total + dataURL.length,
        0,
      );
      for (const [source, nodes] of allowedEntries) {
        if (!active) return;
        const requestKey = `${note.path}\0${source}`;
        let dataURL = localAssetCache.current.get(source);
        if (!dataURL) {
          const rejectedSize = localAssetRejectedSize.current.get(requestKey);
          if (
            budgetExhausted ||
            (rejectedSize !== undefined && cachedSize + rejectedSize > LOCAL_IMAGE_CACHE_CHAR_LIMIT)
          ) {
            for (const node of nodes) node.dataset.markpadLocalImage = "error";
            continue;
          }
          if (cachedSize >= LOCAL_IMAGE_CACHE_CHAR_LIMIT) {
            budgetExhausted = true;
            for (const node of nodes) node.dataset.markpadLocalImage = "error";
            continue;
          }
          let request = localAssetRequests.current.get(requestKey);
          if (!request) {
            request = client.readMarkdownAsset(note.path, source);
            localAssetRequests.current.set(requestKey, request);
          }
          try {
            dataURL = await request;
          } catch {
            if (active) for (const node of nodes) node.dataset.markpadLocalImage = "error";
            continue;
          } finally {
            if (localAssetRequests.current.get(requestKey) === request) {
              localAssetRequests.current.delete(requestKey);
            }
          }
          if (!active) return;
          if (cachedSize + dataURL.length > LOCAL_IMAGE_CACHE_CHAR_LIMIT) {
            budgetExhausted = true;
            localAssetRejectedSize.current.set(requestKey, dataURL.length);
            for (const node of nodes) node.dataset.markpadLocalImage = "error";
            continue;
          }
          localAssetCache.current.set(source, dataURL);
          localAssetRejectedSize.current.delete(requestKey);
          cachedSize += dataURL.length;
        }
        for (const node of nodes) {
          if (!node.isConnected) continue;
          node.src = dataURL;
          node.dataset.markpadLocalImage = "ready";
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [html, note?.path, type]);

  useEffect(() => {
    const target = rendered.current;
    if (!target) return;
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor?.href) {
        // WebKit clears the previous selection after the click bubbles.
        if (event.detail === 1) requestAnimationFrame(() => retainPreviewClick(target, event));
        return;
      }
      event.preventDefault();
      void client.openURL(anchor.href);
    };
    target.addEventListener("click", click);
    return () => target.removeEventListener("click", click);
  }, [type]);

  useEffect(() => {
    const target = rendered.current;
    if (!target || type !== "md") return;
    const diagrams = [...target.querySelectorAll<HTMLElement>("[data-mermaid-diagram]")].filter(
      (node) =>
        !node.classList.contains("mermaid-error") &&
        !node.querySelector("svg") &&
        node.getAttribute("aria-busy") !== "true",
    );
    if (!diagrams.length) return;
    for (const node of diagrams) node.setAttribute("aria-busy", "true");
    // The renderer is intentionally lazy. If React replaces preview HTML while
    // the chunk is loading, the next render pass picks up the fresh nodes while
    // the disconnected set below is ignored.
    void import("../preview/mermaid")
      .then(({ renderMermaidDiagrams }) => {
        return renderMermaidDiagrams(
          diagrams.filter((node) => node.isConnected),
          () => true,
        );
      })
      .catch(() => {
        for (const node of diagrams) {
          if (!node.isConnected) continue;
          node.removeAttribute("aria-busy");
          node.classList.add("mermaid-error");
          node.setAttribute("aria-label", "Mermaid diagram renderer failed to load");
        }
      });
  });

  if (type === "md" || type === "code") {
    return (
      <div
        ref={rendered}
        id="viewer"
        role="document"
        className={`markdown-body viewer-document viewer-${type} bg-editor rounded-lg p-6 min-h-full select-text`}
        style={{ "--markpad-text-size": `${textSize}px` } as React.CSSProperties}
        dangerouslySetInnerHTML={renderedHTML}
      />
    );
  }
  if (type === "image") {
    return (
      <div
        id="viewer"
        className="bg-editor rounded-lg p-6 min-h-full flex flex-col items-center justify-center gap-4"
      >
        {image ? (
          <img
            src={`data:${imageMime(note?.path ?? "")};base64,${image}`}
            className="max-w-full max-h-full object-contain"
            alt={note?.title ?? "Image"}
          />
        ) : imageError ? (
          <p role="alert" className="text-muted text-sm">
            Could not display image: {imageError}
          </p>
        ) : (
          <p className="text-muted text-sm">Loading image…</p>
        )}
        <button
          className="confirm-btn primary"
          onClick={() => note?.path && void client.openExternal(note.path)}
        >
          Open externally
        </button>
      </div>
    );
  }
  return (
    <div
      id="viewer"
      className="bg-editor rounded-lg p-8 min-h-full flex items-center justify-center"
    >
      <div className="max-w-md text-center">
        <div className="file-badge mx-auto mb-4">{type.toUpperCase()}</div>
        <h2 className="text-lg font-bold mb-2">{note?.title || typeLabel(type)}</h2>
        <p className="text-sm text-muted mb-1">
          {type === "pdf"
            ? "PDF files open in your system viewer."
            : `This document is read-only in ${PRODUCT_NAME}.`}
        </p>
        {note?.size ? <p className="text-xs text-muted mb-5">{formatBytes(note.size)}</p> : null}
        <button
          className="confirm-btn primary"
          onClick={() => note?.path && void client.openExternal(note.path)}
        >
          Open externally
        </button>
      </div>
    </div>
  );
}

export const DocumentWorkspace = forwardRef<DocumentWorkspaceHandle, Props>(
  function DocumentWorkspace(
    {
      note,
      initialContent,
      initialLocation,
      positions,
      viewMode,
      textSize,
      smartQuotes,
      themeKey,
      findRequest,
      onCloseFind,
      onSession,
      onDocument,
      onDirty,
      onStatus,
      onStats,
      onOutline,
      onHistoryAvailability,
      onTextZoom,
      onEditTaskSource,
    },
    ref,
  ) {
    // Share the immutable line tree between large-file editing and reading.
    // Serialize only for a draft write, save, or explicit read.
    const [source, setSource] = useState<EditorSource>(() =>
      note?.largeEditor ? Text.of(initialContent.split("\n")) : initialContent,
    );
    const content = typeof source === "string" ? source : "";
    const [returning] = useState(() => {
      const saved = note && positions?.get(note.id);
      if (saved?.mode !== viewMode || saved.length !== initialContent.length) return;
      // The desktop may have reloaded a file even if its length stayed the same.
      if (saved.edits && (saved.edits.value !== initialContent || saved.edits.path !== note?.path))
        return;
      return saved;
    });
    const restored = returning?.edits?.dirty === note?.dirty ? returning?.edits : undefined;
    // After replacing all text with a single line the draft no longer tells
    // us which separator to use for Enter, paste, or a restored Undo stack.
    const [lineBreak] = useState(() => restored?.lineBreak ?? sourceLineBreak(content));
    const [previewContent, setPreviewContent] = useState(content);
    const [indentedJSON, setIndentedJSON] = useState<
      { source: EditorSource; text: string } | undefined
    >(() => {
      if (!returning?.indented) return;
      try {
        return { source, text: indentJSON(initialContent) };
      } catch {
        // A reloaded file may no longer be valid JSON. Show its actual text.
        return undefined;
      }
    });
    const findOpen = findRequest > 0;
    const [findQuery, setFindQuery] = useState("");
    const [findInfo, setFindInfo] = useState("");
    const [matchCase, setMatchCase] = useState(false);
    const textareaHighlight = useRef<HTMLDivElement>(null);
    const findInPreview = useRef(false);
    const previewHit = useRef<SourceLocation>(undefined);
    const copyText = useCopyText(onStatus);
    const reportCopy = useCopyFeedback();
    const [split, setSplit] = useState(50);
    const [syncScroll, setSyncScroll] = useState(true);
    const splitSide = useRef<"editor" | "viewer">("editor");
    const expectedScroll = useRef<Partial<Record<"editor" | "viewer", number>>>({});
    const [saveConflict, setSaveConflict] = useState<SaveConflictInfo>();
    const [saveConflictBusy, setSaveConflictBusy] = useState<"" | "copy" | "reload" | "overwrite">(
      "",
    );
    const [saveConflictError, setSaveConflictError] = useState("");
    const [externalChange, setExternalChange] = useState<SaveConflictInfo>();
    const [externalChangeHidden, setExternalChangeHidden] = useState(false);
    const [externalChangeBusy, setExternalChangeBusy] = useState(false);
    const [externalChangeError, setExternalChangeError] = useState("");
    const externalChangeKey = useRef("");
    const editor = useRef<EditorHandle | null>(null);
    const editorSnapshot = useRef<EditorSnapshot>(restored?.code);
    const sourceReader = useRef<EditorHandle | null>(null);
    const nextLocation = useRef(initialLocation ?? returning?.location);
    const sourceTop = useRef(returning?.sourceTop ?? 0);
    const viewer = useRef<HTMLDivElement>(null);
    const previewRestore = useRef<{ top: number; cancel(): void }>(undefined);
    const area = useRef<HTMLDivElement>(null);
    const committed = useRef<EditorSource>(restored?.baseline ?? source);
    const committedDirty = useRef(restored?.baselineDirty ?? note?.dirty ?? false);
    const initialDirty = useRef(note?.dirty ?? false);
    const readingPosition = useRef({
      editor: note?.scrollTop ?? 0,
      viewer: note?.viewTop ?? 0,
      cursor: note?.cursor ?? 0,
    });
    const sourceRef = useRef(source);
    const dirtyRef = useRef(note?.dirty ?? false);
    const [draftSync] = useState(
      () =>
        new DraftSync(
          { content: source, dirty: note?.dirty ?? false },
          async (draft) => {
            if (note?.id) await client.updateDraft(note.id, draft.content.toString(), draft.dirty);
          },
          sameSource,
        ),
    );
    const mounted = useRef(true);
    const [positionSync] = useState(
      () =>
        new ReadPositionSync(
          { editor: note?.scrollTop ?? 0, viewer: note?.viewTop ?? 0, cursor: note?.cursor ?? 0 },
          async (position) => {
            if (note?.id)
              await client.updateReadPosition(
                note.id,
                position.editor,
                position.viewer,
                position.cursor,
              );
          },
        ),
    );
    const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const history = useRef<EditState[]>(
      restored?.entries ?? [
        {
          content,
          start: note?.cursor ?? 0,
          end: note?.cursor ?? 0,
          at: 0,
        },
      ],
    );
    const historyIndex = useRef(restored?.index ?? 0);
    const resizing = useRef(false);
    const type = fileType(note?.path, note?.kind);
    const textViewer = type === "code" || type === "text";
    const renderedPreview = () => viewer.current?.querySelector<HTMLElement>(".viewer-document");
    const useCodeEditor = !!note && (textViewer || note.largeEditor === true);
    const textareaValue = useMemo(
      () => (useCodeEditor || lineBreak === "\n" ? content : content.replace(/\r\n?/g, "\n")),
      [content, lineBreak, useCodeEditor],
    );
    const showEditor = viewMode === "markdown" || viewMode === "split";
    const largeMode = note?.largeEditor ? (viewMode === "viewer" ? "viewer" : "editor") : null;
    const extension = fileExtension(note?.path || note?.title);
    const jsonIndented = extension === "json" && indentedJSON?.source === source;
    const readerValue = jsonIndented ? indentedJSON.text : source;
    const noteId = note?.id;
    const getInitialPosition = useCallback(
      () => ({
        cursor: readingPosition.current.cursor,
        top: readingPosition.current.editor,
        location: nextLocation.current,
      }),
      [],
    );
    const getReaderPosition = useCallback(
      () => ({
        cursor: textViewer ? readingPosition.current.cursor : 0,
        top: textViewer ? readingPosition.current.viewer : sourceTop.current,
        location: nextLocation.current,
      }),
      [textViewer],
    );
    const smartQuotesEnabled =
      smartQuotes &&
      ((type === "md" && extension !== "mdx") ||
        (type === "text" && (!note?.path || extension === "txt")));
    const readOnly = isReadOnly(type);
    useLayoutEffect(() => {
      // The first keystroke belongs to the newly opened document. Otherwise
      // WebKit's Select All copies the toolbar, gutters and only mounted lines.
      const input = editor.current ?? sourceReader.current;
      if (input instanceof HTMLTextAreaElement) input.focus({ preventScroll: true });
      else if (input) input.focus();
      else viewer.current?.focus({ preventScroll: true });
    }, [viewMode]);
    const readDraft = useCallback(
      () => ({ content: sourceRef.current, dirty: dirtyRef.current }),
      [],
    );
    const readPosition = useCallback(() => {
      const previous = readingPosition.current;
      const position = {
        editor: editor.current?.scrollTopForRestore ?? editor.current?.scrollTop ?? previous.editor,
        viewer:
          (textViewer && !jsonIndented ? sourceReader.current?.scrollTopForRestore : undefined) ??
          previewRestore.current?.top ??
          viewer.current?.scrollTop ??
          previous.viewer,
        cursor:
          editor.current?.selectionStart ??
          (textViewer && !jsonIndented ? sourceReader.current?.selectionStart : undefined) ??
          previous.cursor,
      };
      readingPosition.current = position;
      return position;
    }, [jsonIndented, textViewer]);

    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        // A late edit during native navigation still needs its queued recovery
        // write. The callback suppresses session/UI updates after unmount.
        clearTimeout(readTimer.current);
      };
    }, []);

    // Poll only the active saved source. The Go check hashes within its
    // existing bounded source limit and never changes the draft or baseline.
    useEffect(() => {
      if (!note?.id || !note.path || readOnly || !window.go?.main?.App) return;
      let active = true;
      let checking = false;
      const check = async () => {
        if (!active || checking) return;
        checking = true;
        try {
          const conflict = await client.checkExternalChange(note.id);
          if (!active) return;
          if (!conflict) {
            if (externalChangeKey.current) {
              externalChangeKey.current = "";
              setExternalChange(undefined);
              setExternalChangeHidden(false);
              setExternalChangeError("");
            }
            return;
          }
          const key = `${conflict.kind}\0${conflict.path}\0${conflict.modified}`;
          if (externalChangeKey.current !== key) {
            externalChangeKey.current = key;
            setExternalChange(conflict);
            setExternalChangeHidden(false);
            setExternalChangeError("");
            onStatus("File changed outside Quillpane");
          }
        } catch {
          // A transient read or permission error must not interrupt editing;
          // Save still presents the authoritative conflict when needed.
        } finally {
          checking = false;
        }
      };
      void check();
      const timer = window.setInterval(() => void check(), 2000);
      return () => {
        active = false;
        window.clearInterval(timer);
      };
    }, [note?.id, note?.path, onStatus, readOnly]);

    const updateHistoryButtons = useCallback(() => {
      onHistoryAvailability(
        historyIndex.current > 0,
        historyIndex.current < history.current.length - 1,
      );
    }, [onHistoryAvailability]);

    useEffect(() => {
      onDirty(initialDirty.current);
      if (!useCodeEditor) updateHistoryButtons();
    }, [onDirty, updateHistoryButtons, useCodeEditor]);

    const previousMode = useRef(viewMode);
    useLayoutEffect(() => {
      const prior = previousMode.current;
      previousMode.current = viewMode;
      const input = editor.current;
      if (!showEditor || !(input instanceof HTMLTextAreaElement)) return;
      const location = nextLocation.current;
      if (location) {
        const { anchor, head } = location;
        input.focus({ preventScroll: true });
        input.setSelectionRange(
          Math.min(anchor, head),
          Math.max(anchor, head),
          head < anchor ? "backward" : "forward",
        );
        if (location === returning?.location) input.scrollTop = readingPosition.current.editor;
        else revealWrappedTextareaPosition(input, head);
      } else if (prior === viewMode || (prior !== "markdown" && prior !== "split")) {
        // Editor and Split share a mounted textarea. Leave its selection alone.
        const { cursor, editor: top } = readingPosition.current;
        input.setSelectionRange(cursor, cursor);
        input.scrollTop = top;
      }
    }, [returning, showEditor, useCodeEditor, viewMode]);

    useEffect(() => {
      const pane = viewer.current;
      if (!pane) return;
      const preview = renderedPreview();
      if (viewMode === "viewer" && preview && nextLocation.current) {
        // Tab snapshots already use the displayed text's coordinates.
        const fromTab = nextLocation.current === returning?.location;
        const position =
          fromTab || textViewer
            ? nextLocation.current
            : markdownPosition(
                preview,
                sourceRef.current.toString(),
                nextLocation.current,
                "preview",
              );
        if (position) {
          pane.focus({ preventScroll: true });
          selectPreview(preview, position);
          if (!fromTab) return;
        }
      }
      const top =
        viewMode === "split" && syncScroll && editor.current
          ? pairedScrollTop(editor.current, pane)
          : readingPosition.current.viewer;
      pane.scrollTop = top;
      const content = pane.firstElementChild;
      if (!content || pane.scrollTop >= top - 1 || typeof ResizeObserver === "undefined") return;

      // An image can expand this pane after the initial scroll was clamped.
      // Retain the saved offset until it fits or the reader takes over.
      const input = new AbortController();
      const observer = new ResizeObserver(() => {
        pane.scrollTop = top;
        if (pane.scrollTop >= top - 1) cancel();
      });
      function cancel() {
        observer.disconnect();
        input.abort();
        previewRestore.current = undefined;
      }
      previewRestore.current = { top, cancel };
      observer.observe(content);
      const options = { signal: input.signal, passive: true };
      pane.addEventListener("wheel", cancel, options);
      pane.addEventListener("pointerdown", cancel, options);
      pane.addEventListener("keydown", cancel, options);
      return cancel;
    }, [noteId, returning, syncScroll, textViewer, viewMode]);

    useEffect(() => {
      if (!findOpen) return;
      const pane = viewer.current;
      const clear = () => {
        previewHit.current = undefined;
        CSS.highlights?.delete("quillpane-find");
      };
      pane?.addEventListener("pointerdown", clear);
      return () => {
        pane?.removeEventListener("pointerdown", clear);
        clear();
      };
    }, [findOpen, viewMode]);

    useLayoutEffect(() => {
      const input = editor.current;
      const layer = textareaHighlight.current;
      if (!layer || !(input instanceof HTMLTextAreaElement)) return;
      const resize = new ResizeObserver(() => {
        if (layer.childElementCount)
          revealWrappedTextareaPosition(input, input.selectionStart, layer, false);
      });
      resize.observe(input);
      const align = () => alignTextareaHighlight(input, layer);
      input.addEventListener("scroll", align);
      return () => {
        input.removeEventListener("scroll", align);
        resize.disconnect();
      };
    }, [findOpen, textSize, viewMode]);

    const saveSourcePosition = useCallback(() => {
      const top = sourceReader.current?.scrollTopForRestore;
      if (!textViewer && top !== undefined) sourceTop.current = top;
    }, [textViewer]);

    useEffect(() => {
      if (type !== "md" || largeMode) onOutline([]);
    }, [largeMode, onOutline, type]);

    useEffect(() => {
      if (largeMode && note) {
        onStats(`${formatBytes(note.size)} on disk · UTF-8 · Large file ${largeMode}`);
        return;
      }
      if (readOnly) {
        onStats(`${typeLabel(type)} · ${note?.size ? formatBytes(note.size) : "read-only"}`);
        return;
      }
      function summarize() {
        const stats = editorStats(content, note);
        onStats(
          `${stats.label} · ${stats.lines} ln · ${stats.words} w · ${stats.characters} ch · ~${stats.readMinutes} min · UTF-8`,
        );
        if (type === "md") onOutline(outlineFromMarkdown(content));
      }
      // A deferred render can still scan the entire file between two keys.
      // Keep the first count immediate, then coalesce scans during typing.
      if (content.length < 64_000 || content === initialContent) return summarize();
      const timer = setTimeout(summarize, PREVIEW_DELAY);
      return () => clearTimeout(timer);
    }, [content, initialContent, largeMode, note, onOutline, onStats, readOnly, type]);

    useEffect(() => {
      if (type !== "md" || note?.largeEditor) return;
      clearTimeout(previewTimer.current);
      previewTimer.current = setTimeout(() => setPreviewContent(content), PREVIEW_DELAY);
      return () => clearTimeout(previewTimer.current);
    }, [content, note?.largeEditor, type]);

    useEffect(() => {
      const copy = (event: ClipboardEvent | KeyboardEvent) => {
        if (
          event.target instanceof Element &&
          event.target.closest('input, textarea, select, [contenteditable="true"]')
        )
          return;
        const root = viewer.current;
        if (!root) return;
        const text = previewSelection(root, window.getSelection(), lineBreak);
        if (!text) return;
        // Cancel native Cut too: a rendered preview must never mutate a document.
        event.preventDefault();
        event.stopImmediatePropagation();
        void copyText(
          text,
          "Copied preview selection",
          "clipboardData" in event ? event.clipboardData : null,
        );
      };
      // Some OS webviews never dispatch copy/cut for a non-editable selection.
      // This is scoped to DOM selections in this pane; editor shortcuts stay native.
      const keydown = (event: KeyboardEvent) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
        const key = event.key.toLowerCase();
        if (key === "c" || key === "x") copy(event);
      };
      document.addEventListener("keydown", keydown, true);
      document.addEventListener("copy", copy, true);
      document.addEventListener("cut", copy, true);
      return () => {
        document.removeEventListener("keydown", keydown, true);
        document.removeEventListener("copy", copy, true);
        document.removeEventListener("cut", copy, true);
      };
    }, [copyText, lineBreak]);

    const savePosition = useCallback(() => {
      if (!note?.id) return;
      clearTimeout(readTimer.current);
      readTimer.current = setTimeout(() => {
        void positionSync.flush(readPosition).catch((error) => {
          if (mounted.current) onStatus(`Could not save reading position: ${String(error)}`);
        });
      }, 180);
    }, [note?.id, onStatus, positionSync, readPosition]);

    const scrollPane = useCallback(
      (side: "editor" | "viewer") => {
        if (side === "viewer" && viewer.current) {
          if (previewRestore.current) return;
          readingPosition.current.viewer = viewer.current.scrollTop;
        }
        savePosition();
        const source = side === "editor" ? editor.current : viewer.current;
        const target = side === "editor" ? viewer.current : editor.current;
        if (!source || !target || viewMode !== "split") return;
        const expected = expectedScroll.current[side];
        delete expectedScroll.current[side];
        if (expected !== undefined && Math.abs(source.scrollTop - expected) < 2) return;
        splitSide.current = side;
        if (!syncScroll) return;
        const next = pairedScrollTop(source, target);
        if (Math.abs(target.scrollTop - next) < 1) return;
        if (side === "editor") previewRestore.current?.cancel();
        expectedScroll.current[side === "editor" ? "viewer" : "editor"] = next;
        target.scrollTop = next;
      },
      [savePosition, syncScroll, viewMode],
    );

    const flush = useCallback(async () => {
      finishTaskEdit();
      clearTimeout(draftTimer.current);
      clearTimeout(readTimer.current);
      saveSourcePosition();
      try {
        if (noteId && !readOnly) {
          await draftSync.flush(readDraft);
        }
        if (noteId) {
          await positionSync.flush(readPosition);
        }
        if (noteId && !readOnly) await draftSync.flush(readDraft);
        if (noteId && positions && mounted.current) {
          const input = editor.current ?? sourceReader.current;
          const preview = !input && renderedPreview();
          const value = sourceRef.current;
          const baseline = committed.current;
          let edits: TabHistory | undefined;
          if (
            typeof value === "string" &&
            typeof baseline === "string" &&
            value.length + baseline.length <= HISTORY_CHAR_LIMIT
          ) {
            const code = editor.current?.historySnapshot?.() ?? editorSnapshot.current;
            const entries = history.current;
            if (code?.changedChars || entries.length > 1) {
              const cost =
                value.length +
                baseline.length +
                (code?.changedChars ?? 0) +
                entries.reduce((sum, entry) => sum + entry.content.length, 0);
              edits = {
                path: note?.path,
                value,
                lineBreak,
                dirty: dirtyRef.current,
                baseline,
                baselineDirty: committedDirty.current,
                code,
                entries,
                index: historyIndex.current,
                cost,
              };
            }
          }
          rememberTab(positions, noteId, {
            edits,
            mode: viewMode,
            length: sourceRef.current.length,
            location: preview
              ? (previewHit.current ?? previewOffsets(preview, window.getSelection()))
              : input instanceof HTMLTextAreaElement
                ? textareaLocation(input)
                : input?.location?.(),
            sourceTop: sourceTop.current,
            indented: !!sourceReader.current && jsonIndented,
          });
        }
      } catch (error) {
        if (mounted.current) onStatus(`Could not preserve document state: ${String(error)}`);
        throw error;
      }
    }, [
      draftSync,
      jsonIndented,
      lineBreak,
      note?.path,
      noteId,
      onStatus,
      positions,
      positionSync,
      readDraft,
      readOnly,
      readPosition,
      saveSourcePosition,
      viewMode,
    ]);

    const record = useCallback(
      (value: string, start: number, end: number, isolate = false) => {
        if (history.current[historyIndex.current]?.content === value) return;
        history.current = history.current.slice(0, historyIndex.current + 1);
        const now = Date.now();
        const previous = history.current.at(-1);
        const coalesceLargeEdit =
          !isolate &&
          previous !== undefined &&
          shouldCoalesceLargeEdit(value.length, history.current.length, previous.at, now);
        const next = { content: value, start, end, at: isolate ? 0 : now };
        if (coalesceLargeEdit) history.current[history.current.length - 1] = next;
        else history.current.push(next);
        historyIndex.current = history.current.length - 1;
        while (
          history.current.length > HISTORY_LIMIT ||
          history.current.reduce((sum, item) => sum + item.content.length, 0) > HISTORY_CHAR_LIMIT
        ) {
          if (history.current.length <= 2) break;
          history.current.shift();
          historyIndex.current--;
        }
        updateHistoryButtons();
      },
      [updateHistoryButtons],
    );

    const scheduleDraft = useCallback(() => {
      clearTimeout(draftTimer.current);
      if (note) {
        draftTimer.current = setTimeout(() => {
          void (async () => {
            try {
              if (!(await draftSync.flush(readDraft)) || !mounted.current) return;
              const session = await client.session();
              if (mounted.current && session.activeId === note.id) {
                onSession(session);
                onDirty(dirtyRef.current);
              }
            } catch (error) {
              if (mounted.current) onStatus(`Draft recovery failed: ${String(error)}`);
            }
          })();
        }, DRAFT_DELAY);
      }
    }, [draftSync, note, onDirty, onSession, onStatus, readDraft]);

    const markDirty = useCallback(() => {
      if (!noteId) return;
      void draftSync
        .mutate(() => client.markDirty(noteId))
        .catch((error) => {
          if (mounted.current) onStatus(`Could not mark draft dirty: ${String(error)}`);
        });
    }, [draftSync, noteId, onStatus]);

    const changeContent = useCallback(
      (value: EditorSource, start?: number, end?: number) => {
        if (readOnly) return;
        // Textarea offsets and edits use LF, even when the file uses CRLF.
        // Convert only at the draft boundary, after applying the selection.
        if (
          start !== undefined &&
          !useCodeEditor &&
          typeof value === "string" &&
          lineBreak !== "\n"
        ) {
          value = value.replace(/\r\n?|\n/g, lineBreak);
        }
        const dirty = committedDirty.current || !sameSource(value, committed.current);
        // Older sessions can have a dirty flag even for an empty draft.
        // Notify native close once per pending burst in an untitled note.
        const mark =
          dirty && (!dirtyRef.current || (!note?.path && draftSync.isCurrent(readDraft())));
        setSource(value);
        sourceRef.current = value;
        dirtyRef.current = dirty;
        onDirty(dirty);
        if (!useCodeEditor && typeof value === "string") {
          record(
            value,
            start ?? editor.current?.selectionStart ?? 0,
            end ?? editor.current?.selectionEnd ?? 0,
          );
        }
        if (mark) markDirty();
        scheduleDraft();
      },
      [
        draftSync,
        lineBreak,
        markDirty,
        note?.path,
        onDirty,
        readDraft,
        readOnly,
        record,
        scheduleDraft,
        useCodeEditor,
      ],
    );

    function rememberTextarea(input: HTMLTextAreaElement) {
      const state = history.current[historyIndex.current];
      state.start = input.selectionStart;
      state.end = input.selectionEnd;
      state.backward = input.selectionDirection === "backward";
      state.top = input.scrollTop;
    }

    function copyMarkdown(event: React.ClipboardEvent<HTMLTextAreaElement>) {
      const input = event.currentTarget;
      if (readOnly || !event.clipboardData || input.selectionStart === input.selectionEnd) return;
      event.preventDefault();
      try {
        event.clipboardData.setData("text/plain", selectedMarkdown(input, lineBreak));
      } catch {
        reportCopy("Could not copy text. Please try again.", true);
        return;
      }
      if (event.type === "cut") {
        rememberTextarea(input);
        input.setRangeText("", input.selectionStart, input.selectionEnd, "end");
        changeContent(input.value, input.selectionStart, input.selectionEnd);
        reportCopy("Cut to clipboard");
      } else reportCopy("Copied to clipboard");
    }

    // Restore the range as soon as React has applied the history value.
    // Waiting for the next frame can move the caret after the next keystroke.
    const pendingSelection = useRef<EditState>(undefined);
    useLayoutEffect(() => {
      const input = editor.current;
      const entry = pendingSelection.current;
      pendingSelection.current = undefined;
      if (!(input instanceof HTMLTextAreaElement) || entry?.content !== content) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(entry.start, entry.end, entry.backward ? "backward" : "forward");
      if (entry.top !== undefined) input.scrollTop = entry.top;
      else revealWrappedTextareaPosition(input, entry.end);
    }, [content]);

    const stepHistory = useCallback(
      (direction: number) => {
        if (viewMode === "source") return;
        if (useCodeEditor) {
          if (direction < 0) editor.current?.undo?.();
          else editor.current?.redo?.();
          return;
        }
        const next = historyIndex.current + direction;
        if (next < 0 || next >= history.current.length) return;
        historyIndex.current = next;
        pendingSelection.current = history.current[next];
        // A redo can make a clean draft dirty again before its next write.
        // record() ignores the history entry we have just moved to.
        changeContent(history.current[next].content);
        updateHistoryButtons();
      },
      [changeContent, updateHistoryButtons, useCodeEditor, viewMode],
    );

    const replaceMarkdown = useCallback(
      (
        input: HTMLTextAreaElement,
        from: number,
        to: number,
        insert: string,
        start: number,
        end = start,
      ) => {
        rememberTextarea(input);
        const direction = input.selectionDirection;
        input.focus({ preventScroll: true });
        input.setRangeText(insert, from, to, "end");
        input.setSelectionRange(start, end, direction);
        changeContent(input.value, start, end);
      },
      [changeContent],
    );

    const format = useCallback(
      (action: string) => {
        const input = editor.current;
        if (!input) return;
        const start = input.selectionStart;
        const end = input.selectionEnd;
        const current = input instanceof HTMLTextAreaElement ? input.value : sourceRef.current;
        const selection = input.readSelection?.() ?? current.toString().slice(start, end);
        const edit = markdownFormat(action, selection);
        if (!edit) return;
        if (input instanceof HTMLTextAreaElement) {
          replaceMarkdown(input, start, end, edit.insert, start + edit.start, start + edit.end);
        } else {
          input.replaceSelection?.(edit.insert, edit.start, edit.end);
        }
      },
      [replaceMarkdown],
    );

    const findNext = useCallback(
      (query: string, backward = false, refine = false, exact = matchCase) => {
        textareaHighlight.current?.replaceChildren();
        const input = sourceReader.current ?? editor.current;
        const preview = renderedPreview();
        if (preview && (!input || findInPreview.current)) {
          const result = findPreview(preview, query, backward, refine, previewHit.current, exact);
          previewHit.current = result.match;
          setFindInfo(
            !query ? "" : result.count ? `${result.index + 1} of ${result.count}` : "No matches",
          );
          return result;
        }
        if (!input || !query) {
          setFindInfo("");
          return { index: 0, count: 0 };
        }
        const from = backward || refine ? input.selectionStart : input.selectionEnd;
        const value = sourceReader.current ? readerValue : sourceRef.current;
        // CodeMirror positions are based on single LF separators.
        const text =
          input instanceof HTMLTextAreaElement
            ? input.value
            : typeof value === "string"
              ? value.replace(/\r\n?/g, "\n")
              : value.toString();
        const match = findText(text, query, from, backward, exact);
        if (!match.count) {
          setFindInfo("No matches");
          return { index: 0, count: 0 };
        }
        const end = match.position + query.length;
        const reveal =
          !refine || input.selectionStart !== match.position || input.selectionEnd !== end;
        if (reveal) input.setSelectionRange(match.position, end);
        if (input instanceof HTMLTextAreaElement) {
          revealWrappedTextareaPosition(input, match.position, textareaHighlight.current, reveal);
        } else if (reveal) {
          input.revealSelection?.();
        }
        setFindInfo(`${match.index + 1} of ${match.count}`);
        return { index: match.index, count: match.count };
      },
      [matchCase, readerValue],
    );

    const acceptSavedSession = useCallback(
      (session: SessionState, savedContent: EditorSource, status = "Saved") => {
        const active = session.notes.find((item) => item.id === session.activeId);
        if (active?.dirty) return false;
        committed.current = savedContent;
        committedDirty.current = false;
        dirtyRef.current = !sameSource(sourceRef.current, savedContent);
        // Save clears the native dirty flag even if typing continued while
        // the dialog or disk write was in flight.
        if (dirtyRef.current) markDirty();
        onSession(session);
        onDirty(dirtyRef.current);
        onStatus(dirtyRef.current ? `${status} · newer edits remain unsaved` : status);
        setSaveConflict(undefined);
        setSaveConflictError("");
        setExternalChange(undefined);
        setExternalChangeHidden(false);
        setExternalChangeError("");
        externalChangeKey.current = "";
        return !dirtyRef.current;
      },
      [markDirty, onDirty, onSession, onStatus],
    );

    const reloadExternalChange = useCallback(async () => {
      if (!externalChange || externalChangeBusy || !noteId) return;
      setExternalChangeBusy(true);
      setExternalChangeError("");
      try {
        const savedContent = sourceRef.current.toString();
        const session = await draftSync.mutate(() => client.reloadSource(savedContent, noteId));
        setExternalChange(undefined);
        setExternalChangeHidden(false);
        externalChangeKey.current = "";
        await onDocument(session, `Reloaded disk version · ${PRODUCT_NAME} draft kept in history`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setExternalChangeError(message);
        onStatus(`External reload failed: ${message}`);
      } finally {
        setExternalChangeBusy(false);
      }
    }, [draftSync, externalChange, externalChangeBusy, noteId, onDocument, onStatus]);

    const saveCurrent = useCallback(
      async (overwrite = false) => {
        if (readOnly || !noteId) return false;
        finishTaskEdit();
        onStatus(overwrite ? "Overwriting changed file…" : "Saving…");
        try {
          const savedContent = sourceRef.current;
          const result = await draftSync.mutate(() =>
            client.save(savedContent.toString(), overwrite, noteId),
          );
          if (result.conflict) {
            onSession(result.session);
            setSaveConflict(result.conflict);
            setSaveConflictError("");
            onStatus("Save paused · choose how to resolve the disk change");
            return false;
          }
          const saved = acceptSavedSession(result.session, savedContent);
          return saved;
        } catch (error) {
          onStatus(`Save failed: ${String(error)}`);
          return false;
        }
      },
      [acceptSavedSession, draftSync, noteId, onSession, onStatus, readOnly],
    );

    const saveAsCurrent = useCallback(async () => {
      if (readOnly || !noteId) return false;
      finishTaskEdit();
      onStatus("Save As…");
      try {
        const savedContent = sourceRef.current;
        const session = await draftSync.mutate(() =>
          client.saveAs(savedContent.toString(), noteId),
        );
        const active = session.notes.find((item) => item.id === session.activeId);
        if (active?.dirty) {
          onStatus("Save As cancelled");
          return false;
        }
        return acceptSavedSession(session, savedContent);
      } catch (error) {
        onStatus(`Save As failed: ${String(error)}`);
        return false;
      }
    }, [acceptSavedSession, draftSync, noteId, onStatus, readOnly]);

    const resolveSaveConflict = useCallback(
      async (resolution: "copy" | "reload" | "overwrite") => {
        if (!saveConflict || saveConflictBusy || !noteId) return;
        setSaveConflictBusy(resolution);
        setSaveConflictError("");
        try {
          const savedContent = sourceRef.current;
          if (resolution === "copy") {
            const session = await draftSync.mutate(() =>
              client.saveAs(savedContent.toString(), noteId),
            );
            const active = session.notes.find((item) => item.id === session.activeId);
            if (active?.dirty) {
              onStatus("Save a Copy cancelled · your draft is still open");
              return;
            }
            acceptSavedSession(session, savedContent, "Saved a copy");
            return;
          }
          if (resolution === "reload") {
            const session = await draftSync.mutate(() =>
              client.reloadSource(savedContent.toString(), noteId),
            );
            setSaveConflict(undefined);
            await onDocument(
              session,
              `Reloaded disk version · ${PRODUCT_NAME} draft kept in history`,
            );
            return;
          }
          const result = await draftSync.mutate(() =>
            client.save(savedContent.toString(), true, noteId),
          );
          if (result.conflict) {
            setSaveConflict(result.conflict);
            onSession(result.session);
            return;
          }
          acceptSavedSession(result.session, savedContent, "Disk version overwritten");
        } catch (error) {
          setSaveConflictError(error instanceof Error ? error.message : String(error));
          onStatus(`Conflict resolution failed: ${String(error)}`);
        } finally {
          setSaveConflictBusy("");
        }
      },
      [
        acceptSavedSession,
        draftSync,
        noteId,
        onDocument,
        onSession,
        onStatus,
        saveConflict,
        saveConflictBusy,
      ],
    );

    useImperativeHandle(
      ref,
      () => ({
        flush,
        rememberReadingPosition(next) {
          // Capture the panes before a mode switch can unmount them.
          finishTaskEdit();
          readPosition();
          saveSourcePosition();
          savePosition();
          nextLocation.current = undefined;
          if (next === viewMode) {
            (editor.current ?? sourceReader.current ?? viewer.current)?.focus();
            return;
          }
          const input = editor.current ?? sourceReader.current;
          const preview = renderedPreview();
          if (
            preview &&
            (!input || (splitSide.current === "viewer" && previewContent === sourceRef.current)) &&
            typeof sourceRef.current === "string"
          ) {
            if (next === "viewer") return;
            if (previewHit.current) selectPreview(preview, previewHit.current);
            nextLocation.current = previewLocation(
              preview,
              sourceRef.current,
              window.getSelection(),
            );
            return;
          }
          if (input instanceof HTMLTextAreaElement) {
            if (next === "source" || next === "viewer")
              nextLocation.current = textareaLocation(input);
          } else {
            nextLocation.current = input?.location?.(
              jsonIndented ? (showEditor ? readerValue : sourceRef.current) : undefined,
            );
          }
        },
        save: () => saveCurrent(),
        saveAs: saveAsCurrent,
        async revert() {
          const revertedContent = committed.current;
          const revertedDirty = committedDirty.current;
          if (sameSource(sourceRef.current, revertedContent)) {
            onStatus("No changes since this draft was opened");
            return;
          }
          clearTimeout(draftTimer.current);
          if (editorSnapshot.current) {
            editorSnapshot.current = revertSnapshot(editorSnapshot.current, revertedContent);
          }
          if (!useCodeEditor && typeof revertedContent === "string") {
            const cursor = editor.current?.selectionStart ?? 0;
            record(revertedContent, cursor, cursor, true);
          }
          setSource(revertedContent);
          sourceRef.current = revertedContent;
          dirtyRef.current = revertedDirty;
          onDirty(revertedDirty);
          try {
            await draftSync.flush(readDraft);
            const session = await client.session();
            if (!mounted.current || session.activeId !== noteId) return;
            onSession(session);
            onDirty(dirtyRef.current);
            onStatus("Reverted · Undo in Editor to restore changes");
          } catch (error) {
            onStatus(`Draft recovery failed: ${String(error)}`);
          }
        },
        undo: () => stepHistory(-1),
        redo: () => stepHistory(1),
        format,
        findNext,
        goToLine(line: number) {
          const input = editor.current ?? sourceReader.current;
          if (!input) {
            const preview = renderedPreview();
            if (!preview || typeof sourceRef.current !== "string") return;
            const heading = previewHeading(preview, sourceRef.current, line);
            if (heading) {
              previewHit.current = undefined;
              CSS.highlights?.delete("quillpane-find");
              viewer.current?.focus({ preventScroll: true });
              heading.scrollIntoView({ block: "start" });
              window.getSelection()?.collapse(heading, 0);
            }
            return;
          }
          if (input.goToLine) {
            input.goToLine(line + 1);
            return;
          }
          const current = input instanceof HTMLTextAreaElement ? input.value : sourceRef.current;
          let position = 0;
          if (typeof current !== "string") return;
          for (let index = 0; index < line; index++) {
            const newline = current.indexOf("\n", position);
            if (newline < 0) break;
            position = newline + 1;
          }
          input.focus();
          input.setSelectionRange(position, position);
          if (input instanceof HTMLTextAreaElement) {
            revealWrappedTextareaPosition(input, position);
          } else input.revealSelection?.();
        },
        getContent: () => sourceRef.current.toString(),
      }),
      [
        draftSync,
        findNext,
        flush,
        format,
        jsonIndented,
        noteId,
        onDirty,
        onSession,
        onStatus,
        previewContent,
        readDraft,
        readPosition,
        readerValue,
        record,
        saveAsCurrent,
        saveCurrent,
        savePosition,
        saveSourcePosition,
        showEditor,
        stepHistory,
        useCodeEditor,
        viewMode,
      ],
    );

    const editorPath = note?.path || note?.title || "";
    // Keep existing highlighting for legacy languages without a local
    // CodeMirror mode. Only the old bounded static viewer needs this path.
    const staticCode =
      type === "code" &&
      viewMode === "viewer" &&
      !note?.largeEditor &&
      !hasCodeLanguage(editorPath) &&
      !exceedsHighlightLimit(content);
    const showSource =
      (textViewer && viewMode === "viewer" && !staticCode) ||
      (viewMode === "source" && type === "md" && !note?.largeEditor);
    const showViewer = (viewMode === "viewer" || viewMode === "split") && !showSource;
    const jsonAction =
      extension === "json"
        ? {
            indented: showSource ? jsonIndented : undefined,
            disabled: source.length > JSON_FORMAT_LIMIT,
            run() {
              if (showSource && jsonIndented) {
                setIndentedJSON(undefined);
                return;
              }
              try {
                const original = sourceRef.current;
                const raw = original.toString();
                const text = indentJSON(raw);
                if (showSource) setIndentedJSON({ source: original, text });
                else if (text !== raw) editor.current?.replaceContent?.(text);
              } catch (error) {
                onStatus(error instanceof Error ? error.message : "Could not indent JSON.");
              }
            },
          }
        : undefined;

    function scrollActivePane(action: SourceScroll) {
      const useEditor = showEditor && (viewMode !== "split" || splitSide.current === "editor");
      const pane = sourceReader.current ?? (useEditor ? editor.current : viewer.current);
      if (!pane) return;
      if ("scrollSource" in pane && pane.scrollSource) pane.scrollSource(action);
      else {
        if (pane === viewer.current) previewRestore.current?.cancel();
        pane.scrollTop = sourceScrollTarget(
          action,
          pane.scrollTop,
          pane.clientHeight,
          pane.scrollHeight,
        );
      }
    }

    return (
      <>
        <div
          className="document-workspace relative flex-1 flex flex-col overflow-hidden"
          inert={!!saveConflict}
        >
          {viewMode === "split" && (
            <DocumentTools>
              <button
                className="document-action split-scroll-rail"
                aria-label={`Sync scroll: ${syncScroll ? "On" : "Off"}`}
                title={`Sync scroll: ${syncScroll ? "On" : "Off"}. Follow reading progress across both panes.`}
                aria-pressed={syncScroll}
                onClick={() => {
                  expectedScroll.current = {};
                  setSyncScroll((current) => !current);
                }}
              >
                <Link />
                <span className="source-button-label">Sync scroll</span>
              </button>
            </DocumentTools>
          )}
          {findOpen && !(showViewer && type === "md" && isTaskDocument(content)) && (
            <FindBar
              request={findRequest}
              query={findQuery}
              status={findInfo}
              disabled={readOnly}
              caseSensitive={matchCase}
              readSelection={() => {
                const preview = renderedPreview();
                previewHit.current = undefined;
                CSS.highlights?.delete("quillpane-find");
                textareaHighlight.current?.replaceChildren();
                findInPreview.current = false;
                if (preview) {
                  const text = selectedPreviewText(preview, window.getSelection());
                  // A phrase selected across Markdown formatting may only
                  // exist as contiguous text in the rendered pane.
                  if (text || viewMode !== "split" || splitSide.current === "viewer") {
                    findInPreview.current = true;
                    return text;
                  }
                }
                const input = sourceReader.current ?? editor.current;
                if (!input || input.selectionEnd - input.selectionStart > FIND_SELECTION_LIMIT)
                  return "";
                return input instanceof HTMLTextAreaElement
                  ? input.value.slice(input.selectionStart, input.selectionEnd)
                  : (input.readSelection?.() ?? "");
              }}
              onMatchCase={(enabled) => {
                setMatchCase(enabled);
                findNext(findQuery, false, true, enabled);
              }}
              onChange={(query, fromSelection) => {
                if (fromSelection && !query) {
                  setFindInfo("");
                  return;
                }
                setFindQuery(query);
                findNext(query, false, true);
              }}
              onFind={(backward) => findNext(findQuery, backward)}
              onClose={() => {
                onCloseFind();
                if (findInPreview.current) {
                  viewer.current?.focus({ preventScroll: true });
                  const preview = renderedPreview();
                  if (preview && previewHit.current) selectPreview(preview, previewHit.current);
                } else (editor.current ?? sourceReader.current)?.focus();
              }}
            />
          )}
          <div
            ref={area}
            id="content-area"
            role="presentation"
            className="workspace-panes flex-1 flex overflow-hidden"
            onFocusCapture={(event) => {
              if (viewMode !== "split") return;
              const pane = event.target.closest("#editor-container, #viewer-container");
              if (pane) splitSide.current = pane.id === "editor-container" ? "editor" : "viewer";
            }}
            onMouseMove={(event) => {
              if (!resizing.current || !area.current) return;
              const rect = area.current.getBoundingClientRect();
              setSplit(
                Math.max(20, Math.min(80, ((event.clientX - rect.left) / rect.width) * 100)),
              );
            }}
            onMouseUp={() => {
              resizing.current = false;
            }}
          >
            {showEditor && (
              <div
                id="editor-container"
                className="editor-pane flex-1 overflow-hidden p-3"
                style={viewMode === "split" ? { flex: `0 0 ${split}%` } : undefined}
              >
                {useCodeEditor ? (
                  <CodeEditor
                    ref={editor}
                    value={source}
                    lineBreak={lineBreak}
                    path={editorPath}
                    textSize={textSize}
                    readOnly={readOnly}
                    wrap={type === "text"}
                    smartQuotes={type === "text" && smartQuotesEnabled}
                    jsonAction={jsonAction}
                    snapshot={editorSnapshot}
                    getInitialPosition={getInitialPosition}
                    onChange={changeContent}
                    onScroll={() => scrollPane("editor")}
                    onSelectionChange={savePosition}
                    onHistoryAvailability={onHistoryAvailability}
                  />
                ) : (
                  <textarea
                    ref={(node) => {
                      editor.current = node;
                    }}
                    id="editor"
                    value={textareaValue}
                    readOnly={readOnly}
                    placeholder={readOnly ? undefined : "Start writing…"}
                    wrap={type === "md" ? "soft" : "off"}
                    spellCheck={false}
                    className={`editor-surface ${type === "md" ? "markdown-editor-surface" : ""} w-full h-full border-none outline-none resize-none bg-editor text-ink font-mono leading-7 p-5 rounded-lg select-text`}
                    style={{ tabSize: 4, fontSize: textSize }}
                    onScroll={() => scrollPane("editor")}
                    onKeyUp={savePosition}
                    onFocus={() => textareaHighlight.current?.replaceChildren()}
                    onCopy={copyMarkdown}
                    onCut={copyMarkdown}
                    onSelect={(event) => {
                      rememberTextarea(event.currentTarget);
                      savePosition();
                    }}
                    onChange={(event) =>
                      changeContent(
                        event.target.value,
                        event.target.selectionStart,
                        event.target.selectionEnd,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing || event.defaultPrevented || readOnly)
                        return;
                      if (smartQuotesEnabled && !event.altKey && !event.ctrlKey && !event.metaKey) {
                        const input = event.currentTarget;
                        const inserted = smartQuote(
                          event.key,
                          input.value,
                          input.selectionStart,
                          type === "md",
                        );
                        if (inserted) {
                          event.preventDefault();
                          input.setRangeText(
                            inserted,
                            input.selectionStart,
                            input.selectionEnd,
                            "end",
                          );
                          changeContent(input.value, input.selectionStart, input.selectionEnd);
                          return;
                        }
                      }
                      // Modified Tab belongs to document navigation.
                      if (event.ctrlKey || event.metaKey || event.altKey) return;
                      const input = event.currentTarget;
                      if (event.key === "Tab" || event.code === "Tab") {
                        const edit = indentMarkdown(
                          input.value,
                          input.selectionStart,
                          input.selectionEnd,
                          event.shiftKey,
                        );
                        if (!edit) return;
                        event.preventDefault();
                        replaceMarkdown(
                          input,
                          edit.from,
                          edit.to,
                          edit.insert,
                          edit.start,
                          edit.end,
                        );
                        return;
                      }
                      if (event.key !== "Enter" || event.shiftKey) return;
                      const position = input.selectionStart;
                      const value = input.value;
                      const lineStart = value.lastIndexOf("\n", position - 1) + 1;
                      const line = value.slice(lineStart, position);
                      const empty = /^(\s*)(?:[-*+]|\d+[.)]|[-*+] \[[ xX]\])\s$/.exec(line);
                      const task = /^(\s*)([-*+]) \[[ xX]\]\s(.+)/.exec(line);
                      const bullet = /^(\s*)([-*+])\s(.+)/.exec(line);
                      const numbered = /^(\s*)(\d{1,9})([.)])\s(.+)/.exec(line);
                      if (!empty && !task && !bullet && !numbered) return;
                      event.preventDefault();
                      let insertion = "\n";
                      if (!empty) {
                        if (task) insertion = `\n${task[1]}${task[2]} [ ] `;
                        else if (bullet) insertion = `\n${bullet[1]}${bullet[2]} `;
                        else if (numbered)
                          insertion = `\n${numbered[1]}${Number(numbered[2]) + 1}${numbered[3]} `;
                      }
                      const from = empty ? lineStart : position;
                      replaceMarkdown(
                        input,
                        from,
                        input.selectionEnd,
                        insertion,
                        from + insertion.length,
                      );
                    }}
                  />
                )}
                {findOpen && !useCodeEditor && (
                  <div ref={textareaHighlight} className="textarea-find" aria-hidden="true" />
                )}
              </div>
            )}
            {viewMode === "split" && (
              <button
                type="button"
                id="resize-divider"
                aria-label="Resize editor and preview"
                className="splitter w-1 cursor-col-resize bg-border hover:bg-accent flex-shrink-0"
                onMouseDown={(event) => {
                  resizing.current = true;
                  event.preventDefault();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                  event.preventDefault();
                  setSplit((value) =>
                    Math.max(20, Math.min(80, value + (event.key === "ArrowLeft" ? -5 : 5))),
                  );
                }}
              />
            )}
            {showViewer && (
              <section
                ref={viewer}
                id="viewer-container"
                // The scrollable preview needs keyboard focus for native clipboard and scrolling.
                // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                aria-label="Document preview"
                className="preview-pane flex-1 overflow-auto overscroll-contain p-3"
                style={viewMode === "split" ? { flex: `0 0 ${100 - split}%` } : undefined}
                onScroll={() => scrollPane("viewer")}
              >
                {type === "md" && isTaskDocument(content) ? (
                  <TaskDocument
                    findOpen={findOpen}
                    onCloseFind={onCloseFind}
                    key={note?.id}
                    documentId={note?.id ?? "draft"}
                    content={content}
                    onChange={changeContent}
                    textSize={textSize}
                    onEditSource={onEditTaskSource}
                  />
                ) : (
                  <Viewer
                    key={`${themeKey}:${type === "image" ? note?.path : ""}`}
                    note={note}
                    content={viewMode === "split" ? previewContent : content}
                    textSize={textSize}
                  />
                )}
              </section>
            )}
            {showSource && (
              <div className="large-text-viewer">
                <div id="viewer-container" className="preview-pane large-text-display flex-col">
                  <CodeEditor
                    ref={sourceReader}
                    value={readerValue}
                    lineBreak={lineBreak}
                    path={type === "md" ? note?.path || "note.md" : editorPath}
                    textSize={textSize}
                    readOnly
                    getInitialPosition={getReaderPosition}
                    wrap={type === "text" || type === "md"}
                    jsonAction={jsonAction}
                    snapshot={editorSnapshot}
                    onCopy={() =>
                      void copyText(
                        sourceRef.current.toString(),
                        type === "md" ? "Copied Markdown source" : "Copied original text",
                      )
                    }
                    onScroll={textViewer ? savePosition : saveSourcePosition}
                    onSelectionChange={textViewer ? savePosition : undefined}
                  />
                </div>
              </div>
            )}
          </div>
          {!readOnly && (
            <SourceReadingControls
              textSize={textSize}
              onTextZoom={onTextZoom}
              onScroll={scrollActivePane}
              onSelectAll={() => {
                const input = sourceReader.current ?? editor.current;
                const preview = renderedPreview();
                if (preview && (!input || splitSide.current === "viewer")) {
                  previewHit.current = undefined;
                  CSS.highlights?.delete("quillpane-find");
                  viewer.current?.focus({ preventScroll: true });
                  // Browser Select All omits the last line break in static code.
                  window.getSelection()?.selectAllChildren(preview);
                } else {
                  if (input instanceof HTMLTextAreaElement) input.focus({ preventScroll: true });
                  input?.select();
                }
              }}
              readSelection={() => {
                const input = sourceReader.current ?? editor.current;
                if (viewer.current) {
                  const text = previewSelection(viewer.current, window.getSelection(), lineBreak);
                  if (text) return text;
                }
                if (input instanceof HTMLTextAreaElement) {
                  return selectedMarkdown(input, lineBreak);
                }
                return input?.readSelection?.() ?? "";
              }}
            />
          )}
        </div>
        {externalChange && !externalChangeHidden && !saveConflict ? (
          <ExternalChangeBanner
            conflict={externalChange}
            busy={externalChangeBusy}
            error={externalChangeError}
            onKeepEditing={() => {
              setExternalChangeHidden(true);
              onStatus(`Keeping ${PRODUCT_NAME} version; Save will still pause before overwriting`);
            }}
            onReload={() => void reloadExternalChange()}
          />
        ) : null}
        <SaveConflictDialog
          conflict={saveConflict}
          busy={saveConflictBusy}
          error={saveConflictError}
          onCancel={() => {
            if (saveConflictBusy) return;
            setSaveConflict(undefined);
            setSaveConflictError("");
            onStatus(`Save cancelled · ${PRODUCT_NAME} draft kept`);
            requestAnimationFrame(() =>
              (editor.current ?? sourceReader.current ?? viewer.current)?.focus(),
            );
          }}
          onSaveCopy={() => void resolveSaveConflict("copy")}
          onReload={() => void resolveSaveConflict("reload")}
          onOverwrite={() => void resolveSaveConflict("overwrite")}
        />
      </>
    );
  },
);
