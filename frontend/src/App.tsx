import { useHotkeys, useKeyHold } from "@tanstack/react-hotkeys";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { PRODUCT_NAME, SOURCE_URL, VERSION } from "./brand";
import { AppTitlebar } from "./components/AppTitlebar";
import { useCopyText } from "./components/ClipboardFeedback";
import { CloseDialog } from "./components/CloseDialog";
import { CommandPalette, type PaletteAction, type PaletteScope } from "./components/CommandPalette";
import { DeleteDialog, type DeleteTarget } from "./components/DeleteDialog";
import {
  DocumentWorkspace,
  type DocumentPosition,
  type DocumentWorkspaceHandle,
} from "./components/DocumentWorkspace";
import { HelpContent } from "./components/HelpContent";
import { HistoryPanel } from "./components/HistoryPanel";
import {
  Bold,
  Code2,
  Columns2,
  Kanban,
  Copy,
  Eye,
  FolderOpen,
  ImageIcon,
  Info,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  LockKeyhole,
  Minus,
  Pencil,
  Quote,
  Redo2,
  RotateCcw,
  Save,
  SquarePen,
  Star,
  Strikethrough,
  Table2,
  Trash2,
  Undo2,
  X,
} from "./components/icons";
import { LargeTextViewer, type TextPreviewMemory } from "./components/LargeTextViewer";
import { ProductTour } from "./components/ProductTour";
import { QuitDialog } from "./components/QuitDialog";
import { SettingsPanel } from "./components/SettingsPanel";
import { Sidebar } from "./components/Sidebar";
import { DocumentMenu, DocumentSlots } from "./components/SourceNavigation";
import {
  applyPreferencesToDocument,
  DEFAULT_PREFERENCES,
  initialPreferences,
  savePreferences,
  subscribeSystemTheme,
  systemPrefersDark,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  type Preferences,
} from "./preferences";
import { createHotkeyDefinitions, shortcutLabel } from "./shortcuts";
import { useDialogFocus } from "./ui/dialog-focus";
import { clampFloatingPosition } from "./ui/floating";
import { client } from "./workspace/client";
import {
  availableViews,
  fileType,
  formatBytes,
  isReadOnly,
  toolbarViews,
  viewLabel,
} from "./workspace/documents";
import type { SourceLocation } from "./workspace/source-editor";
import { initialWorkspaceState, workspaceReducer } from "./workspace/state";
import { TASK_BOARD_TEMPLATE } from "./workspace/tasks";
import { TextPreviewCache } from "./workspace/text-preview";
import type {
  DraftFormat,
  FileInfo,
  NoteInfo,
  OutlineItem,
  SessionState,
  ViewMode,
} from "./workspace/types";

type Modal =
  | { kind: "rename"; note: NoteInfo }
  | { kind: "info"; info: FileInfo; storage: string }
  | { kind: "help" }
  | { kind: "about" }
  | { kind: "changelog" };

interface ContextMenuState {
  note: NoteInfo;
  x: number;
  y: number;
  placed: boolean;
}

function ModalLayer({
  modal,
  onClose,
  onRename,
  onOpenFolder,
  onAbout,
  onChangelog,
  onTour,
  onBeforeInstall,
}: {
  modal?: Modal;
  onClose(): void;
  onRename(note: NoteInfo, name: string): void;
  onOpenFolder(path: string): void;
  onAbout(): void;
  onChangelog(): void;
  onTour(): void;
  onBeforeInstall?(): Promise<void>;
}) {
  const [name, setName] = useState(modal?.kind === "rename" ? modal.note.title : "");
  const dialog = useDialogFocus<HTMLDialogElement>(!!modal, onClose);
  if (!modal) return null;

  let title = "";
  let body: React.ReactNode;
  if (modal.kind === "rename") {
    title = "Rename file";
    body = (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onRename(modal.note, name);
        }}
      >
        <label htmlFor="rename-input" className="block mb-1.5 text-[11px] font-bold text-muted">
          File name
        </label>
        <input
          id="rename-input"
          data-dialog-focus
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="w-full border border-border rounded-lg bg-editor px-3 py-2 text-[13px] outline-none"
        />
        <p className="my-2 text-[11px] text-muted">
          The file stays in the same folder. Changing the extension changes how {PRODUCT_NAME} opens
          it.
        </p>
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" className="confirm-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="confirm-btn primary">Rename</button>
        </div>
      </form>
    );
  } else if (modal.kind === "info") {
    title = "File information";
    const rows = [
      ["Name", modal.info.name],
      ["Type", modal.info.label],
      ["Size", formatBytes(modal.info.size)],
      ["Modified", modal.info.modified || "Unknown"],
      ["Path", modal.info.path || "Not saved"],
      ["Storage", modal.storage],
    ];
    body = (
      <>
        <table className="w-full border-collapse">
          {rows.map(([label, value]) => (
            <tbody key={label}>
              <tr>
                <td className="p-1.5 text-muted align-top">{label}</td>
                <td className="p-1.5 break-all">{value}</td>
              </tr>
            </tbody>
          ))}
        </table>
        {modal.info.path && (
          <div className="mt-3 text-center">
            <button className="confirm-btn primary" onClick={() => onOpenFolder(modal.info.path)}>
              Open Folder
            </button>
          </div>
        )}
      </>
    );
  } else if (modal.kind === "help") {
    title = "Help & updates";
    body = (
      <HelpContent
        onAbout={onAbout}
        onChangelog={onChangelog}
        onTour={onTour}
        onBeforeInstall={onBeforeInstall}
      />
    );
  } else if (modal.kind === "changelog") {
    title = "Changelog";
    body = (
      <div className="space-y-3">
        <section>
          <h3 className="font-bold">0.15.7 · Finding your place</h3>
          <p>
            Select text to start Find, match case, or jump to a line and column like 12:4. Reopen
            closed files from More and search shortcuts in Settings. Markdown keeps Editor, Split
            and Preview on the toolbar. For the old Source view, choose More → View raw Markdown.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.6 · More room to read</h3>
          <p>
            Viewer and Source hide the editing caret and current-line highlight. Click the line and
            column in the status bar to jump to a line. Page controls, Copy selection and zoom share
            that bar. Markdown formatting opens from the document bar, and Find opens over the page
            so the text stays in place.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.5 · Selection and editing</h3>
          <p>
            Drag across lines to see the full selection. Copy shows a confirmation. Switch to Editor
            to type where you clicked in Viewer. Typing in large text and JSON files is faster, and
            Find now works in rendered Markdown. Tab indents selected Markdown lines without
            replacing them. Undo and Redo follow recent edits across tabs.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.4 · Text and JSON views</h3>
          <p>
            Edit or read TXT and JSON with line numbers, find, line jumps, and shared page and
            text-size controls. Format JSON changes the draft in one undoable edit; Indent JSON
            changes only the Viewer display.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.3 · Faster source reading</h3>
          <p>
            Use wider source scrollbars, page and file-end controls, and text zoom that keeps your
            place. Fold common source formats offline and use Markdown’s read-only Source view.
            Recently used previews switch faster when their contents are unchanged.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.2 · Continuous large-file viewing</h3>
          <p>
            Scroll through large files without page breaks, jump to a line, or find the next or
            previous match. Collapse nested JSON objects and arrays in previews and in the JSON
            editor. Preview loading avoids an extra copy of the file, and indentation remains
            display-only.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.1 · Large files open faster</h3>
          <p>
            Page through large text files, search the whole file, and indent JSON without changing
            the source. Edit supported files up to 8 MiB. Quillpane explains when a file can't be
            opened or edited.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.15.0 · Native runtime upgrade</h3>
          <p>
            Quillpane now uses Wails 3 and the system webview. Notes, settings, recovery drafts, and
            history keep their existing storage. Large heading-heavy Markdown previews render
            sooner, and diagrams load on demand on Linux and Windows.
          </p>
          <p>
            Turn on Smart quotes in Settings → Writing to type curly quotation marks and
            apostrophes. The Linux AppImage launches again.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.14.4 · Safer reloads & updates</h3>
          <p>
            See when an open file changes outside Quillpane, keep editing safely or reload the disk
            version with both drafts preserved in History. Verified Windows and Linux updates now
            hand off cleanly after documents are saved.
          </p>
          <h3 className="font-bold">0.14.3 · Simple task filters</h3>
          <p>
            Filter cards in place with highlighted matches and compact All, Open and Done pills. No
            search sidebar or completion dropdown.
          </p>
          <h3 className="font-bold">0.14.2 · Smoother task boards</h3>
          <p>
            Ubuntu task dragging and column reordering now work across controls and empty columns.
            Collapsed headers keep their vertical labels and counts contained. Clearer category
            headers, full-card tints and reserved action space keep wrapped titles readable.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.14.1 · A place for your tasks</h3>
          <p>
            Plan in a Markdown file with List, Board and Calendar. Move and collapse columns, choose
            tags, set dates and times, customize category and tag colors, search with highlights,
            and use right-click actions. Updated build tools and bounded large-file rendering keep
            the app local and responsive.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.8 · A clearer home</h3>
          <p>
            Help now starts with installed and latest versions, with a named release badge, update
            controls, guided tour, local data location, and project and creator links.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.6 · Everyday refinements</h3>
          <p>
            Help now includes a detailed guided tour. Split panes scroll together with an off
            switch. File symbols and colors make types easier to identify. Syntax support is
            improved. Folder workspaces and their commands have been removed; open and save
            individual files as usual.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.5 · Help & updates</h3>
          <p>
            Help is visible in the title bar and Settings. Check installed/latest versions and
            download verified updates with progress. All release packages share one version; the
            website and app use the original product icon.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.4</h3>
          <p>
            Preview selections copy through the native clipboard without changing the document. Help
            now checks for releases and opens update downloads with installation guidance.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.3</h3>
          <p>
            Quillpane becomes the public product name and canonical web address while the Markpad
            executable, local data contract, package identifiers, release URLs, and existing logo
            remain compatible for upgrades.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.2</h3>
          <p>
            Cleaner native Linux chrome removes the duplicate GTK application menu, adds a subtle
            frameless-window edge, and sharpens the window controls while preserving the Windows
            presentation.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.1</h3>
          <p>
            A WebKitGTK-safe production bundle fixes blank Linux windows with no launch flags, and
            an automated native-window smoke test verifies visible application content before every
            release.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.13.0</h3>
          <p>
            Lightweight CodeMirror editing with lazy language modes and incremental history, bounded
            relative-image loading for saved Markdown files, prose-first source wrapping, and exact
            navigation through wrapped notes.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.12.0</h3>
          <p>
            Responsive code and plain-text viewers, local overflow containment, unified keyboard
            settings, interface scale controls, improved dark-theme contrast, and fresh product
            screenshots.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.11.0</h3>
          <p>
            A strict design system, custom window chrome, clearer selection, stable overlays,
            Git-style history diffs, modern Markdown and Mermaid diagrams, improved syntax themes,
            viewport-safe menus, consistent confirmation dialogs, and unified product assets.
          </p>
        </section>
        <section>
          <h3 className="font-bold">0.10.0</h3>
          <p>
            Typed React workspace, Workspace Lite folder browsing, fast file and whole-folder
            search, exact match selection, external-change save protection, quick draft filing, and
            confirmed on-disk deletion.
          </p>
        </section>
        <section>
          <h3 className="font-bold">Eklavya</h3>
          <p>
            Scroll-position memory, expanded syntax highlighting, version history, and performance
            improvements.
          </p>
        </section>
        <section>
          <h3 className="font-bold">Dhruva</h3>
          <p>Single instance, image preview, file information, and rich context actions.</p>
        </section>
      </div>
    );
  } else {
    title = `About ${PRODUCT_NAME}`;
    body = (
      <div className="space-y-2">
        <p>
          <strong>{PRODUCT_NAME}</strong>
        </p>
        <p className="text-muted">Version {VERSION}</p>
        <p>A tiny local notepad built with Go, Wails, React, and the operating system webview.</p>
        <p>No Electron, cloud, telemetry, or runtime network dependency.</p>
        <p>
          <a
            href={SOURCE_URL}
            className="text-accent underline"
            onClick={(event) => {
              event.preventDefault();
              void client.openURL(event.currentTarget.href);
            }}
          >
            GitHub
          </a>{" "}
          · MIT License · by Shreyam Adhikari
        </p>
      </div>
    );
  }
  return (
    <div
      role="presentation"
      className="modal-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <dialog
        ref={dialog}
        open
        aria-modal="true"
        aria-labelledby="modal-title"
        className="modal-card"
        data-modal-kind={modal.kind}
      >
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button aria-label="Close dialog" className="modal-close" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="modal-body">{body}</div>
      </dialog>
    </div>
  );
}

type AppActions = Record<string, () => void | Promise<void>>;

// Keep a single set of hotkeys and native subscriptions. Both dispatch to
// the last committed render, including its dialog and document state.
function useShortcutRunner(actions: AppActions) {
  const current = useRef(actions);
  useLayoutEffect(() => {
    current.current = actions;
  });
  return useCallback((name: string) => {
    if (!Object.hasOwn(current.current, name)) return;
    // The workspace owns the save-conflict dialog and task manager.
    if (
      name !== "dismiss" &&
      document.querySelector(".save-conflict-card, .task-manager-dialog[open]")
    )
      return;
    void current.current[name]();
  }, []);
}

function App() {
  const [state, dispatch] = useReducer(workspaceReducer, initialWorkspaceState);
  const [previewMemory] = useState(() => new Map<string, TextPreviewMemory>());
  const [previewCache] = useState(() => new TextPreviewCache());
  const [positions] = useState(() => new Map<string, DocumentPosition>());
  useEffect(() => {
    const open = new Set(
      state.session.notes.filter((note) => note.previewOnly).map((note) => note.id),
    );
    for (const id of previewMemory.keys()) {
      if (!open.has(id)) previewMemory.delete(id);
    }
    previewCache.retain(open);
    const allOpen = new Set(state.session.notes.map((note) => note.id));
    for (const id of positions.keys()) {
      if (!allOpen.has(id)) positions.delete(id);
    }
  }, [positions, previewCache, previewMemory, state.session.notes]);
  const [startupError, setStartupError] = useState("");
  const [openError, setOpenError] = useState("");
  const [activeDirty, setActiveDirty] = useState(false);
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null);
  const [statusSlot, setStatusSlot] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(
    () => ({ actions: actionSlot, status: statusSlot }),
    [actionSlot, statusSlot],
  );
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [stats, setStats] = useState("");
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storagePath, setStoragePath] = useState("Available in the desktop app");
  // A second Find from the document should pick up a new selection, even
  // when the bar is already open. Zero means the bar is closed.
  const [findRequest, setFindRequest] = useState(0);
  const closeFind = useCallback(() => setFindRequest(0), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteScope, setPaletteScope] = useState<PaletteScope>("all");
  const [modal, setModal] = useState<Modal>();
  const [contextMenu, setContextMenu] = useState<ContextMenuState>();
  const [closeCandidate, setCloseCandidate] = useState<NoteInfo>();
  const [quitDirtyCount, setQuitDirtyCount] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [preferences, setPreferences] = useState<Preferences>(initialPreferences);
  const prefersDark = useSyncExternalStore(subscribeSystemTheme, systemPrefersDark, () => false);
  const workspace = useRef<DocumentWorkspaceHandle>(null);
  const contextMenuElement = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    applyPreferencesToDocument(preferences, prefersDark);
    savePreferences(preferences);
  }, [preferences, prefersDark]);

  const updatePreferences = useCallback((next: Preferences) => setPreferences(next), []);

  const active = state.session.notes.find((note) => note.id === state.session.activeId);
  const activeDocument = useMemo(
    () => (active ? { ...active, dirty: activeDirty } : undefined),
    [active, activeDirty],
  );
  const activeType = fileType(active?.path, active?.kind);
  const modes = useMemo(() => availableViews(activeType, active), [activeType, active]);
  const primaryModes = toolbarViews(modes);
  const rawMarkdown = state.viewMode === "source";
  const readOnly = !!active?.previewOnly || isReadOnly(activeType);
  const canFind = !isReadOnly(activeType) || !!active?.previewOnly;
  const reading = readOnly || rawMarkdown || (state.viewMode === "viewer" && !active?.taskBoard);
  const showSave = !readOnly && (!reading || activeDirty || !active?.path);
  const canUndoInView =
    !readOnly && !rawMarkdown && (activeType === "md" || state.viewMode === "markdown");
  const displaySession = useMemo<SessionState>(
    () => ({
      ...state.session,
      notes: state.session.notes.map((note) =>
        note.id === state.session.activeId ? { ...note, dirty: activeDirty } : note,
      ),
    }),
    [activeDirty, state.session],
  );

  const setStatus = useCallback((status: string) => dispatch({ type: "status", status }), []);
  const copyText = useCopyText(setStatus);
  const showModal = useCallback((next: Modal) => {
    setSettingsOpen(false);
    setModal(next);
  }, []);
  const showFind = useCallback(() => {
    if (!canFind) return;
    setPaletteOpen(false);
    setHistoryOpen(false);
    setSettingsOpen(false);
    setModal(undefined);
    setFindRequest((request) => request + 1);
  }, [canFind]);
  const focusLine = useCallback(() => {
    const input = document.querySelector<HTMLInputElement>(".source-line-jump input:enabled");
    if (!input) return;
    closeFind();
    setSettingsOpen(false);
    setHistoryOpen(false);
    input.focus({ preventScroll: true });
    input.select();
  }, [closeFind]);
  const updateHistoryAvailability = useCallback((undo: boolean, redo: boolean) => {
    setUndoAvailable(undo);
    setRedoAvailable(redo);
  }, []);
  const acceptSession = useCallback((session: SessionState) => {
    dispatch({ type: "session", session });
    setActiveDirty(session.notes.find((note) => note.id === session.activeId)?.dirty ?? false);
  }, []);

  const loadDocument = useCallback(
    async (
      session: SessionState,
      status?: string,
      locate?: (content: string) => SourceLocation | undefined,
    ) => {
      const note = session.notes.find((note) => note.id === session.activeId);
      const content = note?.previewOnly ? "" : await client.content(session.activeId);
      dispatch({ type: "document", session, content, location: locate?.(content) });
      setActiveDirty(note?.dirty ?? false);
      closeFind();
      setOpenError("");
      if (status) setStatus(status);
    },
    [closeFind, setStatus],
  );

  // Reload and Restore replace the contents of an existing tab. Even a
  // same-length replacement can invalidate all its selections and folds.
  const replaceDocument = useCallback(
    (session: SessionState, status: string) => {
      positions.delete(session.activeId);
      return loadDocument(session, status);
    },
    [loadDocument, positions],
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const boot = async () => {
      try {
        const session = await client.session();
        const note = session.notes.find((note) => note.id === session.activeId);
        const content = note?.previewOnly ? "" : await client.content(session.activeId);
        if (!cancelled) {
          dispatch({ type: "loaded", session, content });
          setActiveDirty(note?.dirty ?? false);
        }
      } catch (error) {
        if (!window.go?.main?.App) timer = setTimeout(boot, 80);
        else if (!cancelled)
          setStartupError(error instanceof Error ? error.message : String(error));
      }
    };
    void boot();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const activate = useCallback(
    async (id: string) => {
      if (id === state.session.activeId) return true;
      try {
        await workspace.current?.flush();
        await client.activate(id);
        await loadDocument(await client.session());
        return true;
      } catch (error) {
        setOpenError(String(error));
        return false;
      }
    },
    [loadDocument, state.session.activeId],
  );

  const create = useCallback(
    async (format: DraftFormat | "tasks" = "md") => {
      try {
        await workspace.current?.flush();
        if (format === "tasks") {
          const session = await client.create("md");
          await client.updateDraft(session.activeId, TASK_BOARD_TEMPLATE, true);
          await client.setView(session.activeId, "viewer");
          await loadDocument(await client.session(), "New task board");
        } else {
          await loadDocument(await client.create(format), `New ${format.toUpperCase()} file`);
        }
      } catch (error) {
        setStatus(`Could not create file: ${String(error)}`);
      }
    },
    [loadDocument, setStatus],
  );

  const open = useCallback(async () => {
    try {
      await workspace.current?.flush();
      const session = await client.open();
      if (session.activeId === state.session.activeId) {
        acceptSession(session);
      } else {
        await loadDocument(session, "File opened");
      }
    } catch (error) {
      setOpenError(String(error));
    }
  }, [acceptSession, loadDocument, state.session.activeId]);

  const openPath = useCallback(
    async (path: string) => {
      try {
        await workspace.current?.flush();
      } catch (error) {
        // A failed recovery write must leave both documents available.
        setOpenError(String(error));
        return;
      }
      try {
        await loadDocument(await client.openPath(path), "File opened");
      } catch (error) {
        setOpenError(String(error));
      } finally {
        // Consume this path even if it moved or the backend resolved it
        // to an alias of an already open file.
        dispatch({ type: "forget-closed", path });
      }
    },
    [loadDocument],
  );

  const closedPath = state.recentlyClosed[0];
  const reopening = useRef(false);
  const reopen = useCallback(async () => {
    if (reopening.current) return;
    if (!closedPath) {
      setStatus("No closed files to reopen");
      return;
    }
    reopening.current = true;
    try {
      await openPath(closedPath);
    } finally {
      reopening.current = false;
    }
  }, [closedPath, openPath, setStatus]);

  const openFolder = useCallback(
    async (path: string) => {
      try {
        await client.openFolder(path);
      } catch (error) {
        setStatus(`Could not open folder: ${String(error)}`);
      }
    },
    [setStatus],
  );

  const flushBeforeUpdate = useCallback(async () => {
    await workspace.current?.flush();
  }, []);

  const startTour = useCallback(() => {
    setModal(undefined);
    setSettingsOpen(false);
    setHistoryOpen(false);
    setPaletteOpen(false);
    closeFind();
    setContextMenu(undefined);
    setTourOpen(true);
  }, [closeFind]);

  const showPalette = useCallback(
    (scope: PaletteScope) => {
      closeFind();
      setHistoryOpen(false);
      setSettingsOpen(false);
      setModal(undefined);
      setPaletteScope(scope);
      setPaletteOpen(true);
    },
    [closeFind],
  );

  const toggleHistory = useCallback(() => {
    closeFind();
    setPaletteOpen(false);
    setModal(undefined);
    setSettingsOpen(false);
    setHistoryOpen((value) => !value);
  }, [closeFind]);

  const quitAttempt = useRef(0);
  const showQuitDialog = useCallback(
    (dirtyCount: number) => {
      closeFind();
      setPaletteOpen(false);
      setSettingsOpen(false);
      setModal(undefined);
      setContextMenu(undefined);
      setCloseCandidate(undefined);
      setDeleteTarget(undefined);
      setQuitDirtyCount(Math.max(1, Math.trunc(dirtyCount)));
    },
    [closeFind],
  );

  const cancelQuit = useCallback(() => {
    quitAttempt.current++;
    setQuitDirtyCount(0);
  }, []);
  const closeWindow = useCallback(
    async (confirmed: boolean) => {
      // Closing can beat the recovery and reading-position timers. Complete
      // the queued writes before asking Wails to close, including on OS quit.
      const attempt = ++quitAttempt.current;
      try {
        await workspace.current?.flush();
        if (attempt !== quitAttempt.current) return;
        if (confirmed) await client.quitWithoutSaving();
        else window.runtime?.Quit?.();
      } catch (error) {
        if (attempt !== quitAttempt.current) return;
        cancelQuit();
        setStatus(`Quit failed: ${String(error)}`);
      }
    },
    [cancelQuit, setStatus],
  );

  const showPreferences = useCallback(async () => {
    closeFind();
    setPaletteOpen(false);
    setHistoryOpen(false);
    setModal(undefined);
    setSettingsOpen((open) => !open);
    if (storagePath !== "Available in the desktop app") return;
    try {
      setStoragePath(await client.storagePath());
    } catch {
      // The browser preview intentionally runs without the Wails desktop API.
    }
  }, [closeFind, storagePath]);

  const chooseView = useCallback(
    (mode: ViewMode) => {
      if (!active || !availableViews(fileType(active.path, active.kind), active).includes(mode))
        return;
      workspace.current?.rememberReadingPosition(mode);
      closeFind();
      dispatch({ type: "view", mode });
      void client.setView(active.id, mode);
    },
    [active, closeFind],
  );

  const cycleDocument = useCallback(
    (direction: number) => {
      const notes = state.session.notes;
      if (notes.length < 2) return;
      const index = notes.findIndex((note) => note.id === state.session.activeId);
      void activate(notes[(index + direction + notes.length) % notes.length].id);
    },
    [activate, state.session],
  );

  const closeNote = useCallback(async (id: string, discard = false) => {
    const session = await (discard ? client.discard(id) : client.close(id));
    if (!session.notes.some((note) => note.id === id)) dispatch({ type: "closed", id });
    return session;
  }, []);

  const requestClose = useCallback(
    (note?: NoteInfo) => {
      if (!note) return;
      const isActive = note.id === state.session.activeId;
      if (isActive ? activeDirty : note.dirty) {
        if (note.id !== state.session.activeId) {
          void activate(note.id).then((opened) => opened && setCloseCandidate(note));
        } else setCloseCandidate(note);
        return;
      }
      void (async () => {
        // Undo can have returned to the saved text before the debounced
        // recovery write clears the native dirty flag.
        if (isActive) await workspace.current?.flush();
        const session = await closeNote(note.id);
        // A field may have committed during flush. Native close refuses a
        // dirty note, so show the prompt for that newly unsaved document.
        const remaining = session.notes.find((item) => item.id === note.id);
        if (remaining?.dirty && session.activeId === note.id) setCloseCandidate(remaining);
        if (session.activeId !== state.session.activeId) await loadDocument(session);
        else acceptSession(session);
      })().catch((error) => setStatus(`Could not close file: ${String(error)}`));
    },
    [
      acceptSession,
      activate,
      activeDirty,
      closeNote,
      loadDocument,
      setStatus,
      state.session.activeId,
    ],
  );

  const requestDeleteNote = useCallback(
    (note: NoteInfo) => {
      setDeleteError("");
      setDeleteTarget({
        kind: note.path ? "file" : "draft",
        name: note.path ? note.title : "Untitled draft",
        path: note.path,
        dirty: note.id === state.session.activeId ? activeDirty : note.dirty,
        noteId: note.id,
      });
    },
    [activeDirty, state.session.activeId],
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await workspace.current?.flush();
      const session =
        deleteTarget.kind === "file"
          ? await client.deleteFile(deleteTarget.path)
          : await client.deleteDraft(deleteTarget.noteId ?? "");
      await loadDocument(session, `${deleteTarget.name} deleted`);
      setDeleteTarget(undefined);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleteBusy(false);
    }
  }, [deleteBusy, deleteTarget, loadDocument]);

  const rename = useCallback(
    async (note: NoteInfo, name: string) => {
      try {
        acceptSession(await client.rename(note.id, name));
        setModal(undefined);
        setStatus(`Renamed to ${name}`);
      } catch (error) {
        setStatus(`Rename failed: ${String(error)}`);
      }
    },
    [acceptSession, setStatus],
  );

  const showInfo = useCallback(
    async (note = active) => {
      if (!note) return;
      const [info, storage] = await Promise.all([client.fileInfo(note.id), client.storagePath()]);
      showModal({ kind: "info", info, storage });
    },
    [active, showModal],
  );

  const adjustUiZoom = useCallback(
    (direction: number) => {
      setPreferences((current) => {
        const next =
          direction === 0
            ? 1
            : Math.min(
                UI_SCALE_MAX,
                Math.max(UI_SCALE_MIN, Number((current.uiScale + direction * 0.1).toFixed(1))),
              );
        const updated = { ...current, uiScale: next };
        setStatus(`Interface scale: ${Math.round(next * 100)}%`);
        return updated;
      });
    },
    [setStatus],
  );

  const adjustTextZoom = useCallback(
    (direction: number) => {
      setPreferences((current) => {
        const next =
          direction === 0
            ? DEFAULT_PREFERENCES.textSize
            : Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, current.textSize + direction));
        const updated = { ...current, textSize: next };
        setStatus(`Text size: ${next}px`);
        return updated;
      });
    },
    [setStatus],
  );

  useEffect(() => {
    let delta = 0;
    const wheel = (event: WheelEvent) => {
      if (
        (!event.ctrlKey && !event.metaKey) ||
        !(event.target instanceof Element) ||
        !event.target.closest("#content-area, .large-text-display")
      )
        return;
      event.preventDefault();
      delta += event.deltaY * (event.deltaMode === 0 ? 1 : 30);
      if (Math.abs(delta) < 30) return;
      adjustTextZoom(delta < 0 ? 1 : -1);
      delta = 0;
    };
    const down = (event: KeyboardEvent) => {
      if (event.key === "Control" || event.key === "Meta") {
        window.addEventListener("wheel", wheel, { passive: false });
      }
    };
    const stop = () => {
      window.removeEventListener("wheel", wheel);
      delta = 0;
    };
    const up = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) stop();
    };
    // Keep ordinary scrolling off the non-passive path.
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", stop);
    };
  }, [adjustTextZoom]);

  const restoreHistory = useCallback(
    async (timestamp: string) => {
      if (!active) return;
      // The history service snapshots the recovery file before replacing it.
      await workspace.current?.flush();
      const session = await client.restore(active.id, timestamp);
      await replaceDocument(session, "Version restored");
      setHistoryOpen(false);
    },
    [active, replaceDocument],
  );

  const paletteActions = useMemo<PaletteAction[]>(
    () => [
      {
        id: "file.new-markdown",
        title: "New Markdown file",
        category: "File",
        shortcut: shortcutLabel("file.new"),
        keywords: ["md", "note"],
        run: () => create("md"),
      },
      { id: "file.new-text", title: "New text file", category: "File", run: () => create("txt") },
      { id: "file.new-json", title: "New JSON file", category: "File", run: () => create("json") },
      { id: "file.new-yaml", title: "New YAML file", category: "File", run: () => create("yaml") },
      {
        id: "file.new-tasks",
        title: "New task board",
        category: "File",
        run: () => create("tasks"),
      },
      {
        id: "file.open",
        title: "Open file",
        category: "File",
        shortcut: shortcutLabel("file.open"),
        run: open,
      },
      {
        id: "file.reopen",
        title: "Reopen closed file",
        category: "File",
        shortcut: shortcutLabel("file.reopen"),
        enabled: !!closedPath,
        keywords: ["restore", "tab", "last"],
        run: reopen,
      },
      {
        id: "file.copy-path",
        title: "Copy file path",
        category: "File",
        enabled: !!active?.path,
        run: () => (active?.path ? copyText(active.path, "Copied file path") : undefined),
      },
      {
        id: "file.folder",
        title: "Open containing folder",
        category: "File",
        keywords: ["reveal", "finder", "explorer"],
        enabled: !!active?.path,
        run: () => (active?.path ? openFolder(active.path) : undefined),
      },
      {
        id: "file.info",
        title: "File information",
        category: "File",
        enabled: !!active,
        run: () => showInfo(),
      },
      {
        id: "file.save",
        title: "Save",
        category: "File",
        shortcut: shortcutLabel("file.save"),
        enabled: !readOnly,
        run: () => workspace.current?.save(),
      },
      {
        id: "file.save-as",
        title: "Save as",
        category: "File",
        shortcut: shortcutLabel("file.save-as"),
        enabled: !readOnly,
        run: () => workspace.current?.saveAs(),
      },
      {
        id: "file.rename",
        title: "Rename file",
        category: "File",
        shortcut: shortcutLabel("file.rename"),
        enabled: !!active?.path,
        run: () => active && showModal({ kind: "rename", note: active }),
      },
      {
        id: "file.close",
        title: "Close current file",
        category: "File",
        shortcut: shortcutLabel("file.close"),
        enabled: !!active,
        run: () => requestClose(active),
      },
      {
        id: "file.delete",
        title: active?.path ? "Delete current file" : "Delete current draft",
        category: "File",
        enabled: !!active,
        keywords: ["remove", "permanent"],
        run: () => active && requestDeleteNote(active),
      },
      {
        id: "view.editor",
        title: "Show editor",
        category: "View",
        shortcut: shortcutLabel("view.editor"),
        enabled: modes.includes("markdown"),
        run: () => chooseView("markdown"),
      },
      {
        id: "view.split",
        title: "Show split view",
        category: "View",
        shortcut: shortcutLabel("view.split"),
        enabled: modes.includes("split"),
        run: () => chooseView("split"),
      },
      {
        id: "view.preview",
        title: active?.taskBoard
          ? "Show tasks"
          : activeType === "md"
            ? "Show preview"
            : "Show viewer",
        category: "View",
        shortcut: shortcutLabel("view.preview"),
        enabled: modes.includes("viewer"),
        run: () => chooseView("viewer"),
      },
      {
        id: "view.source",
        title: "View raw Markdown (read-only)",
        keywords: ["source", "line numbers", "syntax"],
        category: "View",
        enabled: modes.includes("source"),
        run: () => chooseView("source"),
      },
      {
        id: "view.sidebar",
        title: "Toggle sidebar",
        category: "View",
        shortcut: shortcutLabel("view.sidebar"),
        run: () => setSidebarCollapsed((value) => !value),
      },
      {
        id: "view.history",
        title: "Toggle version history",
        category: "View",
        shortcut: shortcutLabel("navigation.history"),
        enabled: !active?.previewOnly,
        run: toggleHistory,
      },
      {
        id: "edit.find",
        title: "Find in file",
        category: "Edit",
        shortcut: shortcutLabel("navigation.find"),
        enabled: canFind,
        run: showFind,
      },
      {
        id: "navigation.line",
        title: "Go to line",
        keywords: ["column", "jump"],
        category: "Edit",
        shortcut: shortcutLabel("navigation.line"),
        enabled: paletteOpen && !!document.querySelector(".source-line-jump input:enabled"),
        run: focusLine,
      },
      {
        id: "edit.undo",
        title: "Undo",
        category: "Edit",
        shortcut: shortcutLabel("edit.undo"),
        enabled: canUndoInView && undoAvailable,
        run: () => workspace.current?.undo(),
      },
      {
        id: "edit.redo",
        title: "Redo",
        category: "Edit",
        shortcut: shortcutLabel("edit.redo"),
        enabled: canUndoInView && redoAvailable,
        run: () => workspace.current?.redo(),
      },
      {
        id: "view.zoom-in",
        title: "Increase interface scale",
        category: "View",
        shortcut: shortcutLabel("appearance.interface-in"),
        run: () => adjustUiZoom(1),
      },
      {
        id: "view.zoom-out",
        title: "Decrease interface scale",
        category: "View",
        shortcut: shortcutLabel("appearance.interface-out"),
        run: () => adjustUiZoom(-1),
      },
      {
        id: "view.zoom-reset",
        title: "Reset interface scale",
        category: "View",
        shortcut: shortcutLabel("appearance.interface-reset"),
        run: () => adjustUiZoom(0),
      },
      {
        id: "view.text-zoom-in",
        title: "Increase text size",
        category: "View",
        shortcut: shortcutLabel("appearance.text-in"),
        run: () => adjustTextZoom(1),
      },
      {
        id: "view.text-zoom-out",
        title: "Decrease text size",
        category: "View",
        shortcut: shortcutLabel("appearance.text-out"),
        run: () => adjustTextZoom(-1),
      },
      {
        id: "view.text-zoom-reset",
        title: "Reset text size",
        category: "View",
        shortcut: shortcutLabel("appearance.text-reset"),
        run: () => adjustTextZoom(0),
      },
      {
        id: "app.settings",
        title: "Open settings",
        category: "App",
        shortcut: shortcutLabel("general.preferences"),
        run: showPreferences,
      },
      {
        id: "app.help",
        title: "Help & updates",
        category: "App",
        run: () => showModal({ kind: "help" }),
      },
      {
        id: "app.about",
        title: "About Quillpane · version",
        category: "App",
        run: () => showModal({ kind: "about" }),
      },
      {
        id: "app.changelog",
        title: "What's new · version history",
        category: "App",
        run: () => showModal({ kind: "changelog" }),
      },
    ],
    [
      active,
      activeType,
      adjustTextZoom,
      adjustUiZoom,
      canFind,
      canUndoInView,
      chooseView,
      closedPath,
      copyText,
      create,
      focusLine,
      modes,
      open,
      openFolder,
      paletteOpen,
      readOnly,
      redoAvailable,
      reopen,
      requestClose,
      requestDeleteNote,
      showFind,
      showInfo,
      showModal,
      showPreferences,
      toggleHistory,
      undoAvailable,
    ],
  );

  function historyShortcut(action: "undo" | "redo") {
    // Search, rename, and task inputs own their own native editing history.
    if (document.activeElement?.matches("input, textarea:not(#editor)")) {
      document.execCommand(action);
      return;
    }
    if (
      canUndoInView &&
      !modal &&
      !paletteOpen &&
      !settingsOpen &&
      !document.activeElement?.closest('[role="alertdialog"], dialog')
    )
      workspace.current?.[action]();
  }

  function formatMarkdown(action: string) {
    if (activeType === "md" && !document.activeElement?.matches("input, textarea:not(#editor)")) {
      workspace.current?.format(action);
    }
  }

  const actions: AppActions = {
    palette: () => showPalette("all"),
    dismiss: () => {
      setPaletteOpen(false);
      setSettingsOpen(false);
      setHistoryOpen(false);
      setModal(undefined);
      setContextMenu(undefined);
      setCloseCandidate(undefined);
      cancelQuit();
      if (!deleteBusy) {
        setDeleteTarget(undefined);
        setDeleteError("");
      }
      closeFind();
    },
    new: () => create("md"),
    open,
    save: async () => {
      await workspace.current?.save();
    },
    saveas: async () => {
      await workspace.current?.saveAs();
    },
    close: () => requestClose(active),
    reopen,
    undo: () => historyShortcut("undo"),
    redo: () => historyShortcut("redo"),
    nextfile: () => cycleDocument(1),
    previousfile: () => cycleDocument(-1),
    vieweditor: () => chooseView("markdown"),
    viewsplit: () => chooseView("split"),
    viewpreview: () => chooseView("viewer"),
    toggleview: () =>
      chooseView(primaryModes[(primaryModes.indexOf(state.viewMode) + 1) % primaryModes.length]),
    togglesidebar: () => setSidebarCollapsed((value) => !value),
    find: showFind,
    line: focusLine,
    history: () => {
      if (!active?.previewOnly) toggleHistory();
    },
    zoomin: () => adjustUiZoom(1),
    zoomout: () => adjustUiZoom(-1),
    zoomreset: () => adjustUiZoom(0),
    textzoomin: () => adjustTextZoom(1),
    textzoomout: () => adjustTextZoom(-1),
    textzoomreset: () => adjustTextZoom(0),
    formatbold: () => formatMarkdown("bold"),
    formatitalic: () => formatMarkdown("italic"),
    formatlink: () => formatMarkdown("link"),
    delete: () => {
      if (active) requestDeleteNote(active);
    },
    rename: () => {
      if (active?.path) showModal({ kind: "rename", note: active });
    },
    fileinfo: () => showInfo(),
    help: () => showModal({ kind: "help" }),
    about: () => showModal({ kind: "about" }),
    preferences: showPreferences,
    changelog: () => showModal({ kind: "changelog" }),
  };

  const runShortcut = useShortcutRunner(
    !state.ready || tourOpen
      ? {}
      : quitDirtyCount || closeCandidate || deleteTarget
        ? { dismiss: actions.dismiss }
        : modal || paletteOpen
          ? { dismiss: actions.dismiss, undo: actions.undo, redo: actions.redo }
          : actions,
  );
  const hotkeyDefinitions = useMemo(() => createHotkeyDefinitions(runShortcut), [runShortcut]);
  useHotkeys(hotkeyDefinitions, { conflictBehavior: "error" });
  // Ordinary key presses shouldn't rerender the entire shell to show hints.
  const controlHeld = useKeyHold("Control");
  const metaHeld = useKeyHold("Meta");
  const shortcutsVisible = controlHeld || metaHeld;

  useEffect(() => {
    document.body.classList.toggle("shortcuts-visible", shortcutsVisible);
    return () => document.body.classList.remove("shortcuts-visible");
  }, [shortcutsVisible]);

  useEffect(() => {
    const runtime = window.runtime;
    if (!runtime) return;
    const cancel = [
      runtime.EventsOn("menu:action", (name) => {
        if (typeof name === "string") runShortcut(name);
      }),
    ];
    cancel.push(
      runtime.EventsOn("secondInstance", async () => {
        try {
          await workspace.current?.flush();
          await loadDocument(await client.session(), "File opened from second instance");
        } catch (error) {
          setOpenError(String(error));
        }
      }),
    );
    cancel.push(
      runtime.EventsOn("app:quit-requested", (value) => {
        const count = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 1;
        showQuitDialog(count);
      }),
    );
    runtime.OnFileDrop((_x, _y, paths) => {
      void (async () => {
        let session: SessionState | undefined;
        let opened = 0;
        const failures: string[] = [];
        try {
          await workspace.current?.flush();
          for (const path of paths) {
            try {
              session = await client.openDropped(path);
              opened++;
            } catch (error) {
              failures.push(`${path.split(/[\\/]/).at(-1)}: ${String(error)}`);
            }
          }
          if (session)
            await loadDocument(session, opened === 1 ? "File opened" : `Opened ${opened} files`);
        } catch (error) {
          failures.push(String(error));
        }
        if (failures.length) setOpenError(failures.join("\n"));
      })();
    }, true);
    return () => {
      cancel.forEach((off) => off?.());
      runtime.OnFileDropOff?.();
    };
  }, [loadDocument, runShortcut, showQuitDialog]);

  useEffect(() => {
    const close = () => setContextMenu(undefined);
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!contextMenu || contextMenu.placed || !contextMenuElement.current) return;
    const bounds = contextMenuElement.current.getBoundingClientRect();
    const next = clampFloatingPosition(
      { x: contextMenu.x, y: contextMenu.y },
      { width: bounds.width, height: bounds.height },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setContextMenu((current) =>
      current
        ? {
            ...current,
            x: next.x,
            y: next.y,
            placed: true,
          }
        : current,
    );
  }, [contextMenu]);

  if (startupError) {
    return (
      <div className="markpad-shell flex h-full w-full flex-col">
        <AppTitlebar />
        <main className="flex min-h-0 flex-1 items-center justify-center bg-surface p-8 text-ink">
          <section className="max-w-xl rounded-lg border border-border bg-surface p-6 shadow-xl">
            <h1 className="text-base font-bold">{PRODUCT_NAME} could not finish starting</h1>
            <p className="mt-3 text-sm leading-6 text-muted">{startupError}</p>
          </section>
        </main>
      </div>
    );
  }

  const toolbar = [
    ["bold", Bold, "Bold"],
    ["italic", Italic, "Italic"],
    ["strikethrough", Strikethrough, "Strikethrough"],
    ["h1", null, "H1"],
    ["h2", null, "H2"],
    ["h3", null, "H3"],
    ["code", Code2, "Inline code"],
    ["codeblock", null, "```"],
    ["link", Link, "Link"],
    ["image", ImageIcon, "Image"],
    ["ul", List, "Bullet list"],
    ["ol", ListOrdered, "Numbered list"],
    ["task", ListTodo, "Task list"],
    ["table", Table2, "Table"],
    ["hr", Minus, "Horizontal rule"],
    ["quote", Quote, "Blockquote"],
  ] as const;

  return (
    <div
      id="app"
      className="markpad-shell flex h-full w-full flex-col"
      style={{ zoom: preferences.uiScale }}
    >
      <AppTitlebar
        activeSurface={
          paletteOpen
            ? paletteScope === "files"
              ? "files"
              : paletteScope === "actions"
                ? "more"
                : undefined
            : findRequest
              ? "search"
              : historyOpen
                ? "history"
                : settingsOpen
                  ? "settings"
                  : undefined
        }
        onFiles={() => showPalette("files")}
        onSearch={showFind}
        searchDisabled={!canFind}
        onHistory={toggleHistory}
        onSettings={() => void showPreferences()}
        onMore={() => showPalette("actions")}
        onHelp={() => showModal({ kind: "help" })}
        onClose={() => void closeWindow(false)}
      />
      <div
        className="markpad-body flex min-h-0 flex-1"
        inert={!!(quitDirtyCount || closeCandidate || deleteTarget || modal || paletteOpen)}
      >
        <Sidebar
          session={displaySession}
          collapsed={sidebarCollapsed}
          outline={active?.previewOnly ? [] : outline}
          onCollapse={() => setSidebarCollapsed((value) => !value)}
          onOpen={() => void open()}
          onNew={(format) => void create(format)}
          onActivate={(id) => void activate(id)}
          onOpenPath={(path) => void openPath(path)}
          onToggleStar={(id) => void client.toggleStar(id).then(acceptSession)}
          onClose={requestClose}
          onRemoveRecent={(path) => {
            dispatch({ type: "forget-closed", path });
            void client.removeRecent(path).then(acceptSession);
          }}
          onReorder={(ids) => void client.reorder(ids).then(acceptSession)}
          onContext={(note, x, y) => setContextMenu({ note, x, y, placed: false })}
          onOutline={(line) => workspace.current?.goToLine(line)}
        />
        <main
          className="markpad-main flex-1 min-w-0 flex flex-col overflow-hidden bg-surface"
          data-reading={reading}
        >
          <div
            className="document-rail items-center border-b border-border-soft"
            data-preview={!!active?.previewOnly}
          >
            <div className="document-tab flex items-center gap-2 min-w-0">
              <span className="document-title font-semibold text-sm truncate max-w-[220px]">
                {active?.path || active?.taskBoard ? active.title : "Untitled"}
              </span>
              <button
                className="document-info w-6 h-6 rounded-full border border-border text-muted hover:text-accent hover:border-accent flex-shrink-0 flex items-center justify-center"
                title="File info"
                aria-label="File info"
                onClick={() => void showInfo()}
              >
                <Info className="h-3.5 w-3.5" />
              </button>
              <span className="dirty-slot">
                {activeDirty && (
                  <span className="document-dirty text-[13px] font-bold text-unsaved whitespace-nowrap">
                    Unsaved
                  </span>
                )}
              </span>
              {active && (
                <button
                  className="document-tab-close"
                  title={`Close ${active.path ? active.title : "Untitled"}`}
                  aria-label={`Close ${active.path ? active.title : "Untitled"}`}
                  onClick={() => requestClose(active)}
                >
                  <X />
                </button>
              )}
            </div>
            <div className="view-switcher flex gap-0.5 bg-hover rounded-lg p-0.5 flex-shrink-0">
              {primaryModes.map((mode) => {
                const Icon =
                  mode === "markdown"
                    ? SquarePen
                    : mode === "split"
                      ? Columns2
                      : active?.taskBoard
                        ? Kanban
                        : Eye;
                const label =
                  active?.taskBoard && mode === "viewer" ? "Tasks" : viewLabel(activeType, mode);
                return (
                  <button
                    key={mode}
                    className={`view-btn ${state.viewMode === mode ? "active" : ""}`}
                    aria-label={label}
                    title={label}
                    aria-pressed={state.viewMode === mode}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseView(mode)}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <div className="document-actions">
              {rawMarkdown ? (
                <span className="reading-label raw-markdown" title="Raw Markdown (read-only)">
                  <LockKeyhole />
                  Raw<span> Markdown</span>
                </span>
              ) : (
                reading && (
                  <span className="reading-label" title="Read-only">
                    <LockKeyhole />
                    <span>Read-only</span>
                  </span>
                )
              )}
              {activeType === "md" &&
                (state.viewMode === "markdown" || state.viewMode === "split") && (
                  <DocumentMenu format key={active?.id}>
                    <div className="format-rail">
                      {toolbar.map(([action, Icon, title], index) => (
                        <span className="contents" key={action}>
                          {[3, 6, 8, 11, 14].includes(index) && <span className="tb-sep" />}
                          <button
                            className={`tb ${Icon ? "" : "txt"}`}
                            title={title}
                            aria-label={action === "codeblock" ? "Code block" : title}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => workspace.current?.format(action)}
                          >
                            {Icon ? <Icon /> : title}
                          </button>
                        </span>
                      ))}
                    </div>
                  </DocumentMenu>
                )}
              <DocumentMenu>
                <div ref={setActionSlot} className="source-document-tools" />
                {!reading && (
                  <>
                    <button
                      className="icon-btn"
                      disabled={!canUndoInView || !undoAvailable}
                      aria-label="Undo"
                      title="Undo"
                      onClick={() => workspace.current?.undo()}
                    >
                      <Undo2 />
                    </button>
                    <button
                      className="icon-btn"
                      disabled={!canUndoInView || !redoAvailable}
                      aria-label="Redo"
                      title="Redo"
                      onClick={() => workspace.current?.redo()}
                    >
                      <Redo2 />
                    </button>
                  </>
                )}
                {showSave && (
                  <button
                    className="document-action document-action-secondary px-3 py-1.5 rounded-lg text-xs font-semibold bg-hover text-muted hover:bg-border"
                    disabled={!activeDirty}
                    aria-label="Revert"
                    title="Revert changes to the last saved or opened text"
                    onMouseDown={(event) => {
                      if (document.activeElement?.closest("#editor-container"))
                        event.preventDefault();
                    }}
                    onClick={() => void workspace.current?.revert()}
                  >
                    <RotateCcw />
                    <span>Revert</span>
                  </button>
                )}
              </DocumentMenu>
              {showSave && (
                <button
                  className="document-action document-action-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent text-accent-text hover:bg-accent-hover"
                  aria-label="Save"
                  title="Save"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void workspace.current?.save()}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
              )}
            </div>
          </div>

          {openError && (
            <section className="external-change-banner open-error" role="alert">
              <div className="external-change-copy">
                <strong>Could not open file</strong>
                <span>{openError}</span>
              </div>
              <button
                type="button"
                className="external-change-dismiss"
                aria-label="Dismiss open error"
                onClick={() => setOpenError("")}
              >
                <X />
              </button>
            </section>
          )}
          <div className="document-stage relative flex-1 flex overflow-hidden">
            <DocumentSlots value={slots}>
              {!state.ready ? (
                <output className="m-auto text-sm text-muted">Opening documents…</output>
              ) : active?.previewOnly ? (
                <LargeTextViewer
                  key={`${active.id}:${active.path}`}
                  note={active}
                  memory={previewMemory}
                  cache={previewCache}
                  textSize={preferences.textSize}
                  findRequest={findRequest}
                  onCloseFind={closeFind}
                  onDocument={loadDocument}
                  onStats={setStats}
                  onStatus={setStatus}
                  onTextZoom={adjustTextZoom}
                />
              ) : (
                <DocumentWorkspace
                  key={`${active?.id ?? "empty"}-${state.contentVersion}`}
                  ref={workspace}
                  note={activeDocument}
                  initialContent={state.content}
                  initialLocation={state.location}
                  positions={positions}
                  viewMode={state.viewMode}
                  textSize={preferences.textSize}
                  smartQuotes={preferences.smartQuotes}
                  themeKey={`${preferences.palette}-${preferences.themeMode}-${prefersDark}`}
                  findRequest={findRequest}
                  onCloseFind={closeFind}
                  onSession={acceptSession}
                  onDocument={replaceDocument}
                  onDirty={setActiveDirty}
                  onStatus={setStatus}
                  onStats={setStats}
                  onOutline={setOutline}
                  onHistoryAvailability={updateHistoryAvailability}
                  onTextZoom={adjustTextZoom}
                  onEditTaskSource={(offset) => {
                    const source = workspace.current?.getContent() ?? state.content;
                    const line = source.slice(0, offset).split("\n").length - 1;
                    chooseView("markdown");
                    requestAnimationFrame(() => workspace.current?.goToLine(line));
                  }}
                />
              )}
            </DocumentSlots>
            {historyOpen && active && !active.previewOnly && (
              <HistoryPanel
                key={active.id}
                note={active}
                currentContent={() => workspace.current?.getContent() ?? state.content}
                onClose={() => setHistoryOpen(false)}
                onRestore={restoreHistory}
                onStatus={setStatus}
              />
            )}
            {settingsOpen ? (
              <SettingsPanel
                preferences={preferences}
                storagePath={storagePath}
                onChange={updatePreferences}
                onClose={() => setSettingsOpen(false)}
                onAbout={() => showModal({ kind: "about" })}
                onTour={startTour}
                onChangelog={() => showModal({ kind: "changelog" })}
                onBeforeInstall={flushBeforeUpdate}
              />
            ) : null}
          </div>
          <div className="status-bar flex items-center border-t border-border-soft">
            <div className="source-reading-controls" ref={setStatusSlot} />
            <span className="status-message" title={state.status}>
              {state.status}
            </span>
            <span className="status-stats" title={stats}>
              {stats}
            </span>
          </div>
        </main>
      </div>

      {paletteOpen ? (
        <CommandPalette
          key={paletteScope}
          scope={paletteScope}
          notes={state.session.notes}
          activeId={state.session.activeId}
          actions={paletteActions}
          onClose={() => setPaletteOpen(false)}
          onActivate={(id) => void activate(id)}
        />
      ) : null}
      {tourOpen && <ProductTour onClose={() => setTourOpen(false)} />}
      <ModalLayer
        key={modal?.kind === "rename" ? modal.note.id : modal?.kind}
        modal={modal}
        onClose={() => setModal(undefined)}
        onRename={(note, name) => void rename(note, name)}
        onOpenFolder={openFolder}
        onAbout={() => showModal({ kind: "about" })}
        onTour={startTour}
        onChangelog={() => showModal({ kind: "changelog" })}
        onBeforeInstall={flushBeforeUpdate}
      />

      {contextMenu && (
        <div
          ref={contextMenuElement}
          role="menu"
          tabIndex={-1}
          className="context-menu fixed z-50 bg-surface border border-border rounded-xl shadow-lg py-1 min-w-[180px] text-[13px]"
          style={{
            left: contextMenu.x,
            top: contextMenu.y,
            visibility: contextMenu.placed ? "visible" : "hidden",
          }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {contextMenu.note.path && (
            <button
              className="ctx-item flex items-center gap-2"
              onClick={() => {
                void client.toggleStar(contextMenu.note.id).then(acceptSession);
                setContextMenu(undefined);
              }}
            >
              <Star className="h-3.5 w-3.5 text-accent" />
              {contextMenu.note.star ? "Unstar" : "Star"}
            </button>
          )}
          <button
            className="ctx-item flex items-center gap-2"
            onClick={() => {
              void showInfo(contextMenu.note);
              setContextMenu(undefined);
            }}
          >
            <Info className="h-3.5 w-3.5" />
            File Info
          </button>
          {contextMenu.note.path && (
            <>
              <button
                className="ctx-item flex items-center gap-2"
                onClick={() => {
                  void openFolder(contextMenu.note.path);
                  setContextMenu(undefined);
                }}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Open Folder
              </button>
              <button
                className="ctx-item flex items-center gap-2"
                onClick={() => {
                  void copyText(contextMenu.note.path, "Copied file path");
                  setContextMenu(undefined);
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Path
              </button>
              <button
                className="ctx-item flex items-center gap-2"
                onClick={() => {
                  showModal({ kind: "rename", note: contextMenu.note });
                  setContextMenu(undefined);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Rename
              </button>
            </>
          )}
          <div className="mx-2 my-0.5 border-t border-border-soft" />
          <button
            className="ctx-item flex items-center gap-2"
            onClick={() => {
              requestClose(contextMenu.note);
              setContextMenu(undefined);
            }}
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
          <button
            className="ctx-item text-danger flex items-center gap-2"
            onClick={() => {
              requestDeleteNote(contextMenu.note);
              setContextMenu(undefined);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete{contextMenu.note.path ? " File" : " Draft"}
          </button>
        </div>
      )}

      <DeleteDialog
        target={deleteTarget}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          if (deleteBusy) return;
          setDeleteTarget(undefined);
          setDeleteError("");
        }}
        onConfirm={() => void confirmDelete()}
      />

      {closeCandidate && (
        <CloseDialog
          title={closeCandidate.title}
          onCancel={() => setCloseCandidate(undefined)}
          onDiscard={() => {
            void (async () => {
              await loadDocument(await closeNote(closeCandidate.id, true));
              setCloseCandidate(undefined);
            })().catch((error) => setStatus(`Could not close file: ${String(error)}`));
          }}
          onSave={() => {
            // A paused save needs its own disk-conflict dialog and focus.
            setCloseCandidate(undefined);
            void (async () => {
              if (await workspace.current?.save()) {
                await loadDocument(await closeNote(closeCandidate.id));
              }
            })().catch((error) => setStatus(`Could not close file: ${String(error)}`));
          }}
        />
      )}
      {quitDirtyCount > 0 && (
        <QuitDialog
          dirtyCount={quitDirtyCount}
          onCancel={cancelQuit}
          onDiscard={() => void closeWindow(true)}
        />
      )}
    </div>
  );
}

export default App;
