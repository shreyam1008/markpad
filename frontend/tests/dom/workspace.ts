// Exercise the public workspace handle with a real DOM and a delayed native save.
import assert from "node:assert/strict";

import { Window } from "happy-dom";

import type { DocumentWorkspaceHandle } from "../../src/components/DocumentWorkspace";
import type { NoteInfo, SessionState } from "../../src/workspace/types";

const window = new Window();
Object.assign(globalThis, {
  window,
  document: window.document,
  navigator: window.navigator,
  Node: window.Node,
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
const { act, createElement, createRef } = await import("react");
const { createRoot } = await import("react-dom/client");
const { EditorView } = await import("@codemirror/view");
const { DocumentWorkspace } = await import("../../src/components/DocumentWorkspace");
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
let saved = true;
await act(async () => {
  finishSave();
  saved = await saving;
});
assert.equal(saved, false, "newer edits prevent the caller from closing after Save");
assert.equal(reportedDirty, true, "newer edits remain dirty");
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

const originalJSON = '{"id":9007199254740993,"items":[1,2]}\r\n';
const formattedJSON =
  '{\r\n  "id": 9007199254740993,\r\n  "items": [\r\n    1,\r\n    2\r\n  ]\r\n}\r\n';
const jsonNote: NoteInfo = { ...note, path: "data.json", title: "data.json", kind: "code" };
async function showJSON(viewMode: "viewer" | "markdown") {
  await act(async () => {
    handle.current?.rememberReadingPosition();
    root.render(
      createElement(DocumentWorkspace, {
        key: "json",
        ref: handle,
        note: jsonNote,
        initialContent: originalJSON,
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
      }),
    );
  });
  return EditorView.findFromDOM(element.querySelector(".cm-content") as unknown as HTMLElement)!;
}

let reader = await showJSON("viewer");
assert.equal(reader.state.readOnly, true);
assert.equal(reader.state.doc.lines, 2);
const jsonWrites = draftWrites.length;
await act(async () => {
  element.querySelector<HTMLButtonElement>('[aria-label="Indent JSON"]')!.click();
});
assert.equal(reader.state.sliceDoc(), formattedJSON, "Viewer indents its display only");
await act(async () => handle.current!.flush());
assert.equal(handle.current!.getContent(), originalJSON);
assert.equal(draftWrites.length, jsonWrites, "reading and indenting never write a draft");
assert.equal(reportedDirty, false);

let jsonEditor = await showJSON("markdown");
assert.equal(jsonEditor.state.sliceDoc(), originalJSON, "Editor starts from unindented source");
await act(async () => {
  element.querySelector<HTMLButtonElement>('[aria-label="Format JSON"]')!.click();
});
assert.equal(handle.current!.getContent(), formattedJSON, "Format JSON edits the draft");
assert.equal(reportedDirty, true);
assert.equal(jsonEditor.state.sliceDoc(), formattedJSON);
reader = await showJSON("viewer");
assert.equal(reader.state.sliceDoc(), formattedJSON, "Viewer reads the current draft");
jsonEditor = await showJSON("markdown");
await act(async () => handle.current!.undo());
assert.equal(handle.current!.getContent(), originalJSON, "Format is undoable across mode switches");
assert.equal(reportedDirty, false);
await act(async () => handle.current!.redo());
assert.equal(jsonEditor.state.sliceDoc(), formattedJSON, "Redo restores the formatted document");
await act(async () => handle.current!.flush());
assert.equal(backendContent, formattedJSON, "Recovery receives the actual editor content");

await act(async () => {
  root.unmount();
});
await window.happyDOM.close();
console.log(
  "Workspace DOM: recovery, delayed save, smart quotes, and JSON view/format/undo passed",
);
