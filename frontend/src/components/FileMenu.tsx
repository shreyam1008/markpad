import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";

import { clampFloatingPosition, type Point } from "../ui/floating";
import type { NoteInfo, RecentInfo, SessionState } from "../workspace/types";
import { FileBadge } from "./FileBadge";
import { Copy, FileText, FolderOpen, Info, Link, Pencil, Save, Star, Trash2, X } from "./icons";

type Target =
  | { source: "open" | "favorite"; note: NoteInfo }
  | { source: "recent"; note: RecentInfo };

export interface FileMenuRequest extends Point {
  target: Target;
  opener: HTMLElement;
}

// A recovery write refreshes all document objects. Keep focus and placement
// unless the target disappeared or the set of actions changed.
export function keepFileMenu(request: FileMenuRequest | undefined, session: SessionState) {
  if (!request) return;
  const { target } = request;
  if (target.source === "recent") {
    const recent = session.recents.find((item) => item.path === target.note.path);
    return recent && recent.missing === target.note.missing ? request : undefined;
  }
  const items = target.source === "open" ? session.notes : session.favorites;
  const current = items.find((item) => item.id === target.note.id);
  return current && current.path === target.note.path && current.star === target.note.star
    ? request
    : undefined;
}

export function fileMenuTrigger(target: Target, show: (request: FileMenuRequest) => void) {
  return {
    onContextMenu(event: MouseEvent<HTMLElement>) {
      event.preventDefault();
      const row = event.currentTarget;
      const opener =
        row.querySelector<HTMLElement>(".note-open, .document-info") ??
        row.querySelector<HTMLElement>("button:enabled") ??
        row;
      show({ target, opener, x: event.clientX, y: event.clientY });
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      if (event.repeat) return;
      const opener = event.target instanceof HTMLElement ? event.target : event.currentTarget;
      const rect = opener.getBoundingClientRect();
      show({ target, opener, x: rect.left, y: rect.bottom });
    },
  };
}

interface Props {
  request: FileMenuRequest;
  scale: number;
  activeId: string;
  onDismiss(): void;
  onActivate(id: string): void;
  onOpenPath(path: string): void;
  onToggleStar(id: string): void;
  onRemoveFavorite(id: string): void;
  onRemoveRecent(path: string): void;
  onInfo(note: NoteInfo): void;
  onFolder(path: string): void;
  onCopy(text: string, message: string): void;
  onSaveAs?: () => void;
  onRename(note: NoteInfo): void;
  onClose(note: NoteInfo): void;
  onDelete(note: NoteInfo): void;
}

export function FileMenu(props: Props) {
  const { request, onDismiss, scale } = props;
  const { target, opener } = request;
  const { path, title, kind } = target.note;
  const open = target.source === "open" ? target.note : undefined;
  const favorite = target.source === "favorite" ? target.note : undefined;
  const missing = target.source === "recent" && target.note.missing;
  const name = path || open?.taskBoard ? title : "Untitled draft";
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Point>();

  useLayoutEffect(() => {
    const element = menu.current!;
    const bounds = element.getBoundingClientRect();
    setPosition(
      clampFloatingPosition(request, bounds, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
    const outside = (event: Event) => {
      if (!(event.target instanceof Node && element.contains(event.target))) onDismiss();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("focusin", outside, true);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("blur", onDismiss);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("focusin", outside, true);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("blur", onDismiss);
    };
  }, [request, scale, onDismiss]);

  useLayoutEffect(() => {
    if (position) menu.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [position]);

  function dismiss() {
    onDismiss();
    opener.focus({ preventScroll: true });
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const items = Array.from(event.currentTarget.querySelectorAll("button"));
    const index = items.findIndex((item) => item === document.activeElement);
    const last = items.length - 1;
    let next = index;
    // WebKitGTK reports Shift+Tab as "Unidentified" with code "Tab".
    switch (event.code === "Tab" ? "Tab" : event.key) {
      case "ArrowDown":
        next = index === last ? 0 : index + 1;
        break;
      case "ArrowUp":
        next = index <= 0 ? last : index - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      case "Tab":
      case "Escape":
        event.stopPropagation();
        event.preventDefault();
        dismiss();
        return;
      default:
        return;
    }
    event.preventDefault();
    items[next]?.focus();
  }

  function action(Icon: typeof Info, label: string, run: () => void, danger = false) {
    return (
      <button
        className="ctx-item"
        type="button"
        role="menuitem"
        tabIndex={-1}
        data-danger={danger || undefined}
        onClick={() => {
          dismiss();
          run();
        }}
      >
        <Icon />
        <span>{label}</span>
      </button>
    );
  }

  // Pointer coordinates and the viewport are unscaled. Zoom only the contents
  // so the outer box is measured and positioned in that same coordinate space.
  return createPortal(
    <div
      className="context-menu"
      ref={menu}
      role="menu"
      tabIndex={-1}
      aria-label={`Actions for ${name}`}
      style={{
        left: position?.x ?? 0,
        top: position?.y ?? 0,
        visibility: position ? "visible" : "hidden",
      }}
      onKeyDown={navigate}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="file-menu-content" style={{ zoom: scale }}>
        <div className="file-menu-heading" aria-hidden="true" title={path || name}>
          <FileBadge path={path} kind={kind} taskBoard={open?.taskBoard} />
          <strong>{name}</strong>
        </div>
        {!open && !missing && action(FileText, "Open file", () => props.onOpenPath(path))}
        {open &&
          open.id !== props.activeId &&
          action(FileText, path ? "Switch to file" : "Switch to draft", () =>
            props.onActivate(open.id),
          )}
        {open &&
          open.id === props.activeId &&
          props.onSaveAs &&
          action(Save, "Save as…", props.onSaveAs)}
        {open && action(Info, "File information", () => props.onInfo(open))}
        {open &&
          path &&
          action(Star, open.star ? "Remove from favorites" : "Add to favorites", () =>
            props.onToggleStar(open.id),
          )}
        {path && (
          <>
            {(open || !missing) && <hr />}
            {action(FolderOpen, "Open containing folder", () => props.onFolder(path))}
            {action(Copy, "Copy file name", () => props.onCopy(title, "Copied file name"))}
            {action(Link, "Copy file path", () => props.onCopy(path, "Copied file path"))}
            {open && action(Pencil, "Rename…", () => props.onRename(open))}
          </>
        )}
        <hr />
        {favorite &&
          action(Star, "Remove from favorites", () => props.onRemoveFavorite(favorite.id))}
        {target.source === "recent" &&
          action(X, "Remove from recent", () => props.onRemoveRecent(path))}
        {open && action(X, path ? "Close file" : "Close draft", () => props.onClose(open))}
        {open &&
          action(Trash2, path ? "Delete file…" : "Delete draft…", () => props.onDelete(open), true)}
      </div>
    </div>,
    document.body,
  );
}
