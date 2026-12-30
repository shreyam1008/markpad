import { availableViews, defaultView, fileType } from "./documents";
import type { SourceLocation } from "./source-editor";
import type { SessionState, ViewMode } from "./types";

export interface WorkspaceState {
  session: SessionState;
  content: string;
  contentVersion: number;
  location?: SourceLocation;
  viewMode: ViewMode;
  status: string;
  ready: boolean;
  recentlyClosed: string[];
}

export type WorkspaceAction =
  | { type: "loaded"; session: SessionState; content: string }
  | { type: "session"; session: SessionState }
  | { type: "closed"; id: string }
  | { type: "forget-closed"; path: string }
  | { type: "document"; session: SessionState; content: string; location?: SourceLocation }
  | { type: "view"; mode: ViewMode }
  | { type: "status"; status: string };

export const emptySession: SessionState = {
  activeId: "",
  notes: [],
  favorites: [],
  recents: [],
};

export const initialWorkspaceState: WorkspaceState = {
  session: emptySession,
  content: "",
  contentVersion: 0,
  viewMode: "markdown",
  status: "Starting…",
  ready: false,
  recentlyClosed: [],
};

function active(session: SessionState) {
  return session.notes.find((note) => note.id === session.activeId);
}

function stillClosed(paths: string[], session: SessionState) {
  return paths.length
    ? paths.filter((path) => !session.notes.some((note) => note.path === path))
    : paths;
}

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "closed": {
      // Only an acknowledged close gets here. Read the latest path in case
      // Save As just gave the draft a name. Never retain discarded content.
      const path = state.session.notes.find((note) => note.id === action.id)?.path;
      if (!path) return state;
      const others = state.recentlyClosed.filter((item) => item !== path);
      return { ...state, recentlyClosed: [path, ...others].slice(0, 10) };
    }
    case "forget-closed":
      return {
        ...state,
        recentlyClosed: state.recentlyClosed.filter((path) => path !== action.path),
      };
    case "loaded":
      return {
        ...state,
        session: action.session,
        content: action.content,
        contentVersion: state.contentVersion + 1,
        viewMode: defaultView(active(action.session)),
        status: "Ready",
        ready: true,
      };
    case "document":
      return {
        ...state,
        recentlyClosed: stillClosed(state.recentlyClosed, action.session),
        location: action.location,
        session: action.session,
        content: action.content,
        contentVersion: state.contentVersion + 1,
        viewMode: defaultView(active(action.session)),
      };
    case "session": {
      const note = active(action.session);
      const keepView =
        note?.id === state.session.activeId &&
        availableViews(fileType(note.path, note.kind), note).includes(state.viewMode);
      return {
        ...state,
        recentlyClosed: stillClosed(state.recentlyClosed, action.session),
        session: action.session,
        viewMode: keepView ? state.viewMode : defaultView(note),
      };
    }
    case "view":
      return { ...state, viewMode: action.mode };
    case "status":
      return { ...state, status: action.status };
  }
}
