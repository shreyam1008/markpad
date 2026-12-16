import { useEffect, useEffectEvent, useRef, useState } from "react";

import { DEFAULT_PREFERENCES, TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "../preferences";
import { shortcutLabel } from "../shortcuts";
import type { SourceScroll } from "../workspace/source-editor";
import { useCopyText } from "./ClipboardFeedback";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ChevronUp,
  Minus,
  Plus,
} from "./icons";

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
    const workspace = slot.current?.closest(".document-workspace, .large-text-viewer");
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
          !event.target.closest(".document-rail, .format-rail, .markpad-sidebar, .app-titlebar")) ||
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
    <div className="source-rail source-reading-controls">
      <fieldset className="source-navigation" aria-label="Scroll document">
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
      <fieldset className="source-navigation" aria-label="Text zoom">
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
    </div>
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

export function LineJump({ onJump, disabled }: { onJump(line: number): void; disabled?: boolean }) {
  const [line, setLine] = useState("");
  return (
    <form
      className="source-navigation source-line-jump"
      onSubmit={(event) => {
        event.preventDefault();
        const target = Number(line);
        if (Number.isSafeInteger(target) && target > 0) onJump(target);
      }}
    >
      <input
        inputMode="numeric"
        pattern="[0-9]+"
        required
        aria-label="Go to line"
        title={`Go to line (${shortcutLabel("navigation.line")})`}
        placeholder="Line"
        value={line}
        disabled={disabled}
        onChange={(event) => setLine(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget
            .closest(".document-workspace, .large-text-viewer")
            ?.querySelector<HTMLElement>(".cm-content, .large-text-disk")
            ?.focus({ preventScroll: true });
        }}
      />
      <button type="submit" className="document-action" disabled={disabled || !line}>
        Go
      </button>
    </form>
  );
}
