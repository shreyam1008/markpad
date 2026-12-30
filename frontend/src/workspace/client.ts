import type { SessionState as BoundSessionState } from "../../bindings/markpad/models";
import { PRODUCT_NAME } from "../brand";
import { loadTextPreview } from "./text-preview";
import type {
  DraftFormat,
  FileInfo,
  HistoryEntry,
  MarkpadAPI,
  SaveConflictInfo,
  SaveResult,
  SessionState,
  ViewMode,
} from "./types";

function api(): MarkpadAPI {
  const bound = window.go?.main?.App;
  if (!bound) throw new Error(`The ${PRODUCT_NAME} desktop API is not available`);
  return bound;
}

function sessionState(state: BoundSessionState): SessionState {
  return {
    activeId: state.activeId,
    notes: state.notes ?? [],
    favorites: state.favorites ?? [],
    recents: state.recents ?? [],
  };
}

function cancellable<T>(request: Promise<T>, signal: AbortSignal): Promise<T> {
  const bound: Promise<T> & { cancelOn?(signal: AbortSignal): Promise<T> } = request;
  return bound.cancelOn?.(signal) ?? request;
}

export const client = {
  checkForUpdates: () => api().CheckForUpdates(),
  downloadAndOpenUpdate: () => api().DownloadAndOpenUpdate(),
  checkExternalChange: (id: string): Promise<SaveConflictInfo | null> =>
    api().CheckExternalChange(id),
  session: (): Promise<SessionState> => api().GetSession().then(sessionState),
  content: (id: string): Promise<string> => api().GetNoteContent(id),
  textPreview: loadTextPreview,
  indexText: (id: string, revision: number, signal: AbortSignal) =>
    cancellable(api().IndexTextPreview(id, revision), signal),
  textRows: (id: string, revision: number, first: number, count: number, signal: AbortSignal) =>
    cancellable(api().ReadTextRows(id, revision, first, count), signal),
  findInText: (
    id: string,
    revision: number,
    query: string,
    start: number,
    backward: boolean,
    signal: AbortSignal,
  ) => cancellable(api().FindTextPreview(id, revision, query, start, backward), signal),
  locateTextLine: (id: string, revision: number, line: number, signal: AbortSignal) =>
    cancellable(api().LocateTextPreviewLine(id, revision, line), signal),
  copyOriginalText: (id: string, revision: number, signal: AbortSignal) =>
    cancellable(api().CopyOriginalTextPreview(id, revision), signal),
  editTextPreview: (id: string): Promise<SessionState> =>
    api().EditTextPreview(id).then(sessionState),
  activate: (id: string): Promise<void> => api().SetActive(id),
  setView: (id: string, mode: ViewMode): Promise<void> => api().SetViewMode(id, mode),
  updateReadPosition: (id: string, editor: number, viewer: number, cursor: number): Promise<void> =>
    // WebViews report fractional scroll pixels at non-default display scales;
    // the Go boundary stores integer positions.
    api().UpdateReadPosition(id, Math.round(editor), Math.round(viewer), Math.round(cursor)),
  create: (format: DraftFormat): Promise<SessionState> =>
    api().NewNoteOfType(format).then(sessionState),
  updateDraft: (id: string, content: string, dirty: boolean): Promise<void> =>
    api().UpdateContent(id, content, dirty),
  markDirty: (id: string): Promise<void> => api().MarkDirty(id),
  revert: (id: string, content: string, dirty: boolean): Promise<SessionState> =>
    api().RevertContent(id, content, dirty).then(sessionState),
  save: async (content: string, overwrite: boolean, id: string): Promise<SaveResult> => {
    const result = await api().SaveActive(content, overwrite, id);
    return { session: sessionState(result.session), conflict: result.conflict ?? undefined };
  },
  reloadSource: (markpadContent: string, id: string): Promise<SessionState> =>
    api().ReloadActiveFromDisk(markpadContent, id).then(sessionState),
  saveAs: (content: string, id: string): Promise<SessionState> =>
    api().SaveAsDialog(content, id).then(sessionState),
  rename: (id: string, name: string): Promise<SessionState> =>
    api().RenameNote(id, name).then(sessionState),
  open: (): Promise<SessionState> => api().OpenFileDialog().then(sessionState),
  openDropped: (path: string): Promise<SessionState> =>
    api().OpenDroppedFile(path).then(sessionState),
  history: async (id: string): Promise<HistoryEntry[]> => (await api().GetHistory(id)) ?? [],
  historyContent: (id: string, timestamp: string): Promise<string> =>
    api().GetHistoryContent(id, timestamp),
  restore: (id: string, timestamp: string): Promise<SessionState> =>
    api().RestoreVersion(id, timestamp).then(sessionState),
  toggleStar: (id: string): Promise<SessionState> => api().ToggleStar(id).then(sessionState),
  removeFavorite: (id: string): Promise<SessionState> =>
    api().RemoveFavorite(id).then(sessionState),
  openPath: (path: string): Promise<SessionState> =>
    api().OpenPathFromBookmark(path).then(sessionState),
  close: (id: string): Promise<SessionState> => api().CloseNote(id).then(sessionState),
  discard: (id: string): Promise<SessionState> => api().DiscardNote(id).then(sessionState),
  removeRecent: (path: string): Promise<SessionState> =>
    api().RemoveRecent(path).then(sessionState),
  deleteDraft: (id: string): Promise<SessionState> => api().DeleteNote(id).then(sessionState),
  fileInfo: (id: string): Promise<FileInfo> => api().GetFileInfo(id),
  openFolder: (path: string): Promise<void> => api().OpenContainingFolder(path),
  storagePath: (): Promise<string> => api().GetStoragePath(),
  readBase64: (path: string): Promise<string> => api().ReadFileBase64(path),
  readMarkdownAsset: (markdownPath: string, source: string): Promise<string> =>
    api().ReadMarkdownAsset(markdownPath, source),
  openURL: (url: string): Promise<void> => api().OpenURL(url),
  openExternal: (path: string): Promise<void> => api().OpenExternalPath(path),
  reorder: (ids: string[]): Promise<SessionState> => api().ReorderNotes(ids).then(sessionState),
  deleteFile: (path: string): Promise<SessionState> => api().DeleteFile(path).then(sessionState),
  quitWithoutSaving: (): Promise<void> => api().QuitWithoutSaving(),
};
