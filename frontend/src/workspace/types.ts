import type { Events } from "@wailsio/runtime";

import type {
  FileInfoResult,
  NoteInfo as BoundNoteInfo,
  RecentInfo,
  SaveConflictInfo,
} from "../../bindings/markpad/models";

export type { HistoryEntry } from "../../bindings/markpad/internal/session/models";
export type { RecentInfo, SaveConflictInfo, UpdateInfo } from "../../bindings/markpad/models";

export type ViewMode = "markdown" | "split" | "viewer" | "source";
export type DraftFormat = "md" | "txt" | "json" | "yaml";
export type FileType = "md" | "text" | "code" | "pdf" | "image" | "ebook" | "office" | "archive";

// Older browser fixtures may not include the task-board badge.
export type NoteInfo = Omit<BoundNoteInfo, "taskBoard"> & { taskBoard?: boolean };
export type FileInfo = FileInfoResult;

export interface SessionState {
  activeId: string;
  notes: NoteInfo[];
  favorites: NoteInfo[];
  recents: RecentInfo[];
}

export interface SaveResult {
  session: SessionState;
  conflict?: SaveConflictInfo;
}

export interface OutlineItem {
  level: number;
  text: string;
  line: number;
}

export interface EditorStats {
  label: string;
  lines: number;
  words: number;
  characters: number;
  readMinutes: number;
}

type AppBindings = typeof import("../../bindings/markpad/app");

// Workspace code awaits results. Browser test doubles do not need to implement
// the native binding's cancellation API.
export type MarkpadAPI = {
  [Method in keyof AppBindings]: (
    ...args: Parameters<AppBindings[Method]>
  ) => Promise<Awaited<ReturnType<AppBindings[Method]>>>;
};

export interface MarkpadRuntime {
  ClipboardSetText?(text: string): Promise<boolean>;
  Environment?(): Promise<{ platform?: string }>;
  EventsOn<Name extends keyof Events.CustomEvents>(
    name: Name,
    callback: (data: Events.CustomEvents[Name]) => void,
  ): () => void;
  EventsEmit?(name: string): Promise<boolean>;
  OnFileDrop(
    callback: (x: number, y: number, paths: string[]) => void,
    useDropTarget: boolean,
  ): void;
  OnFileDropOff?(): void;
  WindowIsMaximised?(): Promise<boolean>;
  WindowMinimise?(): void;
  WindowToggleMaximise?(): void;
  Quit?(): void;
}

declare global {
  interface Window {
    go?: { main?: { App?: MarkpadAPI } };
    runtime?: MarkpadRuntime;
  }
}
