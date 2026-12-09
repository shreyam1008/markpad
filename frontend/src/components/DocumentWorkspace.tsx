import { Text } from "@codemirror/state";
import {
  forwardRef,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { PRODUCT_NAME } from "../brand";
import { shouldCoalesceLargeEdit } from "../history/edit";
import { previewSelection, writeClipboard } from "../preview/clipboard";
import { isRelativeMarkdownAsset, renderCode, renderMarkdown } from "../preview/render";
import { pairedScrollTop } from "../preview/scroll";
import { exceedsHighlightLimit, findText } from "../preview/text-blocks";
import { client } from "../workspace/client";
import {
  editorStats,
  fileExtension,
  fileType,
  formatBytes,
  imageMime,
  isReadOnly,
  outlineFromMarkdown,
  typeLabel,
} from "../workspace/documents";
import { DraftSync, ReadPositionSync } from "../workspace/draft-sync";
import { indentJSON, JSON_FORMAT_LIMIT } from "../workspace/json-format";
import { smartQuote } from "../workspace/smart-quotes";
import { sourceScrollTarget, type SourceScroll } from "../workspace/source-editor";
import { isTaskDocument } from "../workspace/tasks";
import type {
  NoteInfo,
  OutlineItem,
  SaveConflictInfo,
  SessionState,
  ViewMode,
} from "../workspace/types";
import { CodeEditor, hasCodeLanguage, type EditorHandle, type EditorSnapshot } from "./CodeEditor";
import { ExternalChangeBanner } from "./ExternalChangeBanner";
import { FindBar } from "./FindBar";
import { SaveConflictDialog } from "./SaveConflictDialog";
import { SourceReadingControls } from "./SourceNavigation";
import { TaskDocument } from "./TaskDocument";

const DRAFT_DELAY = 350;
const PREVIEW_DELAY = 120;
const HISTORY_LIMIT = 80;
const HISTORY_CHAR_LIMIT = 1_000_000;
const LOCAL_IMAGE_LIMIT = 24;
const LOCAL_IMAGE_CACHE_CHAR_LIMIT = 12 * 1024 * 1024;

function revealWrappedTextareaPosition(input: HTMLTextAreaElement, position: number) {
  const style = getComputedStyle(input);
  const mirror = document.createElement("div");
  Object.assign(mirror.style, {
    position: "fixed",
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
  marker.textContent = input.value.slice(position, position + 1) || "\u200b";
  mirror.append(marker);
  document.body.append(mirror);
  input.scrollTop = Math.max(0, marker.offsetTop - input.clientHeight / 3);
  if (input.wrap === "off")
    input.scrollLeft = Math.max(0, marker.offsetLeft - input.clientWidth / 3);
  mirror.remove();
}

interface EditState {
  content: string;
  start: number;
  end: number;
  at: number;
}

type EditorSource = string | Text;

function sameSource(left: EditorSource, right: EditorSource) {
  if (left === right) return true;
  return typeof left !== "string" && typeof right !== "string" && left.eq(right);
}

export interface DocumentWorkspaceHandle {
  flush(): Promise<void>;
  rememberReadingPosition(): void;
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
  sourceScrollPositions?: Map<string, number>;
  viewMode: ViewMode;
  textSize: number;
  smartQuotes: boolean;
  themeKey: string;
  findOpen: boolean;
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
    setImage("");
    setImageError("");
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
    if (!target || type !== "md") return;
    const openLink = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor?.href) return;
      event.preventDefault();
      void client.openURL(anchor.href);
    };
    target.addEventListener("click", openLink);
    return () => target.removeEventListener("click", openLink);
  }, [type]);

  useEffect(() => {
    const target = rendered.current;
    if (!target || type !== "md") return;
    const diagrams = [...target.querySelectorAll<HTMLElement>("[data-mermaid-diagram]")].filter(
      (node) => !node.querySelector("svg") && node.getAttribute("aria-busy") !== "true",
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
      sourceScrollPositions,
      viewMode,
      textSize,
      smartQuotes,
      themeKey,
      findOpen,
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
    const deferredContent = useDeferredValue(content);
    const [previewContent, setPreviewContent] = useState(content);
    const [indentedJSON, setIndentedJSON] = useState<{ source: EditorSource; text: string }>();
    const [findQuery, setFindQuery] = useState("");
    const [findInfo, setFindInfo] = useState("");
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
    const editorSnapshot = useRef<EditorSnapshot>(undefined);
    const sourceReader = useRef<EditorHandle | null>(null);
    const viewer = useRef<HTMLDivElement>(null);
    const previewRestore = useRef<{ top: number; cancel(): void }>(undefined);
    const area = useRef<HTMLDivElement>(null);
    const committed = useRef(source);
    const committedDirty = useRef(note?.dirty ?? false);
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
    const history = useRef<EditState[]>([
      {
        content,
        start: note?.cursor ?? 0,
        end: note?.cursor ?? 0,
        at: 0,
      },
    ]);
    const historyIndex = useRef(0);
    const resizing = useRef(false);
    const type = fileType(note?.path, note?.kind);
    const textViewer = type === "code" || type === "text";
    const useCodeEditor = !!note && (textViewer || note.largeEditor === true);
    const showEditor = viewMode === "markdown" || viewMode === "split";
    const largeMode = note?.largeEditor ? (viewMode === "viewer" ? "viewer" : "editor") : null;
    const extension = fileExtension(note?.path || note?.title);
    const jsonIndented = extension === "json" && indentedJSON?.source === source;
    const readerValue = jsonIndented ? indentedJSON.text : source;
    const getInitialPosition = useCallback(() => readingPosition.current, []);
    const smartQuotesEnabled =
      smartQuotes &&
      ((type === "md" && extension !== "mdx") ||
        (type === "text" && (!note?.path || extension === "txt")));
    const readOnly = isReadOnly(type);
    const readDraft = useCallback(
      () => ({ content: sourceRef.current, dirty: dirtyRef.current }),
      [],
    );
    const readPosition = useCallback(() => {
      const previous = readingPosition.current;
      const position = {
        editor: editor.current?.scrollTopForRestore ?? editor.current?.scrollTop ?? previous.editor,
        viewer:
          (textViewer ? sourceReader.current?.scrollTopForRestore : undefined) ??
          previewRestore.current?.top ??
          viewer.current?.scrollTop ??
          previous.viewer,
        cursor: editor.current?.selectionStart ?? previous.cursor,
      };
      readingPosition.current = position;
      return position;
    }, [textViewer]);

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

    useLayoutEffect(() => {
      const input = editor.current;
      if (!showEditor || !(input instanceof HTMLTextAreaElement)) return;
      const { cursor, editor: top } = readingPosition.current;
      input.setSelectionRange(cursor, cursor);
      input.scrollTop = top;
    }, [showEditor, useCodeEditor]);

    const noteId = note?.id;
    useEffect(() => {
      if (sourceReader.current)
        sourceReader.current.restoreScrollTop?.(
          textViewer
            ? readingPosition.current.viewer
            : (sourceScrollPositions?.get(noteId ?? "") ?? 0),
        );
      const pane = viewer.current;
      if (!pane) return;
      const top = readingPosition.current.viewer;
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
    }, [noteId, sourceScrollPositions, textViewer, viewMode]);

    const saveSourcePosition = useCallback(() => {
      const top = sourceReader.current?.scrollTopForRestore;
      if (!textViewer && noteId && top !== undefined) sourceScrollPositions?.set(noteId, top);
    }, [noteId, sourceScrollPositions, textViewer]);

    useEffect(() => {
      if (largeMode && note) {
        onStats(`${formatBytes(note.size)} on disk · UTF-8 · Large file ${largeMode}`);
        onOutline([]);
        return;
      }
      const stats = editorStats(deferredContent, note);
      onStats(
        readOnly
          ? `${typeLabel(type)} · ${note?.size ? formatBytes(note.size) : "read-only"}`
          : `${stats.label} · ${stats.lines} ln · ${stats.words} w · ${stats.characters} ch · ~${stats.readMinutes} min · UTF-8`,
      );
      onOutline(type === "md" ? outlineFromMarkdown(deferredContent) : []);
    }, [deferredContent, largeMode, note, onOutline, onStats, readOnly, type]);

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
        const text = previewSelection(root, window.getSelection());
        if (!text) return;
        // Cancel native Cut too: a rendered preview must never mutate a document.
        event.preventDefault();
        event.stopImmediatePropagation();
        if ("clipboardData" in event) event.clipboardData?.setData("text/plain", text);
        void writeClipboard(text).then(
          () => onStatus("Copied preview selection"),
          () => onStatus("Could not copy selection. Please try again."),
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
    }, [onStatus]);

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
      } catch (error) {
        if (mounted.current) onStatus(`Could not preserve document state: ${String(error)}`);
        throw error;
      }
    }, [
      draftSync,
      noteId,
      onStatus,
      positionSync,
      readDraft,
      readOnly,
      readPosition,
      saveSourcePosition,
    ]);

    const record = useCallback(
      (value: string, start: number, end: number) => {
        if (history.current[historyIndex.current]?.content === value) return;
        history.current = history.current.slice(0, historyIndex.current + 1);
        const now = Date.now();
        const previous = history.current.at(-1);
        const coalesceLargeEdit =
          previous !== undefined &&
          shouldCoalesceLargeEdit(value.length, history.current.length, previous.at, now);
        const next = { content: value, start, end, at: now };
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

    const changeContent = useCallback(
      (value: EditorSource, start?: number, end?: number) => {
        if (readOnly) return;
        setSource(value);
        sourceRef.current = value;
        const dirty = committedDirty.current || !sameSource(value, committed.current);
        const wasDirty = dirtyRef.current;
        dirtyRef.current = dirty;
        onDirty(dirty);
        if (!useCodeEditor && typeof value === "string") {
          record(
            value,
            start ?? editor.current?.selectionStart ?? 0,
            end ?? editor.current?.selectionEnd ?? 0,
          );
        }
        if (note && dirty && !wasDirty) {
          void draftSync
            .mutate(() => client.markDirty(note.id))
            .catch((error) => {
              if (mounted.current) onStatus(`Could not mark draft dirty: ${String(error)}`);
            });
        }
        scheduleDraft();
      },
      [draftSync, note, onDirty, onStatus, readOnly, record, scheduleDraft, useCodeEditor],
    );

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
        const state = history.current[next];
        setSource(state.content);
        sourceRef.current = state.content;
        const dirty = committedDirty.current || state.content !== committed.current;
        dirtyRef.current = dirty;
        onDirty(dirty);
        scheduleDraft();
        requestAnimationFrame(() => {
          if (!editor.current) return;
          editor.current.setSelectionRange(state.start, state.end);
          editor.current.focus();
        });
        updateHistoryButtons();
      },
      [onDirty, scheduleDraft, updateHistoryButtons, useCodeEditor, viewMode],
    );

    const format = useCallback(
      (action: string) => {
        const input = editor.current;
        if (!input) return;
        const start = input.selectionStart;
        const end = input.selectionEnd;
        const current = sourceRef.current;
        const selection = input.readSelection?.() ?? current.toString().slice(start, end);
        let inserted = "";
        let cursor = 0;
        const wrap = (before: string, fallback: string, after: string) => {
          inserted = before + (selection || fallback) + after;
          cursor = selection ? inserted.length : before.length;
        };
        const prefix = (before: string, fallback: string) => {
          inserted = before + (selection || fallback);
          cursor = inserted.length;
        };
        switch (action) {
          case "bold":
            wrap("**", "bold", "**");
            break;
          case "italic":
            wrap("_", "italic", "_");
            break;
          case "strikethrough":
            wrap("~~", "text", "~~");
            break;
          case "h1":
            prefix("# ", "Heading");
            break;
          case "h2":
            prefix("## ", "Heading");
            break;
          case "h3":
            prefix("### ", "Heading");
            break;
          case "code":
            wrap("`", "code", "`");
            break;
          case "codeblock":
            inserted = `\n\`\`\`\n${selection || "code"}\n\`\`\`\n`;
            cursor = 5;
            break;
          case "link":
            inserted = `[${selection || "text"}](url)`;
            cursor = selection ? inserted.length - 1 : 1;
            break;
          case "image":
            inserted = `![${selection || "alt"}](url)`;
            cursor = selection ? inserted.length - 1 : 2;
            break;
          case "ul":
            prefix("- ", "item");
            break;
          case "ol":
            prefix("1. ", "item");
            break;
          case "task":
            prefix("- [ ] ", "task");
            break;
          case "table":
            inserted = "\n| Column | Column |\n| --- | --- |\n| Cell | Cell |\n";
            cursor = inserted.length;
            break;
          case "hr":
            inserted = "\n---\n";
            cursor = inserted.length;
            break;
          case "quote":
            prefix("> ", "quote");
            break;
          default:
            return;
        }
        if (input.replaceSelection) {
          input.replaceSelection(inserted, cursor);
          return;
        }
        const text = current.toString();
        changeContent(
          text.slice(0, start) + inserted + text.slice(end),
          start + cursor,
          start + cursor,
        );
        requestAnimationFrame(() => {
          if (!editor.current) return;
          editor.current.setSelectionRange(start + cursor, start + cursor);
          editor.current.focus();
        });
      },
      [changeContent],
    );

    const findNext = useCallback(
      (query: string, backward = false, refine = false) => {
        const input = sourceReader.current ?? editor.current;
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
        const match = findText(text, query, from, backward);
        if (!match.count) {
          setFindInfo("No matches");
          return { index: 0, count: 0 };
        }
        input.setSelectionRange(match.position, match.position + query.length);
        if (input instanceof HTMLTextAreaElement) {
          revealWrappedTextareaPosition(input, match.position);
        } else {
          input.revealSelection?.();
        }
        setFindInfo(`${match.index + 1} of ${match.count}`);
        return { index: match.index, count: match.count };
      },
      [readerValue],
    );

    const acceptSavedSession = useCallback(
      (session: SessionState, savedContent: EditorSource, status = "Saved") => {
        const active = session.notes.find((item) => item.id === session.activeId);
        if (active?.dirty) return false;
        committed.current = savedContent;
        committedDirty.current = false;
        dirtyRef.current = !sameSource(sourceRef.current, savedContent);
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
      [onDirty, onSession, onStatus],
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
        rememberReadingPosition() {
          // Capture the panes before a mode switch can unmount them.
          readPosition();
          saveSourcePosition();
          savePosition();
        },
        save: () => saveCurrent(),
        saveAs: saveAsCurrent,
        async revert() {
          clearTimeout(draftTimer.current);
          setSource(committed.current);
          sourceRef.current = committed.current;
          dirtyRef.current = committedDirty.current;
          onDirty(committedDirty.current);
          const revertedContent = committed.current;
          const revertedDirty = committedDirty.current;
          if (note) {
            onSession(
              await draftSync.mutate(() =>
                client.revert(note.id, revertedContent.toString(), revertedDirty),
              ),
            );
            onDirty(dirtyRef.current);
          }
          scheduleDraft();
          onStatus("Reverted");
        },
        undo: () => stepHistory(-1),
        redo: () => stepHistory(1),
        format,
        findNext,
        goToLine(line: number) {
          const input = editor.current ?? sourceReader.current;
          if (!input) return;
          if (input.goToLine) {
            input.goToLine(line + 1);
            return;
          }
          const current = sourceRef.current;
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
        note,
        onDirty,
        onSession,
        onStatus,
        readPosition,
        saveAsCurrent,
        saveCurrent,
        savePosition,
        saveSourcePosition,
        scheduleDraft,
        stepHistory,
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
        <div className="document-workspace relative flex-1 flex flex-col overflow-hidden">
          {viewMode === "split" && (
            <div className="split-scroll-rail">
              <button
                className="confirm-btn"
                aria-pressed={syncScroll}
                onClick={() => {
                  expectedScroll.current = {};
                  setSyncScroll((current) => !current);
                }}
              >
                Sync scroll: {syncScroll ? "On" : "Off"}
              </button>
              <span>Scroll either pane to follow the same reading progress.</span>
            </div>
          )}
          {findOpen && !(showViewer && type === "md" && isTaskDocument(content)) && (
            <FindBar
              query={findQuery}
              status={findInfo}
              disabled={!showEditor && !showSource}
              onChange={(query) => {
                setFindQuery(query);
                findNext(query, false, true);
              }}
              onFind={(backward) => findNext(findQuery, backward)}
              onClose={() => {
                onCloseFind();
                (editor.current ?? sourceReader.current)?.focus();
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
                    value={content}
                    readOnly={readOnly}
                    placeholder={readOnly ? undefined : "Start writing…"}
                    wrap={type === "md" ? "soft" : "off"}
                    spellCheck={false}
                    className={`editor-surface ${type === "md" ? "markdown-editor-surface" : ""} w-full h-full border-none outline-none resize-none bg-editor text-ink font-mono leading-7 p-5 rounded-lg select-text`}
                    style={{ tabSize: 4, fontSize: textSize }}
                    onScroll={() => scrollPane("editor")}
                    onKeyUp={savePosition}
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
                      if (event.key === "Tab") {
                        event.preventDefault();
                        const input = event.currentTarget;
                        const value =
                          input.value.slice(0, input.selectionStart) +
                          "    " +
                          input.value.slice(input.selectionEnd);
                        const cursor = input.selectionStart + 4;
                        changeContent(value, cursor, cursor);
                        requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
                        return;
                      }
                      if (event.key !== "Enter" || event.ctrlKey || event.shiftKey || event.altKey)
                        return;
                      const input = event.currentTarget;
                      const position = input.selectionStart;
                      const value = input.value;
                      const lineStart = value.lastIndexOf("\n", position - 1) + 1;
                      const line = value.slice(lineStart, position);
                      const empty = /^(\s*)(?:[-*]|\d+\.|- \[[ x]\])\s$/.exec(line);
                      const task = /^(\s*)- \[[ x]\]\s(.+)/.exec(line);
                      const bullet = /^(\s*)([-*])\s(.+)/.exec(line);
                      const numbered = /^(\s*)(\d+)\.\s(.+)/.exec(line);
                      if (!empty && !task && !bullet && !numbered) return;
                      event.preventDefault();
                      let insertion = "\n";
                      if (task) insertion = `\n${task[1]}- [ ] `;
                      else if (bullet) insertion = `\n${bullet[1]}${bullet[2]} `;
                      else if (numbered) insertion = `\n${numbered[1]}${Number(numbered[2]) + 1}. `;
                      const before = empty ? value.slice(0, lineStart) : value.slice(0, position);
                      const next = before + insertion + value.slice(position);
                      const cursor = before.length + insertion.length;
                      changeContent(next, cursor, cursor);
                      requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
                    }}
                  />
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
                    key={themeKey}
                    note={note}
                    content={staticCode ? content : previewContent}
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
                    path={type === "md" ? note?.path || "note.md" : editorPath}
                    textSize={textSize}
                    readOnly
                    wrap={type === "text"}
                    jsonAction={jsonAction}
                    snapshot={editorSnapshot}
                    onCopy={() =>
                      void writeClipboard(sourceRef.current.toString()).then(
                        () =>
                          onStatus(
                            type === "md" ? "Copied Markdown source" : "Copied original text",
                          ),
                        () => onStatus("Could not copy text. Please try again."),
                      )
                    }
                    onScroll={textViewer ? savePosition : saveSourcePosition}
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
            />
          )}
        </div>
        {externalChange && !externalChangeHidden ? (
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
          }}
          onSaveCopy={() => void resolveSaveConflict("copy")}
          onReload={() => void resolveSaveConflict("reload")}
          onOverwrite={() => void resolveSaveConflict("overwrite")}
        />
      </>
    );
  },
);
