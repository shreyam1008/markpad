import { useState } from "react";

import { ChevronsDownUp, ChevronsUpDown } from "./icons";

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
    <fieldset className="source-navigation source-fold-controls" aria-label="JSON folding">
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
