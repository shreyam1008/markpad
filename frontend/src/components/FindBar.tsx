import { useEffect, useEffectEvent, useLayoutEffect, useRef, type KeyboardEvent } from "react";

import { findTerm } from "../preview/text-blocks";
import { ChevronDown, ChevronUp, Search, X } from "./icons";

interface Props {
  request: number;
  query: string;
  status: string;
  // Large previews can have several results with the same line label.
  matchOffset?: number;
  caseSensitive?: boolean;
  onMatchCase?(enabled: boolean): void;
  readSelection(): string;
  submitOnly?: boolean;
  disabled?: boolean;
  searching?: boolean;
  onChange(query: string, fromSelection?: boolean): void;
  onFind(backward: boolean): void;
  onClose(): void;
}

export function FindBar({
  request,
  query,
  status,
  matchOffset,
  caseSensitive,
  onMatchCase,
  readSelection,
  submitOnly,
  disabled,
  searching,
  onChange,
  onFind,
  onClose,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const unavailable = disabled || !query;
  const message = status || (submitOnly && !unavailable ? "Press Enter" : "");

  // Read the document before moving focus: WebKit can clear the rendered
  // selection as soon as the input is focused. Select the controlled value
  // after it commits so the next keystroke replaces the entire search.
  const opening = useRef(false);
  const seed = useEffectEvent(() => {
    if (input.current?.form?.contains(document.activeElement)) {
      focusQuery();
      return;
    }
    const term = findTerm(readSelection());
    // An empty selection clears an old count but keeps the previous query
    // available to edit. Opening Find alone must never replace Select All.
    onChange(term, true);
    if (term && term !== query) opening.current = true;
    else focusQuery();
  });

  function focusQuery() {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }

  // Wait until all sibling document handles (including disk rows) have
  // committed. A sibling can be temporarily detached during layout effects.
  useEffect(() => {
    seed();
  }, [request]);
  useLayoutEffect(() => {
    if (!opening.current) return;
    opening.current = false;
    focusQuery();
  }, [query]);

  // At the start or end of a file the pane can't always scroll a match
  // clear of Find. Move only the overlay, and only if it covers the hit.
  useEffect(() => {
    const bar = input.current?.form;
    const pane = bar?.parentElement;
    if (!bar || !pane || !query || !status || status === "No matches" || searching) return;
    const place = () => {
      const highlight = CSS.highlights?.get("quillpane-find")?.values().next().value;
      const hits =
        highlight instanceof Range
          ? [highlight]
          : Array.from(
              pane.querySelectorAll(
                ".cm-selectedText, .textarea-find > span, mark[data-match-start=true]",
              ),
            );
      if (!hits.length) return;
      const box = bar.getBoundingClientRect();
      const covered = hits.some((hit) =>
        Array.from(hit.getClientRects()).some(
          (r) =>
            r.right > box.left && r.left < box.right && r.top < box.bottom && r.bottom > box.top,
        ),
      );
      if (covered) bar.toggleAttribute("data-below");
    };
    const observer = new ResizeObserver(place);
    observer.observe(pane);
    // The native index can locate a match before the viewer has fetched
    // its rows. Recheck once the marked row arrives, then stop observing.
    const disk = pane.querySelector(".large-text-disk");
    let pending: MutationObserver | undefined;
    if (disk && !disk.querySelector("mark[data-match-start=true]")) {
      pending = new MutationObserver(() => {
        if (!disk.querySelector("mark[data-match-start=true]")) return;
        pending?.disconnect();
        place();
      });
      pending.observe(disk, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      pending?.disconnect();
    };
  }, [matchOffset, query, request, searching, status]);

  function navigate(backward: boolean) {
    if (unavailable) return;
    onFind(backward);
    input.current?.focus();
  }

  function dismiss(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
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
          } else dismiss(event);
        }}
        aria-label={caseSensitive ? "Find in file (case-sensitive)" : "Find in file"}
        title={caseSensitive ? "Case-sensitive search" : undefined}
        placeholder="Find in file…"
        spellCheck={false}
      />
      {onMatchCase ? (
        <button
          type="button"
          className="icon-btn file-find-case"
          title="Match case"
          aria-label="Match case"
          aria-pressed={!!caseSensitive}
          onKeyDown={dismiss}
          onClick={() => {
            onMatchCase(!caseSensitive);
            input.current?.focus({ preventScroll: true });
          }}
        >
          Aa
        </button>
      ) : (
        <span className="file-find-exact" title="Large file searches are case-sensitive">
          Aa
        </span>
      )}
      <output className="file-find-status" aria-live="polite" title={message}>
        {message}
      </output>
      <button
        type="button"
        className="icon-btn"
        title="Find previous (Shift+Enter)"
        aria-label="Find previous"
        onKeyDown={dismiss}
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
        onKeyDown={dismiss}
        disabled={unavailable}
      >
        <ChevronDown />
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Close find (Esc)"
        aria-label="Close find"
        onKeyDown={dismiss}
        onClick={onClose}
      >
        <X />
      </button>
    </form>
  );
}
