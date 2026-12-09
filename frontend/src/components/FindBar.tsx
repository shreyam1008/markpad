import { useEffect, useRef } from "react";

import { ChevronDown, ChevronUp, Search, X } from "./icons";

interface Props {
  query: string;
  status: string;
  caseSensitive?: boolean;
  disabled?: boolean;
  searching?: boolean;
  onChange(query: string): void;
  onFind(backward: boolean): void;
  onClose(): void;
}

export function FindBar({
  query,
  status,
  caseSensitive,
  disabled,
  searching,
  onChange,
  onFind,
  onClose,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const unavailable = disabled || !query;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function navigate(backward: boolean) {
    if (unavailable) return;
    onFind(backward);
    input.current?.focus();
  }

  return (
    <form
      id="find-bar"
      className="find-rail file-find"
      aria-label="Find in file"
      aria-busy={searching}
      onSubmit={(event) => {
        event.preventDefault();
        navigate(false);
      }}
    >
      <Search className="file-find-glyph" />
      <input
        ref={input}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && event.shiftKey) {
            event.preventDefault();
            navigate(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        aria-label={caseSensitive ? "Find in file (case-sensitive)" : "Find in file"}
        title={caseSensitive ? "Case-sensitive search" : undefined}
        placeholder="Find in file…"
      />
      <output className="file-find-status" aria-live="polite">
        {status}
      </output>
      <button
        type="button"
        className="icon-btn"
        title="Find previous (Shift+Enter)"
        aria-label="Find previous"
        disabled={unavailable}
        onClick={() => navigate(true)}
      >
        <ChevronUp />
      </button>
      <button
        type="submit"
        className="icon-btn"
        title="Find next (Enter)"
        aria-label="Find next"
        disabled={unavailable}
      >
        <ChevronDown />
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Close find (Esc)"
        aria-label="Close find"
        onClick={onClose}
      >
        <X />
      </button>
    </form>
  );
}
