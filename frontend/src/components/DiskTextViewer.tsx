import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import type { TextMatch, TextRow, TextRows } from "../../bindings/markpad/models";
import { diskSelection } from "../preview/clipboard";
import { client } from "../workspace/client";
import { sourceScrollTarget, type SourceScroll } from "../workspace/source-editor";
import { useCopyText } from "./ClipboardFeedback";

const readAhead = 32;
const renderMargin = 8;
// The OS webviews cap element heights. Above this size, map the scrollbar
// proportionally and keep the rendered rows at their actual pixel height.
const maxScrollHeight = 7_000_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
const emptyRows: readonly TextRow[] = [];

export interface DiskPosition {
  topRow: number;
  left: number;
}

export interface DiskTextHandle {
  visibleOffset(): number;
  visibleText(): string | undefined;
  readSelection(): string;
  selectVisible(): boolean;
  goToRow(row: number): void;
  scroll(action: SourceScroll): void;
  focus(): void;
}

interface Props {
  id: string;
  revision: number;
  size: number;
  firstRows: TextRows;
  rowCount?: number;
  match?: TextMatch;
  textSize: number;
  position?: DiskPosition;
  error: string;
  onLeave(position: DiskPosition): void;
  onError(message: string): void;
}

function rowText(row: TextRow) {
  return row.text.replace(/(?:\r\n|[\r\n])$/, "");
}

const DiskRow = memo(function DiskRow({ row, match }: { row: TextRow; match?: TextMatch }) {
  const text = rowText(row);
  let from = 0;
  let to = 0;
  if (match && row.offset < match.end && row.end > match.offset) {
    const bytes = encoder.encode(text);
    from = decoder.decode(bytes.subarray(0, Math.max(0, match.offset - row.offset))).length;
    to = decoder.decode(bytes.subarray(0, match.end - row.offset)).length;
  }
  return (
    <div className="large-text-line">
      <span className="large-text-line-number" aria-hidden="true">
        {row.continuation ? "↳" : row.line}
      </span>
      <code>
        {to > from ? (
          <>
            {text.slice(0, from)}
            <mark data-match-start={!!match && match.offset >= row.offset}>
              {text.slice(from, to)}
            </mark>
            {text.slice(to)}
          </>
        ) : (
          text
        )}
      </code>
    </div>
  );
});

export const DiskTextViewer = forwardRef<DiskTextHandle, Props>(function DiskTextViewer(
  { id, revision, size, firstRows, rowCount, match, textSize, position, error, onLeave, onError },
  ref,
) {
  const scroller = useRef<HTMLElement>(null);
  const copyText = useCopyText();
  const rowMeasure = useRef<HTMLSpanElement>(null);
  const initialPosition = useRef(position);
  const restored = useRef(false);
  const restoredX = useRef(false);
  const centered = useRef<TextMatch>(undefined);
  const revealed = useRef<TextMatch>(undefined);
  const previousGeometry = useRef<{ rowHeight: number; ratio: number }>(undefined);
  const [loaded, setLoaded] = useState(firstRows);
  const [scrollTop, setScrollTop] = useState(0);
  const [dimensions, setDimensions] = useState({ height: 0, rowHeight: 1 });
  const { height, rowHeight } = dimensions;
  const rows = loaded.rows ?? emptyRows;
  const total = rowCount ?? firstRows.rows?.length ?? 0;
  const logicalHeight = total * rowHeight;
  const physicalHeight = Math.min(maxScrollHeight, logicalHeight);
  const ratio =
    logicalHeight > maxScrollHeight
      ? (logicalHeight - height) / Math.max(1, physicalHeight - height)
      : 1;
  const logicalTop = scrollTop * ratio;
  const first = Math.min(Math.max(0, total - 1), Math.floor(logicalTop / rowHeight));
  const through = Math.min(total, Math.ceil((logicalTop + height) / rowHeight));
  const firstRendered = Math.max(loaded.first, first - renderMargin);
  const lastRendered = Math.min(loaded.first + rows.length, through + renderMargin);
  // Fetch on approach to a window edge. Align requests so small scrolls
  // within one stride don't cancel the same pending read.
  const requestStart = Math.max(0, Math.floor(first / readAhead) * readAhead - 2 * readAhead);
  const requestCount = Math.min(
    total - requestStart,
    Math.ceil(height / rowHeight) + 5 * readAhead + 1,
  );
  const needsWindow =
    rowCount !== undefined &&
    requestCount > 0 &&
    (loaded.first > Math.max(0, first - readAhead) ||
      loaded.first + rows.length < Math.min(total, through + readAhead));

  useLayoutEffect(() => {
    const element = scroller.current;
    const probe = rowMeasure.current;
    if (!element || !probe) return;
    const measure = () => {
      const rowHeight = parseFloat(getComputedStyle(element).lineHeight) || textSize;
      const height = element.clientHeight;
      setDimensions((previous) =>
        previous.height === height && previous.rowHeight === rowHeight
          ? previous
          : { height, rowHeight },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(probe);
    measure();
    return () => observer.disconnect();
  }, [textSize]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !height) return;
    const previous = previousGeometry.current;
    previousGeometry.current = { rowHeight, ratio };

    let topRow: number | undefined;
    if (previous && (previous.rowHeight !== rowHeight || previous.ratio !== ratio)) {
      topRow = (scrollTop * previous.ratio) / previous.rowHeight;
    }
    if (rowCount !== undefined && !restored.current) {
      topRow = initialPosition.current?.topRow ?? topRow;
      restored.current = true;
    }
    if (match && centered.current !== match) {
      centered.current = match;
      topRow = match.row - height / (2 * rowHeight);
    }
    if (topRow !== undefined) {
      element.scrollTop = Math.max(0, (topRow * rowHeight) / ratio);
      setScrollTop(element.scrollTop);
    }
  }, [height, match, ratio, rowCount, rowHeight, scrollTop]);

  useLayoutEffect(() => {
    const element = scroller.current;
    const saved = initialPosition.current;
    if (
      element &&
      saved &&
      restored.current &&
      !restoredX.current &&
      first >= firstRendered &&
      first < lastRendered &&
      scrollTop === element.scrollTop
    ) {
      element.scrollLeft = saved.left;
      restoredX.current = true;
    }
    if (!element || !match || revealed.current === match) return;
    const hit = element.querySelector<HTMLElement>('mark[data-match-start="true"]');
    if (!hit) return;
    revealed.current = match;
    const bounds = element.getBoundingClientRect();
    const rect = hit.getBoundingClientRect();
    const gutter =
      hit.closest(".large-text-line")?.firstElementChild?.getBoundingClientRect().width ?? 0;
    if (rect.left < bounds.left + gutter || rect.right > bounds.left + element.clientWidth) {
      element.scrollLeft += rect.left - bounds.left - gutter;
    }
  }, [first, firstRendered, lastRendered, loaded, match, scrollTop]);

  useEffect(() => {
    if (!needsWindow) return;
    const request = new AbortController();
    void client.textRows(id, revision, requestStart, requestCount, request.signal).then(
      (window) => {
        if (request.signal.aborted) return;
        setLoaded(window);
        onError("");
      },
      (error: unknown) => {
        if (!request.signal.aborted) onError(String(error));
      },
    );
    return () => request.abort();
  }, [id, needsWindow, onError, requestCount, requestStart, revision]);

  useEffect(() => {
    const element = scroller.current;
    if (!element || ratio === 1) return;
    // A wheel step reads the same number of lines even when the scrollbar is
    // compressed. Dragging the native thumb still seeks across the whole file.
    let desired = element.scrollTop;
    let previous = desired;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (previous !== element.scrollTop) desired = element.scrollTop;
      const unit = event.deltaMode === 1 ? rowHeight : event.deltaMode === 2 ? height : 1;
      desired = Math.max(
        0,
        Math.min(physicalHeight - height, desired + (event.deltaY * unit) / ratio),
      );
      element.scrollTop = desired;
      previous = element.scrollTop;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [height, physicalHeight, ratio, rowHeight]);

  const readPosition = useRef<() => DiskPosition | undefined>(() => undefined);
  useLayoutEffect(() => {
    readPosition.current = () => {
      const element = scroller.current;
      if (!element || (initialPosition.current && !restored.current)) return undefined;
      return { topRow: (element.scrollTop * ratio) / rowHeight, left: element.scrollLeft };
    };
  }, [ratio, rowHeight]);
  useLayoutEffect(
    () => () => {
      const saved = readPosition.current();
      if (saved) onLeave(saved);
    },
    [onLeave],
  );
  const scrollPage = useCallback(
    (element: HTMLElement, action: SourceScroll) => {
      const page = Math.max(1, Math.max(rowHeight, element.clientHeight - rowHeight) / ratio);
      element.scrollTop = sourceScrollTarget(action, element.scrollTop, page, element.scrollHeight);
    },
    [ratio, rowHeight],
  );

  const rendered =
    lastRendered > firstRendered
      ? rows.slice(firstRendered - loaded.first, lastRendered - loaded.first)
      : [];
  function readSelection() {
    return scroller.current ? diskSelection(scroller.current, rendered, window.getSelection()) : "";
  }

  useImperativeHandle(ref, () => ({
    readSelection,
    selectVisible() {
      // The DOM also includes a margin of offscreen rows in both directions.
      // Select exactly the source rows included by Copy viewport.
      const pane = scroller.current;
      const codes = pane?.querySelectorAll(".large-text-line code");
      const start = codes?.[first - firstRendered];
      const end = codes?.[through - firstRendered - 1];
      const selection = window.getSelection();
      if (!pane || !start || !end || !selection) return false;
      pane.focus({ preventScroll: true });
      const range = document.createRange();
      range.setStartBefore(start);
      range.setEndAfter(end);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    },
    visibleOffset: () => rows[first - loaded.first]?.offset ?? 0,
    visibleText: () => {
      if (first < loaded.first || through > loaded.first + rows.length) return undefined;
      return rows
        .slice(first - loaded.first, through - loaded.first)
        .map((row) => row.text)
        .join("");
    },
    goToRow(row) {
      const element = scroller.current;
      if (!element) return;
      element.scrollTop = Math.max(0, (row * rowHeight - height / 2) / ratio);
      element.scrollLeft = 0;
      element.focus();
    },
    scroll(action) {
      if (scroller.current) scrollPage(scroller.current, action);
    },
    focus: () => scroller.current?.focus(),
  }));

  const loading = !error && !rendered.length && needsWindow;
  function copySelection(event: { preventDefault(): void; clipboardData?: DataTransfer }) {
    const root = scroller.current;
    if (!root) return;
    const selection = window.getSelection();
    if (!selection?.anchorNode || !root.contains(selection.anchorNode)) return;
    event.preventDefault();
    void copyText(readSelection(), "Copied selection", event.clipboardData ?? null);
  }
  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- The reading region supports keyboard scrolling. */}
      <section
        ref={scroller}
        id="viewer"
        className="large-text-disk"
        aria-label="Large file preview"
        aria-busy={loading}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        style={
          {
            "--markpad-text-size": `${textSize}px`,
            "--large-text-gutter": `${String(size).length + 2}ch`,
          } as CSSProperties
        }
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onCopy={copySelection}
        onCut={copySelection}
        onKeyDown={(event) => {
          if (event.shiftKey || event.altKey || event.defaultPrevented) return;
          const pane = event.currentTarget;
          if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            scrollPage(pane, event.key === "Home" ? "start" : "end");
          } else if (event.ctrlKey || event.metaKey) {
            const key = event.key.toLowerCase();
            if (key === "c" || key === "x") copySelection(event);
            return;
          } else if (event.key === "PageDown" || event.key === "PageUp") {
            event.preventDefault();
            scrollPage(pane, event.key === "PageDown" ? "page-down" : "page-up");
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            pane.scrollTop += (event.key === "ArrowDown" ? 1 : -1) * Math.max(1, rowHeight / ratio);
          }
        }}
      >
        <div className="large-text-space" style={{ height: physicalHeight }}>
          <span ref={rowMeasure} className="large-text-measure" aria-hidden="true">
            &nbsp;
          </span>
          <div
            className="large-text-window"
            style={{ top: scrollTop + firstRendered * rowHeight - logicalTop }}
          >
            {rendered.map((row) => (
              <DiskRow
                key={row.offset}
                row={row}
                match={
                  match && row.offset < match.end && row.end > match.offset ? match : undefined
                }
              />
            ))}
          </div>
        </div>
      </section>
      {loading && <output className="large-text-loading">Loading lines…</output>}
    </>
  );
});
