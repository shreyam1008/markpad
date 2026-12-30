// Exercise the public workspace handle with a real DOM and a delayed native save.
import assert from "node:assert/strict";

import { Window } from "happy-dom";

import type {
  DocumentPosition,
  DocumentWorkspaceHandle,
} from "../../src/components/DocumentWorkspace";
import type { FileMenuRequest } from "../../src/components/FileMenu";
import type { NoteInfo, SessionState, ViewMode } from "../../src/workspace/types";

const window = new Window();
// happy-dom fires selectionchange halfway through CodeMirror's DOM writes
// (between collapse and extend). Drive selections via the public editor API;
// real drag events and focus are exercised in the native WebViews.
window.document.addEventListener("selectionchange", (event) => event.stopImmediatePropagation());
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  CSS: window.CSS,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  DOMRect: window.DOMRect,
  Range: window.Range,
  ShadowRoot: window.ShadowRoot,
  localStorage: window.localStorage,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
const { act, createElement, createRef, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const { EditorView } = await import("@codemirror/view");
const { useHotkeys } = await import("@tanstack/react-hotkeys");
const { createHotkeyDefinitions, shortcutLabel } = await import("../../src/shortcuts");
const { DEFAULT_PREFERENCES } = await import("../../src/preferences");
const { DeleteDialog } = await import("../../src/components/DeleteDialog");
const { CommandPalette } = await import("../../src/components/CommandPalette");
const { FileMenu, fileMenuTrigger, keepFileMenu } = await import("../../src/components/FileMenu");
const { SettingsPanel } = await import("../../src/components/SettingsPanel");
const { DocumentWorkspace } = await import("../../src/components/DocumentWorkspace");
const { DocumentSlots } = await import("../../src/components/SourceNavigation");
const { goToSourceLine } = await import("../../src/workspace/source-editor");
const note: NoteInfo = {
  id: "note",
  title: "note.txt",
  path: "note.txt",
  kind: "text",
  dirty: false,
  star: false,
  size: 10,
  viewMode: "markdown",
  cursor: 0,
  scrollTop: 0,
  viewTop: 0,
};
let backendContent = "Saved note";
let backendDirty = false;
let reportedDirty = false;
const statuses: string[] = [];
let draftFailure: Error | undefined;
const draftWrites: { content: string; dirty: boolean }[] = [];
let updateChecks = 0;
let installs = 0;
let positionWrites = 0;
let pendingEdits = 0;
let saveStarted!: () => void;
const started = new Promise<void>((resolve) => {
  saveStarted = resolve;
});
let finishSave!: () => void;
const finish = new Promise<void>((resolve) => {
  finishSave = resolve;
});
const session = (): SessionState => ({
  activeId: note.id,
  notes: [{ ...note, dirty: backendDirty }],
  favorites: [],
  recents: [],
});
Object.assign(window, {
  go: {
    main: {
      App: {
        CheckForUpdates: async () => {
          updateChecks++;
          return { available: true, latest: "1.0.0", asset: "fixture" };
        },
        DownloadAndOpenUpdate: async () => {
          installs++;
        },
        UpdateContent: async (_id: string, content: string, dirty: boolean) => {
          draftWrites.push({ content, dirty });
          if (draftFailure) throw draftFailure;
          backendContent = content;
          backendDirty = dirty;
        },
        UpdateReadPosition: async () => {
          positionWrites++;
        },
        MarkDirty: async () => {
          pendingEdits++;
          backendDirty = true;
        },
        GetSession: async () => session(),
        SaveActive: async (content: string) => {
          saveStarted();
          await finish;
          backendContent = content;
          backendDirty = false;
          return { session: session() };
        },
      },
    },
  },
});
const element = window.document.createElement("div");
window.document.body.append(element);
const root = createRoot(element as unknown as HTMLElement);
const handle = createRef<DocumentWorkspaceHandle>();
const noop = () => undefined;
await act(async () => {
  root.render(
    createElement(DocumentWorkspace, {
      ref: handle,
      note,
      initialContent: backendContent,
      viewMode: "markdown",
      textSize: 16,
      smartQuotes: true,
      themeKey: "light",
      findRequest: 0,
      onCloseFind: noop,
      onSession: noop,
      onDocument: async () => undefined,
      onDirty: (dirty: boolean) => {
        reportedDirty = dirty;
      },
      onStatus: (message: string) => statuses.push(message),
      onStats: noop,
      onOutline: noop,
      onHistoryAvailability: noop,
      onTextZoom: noop,
      onEditTaskSource: noop,
    }),
  );
});
await act(async () => {
  await handle.current!.flush();
  await handle.current!.flush();
});
assert.equal(draftWrites.length, 0, "clean flush skips the source bridge");
assert.equal(positionWrites, 0, "unchanged positions skip the position bridge");
await act(async () => {
  handle.current!.format("bold");
});
const submitted = handle.current!.getContent();
let saving!: Promise<boolean>;
await act(async () => {
  saving = handle.current!.save();
  await started;
});
await act(async () => {
  handle.current!.format("italic");
});
const latest = handle.current!.getContent();
assert.notEqual(latest, submitted, "the second edit happened while Save was awaiting");
const noticesBeforeSave = pendingEdits;
let saved = true;
await act(async () => {
  finishSave();
  saved = await saving;
});
assert.equal(saved, false, "newer edits prevent the caller from closing after Save");
assert.equal(reportedDirty, true, "newer edits remain dirty");
assert.equal(pendingEdits, noticesBeforeSave + 1, "native close knows about edits newer than Save");
await act(async () => {
  await handle.current!.flush();
});
assert.equal(backendContent, latest, "recovery contains the newest edit");
assert.equal(backendDirty, true, "recovery keeps the newest edit unsaved");
assert.deepEqual(draftWrites.at(-1), { content: latest, dirty: true });
draftFailure = new Error("recovery disk full");
await act(async () => {
  handle.current!.format("bold");
  await assert.rejects(handle.current!.flush(), draftFailure);
});
const failedContent = handle.current!.getContent();
assert.notEqual(failedContent, latest, "a fresh edit reached the failed recovery write");
assert.equal(backendContent, latest, "a rejected write does not acknowledge the new source");
assert.equal(reportedDirty, true, "failed recovery leaves the current document dirty");
assert.equal(statuses.at(-1), "Could not preserve document state: Error: recovery disk full");
await act(async () => {
  handle.current!.format("italic");
});
const retryContent = handle.current!.getContent();
assert.notEqual(retryContent, failedContent, "editing remains available after failed recovery");
const attemptsBeforeRetry = draftWrites.length;
draftFailure = undefined;
await act(async () => {
  await handle.current!.flush();
  await handle.current!.flush();
});
assert.equal(draftWrites.length, attemptsBeforeRetry + 1, "successful retry alone is acknowledged");
assert.equal(
  backendContent,
  retryContent,
  "retry preserves the newest source, not the failed snapshot",
);
assert.equal(backendDirty, true, "the retried recovery remains unsaved");
assert.equal(handle.current!.getContent(), retryContent, "flush never replaces the editor source");
const input = window.document.querySelector(".cm-content")!;
const view = EditorView.findFromDOM(input as unknown as HTMLElement)!;
assert.ok(view.dom.querySelector(".cm-activeLine"), "typing has a current-line cue");
assert.ok(view.dom.querySelector(".cm-activeLineGutter"), "the editor marks the line number");
await act(async () => {
  const end = view.state.doc.length;
  view.dispatch({ selection: { anchor: end } });
  const consumed = view.state
    .facet(EditorView.inputHandler)
    .some((handleInput) =>
      handleInput(view, end, end, "'", () =>
        view.state.update({ changes: { from: end, insert: "'" } }),
      ),
    );
  assert.equal(consumed, true);
  assert.equal(view.state.selection.main.head, retryContent.length + 1);
  await handle.current!.flush();
});
assert.equal(backendContent, `${retryContent}’`, "typed smart punctuation reaches recovery");
await act(async () => handle.current!.undo());
assert.equal(handle.current!.getContent(), retryContent, "smart punctuation uses normal undo");

// The file shortcut and CodeMirror's delete-word binding share Ctrl+Delete.
// A cancelled prompt must not have already removed the selected text.
function FileCommands() {
  const [confirm, setConfirm] = useState(false);
  useHotkeys(
    createHotkeyDefinitions((action) => {
      if (action === "delete") setConfirm(true);
    }),
  );
  return createElement(DeleteDialog, {
    target: confirm ? { kind: "file", name: note.title, path: note.path } : undefined,
    busy: false,
    error: "",
    onCancel: () => setConfirm(false),
    onConfirm: noop,
  });
}
const dialogs = window.document.createElement("div");
window.document.body.append(dialogs);
const commands = createRoot(dialogs as unknown as HTMLElement);
await act(async () => {
  commands.render(createElement(FileCommands));
  view.focus();
  view.dispatch({ selection: { anchor: 5, head: 1 } });
});
async function press(
  key: string,
  options: { ctrlKey?: boolean; shiftKey?: boolean; code?: string } = {},
) {
  await act(async () => {
    window.document.activeElement!.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        code: key,
        bubbles: true,
        cancelable: true,
        ...options,
      }),
    );
  });
}
await press("Delete", { ctrlKey: true });
assert.equal(handle.current!.getContent(), retryContent);
assert.equal(window.document.activeElement?.textContent, "Cancel");
await press("Unidentified", { code: "Tab", shiftKey: true });
assert.equal(window.document.activeElement?.textContent, "Delete Permanently");
await press("Tab");
assert.equal(window.document.activeElement?.textContent, "Cancel");
await press("Escape");
assert.equal(dialogs.querySelector('[role="alertdialog"]'), null);
assert.equal(view.hasFocus, true);
assert.equal(view.state.selection.main.anchor, 5);
assert.equal(view.state.selection.main.head, 1);

const originalJSON = '{"id":9007199254740993,"items":[1,2]}\r\n';
const formattedJSON =
  '{\r\n  "id": 9007199254740993,\r\n  "items": [\r\n    1,\r\n    2\r\n  ]\r\n}\r\n';
const jsonNote: NoteInfo = { ...note, path: "data.json", title: "data.json", kind: "code" };
const positions = new Map<string, DocumentPosition>();
const actions = window.document.createElement("div");
const status = window.document.createElement("div");
const main = window.document.createElement("main");
main.className = "markpad-main";
actions.className = "document-rail";
status.className = "status-bar";
window.document.body.append(main);
main.append(actions, element, status);
const slots = {
  actions: actions as unknown as HTMLElement,
  status: status as unknown as HTMLElement,
};
async function showDocument(
  viewMode: ViewMode,
  document = jsonNote,
  initialContent = originalJSON,
  findRequest = 0,
) {
  await act(async () => {
    handle.current?.rememberReadingPosition(viewMode);
    const workspace = createElement(DocumentWorkspace, {
      key: document.path || document.id,
      ref: handle,
      note: document,
      initialContent,
      positions,
      viewMode,
      textSize: 16,
      smartQuotes: true,
      themeKey: "light",
      findRequest,
      onCloseFind: noop,
      onSession: noop,
      onDocument: async () => undefined,
      onDirty: (dirty: boolean) => {
        reportedDirty = dirty;
      },
      onStatus: noop,
      onStats: noop,
      onOutline: noop,
      onHistoryAvailability: noop,
      onTextZoom: noop,
      onEditTaskSource: noop,
    });
    root.render(createElement(DocumentSlots, { value: slots }, workspace));
  });
}

async function showJSON(viewMode: "viewer" | "markdown") {
  await showDocument(viewMode);
  return EditorView.findFromDOM(element.querySelector(".cm-content") as unknown as HTMLElement)!;
}
let reader = await showJSON("viewer");
assert.equal(reader.state.readOnly, true);
assert.equal(reader.dom.querySelector(".cm-activeLine, .cm-activeLineGutter"), null);
assert.equal(reader.contentDOM.getAttribute("aria-readonly"), "true");
assert.equal(reader.contentDOM.contentEditable, "false");
assert.equal(element.querySelector(".source-navigation, .selection-action"), null);
assert.ok(status.querySelector(".source-zoom"));
assert.ok(status.querySelector(".source-scroll"));
assert.equal(
  status.querySelector<HTMLInputElement>(".source-line-jump input")?.placeholder,
  "Ln 1, Col 1",
);
assert.equal(reader.hasFocus, true, "keyboard commands reach the viewer without a click");
assert.equal(reader.state.doc.lines, 2);
const jsonWrites = draftWrites.length;
const saveButton = window.document.createElement("button");
saveButton.className = "document-rail";
window.document.body.append(saveButton);
await act(async () => {
  saveButton.focus();
});
await press("a", { ctrlKey: true, code: "KeyA" });
saveButton.remove();
assert.equal(reader.hasFocus, true);
assert.equal(reader.state.selection.main.from, 0);
assert.equal(
  reader.state.selection.main.to,
  reader.state.doc.length,
  "Select All from the document rail includes the entire buffer",
);
const keyStart = originalJSON.indexOf("items");
await act(async () => {
  reader.dispatch({ selection: { anchor: keyStart + 5, head: keyStart } });
  status.querySelector<HTMLInputElement>('[aria-label="Go to line"]')!.focus();
});
await press("a", { ctrlKey: true, code: "KeyA" });
assert.equal(reader.state.selection.main.head, keyStart, "line input owns Select All");
assert.equal(
  status.querySelector<HTMLInputElement>(".source-line-jump input")?.placeholder,
  `Ln 1, Col ${keyStart + 1}`,
  "the status field follows the head of a backward selection",
);
await press("Escape");
assert.equal(reader.hasFocus, true);
assert.equal(element.querySelector(".cm-selectedText")?.textContent, "items");
assert.equal(
  element.querySelector(".cm-line.cm-activeLine"),
  null,
  "selection is not painted over",
);
await act(async () => {
  actions.querySelector<HTMLButtonElement>('[aria-label="Indent JSON"]')!.click();
});
assert.equal(reader.state.sliceDoc(), formattedJSON, "Viewer indents its display only");
assert.equal(
  reader.state.selection.main.head,
  formattedJSON.replaceAll("\r\n", "\n").indexOf("items"),
);
await act(async () => handle.current!.flush());
assert.equal(handle.current!.getContent(), originalJSON);
assert.equal(draftWrites.length, jsonWrites, "reading and indenting never write a draft");
assert.equal(reportedDirty, false);

let jsonEditor = await showJSON("markdown");
assert.equal(jsonEditor.state.sliceDoc(), originalJSON, "Editor starts from unindented source");
assert.equal(jsonEditor.state.selection.main.anchor, keyStart + 5);
assert.equal(jsonEditor.state.selection.main.head, keyStart);
assert.equal(jsonEditor.contentDOM.getAttribute("aria-readonly"), null);
await act(async () => {
  actions.querySelector<HTMLButtonElement>('[aria-label="Format JSON"]')!.click();
});
assert.equal(handle.current!.getContent(), formattedJSON, "Format JSON edits the draft");
assert.equal(reportedDirty, true);
assert.equal(jsonEditor.state.sliceDoc(), formattedJSON);
reader = await showJSON("viewer");
assert.equal(reader.state.sliceDoc(), formattedJSON, "Viewer reads the current draft");
const second = reader.state.doc.line(5).from + 4;
await act(async () => reader.dispatch({ selection: { anchor: second, head: second + 1 } }));
jsonEditor = await showJSON("markdown");
assert.equal(
  jsonEditor.state.selection.main.head,
  second + 1,
  "a new reader selection wins over the undo snapshot",
);
assert.equal(element.querySelector(".cm-selectedText")?.textContent, "2");
await act(async () => handle.current!.undo());
assert.equal(handle.current!.getContent(), originalJSON, "Format is undoable across mode switches");
assert.equal(reportedDirty, false);
await act(async () => handle.current!.redo());
assert.equal(jsonEditor.state.sliceDoc(), formattedJSON, "Redo restores the formatted document");
assert.equal(element.querySelector(".cm-selectedText")?.textContent, "items");
await act(async () => handle.current!.undo());
assert.equal(jsonEditor.state.selection.main.head, keyStart);
await act(async () => handle.current!.redo());
assert.equal(element.querySelector(".cm-selectedText")?.textContent, "items");
await act(async () => handle.current!.flush());
assert.equal(backendContent, formattedJSON, "Recovery receives the actual editor content");
for (const mode of ["markdown", "viewer"] as const) {
  await showJSON(mode);
  await act(async () => handle.current!.revert());
  assert.equal(handle.current!.getContent(), originalJSON, "Revert restores the original bytes");
  assert.equal(backendDirty, false);
  if (mode === "viewer") await showJSON("markdown");
  await act(async () => handle.current!.undo());
  assert.equal(handle.current!.getContent(), formattedJSON, `Revert from ${mode} can be undone`);
  await act(async () => handle.current!.redo());
  assert.equal(handle.current!.getContent(), originalJSON);
  await act(async () => handle.current!.undo());
}
await act(async () => handle.current!.flush());

const md = { ...note, id: "md", path: "article.md", kind: "markdown" };
const article = "# Intro\r\n\r\nSee **here** and **here**.";
await showDocument("markdown", md, article);
const start = article.replaceAll("\r\n", "\n").lastIndexOf("here");
await act(async () => {
  element.querySelector("textarea")!.setSelectionRange(start, start + 4);
});
await showDocument("viewer", md, article);
assert.equal(window.getSelection().toString(), "here", "Preview exposes the selected literal");
await press("Delete", { ctrlKey: true });
assert.equal(window.document.activeElement?.textContent, "Cancel");
window.getSelection().removeAllRanges(); // WebKit removes native ranges in inert panes.
await press("Escape");
assert.equal(window.getSelection().toString(), "here", "Cancel restores the Preview selection");

const menuHost = window.document.createElement("div");
window.document.body.append(menuHost);
const menu = createRoot(menuHost as unknown as HTMLElement);
let selectionAtCommand: string | undefined;
await act(async () => {
  menu.render(
    createElement(CommandPalette, {
      scope: "actions",
      notes: [md],
      activeId: md.id,
      onClose: () => menu.render(null),
      onActivate: noop,
      actions: [
        {
          id: "view.source",
          title: "View raw Markdown (read-only)",
          category: "View",
          run() {
            selectionAtCommand = window.getSelection().toString();
          },
        },
      ],
    }),
  );
});
window.getSelection().removeAllRanges();
await press("Enter");
assert.equal(selectionAtCommand, "here", "More restores the selection before switching views");
await act(async () => menu.unmount());
menuHost.remove();

// Exercise both input methods against the actual portal. A background row
// must never save the active document or use its ID for a destructive action.
const fileHost = window.document.createElement("div");
window.document.body.append(fileHost);
const fileRoot = createRoot(fileHost as unknown as HTMLElement);
const pendingMenu: FileMenuRequest = {
  x: 0,
  y: 0,
  target: { source: "open", note },
  opener: fileHost as unknown as HTMLElement,
};
const refreshed = session();
refreshed.notes[0].dirty = true;
assert.equal(
  keepFileMenu(pendingMenu, refreshed),
  pendingMenu,
  "a recovery write keeps the menu open",
);
refreshed.notes[0].path = "renamed.txt";
assert.equal(keepFileMenu(pendingMenu, refreshed), undefined, "a rename invalidates the old path");
refreshed.notes = [];
assert.equal(keepFileMenu(pendingMenu, refreshed), undefined, "a removed file has no actions");
const calls: string[] = [];
function FileActions({
  target,
  readOnly,
}: {
  target: FileMenuRequest["target"];
  readOnly: boolean;
}) {
  const [request, show] = useState<FileMenuRequest>();
  return createElement(
    "div",
    null,
    createElement("button", fileMenuTrigger(target, show), "File"),
    request &&
      createElement(FileMenu, {
        request,
        activeId: note.id,
        scale: 1.5,
        onDismiss: () => show(undefined),
        onActivate: (id) => calls.push(`activate:${id}`),
        onOpenPath: noop,
        onToggleStar: noop,
        onRemoveFavorite: (id) => calls.push(`unstar:${id}`),
        onRemoveRecent: (path) => calls.push(`forget:${path}`),
        onInfo: noop,
        onFolder: noop,
        onCopy: (value) => calls.push(`copy:${value}`),
        onSaveAs: readOnly ? undefined : noop,
        onRename: noop,
        onClose: noop,
        onDelete: (entry) => calls.push(`confirm:${entry.id}`),
      }),
  );
}
const fileMenu = () => window.document.querySelector('[role="menu"].context-menu');
async function openMenu(target: FileMenuRequest["target"], readOnly = false) {
  await act(async () => fileRoot.render(createElement(FileActions, { target, readOnly })));
  await act(async () => {
    fileHost.querySelector("button")!.dispatchEvent(
      new window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 110,
        clientY: 92,
        button: 2,
      }),
    );
  });
  const box = fileMenu()!;
  assert.equal(box.parentElement, window.document.body);
  assert.equal(box.style.left, "110px");
  assert.equal(box.style.top, "92px");
  const rows = [...box.querySelectorAll('[role="menuitem"]')];
  assert.equal(window.document.activeElement, rows[0]);
  return rows.map((row) => row.textContent);
}
async function pick(label: string) {
  const row = [...fileMenu()!.querySelectorAll("button")].find(
    (item) => item.textContent === label,
  );
  assert.ok(row, `action ${label} exists`);
  await act(async () => row.click());
  assert.equal(fileMenu(), null);
}
const background = { ...note, id: "other", title: "other.txt", path: "/docs/other.txt" };
const backgroundItems = await openMenu({ source: "open", note: background });
assert.equal(backgroundItems[0], "Switch to file");
assert.ok(!backgroundItems.includes("Save as…"));
await press("ArrowUp");
assert.equal(window.document.activeElement?.textContent, "Delete file…");
await press("ArrowDown");
assert.equal(window.document.activeElement?.textContent, "Switch to file");
await press("Escape");
assert.equal(window.document.activeElement, fileHost.querySelector("button"));
await press("F10", { shiftKey: true });
await act(async () => {
  fileMenu()!.dispatchEvent(new window.Event("scroll"));
});
await pick("Delete file…");
await press("ContextMenu");
await pick("Copy file path");
await openMenu({ source: "favorite", note: { ...background, id: "bookmark" } });
assert.equal(fileMenu()!.querySelector("[data-danger]"), null);
await pick("Remove from favorites");
const missingItems = await openMenu({ source: "recent", note: { ...background, missing: true } });
assert.ok(!missingItems.includes("Open file"));
assert.ok(!missingItems.includes("Delete file…"));
await pick("Remove from recent");
assert.deepEqual(calls, [
  "confirm:other",
  "copy:/docs/other.txt",
  "unstar:bookmark",
  "forget:/docs/other.txt",
]);
assert.deepEqual(await openMenu({ source: "open", note: { ...note, path: "" } }), [
  "Save as…",
  "File information",
  "Close draft",
  "Delete draft…",
]);
await act(async () => window.document.body.dispatchEvent(new window.Event("scroll")));
assert.equal(fileMenu(), null);
assert.ok(!(await openMenu({ source: "open", note }, true)).includes("Save as…"));
await act(async () =>
  window.document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true })),
);
assert.equal(fileMenu(), null);
await act(async () => fileRoot.unmount());
fileHost.remove();

await showDocument("source", md, article);
const raw = EditorView.findFromDOM(element.querySelector(".cm-content") as unknown as HTMLElement)!;
assert.equal(raw.state.readOnly, true);
assert.ok(raw.contentDOM.classList.contains("cm-lineWrapping"), "long Markdown lines wrap");
assert.equal(raw.contentDOM.getAttribute("aria-label"), "Raw Markdown (read-only)");
assert.equal(raw.state.sliceDoc(), article);
assert.equal(raw.state.selection.main.from, start, "raw view opens on the selected occurrence");
assert.equal(raw.state.selection.main.to, start + 4);
assert.ok(status.querySelector(".source-line-jump"));
assert.ok(actions.querySelector('[aria-label="Copy raw Markdown"]'));
await showDocument("viewer", md, article);
assert.equal(window.getSelection().toString(), "here", "Preview restores the raw selection");

// The narrow Settings panel uses icons. Each category must still have a
// name, and switching from a scrolled category must expose the search field.
const settingsHost = window.document.createElement("div");
window.document.body.append(settingsHost);
const settingsRoot = createRoot(settingsHost as unknown as HTMLElement);
function SettingsTest() {
  const [preferences, onChange] = useState(DEFAULT_PREFERENCES);
  return createElement(SettingsPanel, {
    preferences,
    storagePath: "/data/notes",
    onChange,
    onClose: noop,
    onAbout: noop,
    onChangelog: noop,
    onTour: noop,
    onBeforeInstall: async () => {
      throw new Error("draft write failed");
    },
  });
}
await act(async () => {
  settingsRoot.render(createElement(SettingsTest));
});
const field = (selector: string) => settingsHost.querySelector(selector)!;
const settingSearch = field('[aria-label="Search settings"]');
assert.equal(window.document.activeElement, settingSearch);
async function typeFilter(input: typeof settingSearch, value: string) {
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(
      input,
      value,
    );
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
await typeFilter(settingSearch, "sidebar");
assert.equal(settingsHost.querySelectorAll(".settings-results button").length, 2);
await press("ArrowDown");
assert.equal(window.document.activeElement, field(".settings-results button"));
await press("Escape");
assert.equal(window.document.activeElement, settingSearch);
await typeFilter(settingSearch, "Recent");
await press("Enter");
const recentSwitch = '[data-setting="recent"] input';
assert.equal(window.document.activeElement, field(recentSwitch));
await act(async () => field(recentSwitch).click());
await typeFilter(settingSearch, "smart quotes");
await press("Enter");
await act(async () => field("#smart-quotes").click());
assert.match(field(".writing-sample").textContent, /“/);
await act(async () => field(".settings-footer button").click());
assert.doesNotMatch(field(".writing-sample").textContent, /“/);
await act(async () => field('[aria-label="Files"]').click());
assert.equal(field(recentSwitch).getAttribute("aria-checked"), "false");
assert.equal(field(".help-storage code").textContent, "/data/notes");
await act(async () => field('[aria-label="Help & updates"]').click());
const helpSearch = field('[aria-label="Search help"]');
await typeFilter(helpSearch, "JSON");
assert.equal(settingsHost.querySelectorAll(".help-guides details[open]").length, 1);
await press("Escape");
assert.ok(settingsHost.querySelectorAll(".help-guides details").length > 1);
assert.equal(updateChecks, 0, "help and search work without contacting GitHub");
await act(async () => field(".update-panel button").click());
assert.equal(updateChecks, 1);
await act(async () => field(".update-panel button.primary").click());
assert.match(field(".update-status").textContent, /draft write failed/);
assert.equal(installs, 0, "failed draft flush blocks installation");
await act(async () => field(".help-shortcut-link").click());
assert.equal(window.document.activeElement, field(".shortcut-filter input"));
await act(async () => field('[aria-label="Appearance"]').click());
for (const button of settingsHost.querySelectorAll(".settings-nav button")) {
  assert.equal(button.getAttribute("aria-label"), button.textContent);
}
settingsHost.querySelector(".settings-content")!.scrollTop = 350;
await act(async () => settingsHost.querySelector('button[aria-label="Keyboard"]')!.click());
assert.equal(settingsHost.querySelector(".settings-content")!.scrollTop, 0);
const shortcutInput = settingsHost.querySelector('input[aria-label="Search keyboard shortcuts"]')!;
const allShortcuts = settingsHost.querySelectorAll(".shortcut-row").length;
assert.ok(allShortcuts > 20);
async function filterShortcuts(value: string) {
  await typeFilter(shortcutInput, value);
  return [...settingsHost.querySelectorAll(".shortcut-row strong")].map((row) => row.textContent);
}
assert.deepEqual(await filterShortcuts("REOPEN"), ["Reopen closed file"]);
assert.deepEqual(await filterShortcuts(shortcutLabel("navigation.line")!), ["Go to line"]);
assert.deepEqual(await filterShortcuts("impossible shortcut"), []);
assert.match(settingsHost.querySelector("output")!.textContent, /No shortcuts found/);
await press("Escape");
assert.equal(settingsHost.querySelectorAll(".shortcut-row").length, allShortcuts);
assert.equal(window.document.activeElement, shortcutInput);
await act(async () => settingsRoot.unmount());
settingsHost.remove();
await act(async () => commands.unmount());
await showDocument("split", md, article);
assert.equal(actions.querySelector(".split-scroll-rail")?.getAttribute("aria-pressed"), "true");
assert.equal(actions.querySelector('[aria-label="Format JSON"]'), null);
assert.equal(status.querySelector(".source-line-jump"), null);
assert.equal(status.querySelectorAll(".source-zoom").length, 1);
const split = element.querySelector("textarea")!;
assert.equal(split.selectionStart, start, "Split returns to the same occurrence after CRLF");
assert.equal(split.selectionEnd, start + 4);
await showDocument("markdown", md, article);
assert.equal(actions.querySelector(".split-scroll-rail"), null);
assert.equal(split.selectionEnd, start + 4, "leaving Split preserves the shared textarea range");
for (const shiftKey of [false, true]) {
  await act(async () => {
    split.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Tab",
        ctrlKey: true,
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  assert.equal(handle.current!.getContent(), article, "changing tabs never indents selected text");
  assert.equal(split.value.slice(split.selectionStart, split.selectionEnd), "here");
}
await act(async () => handle.current!.format("bold"));
const editedArticle = handle.current!.getContent();
assert.notEqual(editedArticle, article);
await act(async () => handle.current!.revert());
assert.equal(handle.current!.getContent(), article);
await act(async () => handle.current!.undo());
assert.equal(handle.current!.getContent(), editedArticle, "Markdown Revert takes one undo");
await act(async () => handle.current!.flush());

await showDocument("markdown", { ...md, id: "list", path: "list.md" }, "A\r\nB\r\nC");
const list = element.querySelector("textarea")!;
await act(async () => list.setSelectionRange(0, 4, "backward"));
await press("Tab");
assert.equal(handle.current!.getContent(), "    A\r\n    B\r\nC", "Tab indents selected rows");
assert.equal(list.selectionDirection, "backward");
assert.equal(list.value.slice(list.selectionStart, list.selectionEnd), "    A\n    B\n");
await press("Unidentified", { code: "Tab", shiftKey: true });
assert.equal(handle.current!.getContent(), "A\r\nB\r\nC", "Shift+Tab reverses block indentation");
assert.equal(list.selectionEnd, 4);
await act(async () => list.setSelectionRange(0, 1));
await act(async () => handle.current!.format("link"));
assert.equal(list.value.slice(list.selectionStart, list.selectionEnd), "url");
assert.equal(handle.current!.getContent(), "[A](url)\r\nB\r\nC");
await act(async () => handle.current!.undo());
await act(async () => {
  list.setSelectionRange(0, 4);
  handle.current!.format("ol");
});
assert.equal(handle.current!.getContent(), "1. A\r\n2. B\r\nC", "number each selected line only");
await act(async () => handle.current!.undo());
assert.equal(list.value.slice(list.selectionStart, list.selectionEnd), "A\nB\n");
await act(async () => {
  list.setSelectionRange(1, 1);
  handle.current!.format("bold");
});
assert.equal(list.value.slice(list.selectionStart, list.selectionEnd), "bold");
await act(async () => {
  // Use the DOM setter as a browser keystroke would; setting the tracked
  // value through React's setter suppresses the subsequent change event.
  const typed =
    list.value.slice(0, list.selectionStart) + "x" + list.value.slice(list.selectionEnd);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(list, typed);
  list.dispatchEvent(new window.Event("input", { bubbles: true }));
});
assert.equal(handle.current!.getContent(), "A**x**\r\nB\r\nC", "typing replaces the placeholder");
await act(async () => handle.current!.flush());

for (const doc of [md, jsonNote]) {
  const tab = { ...doc, path: "return-" + doc.path };
  const before = doc === md ? "one\r\ntwo" : originalJSON;
  await showDocument("markdown", tab, before);
  await act(async () => {
    if (doc === md) handle.current!.format("bold");
    else actions.querySelector<HTMLButtonElement>('[aria-label="Format JSON"]')!.click();
  });
  const after = handle.current!.getContent();
  assert.notEqual(after, before);
  await act(async () => handle.current!.flush());
  await showDocument("markdown", { ...md, id: "other", path: "other.md" }, "");
  await showDocument("markdown", { ...tab, dirty: true }, after);
  await act(async () => handle.current!.undo());
  assert.equal(handle.current!.getContent(), before, `Undo survives a ${doc.kind} tab switch`);
  assert.equal(reportedDirty, false, "returning to the original baseline clears Unsaved");
  await act(async () => handle.current!.redo());
  assert.equal(handle.current!.getContent(), after);
  await act(async () => handle.current!.flush());
  await showDocument("markdown", { ...md, id: "other", path: "other.md" }, "");
  const replaced = "x".repeat(after.length);
  await showDocument("markdown", { ...tab, dirty: true }, replaced);
  await act(async () => handle.current!.undo());
  assert.equal(
    handle.current!.getContent(),
    replaced,
    "same-length replacement rejects stale undo",
  );
}

const windowsText = { ...note, id: "windows", path: "windows.txt", kind: "text" };
const multiline = "one\r\ntwo\r\n";
await showDocument("markdown", windowsText, multiline);
const whole = EditorView.findFromDOM(
  element.querySelector(".cm-content") as unknown as HTMLElement,
)!;
await act(async () => {
  whole.dispatch({ changes: { from: 0, to: whole.state.doc.length, insert: "x" } });
  await handle.current!.flush();
});
await showDocument("markdown", { ...md, id: "other", path: "other.md" }, "");
await showDocument("markdown", { ...windowsText, dirty: true }, "x");
await act(async () => handle.current!.undo());
assert.equal(
  handle.current!.getContent(),
  multiline,
  "Undo recovers CRLF after a single-line edit",
);
assert.equal(reportedDirty, false);

const searchNote = { ...note, id: "search", path: "search.txt" };
const searchText = "Cat cat\r\n🪶 Cat\r\n";
await showDocument("viewer", searchNote, searchText);
const searchView = EditorView.findFromDOM(
  element.querySelector(".cm-content") as unknown as HTMLElement,
)!;
await act(async () => goToSourceLine(searchView, 2, 2));
assert.equal(searchView.state.selection.main.head, 8, "a jump cannot split a surrogate pair");
await act(async () => goToSourceLine(searchView, 2, 44));
assert.equal(searchView.state.selection.main.head, 14, "long columns clamp to the line end");
await act(async () => searchView.dispatch({ selection: { anchor: 14, head: 11 } }));
await showDocument("viewer", searchNote, searchText, 1);
const findInput = element.querySelector<HTMLInputElement>("#find-bar input")!;
assert.equal(findInput.value, "Cat");
assert.equal(findInput.selectionStart, 0);
assert.equal(findInput.selectionEnd, 3);
assert.equal(element.querySelector(".file-find-status")?.textContent, "3 of 3");
const matchCase = element.querySelector<HTMLButtonElement>('[aria-label="Match case"]')!;
await act(async () => matchCase.click());
assert.equal(matchCase.getAttribute("aria-pressed"), "true");
assert.equal(element.querySelector(".file-find-status")?.textContent, "2 of 2");
assert.equal(
  searchView.state.selection.main.head,
  11,
  "opening Find keeps the selection direction",
);
await act(async () =>
  element.querySelector<HTMLButtonElement>('[aria-label="Find previous"]')!.click(),
);
assert.equal(searchView.state.selection.main.from, 0);
assert.equal(searchView.state.sliceDoc(), searchText);
assert.equal(document.activeElement, findInput, "stepping through results keeps focus in Find");
await act(async () => {
  searchView.focus();
  searchView.dispatch({ selection: { anchor: 4, head: 7 } });
});
await showDocument("viewer", searchNote, searchText, 2);
assert.equal(findInput.value, "cat", "Find responds to a new selection while open");
assert.equal(element.querySelector(".file-find-status")?.textContent, "1 of 1");
await act(async () => {
  searchView.focus();
  searchView.dispatch({ selection: { anchor: 0, head: searchView.state.doc.length } });
});
await showDocument("viewer", searchNote, searchText, 3);
assert.equal(findInput.value, "cat", "Select All keeps the previous query");
assert.equal(element.querySelector(".file-find-status")?.textContent, "", "no stale count");
assert.equal(searchView.state.selection.main.to, searchView.state.doc.length);

const phraseNote = { ...md, id: "phrase", path: "phrase.md" };
const phraseText = "# Notes\n\nHello **Cat** and hello **cat**.";
await showDocument("split", phraseNote, phraseText);
const rendered = element.querySelector("#viewer p")!;
const phraseRange = window.document.createRange();
phraseRange.setStart(rendered.firstChild!, 0);
phraseRange.setEnd(rendered.querySelector("strong")!.firstChild!, 3);
window.getSelection().removeAllRanges();
window.getSelection().addRange(phraseRange);
await showDocument("split", phraseNote, phraseText, 1);
assert.equal(element.querySelector<HTMLInputElement>("#find-bar input")?.value, "Hello Cat");
assert.equal(
  element.querySelector(".file-find-status")?.textContent,
  "1 of 2",
  "Split can search a rendered phrase that crosses Markdown formatting",
);
await press("Escape");
assert.equal(window.document.activeElement, element.querySelector("#viewer-container"));
assert.equal(window.getSelection().toString(), "Hello Cat");
await showDocument("markdown", phraseNote, phraseText);
const phraseEditor = element.querySelector("textarea")!;
const cat = phraseText.indexOf("**Cat**");
await act(async () => phraseEditor.setSelectionRange(cat, cat + 7, "backward"));
await showDocument("markdown", phraseNote, phraseText, 1);
assert.equal(element.querySelector<HTMLInputElement>("#find-bar input")?.value, "**Cat**");
assert.equal(phraseEditor.selectionDirection, "backward");
await act(async () =>
  element.querySelector<HTMLButtonElement>('[aria-label="Find next"]')!.click(),
);
assert.equal(phraseEditor.selectionStart, phraseText.lastIndexOf("**cat**"));
assert.equal(handle.current!.getContent(), phraseText);
assert.equal(reportedDirty, false);

const swift = { ...jsonNote, path: "file.swift" };
const code = 'let x = "sample"\nlet y = 2\n';
await showDocument("viewer", swift, code);
await press("a", { ctrlKey: true, code: "KeyA" });
assert.equal(
  window.getSelection().toString(),
  code,
  "static Select All includes the final newline",
);

const blank = { ...md, id: "blank", path: "", dirty: true };
await showDocument("markdown", blank, "");
assert.equal(
  window.document.activeElement,
  element.querySelector("textarea"),
  "new drafts are ready for typing",
);
const before = pendingEdits;
await act(async () => {
  handle.current!.format("bold");
  handle.current!.format("italic");
});
assert.equal(
  pendingEdits,
  before + 1,
  "native quit sees a pending first edit even on a legacy dirty blank note",
);
await act(async () => handle.current!.flush());
assert.equal(
  backendContent,
  handle.current!.getContent(),
  "immediate flush includes the newest edit",
);
assert.ok(backendContent.length > 0);

const invoked: number[] = [];
const paletteActions = Array.from({ length: 27 }, (_, index) => ({
  id: `action.${index}`,
  title: `Action ${index}`,
  category: "File",
  enabled: index !== 10,
  run() {
    invoked.push(index);
  },
}));
await act(async () => {
  root.render(
    createElement(CommandPalette, {
      actions: paletteActions,
      notes: [note],
      activeId: note.id,
      scope: "actions",
      onClose: noop,
      onActivate: noop,
    }),
  );
});
assert.equal(
  element.querySelectorAll('[role="option"]').length,
  26,
  "More shows all enabled actions",
);
await press("End");
assert.equal(
  element.querySelector('[aria-selected="true"] .command-item-title')?.textContent,
  "Action 26",
);
await press("Enter");
await press("Home");
await press("Enter");
assert.deepEqual(invoked, [26, 0]);
await act(async () => {
  root.unmount();
});
assert.equal(actions.childElementCount + status.childElementCount, 0);
await window.happyDOM.close();
console.log(
  "Workspace DOM: recovery, delayed save, smart quotes, navigation, Find, actions and undo passed",
);
