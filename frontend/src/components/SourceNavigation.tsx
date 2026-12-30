import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { DEFAULT_PREFERENCES, TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "../preferences";
import { shortcutLabel } from "../shortcuts";
import { parseLineJump, type SourceScroll } from "../workspace/source-editor";
import { useCopyText } from "./ClipboardFeedback";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ChevronUp,
  Ellipsis,
  Minus,
  Plus,
  Type,
} from "./icons";

// Keep the commands with the pane that owns them, including buffered and
// disk-backed previews. Neither a selection nor a mode needs another row.
type Slots = { actions: HTMLElement | null; status: HTMLElement | null };
export const DocumentSlots = createContext<Slots | null>(null);

export function DocumentTools({
  children,
  slot = "actions",
}: {
  children: ReactNode;
  slot?: keyof Slots;
}) {
  const slots = useContext(DocumentSlots);
  if (!slots) return children;
  return slots[slot] && createPortal(children, slots[slot]);
}

// Formatting opens on demand. Other document actions stay inline until
// the available pane (including sidebar and UI scale) gets too narrow.
export function DocumentMenu({ format, children }: { format?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = format ? "Format Markdown" : "More document actions";
  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function choose(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target.closest("button") : null;
      if (!target || target === trigger.current || !root.current?.contains(target)) return;
      setOpen(false);
      if (root.current.contains(document.activeElement))
        trigger.current?.focus({ preventScroll: true });
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("click", choose);
    window.addEventListener("focusin", dismiss, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("click", choose);
      window.removeEventListener("focusin", dismiss, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  return (
    <div className={format ? "format-menu" : "document-menu"} ref={root}>
      <button
        type="button"
        className="document-action menu-trigger"
        ref={trigger}
        title={title}
        aria-label={title}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {format ? (
          <>
            <Type />
            <span className="source-button-label">Format</span>
            <ChevronDown />
          </>
        ) : (
          <Ellipsis />
        )}
      </button>
      <div className="document-menu-items">{children}</div>
    </div>
  );
}

// Update only the position field during a drag, without serializing the
// selection or rerendering the workspace on cursor movement.
function createLinePosition() {
  let input: HTMLInputElement | null = null;
  let label = "";
  function update(state: EditorState) {
    const { head } = state.selection.main;
    const line = state.doc.lineAt(head);
    label = `Ln ${line.number}, Col ${head - line.from + 1}`;
    if (input) input.placeholder = label;
  }
  return {
    update,
    bind(node: HTMLInputElement | null) {
      input = node;
      if (input && label) input.placeholder = label;
    },
    extension: EditorView.updateListener.of((change) => {
      if (change.selectionSet || change.docChanged) update(change.state);
    }),
  };
}

export function useLinePosition() {
  return useMemo(() => createLinePosition(), []);
}

const scrollControls = [
  ["start", "Beginning of file", ArrowUpToLine],
  ["page-up", "Page up", ChevronUp],
  ["page-down", "Page down", ChevronDown],
  ["end", "End of file", ArrowDownToLine],
] as const;

function CopySelection({ read, select }: { read(): string; select(): void }) {
  const slot = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(false);
  const copyText = useCopyText();
  const selectAll = useEffectEvent(select);
  useEffect(() => {
    const root = slot.current?.closest(".markpad-main, .document-workspace, .large-text-viewer");
    const workspace = root?.matches(".markpad-main")
      ? root.querySelector(".document-workspace, .large-text-viewer")
      : root;
    // When focus is on a document control (even Save or the active tab),
    // the browser would select UI and only the mounted fragment of the file.
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "a" ||
        !(event.target instanceof Element) ||
        event.target.closest(
          "input, textarea, select, .cm-content, .task-document, [contenteditable=true]",
        ) ||
        (event.target !== document.body &&
          !workspace?.contains(event.target) &&
          !event.target.closest(".document-rail, .status-bar, .markpad-sidebar, .app-titlebar")) ||
        workspace?.closest("[inert]")
      )
        return;
      event.preventDefault();
      selectAll();
    };
    const update = () => {
      const input = document.activeElement;
      if (input instanceof HTMLTextAreaElement && input.id === "editor") {
        setAvailable(input.selectionStart !== input.selectionEnd);
        return;
      }
      const selection = window.getSelection();
      // Do not stringify the selection during a drag: it can span the
      // entire buffer. Only the owning pane can read the full range.
      const anchor = selection?.anchorNode;
      const pane = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest(
        ".cm-content, #viewer",
      );
      setAvailable(
        !!selection &&
          !selection.isCollapsed &&
          !!pane &&
          !!workspace?.contains(pane) &&
          pane.contains(selection.focusNode),
      );
    };
    update();
    document.addEventListener("keydown", keydown);
    document.addEventListener("selectionchange", update);
    document.addEventListener("select", update);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("select", update);
    };
  }, []);
  return (
    <div ref={slot} className="selection-action">
      {available && (
        <button
          type="button"
          className="document-action"
          aria-label="Copy selection"
          title="Copy selection"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void copyText(read(), "Copied selection", null)}
        >
          <Copy />
          <span>Copy selection</span>
        </button>
      )}
    </div>
  );
}

export function SourceReadingControls({
  textSize,
  onScroll,
  onTextZoom,
  onSelectAll,
  readSelection,
  disabled,
}: {
  textSize: number;
  onScroll(action: SourceScroll): void;
  onTextZoom(direction: number): void;
  onSelectAll(): void;
  readSelection(): string;
  disabled?: boolean;
}) {
  return (
    <DocumentTools slot="status">
      <fieldset className="source-navigation source-scroll" aria-label="Scroll document">
        {scrollControls.map(([action, label, Icon]) => (
          <button
            key={action}
            type="button"
            className="icon-btn"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={() => onScroll(action)}
          >
            <Icon />
          </button>
        ))}
      </fieldset>
      <CopySelection read={readSelection} select={onSelectAll} />
      <fieldset className="source-navigation source-zoom" aria-label="Text zoom">
        <button
          type="button"
          className="icon-btn"
          aria-label="Decrease text size"
          title="Decrease text size"
          disabled={textSize <= TEXT_SIZE_MIN}
          onClick={() => onTextZoom(-1)}
        >
          <Minus />
        </button>
        <button
          type="button"
          className="document-action source-zoom-reset"
          aria-label={`Text size ${textSize} pixels. Reset to ${DEFAULT_PREFERENCES.textSize} pixels`}
          title="Reset text size"
          onClick={() => onTextZoom(0)}
        >
          {textSize} px
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Increase text size"
          title="Increase text size"
          disabled={textSize >= TEXT_SIZE_MAX}
          onClick={() => onTextZoom(1)}
        >
          <Plus />
        </button>
      </fieldset>
    </DocumentTools>
  );
}

export function FoldControls({
  onCollapse,
  onExpand,
  disabled,
  collapsing,
}: {
  onCollapse(): void;
  onExpand(): void;
  disabled?: boolean;
  collapsing?: boolean;
}) {
  return (
    <fieldset className="source-navigation" aria-label="JSON folding">
      <button
        type="button"
        className="icon-btn"
        title="Collapse sections"
        aria-label="Collapse sections"
        disabled={disabled || collapsing}
        aria-busy={collapsing}
        onClick={onCollapse}
      >
        <ChevronsDownUp />
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Expand all"
        aria-label="Expand all"
        disabled={disabled}
        onClick={onExpand}
      >
        <ChevronsUpDown />
      </button>
    </fieldset>
  );
}

export function LineJump({
  onJump,
  disabled,
  position,
}: {
  onJump(line: number, column: number): void;
  disabled?: boolean;
  position?: ReturnType<typeof useLinePosition>;
}) {
  const [line, setLine] = useState("");
  const target = parseLineJump(line, !!position);
  const hint = position ? "Line or line:column" : "Line number";
  return (
    <DocumentTools slot="status">
      <form
        className="source-navigation source-line-jump"
        onSubmit={(event) => {
          event.preventDefault();
          if (target) onJump(target.line, target.column);
        }}
      >
        <input
          ref={position?.bind}
          inputMode={position ? "text" : "numeric"}
          required
          aria-label="Go to line"
          aria-describedby="line-jump-hint"
          aria-invalid={!!line && !target}
          title={`${hint} (${shortcutLabel("navigation.line")})`}
          placeholder={position ? undefined : "Go to line"}
          value={line}
          disabled={disabled}
          onChange={(event) => setLine(event.target.value)}
          onBlur={(event) => {
            if (event.relatedTarget !== event.currentTarget.form?.querySelector("button"))
              setLine("");
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget
              .closest(".markpad-main, .document-workspace, .large-text-viewer")
              ?.querySelector<HTMLElement>(".cm-content, .large-text-disk")
              ?.focus({ preventScroll: true });
          }}
        />
        <span id="line-jump-hint" className="sr-only">
          {hint}
        </span>
        {!line && (
          <span className="line-jump-example" aria-hidden="true">
            {position ? "12:4" : "12"}
          </span>
        )}
        <button
          type="submit"
          className="document-action"
          disabled={disabled || !target}
          onBlur={() => setLine("")}
          onMouseDown={(event) => event.preventDefault()}
        >
          Go
        </button>
      </form>
    </DocumentTools>
  );
}
