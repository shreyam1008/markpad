import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { TextMatch, TextPage } from "../../bindings/markpad/models";
import { writeClipboard } from "../preview/clipboard";
import { highlightTextPage } from "../preview/render";
import { client } from "../workspace/client";
import { formatBytes } from "../workspace/documents";
import type { NoteInfo, SessionState } from "../workspace/types";

interface Props {
  note: NoteInfo;
  textSize: number;
  findOpen: boolean;
  onCloseFind(): void;
  onDocument(session: SessionState, status: string): Promise<void>;
  onStats(stats: string): void;
  onStatus(status: string): void;
}

interface PageView {
  page: TextPage;
  indented: boolean;
  scrollToEnd?: boolean;
  match?: TextMatch;
}

export function PagedTextViewer({
  note,
  textSize,
  findOpen,
  onCloseFind,
  onDocument,
  onStats,
  onStatus,
}: Props) {
  const { id, path } = note;
  const [view, setView] = useState<PageView>();
  const [busy, setBusy] = useState<"page" | "find" | "edit">();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [findInfo, setFindInfo] = useState("");
  const [jump, setJump] = useState("1");
  const request = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLElement>(null);
  const hit = useRef<HTMLElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const nextOffset = useRef<number>(undefined);
  const initialPage = useRef(note.viewTop);
  const page = view?.page;

  const start = useCallback((work: typeof busy) => {
    request.current?.abort();
    const active = new AbortController();
    request.current = active;
    setBusy(work);
    setError("");
    return active;
  }, []);

  const finish = useCallback((active: AbortController) => {
    if (request.current !== active) return;
    request.current = null;
    setBusy(undefined);
  }, []);

  const read = useCallback(
    async (index: number, indented: boolean, refresh = false, scrollToEnd = false) => {
      const active = start("page");
      try {
        const page = await client.textPage(id, index, indented, refresh);
        if (active.signal.aborted) return;
        setView({ page, indented: indented && page.canIndent, scrollToEnd });
        setJump(String(page.index + 1));
        setFindInfo("");
        nextOffset.current = undefined;
      } catch (error) {
        if (!active.signal.aborted) setError(String(error));
      } finally {
        finish(active);
      }
    },
    [finish, id, start],
  );

  useEffect(() => {
    void read(initialPage.current, false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [path, read]);

  useEffect(() => {
    onStats(`${formatBytes(page?.size ?? note.size)} · UTF-8 · Read-only`);
  }, [note.size, onStats, page?.size]);

  useLayoutEffect(() => {
    if (!view || !scroll.current) return;
    scroll.current.scrollTop = view.scrollToEnd ? scroll.current.scrollHeight : 0;
    hit.current?.scrollIntoView({ block: "center" });
  }, [view]);

  useEffect(() => {
    if (findOpen) findInput.current?.focus();
  }, [findOpen]);

  function cancelFind() {
    if (busy !== "find" || !request.current) return;
    const active = request.current;
    active.abort();
    finish(active);
    setFindInfo("Search cancelled");
  }

  async function find() {
    if (!query || busy) return;
    const active = start("find");
    setFindInfo("Searching…");
    try {
      const result = await client.findInText(
        id,
        query,
        nextOffset.current ?? page?.start ?? 0,
        active.signal,
      );
      if (active.signal.aborted) return;
      if (!result) {
        setFindInfo("No matches");
        return;
      }
      nextOffset.current = result.offset + new TextEncoder().encode(query).length;
      const continuation =
        result.to - result.from < query.length ? " · continues on next page" : "";
      setFindInfo(`Match at byte ${(result.offset + 1).toLocaleString()}${continuation}`);
      setView({ page: result.page, indented: false, match: result });
      setJump(String(result.page.index + 1));
    } catch (error) {
      if (!active.signal.aborted) {
        setError(String(error));
        setFindInfo("");
      }
    } finally {
      finish(active);
    }
  }

  async function edit() {
    if (busy) return;
    const active = start("edit");
    try {
      const session = await client.editTextPreview(id);
      if (!active.signal.aborted) await onDocument(session, "Large file loaded for editing");
    } catch (error) {
      if (!active.signal.aborted) setError(String(error));
    } finally {
      finish(active);
    }
  }

  function step(delta: number, scrollToEnd = false) {
    if (!page || busy) return;
    const target = page.index + delta;
    if (target >= 0 && target < page.pageCount) {
      void read(target, view.indented, false, scrollToEnd);
    }
  }

  const highlighted = useMemo(
    () => ({
      __html:
        view && !view.match ? highlightTextPage(view.page.display ?? view.page.content, path) : "",
    }),
    [path, view],
  );

  return (
    <div className="paged-text-viewer">
      <div className="paged-text-rail">
        <div className="paged-text-summary">
          <strong>Large file · Read-only preview</strong>
          {page && page.size > page.editLimit && (
            <span>Editing is available up to {page.editLimit / 1024 ** 2} MiB.</span>
          )}
          {page?.indentNotice && <span>{page.indentNotice}</span>}
        </div>
        <div className="paged-text-tools">
          {page && page.size <= page.editLimit && (
            <button
              type="button"
              className="confirm-btn primary"
              disabled={!!busy}
              onClick={() => void edit()}
            >
              {busy === "edit" ? "Loading editor…" : "Edit file"}
            </button>
          )}
          {page?.canIndent && (
            <button
              type="button"
              className="confirm-btn"
              aria-pressed={view?.indented}
              disabled={!!busy}
              onClick={() => void read(page.index, !view?.indented)}
            >
              Indent JSON
            </button>
          )}
          <button
            type="button"
            className="confirm-btn"
            disabled={!page?.content || !!busy}
            onClick={() => {
              if (!page) return;
              void writeClipboard(page.content).then(
                () => onStatus("Copied original page text"),
                () => setError("Could not copy this page."),
              );
            }}
          >
            Copy original page
          </button>
          <button
            type="button"
            className="confirm-btn"
            disabled={!!busy}
            onClick={() => void read(page?.index ?? 0, view?.indented ?? false, true)}
          >
            Refresh preview
          </button>
          <button
            type="button"
            className="confirm-btn"
            onClick={() => void client.openExternal(path).catch((error) => setError(String(error)))}
          >
            Open externally
          </button>
        </div>
      </div>
      {findOpen && (
        <form
          id="find-bar"
          className="find-rail flex items-center gap-2 px-3 py-1.5 border-b border-border-soft bg-hover"
          onSubmit={(event) => {
            event.preventDefault();
            void find();
          }}
        >
          <input
            ref={findInput}
            value={query}
            onChange={(event) => {
              cancelFind();
              setQuery(event.target.value);
              nextOffset.current = undefined;
              setFindInfo("");
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              cancelFind();
              onCloseFind();
            }}
            aria-label="Find in file (case-sensitive)"
            placeholder="Find in file (case-sensitive)…"
            className="flex-1 bg-transparent border-none outline-none text-[13px]"
          />
          <span className="text-xs text-muted" aria-live="polite">
            {findInfo}
          </span>
          {busy === "find" ? (
            <button type="button" className="confirm-btn" onClick={cancelFind}>
              Cancel search
            </button>
          ) : (
            <button type="submit" className="confirm-btn" disabled={!!busy || !query}>
              Find next
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Close find"
            onClick={() => {
              cancelFind();
              onCloseFind();
            }}
          >
            ×
          </button>
        </form>
      )}
      {error && (
        <p className="paged-text-error" role="alert">
          {error}
        </p>
      )}
      <div className="paged-text-navigation" aria-label="Text pages">
        <button
          type="button"
          className="confirm-btn"
          disabled={!page?.index || !!busy}
          onClick={() => step(-1)}
        >
          Previous page
        </button>
        <button
          type="button"
          className="confirm-btn"
          disabled={!page || page.index + 1 === page.pageCount || !!busy}
          onClick={() => step(1)}
        >
          Next page
        </button>
        {page && page.pageCount > 1 && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void read(Number(jump) - 1, view.indented);
            }}
          >
            <label>
              Page{" "}
              <input
                type="number"
                min={1}
                max={page.pageCount}
                required
                value={jump}
                onChange={(event) => setJump(event.target.value)}
              />
            </label>
            <button type="submit" className="confirm-btn" disabled={!!busy} aria-label="Go to page">
              Go
            </button>
          </form>
        )}
        <span className="paged-text-range" aria-live="polite">
          {busy === "page" || (!page && !error)
            ? "Loading page…"
            : page &&
              `Page ${page.index + 1} of ${page.pageCount.toLocaleString()} · Bytes ${page.size ? (page.start + 1).toLocaleString() : "0"}–${page.end.toLocaleString()} of ${page.size.toLocaleString()}`}
        </span>
      </div>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Page keys advance the focused reading region. */}
      <section
        ref={scroll}
        id="viewer-container"
        className="preview-pane paged-text-scroll"
        aria-label="Large file text"
        aria-busy={busy === "page"}
        // The scrollable text needs keyboard focus for reading and selecting.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        onKeyDown={(event) => {
          const target = event.currentTarget;
          if (
            event.key === "PageDown" &&
            target.scrollTop + target.clientHeight >= target.scrollHeight - 2
          ) {
            step(1);
          } else if (event.key === "PageUp" && target.scrollTop <= 0) {
            step(-1, true);
          }
        }}
      >
        {page && (
          <pre id="viewer" className="paged-text-source" style={{ fontSize: textSize }}>
            {view.match ? (
              <code className="hljs">
                {page.content.slice(0, view.match.from)}
                <mark ref={hit}>{page.content.slice(view.match.from, view.match.to)}</mark>
                {page.content.slice(view.match.to)}
              </code>
            ) : (
              <code className="hljs" dangerouslySetInnerHTML={highlighted} />
            )}
          </pre>
        )}
      </section>
    </div>
  );
}
