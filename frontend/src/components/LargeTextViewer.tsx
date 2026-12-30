import { useCallback, useEffect, useRef, useState } from "react";

import type { TextMatch } from "../../bindings/markpad/models";
import { writeClipboard } from "../preview/clipboard";
import { FIND_SELECTION_LIMIT } from "../preview/text-blocks";
import { client } from "../workspace/client";
import { formatBytes } from "../workspace/documents";
import { markdownSyntaxNotice, type SourceLocation } from "../workspace/source-editor";
import type {
  TextFold,
  TextPreviewCache,
  TextPreviewData,
  TextPreviewLayout,
} from "../workspace/text-preview";
import type { NoteInfo, SessionState } from "../workspace/types";
import { BufferedTextViewer, type BufferedTextHandle } from "./BufferedTextViewer";
import { useCopyFeedback } from "./ClipboardFeedback";
import { DiskTextViewer, type DiskPosition, type DiskTextHandle } from "./DiskTextViewer";
import { FindBar } from "./FindBar";
import { Code2, Copy, ExternalLink, Pencil, RefreshCw } from "./icons";
import {
  DocumentTools,
  FoldControls,
  LineJump,
  SourceReadingControls,
  useLinePosition,
} from "./SourceNavigation";

type Operation = "open" | "find" | "edit" | "copy" | "jump";
const noFolds: readonly TextFold[] = [];

export interface TextPreviewMemory {
  layout: TextPreviewLayout;
  revision: number;
  cacheKey?: string;
  buffers: Partial<Record<"source" | "indent", SourceLocation>>;
  disk?: DiskPosition;
}

interface Props {
  note: NoteInfo;
  memory: Map<string, TextPreviewMemory>;
  cache: TextPreviewCache;
  textSize: number;
  findRequest: number;
  onCloseFind(): void;
  onDocument(
    session: SessionState,
    status: string,
    locate?: (content: string) => SourceLocation | undefined,
  ): Promise<void>;
  onStats(stats: string): void;
  onStatus(status: string): void;
  onTextZoom(direction: number): void;
}

export function LargeTextViewer({
  note,
  memory,
  cache,
  textSize,
  findRequest,
  onCloseFind,
  onDocument,
  onStats,
  onStatus,
  onTextZoom,
}: Props) {
  const { id, path } = note;
  const findOpen = findRequest > 0;
  const reportCopy = useCopyFeedback();
  const [opened, setOpened] = useState<{
    preview: TextPreviewData;
    saved: TextPreviewMemory;
    location?: SourceLocation;
  }>();
  const { preview, saved } = opened ?? {};
  const [busy, setBusy] = useState<Operation>();
  const [error, setError] = useState("");
  const [windowError, setWindowError] = useState("");
  const [rowCount, setRowCount] = useState<number>();
  const [match, setMatch] = useState<TextMatch | Omit<TextMatch, "row">>();
  const [query, setQuery] = useState("");
  const [findInfo, setFindInfo] = useState("");
  const request = useRef<{ active: AbortController; operation: Operation }>(undefined);
  const buffer = useRef<BufferedTextHandle>(null);
  const positionField = useLinePosition();
  const disk = useRef<DiskTextHandle>(null);
  const buffered = preview?.document != null;
  const markdownLimited = preview?.markdownLimited;
  const folds = preview?.folds ?? noFolds;
  const layout = preview?.indented ? "indent" : "source";
  const revision = preview?.revision;
  const cacheKey = preview?.cacheKey;
  const editLimitNotice =
    preview && preview.size > preview.editLimit
      ? `Editing is available up to ${preview.editLimit / 1024 ** 2} MiB.`
      : "";
  const notice = [preview?.notice, editLimitNotice, markdownLimited && markdownSyntaxNotice]
    .filter(Boolean)
    .join(" ");

  const start = useCallback((operation: Operation) => {
    request.current?.active.abort();
    const active = new AbortController();
    request.current = { active, operation };
    setBusy(operation);
    setError("");
    return active;
  }, []);

  const finish = useCallback((active: AbortController) => {
    if (request.current?.active !== active) return;
    request.current = undefined;
    setBusy(undefined);
  }, []);

  const read = useCallback(
    async (mode: TextPreviewLayout, refresh = false) => {
      const active = start("open");
      if (refresh) cache.delete(id);
      try {
        const result = await client.textPreview(
          id,
          mode,
          refresh,
          active.signal,
          cache.get(id, mode),
        );
        if (active.signal.aborted) return;
        const prior = memory.get(id);
        const sameSource =
          prior?.revision === result.revision && prior.cacheKey === result.cacheKey;
        const saved: TextPreviewMemory = {
          layout: mode === "indent" && !result.indented ? "source" : mode,
          revision: result.revision,
          cacheKey: result.cacheKey,
          buffers: sameSource ? prior.buffers : {},
          disk: sameSource ? prior.disk : undefined,
        };
        cache.remember(id, mode, result);
        memory.set(id, saved);
        const location =
          sameSource && result.document && !refresh
            ? buffer.current?.location(result.document)
            : undefined;
        setOpened({ preview: result, saved, location });
        setWindowError("");
        setRowCount(undefined);
        setMatch(undefined);
        setFindInfo("");
      } catch (error) {
        if (!active.signal.aborted) {
          cache.delete(id);
          setError(String(error));
        }
      } finally {
        finish(active);
      }
    },
    [cache, finish, id, memory, start],
  );

  useEffect(() => {
    const lifecycle = new AbortController();
    queueMicrotask(() => {
      if (!lifecycle.signal.aborted) void read(memory.get(id)?.layout ?? "auto");
    });
    return () => {
      lifecycle.abort();
      request.current?.active.abort();
      request.current = undefined;
    };
  }, [id, memory, path, read]);

  useEffect(() => {
    if (!preview || document.activeElement?.matches("input, textarea")) return;
    (buffer.current ?? disk.current)?.focus();
  }, [preview]);

  useEffect(() => {
    if (!preview?.firstRows) return;
    const request = new AbortController();
    void client.indexText(id, preview.revision, request.signal).then(
      (count) => {
        if (!request.signal.aborted) setRowCount(count);
      },
      (error: unknown) => {
        if (!request.signal.aborted) setWindowError(String(error));
      },
    );
    return () => request.abort();
  }, [id, preview]);

  useEffect(() => {
    onStats(`${formatBytes(preview?.size ?? note.size)} · UTF-8 · Read-only`);
  }, [note.size, onStats, preview?.size]);

  useEffect(() => {
    const pending = request.current;
    if (findOpen || pending?.operation !== "find") return;
    pending.active.abort();
    finish(pending.active);
    setFindInfo("");
  }, [findOpen, finish]);

  const rememberBuffer = useCallback(
    (position: SourceLocation) => {
      const entry = memory.get(id);
      if (entry && entry.revision === revision && entry.cacheKey === cacheKey) {
        memory.set(id, { ...entry, buffers: { ...entry.buffers, [layout]: position } });
      }
    },
    [cacheKey, id, layout, memory, revision],
  );
  const rememberDisk = useCallback(
    (position: DiskPosition) => {
      const entry = memory.get(id);
      if (entry && entry.revision === revision && entry.cacheKey === cacheKey)
        memory.set(id, { ...entry, disk: position });
    },
    [cacheKey, id, memory, revision],
  );

  function cancelFind() {
    if (request.current?.operation !== "find") return;
    const { active } = request.current;
    active.abort();
    finish(active);
  }

  function closeFind() {
    if (request.current?.operation === "find") setFindInfo("");
    cancelFind();
    onCloseFind();
    (buffer.current ?? disk.current)?.focus();
  }

  async function find(value: string, backward: boolean, refineFrom?: number) {
    if (!preview || !value || (busy && busy !== "find")) return;
    setError("");
    const startAt = refineFrom ?? (backward ? match?.offset : match?.end);
    if (buffer.current) {
      const result = buffer.current.find(value, startAt, backward);
      setMatch(result);
      setFindInfo(result ? `Line ${result.line.toLocaleString()}` : "No matches");
      return;
    }
    if (rowCount === undefined) return;
    const active = start("find");
    setFindInfo("Searching…");
    try {
      const hit = await client.findInText(
        id,
        preview.revision,
        value,
        startAt ?? disk.current?.visibleOffset() ?? 0,
        backward,
        active.signal,
      );
      if (active.signal.aborted) return;
      setMatch(hit ?? undefined);
      setFindInfo(hit ? `Line ${hit.line.toLocaleString()}` : "No matches");
    } catch (error) {
      if (!active.signal.aborted) {
        setError(String(error));
        setFindInfo("");
      }
    } finally {
      finish(active);
    }
  }

  async function jump(line: number, column: number) {
    if (!preview || busy) return;
    if (buffer.current) {
      buffer.current.goToLine(line, column);
      return;
    }
    if (rowCount === undefined) return;
    const active = start("jump");
    try {
      const row = await client.locateTextLine(id, preview.revision, line, active.signal);
      if (!active.signal.aborted) disk.current?.goToRow(row);
    } catch (error) {
      if (!active.signal.aborted) setError(String(error));
    } finally {
      finish(active);
    }
  }

  async function edit() {
    if (busy) return;
    const active = start("edit");
    onStatus("Loading file for editing…");
    try {
      const session = await client.editTextPreview(id);
      if (!active.signal.aborted) {
        await onDocument(session, "Large file loaded for editing", (content) =>
          buffer.current?.location(preview?.indented ? content : undefined),
        );
      }
    } catch (error) {
      if (!active.signal.aborted) {
        setError(String(error));
        onStatus("Editing unavailable");
      }
    } finally {
      finish(active);
    }
  }

  async function copy() {
    if (!preview || busy) return;
    const active = start("copy");
    try {
      if (buffered) {
        await client.copyOriginalText(id, preview.revision, active.signal);
      } else {
        const text = disk.current?.visibleText();
        if (!text) throw new Error("Wait for the visible lines to load before copying.");
        await writeClipboard(text);
      }
      if (!active.signal.aborted) {
        const message = buffered ? "Copied original file text" : "Copied visible source";
        onStatus(message);
        reportCopy(message);
      }
    } catch (error) {
      if (!active.signal.aborted) {
        setError(String(error));
        reportCopy("Could not copy text. Please try again.", true);
      }
    } finally {
      finish(active);
    }
  }

  return (
    <div className="large-text-viewer">
      <DocumentTools>
        <div className="source-navigation">
          {preview && preview.size <= preview.editLimit && (
            <button
              type="button"
              className="document-action document-action-primary"
              title="Edit file"
              aria-label="Edit file"
              aria-busy={busy === "edit"}
              disabled={!!busy}
              onClick={() => void edit()}
            >
              <Pencil />
              <span className="source-button-label">Edit file</span>
            </button>
          )}
          {preview?.canIndent && (
            <button
              type="button"
              className="document-action"
              title="Indent JSON (preview only)"
              aria-label="Indent JSON"
              aria-pressed={preview.indented}
              disabled={!!busy}
              onClick={() => void read(preview.indented ? "source" : "indent")}
            >
              <Code2 />
              <span className="source-button-label">Indent</span>
            </button>
          )}
        </div>
        {folds.length > 0 && (
          <FoldControls
            onCollapse={() => buffer.current?.collapseSections()}
            onExpand={() => buffer.current?.expandAll()}
          />
        )}
        <div className="source-navigation source-file-actions">
          <button
            type="button"
            className="icon-btn"
            title={buffered ? "Copy original" : "Copy viewport"}
            aria-label={buffered ? "Copy original" : "Copy viewport"}
            disabled={!preview || !!busy}
            onClick={() => void copy()}
          >
            <Copy />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Refresh preview"
            aria-label="Refresh preview"
            disabled={!!busy}
            onClick={() => void read(saved?.layout ?? "auto", true)}
          >
            <RefreshCw />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Open externally"
            aria-label="Open externally"
            onClick={() => void client.openExternal(path).catch((error) => setError(String(error)))}
          >
            <ExternalLink />
          </button>
        </div>
      </DocumentTools>
      <LineJump
        position={buffered ? positionField : undefined}
        onJump={(line, column) => void jump(line, column)}
        disabled={!!busy || (!buffered && rowCount === undefined)}
      />
      {findOpen && (
        <FindBar
          request={findRequest}
          query={query}
          status={findInfo}
          matchOffset={match?.offset}
          caseSensitive
          submitOnly={!buffered}
          readSelection={() =>
            buffer.current?.readSelection(FIND_SELECTION_LIMIT) ??
            disk.current?.readSelection() ??
            ""
          }
          searching={busy === "find"}
          disabled={(!!busy && busy !== "find") || (!buffered && rowCount === undefined)}
          onChange={(value, fromSelection) => {
            if (fromSelection && !value && !buffered) return;
            cancelFind();
            if (value || !fromSelection) setQuery(value);
            // A literal selection is already the current match. Retain its
            // direction and viewport until the user asks for another hit.
            const selected = fromSelection && value ? buffer.current?.selectionMatch() : undefined;
            setMatch(selected);
            setFindInfo(selected ? `Line ${selected.line.toLocaleString()}` : "");
            if (buffered && !fromSelection) void find(value, false, match?.offset);
          }}
          onFind={(backward) => void find(query, backward)}
          onClose={closeFind}
        />
      )}
      {(error || windowError) && (
        <p className="large-text-error" role="alert">
          {error || windowError}
        </p>
      )}
      {notice && <p className="large-text-notice">{notice}</p>}
      <div id="viewer-container" className="large-text-display preview-pane">
        {preview?.document && (
          <BufferedTextViewer
            key={`${revision}-${layout}-${cacheKey}`}
            ref={buffer}
            content={preview.document}
            lineBreak={preview.lineBreak}
            folds={folds}
            plain={markdownLimited}
            path={path}
            textSize={textSize}
            position={opened?.location ?? saved?.buffers[layout]}
            positionField={positionField}
            onLeave={rememberBuffer}
          />
        )}
        {preview?.firstRows && (
          <DiskTextViewer
            key={`${revision}-disk-${cacheKey}`}
            ref={disk}
            id={id}
            revision={preview.revision}
            size={preview.size}
            firstRows={preview.firstRows}
            rowCount={rowCount}
            match={match && "row" in match ? match : undefined}
            textSize={textSize}
            position={saved?.disk}
            error={windowError}
            onLeave={rememberDisk}
            onError={setWindowError}
          />
        )}
        {!preview && !error && <output className="large-text-loading">Opening file…</output>}
        {preview?.firstRows && rowCount === undefined && !windowError && (
          <output className="large-text-indexing">Indexing lines…</output>
        )}
      </div>
      <SourceReadingControls
        textSize={textSize}
        onTextZoom={onTextZoom}
        onScroll={(action) => (buffer.current ?? disk.current)?.scroll(action)}
        onSelectAll={() => {
          if (buffer.current) buffer.current.select();
          else if (disk.current?.selectVisible()) onStatus("Selected visible lines only");
          else onStatus("Wait for the visible lines to load before selecting.");
        }}
        readSelection={() => (buffer.current ?? disk.current)?.readSelection() ?? ""}
        disabled={!buffered && rowCount === undefined}
      />
    </div>
  );
}
