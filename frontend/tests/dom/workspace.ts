// Exercise the public workspace handle with a real DOM and a delayed native save.
import assert from "node:assert/strict";

import { Window } from "happy-dom";

import type {
  DocumentPosition,
  DocumentWorkspaceHandle,
} from "../../src/components/DocumentWorkspace";
import type { NoteInfo, SessionState } from "../../src/workspace/types";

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
const { createHotkeyDefinitions } = await import("../../src/shortcuts");
const { DeleteDialog } = await import("../../src/components/DeleteDialog");
const { DocumentWorkspace } = await import("../../src/components/DocumentWorkspace");
const { DocumentSlots } = await import("../../src/components/SourceNavigation");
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
      findOpen: false,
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
  viewMode: "viewer" | "markdown" | "split",
  document = jsonNote,
  initialContent = originalJSON,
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
      findOpen: false,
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

await act(async () => {
  root.unmount();
});
assert.equal(actions.childElementCount + status.childElementCount, 0);
await window.happyDOM.close();
console.log(
  "Workspace DOM: recovery, delayed save, smart quotes, Markdown and JSON navigation/undo passed",
);
