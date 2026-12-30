import { describe, expect, test } from "bun:test";

import { initialWorkspaceState, workspaceReducer } from "../src/workspace/state";
import type { SessionState } from "../src/workspace/types";

const session: SessionState = {
  activeId: "a",
  favorites: [],
  recents: [],
  notes: [
    {
      id: "a",
      title: "A.md",
      path: "/tmp/A.md",
      dirty: false,
      star: false,
      kind: "markdown",
      viewMode: "split",
      size: 1,
      scrollTop: 0,
      viewTop: 0,
      cursor: 0,
    },
  ],
};

describe("workspace reducer", () => {
  test("loads one authoritative session snapshot", () => {
    const state = workspaceReducer(initialWorkspaceState, {
      type: "loaded",
      session,
      content: "# A",
    });
    expect(state.ready).toBe(true);
    expect(state.session).toBe(session);
    expect(state.content).toBe("# A");
    expect(state.viewMode).toBe("split");
  });

  test("replaces document content on activation", () => {
    const loaded = workspaceReducer(initialWorkspaceState, {
      type: "loaded",
      session,
      content: "one",
    });
    const next = workspaceReducer(loaded, { type: "document", session, content: "two" });
    expect(next.content).toBe("two");
    expect(next.contentVersion).toBe(2);
  });

  test("reopen remembers only closed saved paths, newest first, until opened or forgotten", () => {
    const a = session.notes[0];
    const b = { ...a, id: "b", path: "/tmp/B.md" };
    const draft = { ...a, id: "draft", path: "" };
    const loaded = workspaceReducer(initialWorkspaceState, {
      type: "loaded",
      session: { ...session, notes: [a, b, draft] },
      content: "one",
    });
    const closed = workspaceReducer(loaded, { type: "closed", id: b.id });
    const remaining = workspaceReducer(closed, {
      type: "session",
      session: { ...session, notes: [a, draft] },
    });
    const both = workspaceReducer(remaining, { type: "closed", id: a.id });
    const next = workspaceReducer(both, {
      type: "document",
      session: { ...session, notes: [draft], activeId: draft.id },
      content: "",
    });
    expect(next.recentlyClosed).toEqual([a.path, b.path]);
    expect(workspaceReducer(next, { type: "closed", id: draft.id })).toBe(next);
    const opened = workspaceReducer(next, { type: "document", session, content: "from disk" });
    expect(opened.recentlyClosed).toEqual([b.path]);
    expect(
      workspaceReducer(opened, { type: "forget-closed", path: b.path }).recentlyClosed,
    ).toEqual([]);
    // A session change alone (e.g. permanent deletion) never records a close.
    expect(workspaceReducer(loaded, { type: "session", session }).recentlyClosed).toEqual([]);
  });
  test("Save As is remembered on close, with at most ten paths per session", () => {
    const draft = { ...session.notes[0], path: "" };
    let state = workspaceReducer(initialWorkspaceState, {
      type: "loaded",
      session: { ...session, notes: [draft] },
      content: "new",
    });
    for (let index = 0; index < 12; index++) {
      const saved = { ...draft, path: `/tmp/note-${index}.md` };
      state = workspaceReducer(state, { type: "session", session: { ...session, notes: [saved] } });
      state = workspaceReducer(state, { type: "closed", id: saved.id });
      state = workspaceReducer(state, { type: "session", session: { ...session, notes: [draft] } });
    }
    expect(state.recentlyClosed).toEqual(
      Array.from({ length: 10 }, (_, i) => `/tmp/note-${11 - i}.md`),
    );
    expect(initialWorkspaceState.recentlyClosed).toEqual([]);
  });
});
