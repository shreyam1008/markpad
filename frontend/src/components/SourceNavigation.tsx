import { useState } from "react";

import { DEFAULT_PREFERENCES, TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "../preferences";
import type { SourceScroll } from "../workspace/source-editor";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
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

export function SourceReadingControls({
  textSize,
  onScroll,
  onTextZoom,
  disabled,
}: {
  textSize: number;
  onScroll(action: SourceScroll): void;
  onTextZoom(direction: number): void;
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
        placeholder="Line"
        value={line}
        disabled={disabled}
        onChange={(event) => setLine(event.target.value)}
      />
      <button type="submit" className="document-action" disabled={disabled || !line}>
        Go
      </button>
    </form>
  );
}
