package main

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"markpad/internal/brand"
	"markpad/internal/session"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type App struct {
	desktop        *application.App
	window         *application.WebviewWindow
	store          *session.Store
	sess           *session.Session
	pendingFiles   []string
	openFailures   []string
	previewSources map[string]*textPreviewSource
	// Wails calls can overlap with draft writes and single-instance handoffs.
	contentMu     sync.Mutex
	ready         bool
	quitConfirmed atomic.Bool
	updateMu      sync.Mutex
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup() {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	store, err := session.NewStore(brand.StorageName)
	if err != nil {
		fmt.Fprintf(os.Stderr, "session store: %v\n", err)
		return
	}
	a.store = store
	sess, err := store.Load()
	if err != nil {
		fmt.Fprintf(os.Stderr, "session load: %v\n", err)
		return
	}
	a.sess = sess
	a.openFailures = append(a.openFailures, a.openPendingFilesLocked()...)
}

func (a *App) openPendingFilesLocked() []string {
	var failures []string
	for _, path := range a.pendingFiles {
		if err := a.openPathLocked(path); err != nil {
			a.recordBackgroundError("open launch file", err)
			failures = append(failures, fmt.Sprintf("%s: %v", filepath.Base(path), err))
		}
	}
	a.pendingFiles = nil
	a.refreshWindowTitle()
	return failures
}

func (a *App) windowReady() {
	a.contentMu.Lock()
	if a.ready {
		a.contentMu.Unlock()
		return
	}
	a.ready = true
	failures := append(a.openFailures, a.openPendingFilesLocked()...)
	a.openFailures = nil
	a.contentMu.Unlock()
	a.showRecoveryNotice()
	a.showOpenFailures(failures)
}

func (a *App) showOpenFailures(failures []string) {
	if len(failures) == 0 || a.desktop == nil || a.window == nil {
		return
	}
	dialog := a.desktop.Dialog.Warning().SetTitle("Could not open file").
		SetMessage(strings.Join(failures, "\n\n")).AttachToWindow(a.window)
	dialog.AddButton("OK").SetAsDefault()
	dialog.Show()
}

func (a *App) showRecoveryNotice() {
	if a.store == nil {
		return
	}
	if recoveryPath := a.store.RecoveredSessionPath(); recoveryPath != "" {
		message := fmt.Sprintf("%s could not read the previous session and started a clean one. The unreadable session was preserved at:\n\n%s", brand.ProductName, recoveryPath)
		fmt.Fprintln(os.Stderr, message)
		dialog := a.desktop.Dialog.Warning().SetTitle("Session recovery").SetMessage(message).AttachToWindow(a.window)
		dialog.AddButton("OK").SetAsDefault()
		dialog.Show()
	}
}

func (a *App) onSecondInstanceLaunch(data application.SecondInstanceData) {
	args := data.Args
	if data.AdditionalData[includesExecutable] == "true" && len(args) > 0 {
		args = args[1:] // Wails 3 sends os.Args; v2 sends only user arguments.
	}
	paths := launchFilePaths(args, data.WorkingDir)
	absolute := paths[:0]
	var rejected []string
	for _, path := range paths {
		// Wails v2 used a different wire field for its working directory.
		// If an old binary launched us, never resolve its relative path against ours.
		if !filepath.IsAbs(path) {
			err := fmt.Errorf("second instance did not supply an absolute path: %q", path)
			a.recordBackgroundError("open launch file", err)
			rejected = append(rejected, err.Error())
			continue
		}
		absolute = append(absolute, path)
	}
	a.openLaunchedFiles(absolute, rejected...)
}

func (a *App) openLaunchedFiles(paths []string, rejected ...string) {
	a.contentMu.Lock()
	a.pendingFiles = append(a.pendingFiles, paths...)
	if !a.ready {
		a.openFailures = append(a.openFailures, rejected...)
		a.contentMu.Unlock()
		return
	}
	pending := len(a.pendingFiles)
	failures := a.openPendingFilesLocked()
	a.contentMu.Unlock()
	a.window.UnMinimise()
	a.window.Show()
	a.window.Focus()
	if pending > len(failures) {
		a.emit("secondInstance")
	}
	a.showOpenFailures(append(failures, rejected...))
}

func (a *App) shutdown() {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.store != nil && a.sess != nil {
		a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	}
}

func (a *App) beforeClose() bool {
	if a.quitConfirmed.Load() {
		return false
	}
	dirty := a.unsavedDocumentCount()
	if dirty == 0 {
		return false
	}
	a.emit("app:quit-requested", dirty)
	return true
}

func (a *App) emit(event string, data ...any) {
	if a.desktop != nil {
		a.desktop.Event.Emit(event, data...)
	}
}

func (a *App) unsavedDocumentCount() int {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return 0
	}
	dirty := 0
	for _, doc := range a.sess.Documents {
		if doc != nil && doc.Dirty {
			// Between MarkDirty and the debounced draft write, the recovery
			// file may still be empty even though the user has started typing.
			if doc.Path == "" && !doc.DraftPending && a.store != nil {
				content, err := a.store.ReadDraft(doc)
				if err == nil && session.IsDefaultDraftContent(content) {
					continue
				}
			}
			dirty++
		}
	}
	return dirty
}

func (a *App) QuitWithoutSaving() {
	a.quitConfirmed.Store(true)
	a.desktop.Quit()
}

// ---------- Types returned to frontend ----------

type NoteInfo struct {
	TaskBoard   bool   `json:"taskBoard"`
	PreviewOnly bool   `json:"previewOnly,omitempty"`
	LargeEditor bool   `json:"largeEditor,omitempty"`
	ID          string `json:"id"`
	Title       string `json:"title"`
	Path        string `json:"path"`
	Dirty       bool   `json:"dirty"`
	Star        bool   `json:"star"`
	Kind        string `json:"kind"`
	ViewMode    string `json:"viewMode"`
	Size        int64  `json:"size"`
	ScrollTop   int    `json:"scrollTop"`
	ViewTop     int    `json:"viewTop"`
	Cursor      int    `json:"cursor"`
}

type RecentInfo struct {
	Path    string `json:"path"`
	Title   string `json:"title"`
	Kind    string `json:"kind"`
	Missing bool   `json:"missing"`
}

type SessionState struct {
	ActiveID  string       `json:"activeId"`
	Notes     []NoteInfo   `json:"notes"`
	Favorites []NoteInfo   `json:"favorites"`
	Recents   []RecentInfo `json:"recents"`
}

type SaveConflictInfo struct {
	Kind     string `json:"kind"`
	Path     string `json:"path"`
	Modified string `json:"modified"`
}

func saveConflictInfo(changed *session.ExternalChangeError) *SaveConflictInfo {
	if changed == nil {
		return nil
	}
	modified := ""
	if changed.Current != nil && !changed.Current.ModifiedAt.IsZero() {
		modified = changed.Current.ModifiedAt.Format(time.RFC3339Nano)
	}
	return &SaveConflictInfo{
		Kind:     string(changed.Kind),
		Path:     changed.Path,
		Modified: modified,
	}
}

type SaveResult struct {
	Session  SessionState      `json:"session"`
	Conflict *SaveConflictInfo `json:"conflict,omitempty"`
}

// ---------- Session methods ----------

func (a *App) GetSession() SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	return a.sessionStateLocked()
}

func (a *App) sessionStateLocked() SessionState {
	if a.sess == nil {
		return SessionState{Notes: []NoteInfo{}, Favorites: []NoteInfo{}, Recents: []RecentInfo{}}
	}
	state := SessionState{
		ActiveID:  a.sess.ActiveID,
		Notes:     make([]NoteInfo, 0, len(a.sess.Documents)),
		Favorites: make([]NoteInfo, 0, len(a.sess.Bookmarks)),
		Recents:   make([]RecentInfo, 0, len(a.sess.RecentFiles)),
	}
	// Reuse observations within this snapshot only; file sizes and missing
	// recents still reflect disk changes on the next call.
	type fileSummary struct {
		kind    string
		size    int64
		missing bool
	}
	files := make(map[string]fileSummary)
	fileInfo := func(path string) fileSummary {
		if summary, ok := files[path]; ok {
			return summary
		}
		info, err := os.Stat(path)
		summary := fileSummary{kind: "markdown", missing: err != nil}
		if strings.TrimSpace(path) != "" {
			summary.kind = fileKind(path)
			if err == nil {
				summary.size = info.Size()
			}
		}
		files[path] = summary
		return summary
	}
	bookmarked := make(map[string]bool, len(a.sess.Bookmarks))
	aliases := make(map[string]string)
	resolve := func(path string) string {
		if target, ok := aliases[path]; ok {
			return target
		}
		target := session.CanonicalPath(path)
		aliases[path] = target
		return target
	}
	for _, bm := range a.sess.Bookmarks {
		if bm.Path != "" {
			bookmarked[resolve(bm.Path)] = true
		}
	}
	for _, doc := range a.sess.Documents {
		summary := fileSummary{kind: draftKind(doc.Format)}
		star := false
		if doc.Path != "" {
			summary = fileInfo(doc.Path)
			if len(bookmarked) > 0 && strings.TrimSpace(doc.Path) != "" {
				star = bookmarked[resolve(doc.Path)]
			}
		}
		state.Notes = append(state.Notes, NoteInfo{
			TaskBoard:   doc.TaskBoard,
			PreviewOnly: doc.PreviewOnly,
			LargeEditor: doc.LargeEditor,
			ID:          doc.ID,
			Title:       doc.Title,
			Path:        doc.Path,
			Dirty:       doc.Dirty,
			Star:        star,
			Kind:        summary.kind,
			ViewMode:    doc.ViewMode,
			Size:        summary.size,
			ScrollTop:   doc.ScrollTop,
			ViewTop:     doc.ViewTop,
			Cursor:      doc.Cursor,
		})
	}
	for _, bm := range a.sess.Bookmarks {
		summary := fileInfo(bm.Path)
		state.Favorites = append(state.Favorites, NoteInfo{
			ID:    bm.ID,
			Title: bm.Title,
			Path:  bm.Path,
			Star:  true,
			Kind:  summary.kind,
			Size:  summary.size,
		})
	}
	for _, r := range a.sess.RecentFiles {
		summary := fileInfo(r.Path)
		state.Recents = append(state.Recents, RecentInfo{Path: r.Path, Title: r.Title, Kind: summary.kind, Missing: summary.missing})
	}
	return state
}

func (a *App) GetActiveContent() (string, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return "", fmt.Errorf("session storage is unavailable")
	}
	return a.readRecoveryContent(a.sess.Active())
}

func (a *App) GetNoteContent(id string) (string, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return "", fmt.Errorf("session storage is unavailable")
	}
	return a.readRecoveryContent(a.sess.Find(id))
}

// Content returned to the editor is acknowledged as recovered. Repair only a
// missing draft; never replace an existing dirty draft with its saved source.
// Reading the source fallback must not refresh the external-change baseline.
func (a *App) readRecoveryContent(doc *session.Document) (string, error) {
	if doc == nil || readOnlyDocument(doc) {
		return "", nil
	}
	data, err := os.ReadFile(a.store.DraftPath(doc))
	if err == nil {
		return string(data), nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return "", fmt.Errorf("read recovery draft for %q: %w", doc.Title, err)
	}
	if doc.Path != "" {
		data, err = readEditableSource(doc)
		if err != nil {
			return "", fmt.Errorf("recover %q from its saved file: %w", doc.Title, err)
		}
	}
	content := string(data)
	if err := a.store.WriteDraft(doc, content); err != nil {
		return "", fmt.Errorf("repair recovery draft for %q: %w", doc.Title, err)
	}
	return content, nil
}

// Validate recovery before changing the active document. Ordinary switches only
// check the existing file; they do not read or rewrite its complete contents.
func (a *App) ensureRecoveryContent(doc *session.Document) error {
	if doc == nil || readOnlyDocument(doc) {
		return nil
	}
	file, err := os.Open(a.store.DraftPath(doc))
	if err == nil {
		info, statErr := file.Stat()
		closeErr := file.Close()
		if statErr != nil {
			return fmt.Errorf("inspect recovery draft for %q: %w", doc.Title, statErr)
		}
		if closeErr != nil {
			return fmt.Errorf("close recovery draft for %q: %w", doc.Title, closeErr)
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("recovery draft for %q is not a regular file", doc.Title)
		}
		return nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("read recovery draft for %q: %w", doc.Title, err)
	}
	_, err = a.readRecoveryContent(doc)
	return err
}

func (a *App) SetActive(id string) error {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if doc := a.sess.Find(id); doc != nil {
		if err := a.ensureRecoveryContent(doc); err != nil {
			return err
		}
		previous := a.sess.ActiveID
		a.sess.ActiveID = id
		if err := a.store.Save(a.sess); err != nil {
			a.sess.ActiveID = previous
			return fmt.Errorf("persist active document: %w", err)
		}
		a.refreshWindowTitle()
	}
	return nil
}

func (a *App) SetViewMode(id string, mode string) {
	if mode != "markdown" && mode != "split" && mode != "viewer" && mode != "source" {
		return
	}
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil || doc.PreviewOnly || doc.ViewMode == mode || (mode != "viewer" && isReadOnlyPath(doc.Path)) {
		return
	}
	kind := draftKind(doc.Format)
	if doc.Path != "" {
		kind = fileKind(doc.Path)
	}
	if (mode == "split" || mode == "source") && (kind != "markdown" || doc.LargeEditor) {
		return
	}
	if mode == "viewer" && doc.LargeEditor && kind == "markdown" {
		return
	}
	a.sess.RememberViewMode(doc, mode)
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
}

func (a *App) UpdateReadPosition(id string, scrollTop int, viewTop int, cursor int) error {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil || doc.PreviewOnly {
		return nil
	}
	doc.ScrollTop = scrollTop
	doc.ViewTop = viewTop
	doc.Cursor = cursor
	if err := a.store.SaveIfChanged(a.sess); err != nil {
		return fmt.Errorf("persist reading position: %w", err)
	}
	return nil
}

func (a *App) NewNote() SessionState {
	return a.NewNoteOfType("md")
}

func (a *App) NewNoteOfType(format string) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	format = strings.TrimPrefix(strings.ToLower(strings.TrimSpace(format)), ".")
	allowed := map[string]bool{"md": true, "txt": true, "json": true, "yaml": true}
	if !allowed[format] {
		format = "md"
	}
	doc := session.NewDocument("", "")
	doc.Format = format
	doc.Title = "Untitled." + format
	a.sess.Add(doc)
	a.recordBackgroundError("session persistence", a.store.WriteDraft(doc, ""))
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	a.refreshWindowTitle()
	return a.sessionStateLocked()
}

func (a *App) UpdateContent(id string, content string, dirty bool) error {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil {
		return nil
	}
	if readOnlyDocument(doc) {
		return nil
	}
	title := doc.Title
	if doc.Path == "" {
		title = session.TitleFromContent(content, "")
	}
	metadataChanged := doc.Dirty != dirty || doc.Title != title
	doc.Dirty = dirty
	doc.Title = title
	written, err := a.store.WriteDraftIfChanged(doc, content)
	if err != nil {
		return fmt.Errorf("preserve recovery draft: %w", err)
	}
	if written || metadataChanged {
		doc.UpdatedAt = time.Now()
	}
	if err := a.store.SaveIfChanged(a.sess); err != nil {
		return fmt.Errorf("persist updated document: %w", err)
	}
	doc.DraftPending = false
	return nil
}

func (a *App) MarkDirty(id string) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if doc := a.sess.Find(id); doc != nil && !readOnlyDocument(doc) {
		doc.Dirty = true
		doc.DraftPending = true
	}
}

func (a *App) RevertContent(id string, content string, dirty bool) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil || readOnlyDocument(doc) {
		return a.sessionStateLocked()
	}
	doc.Dirty = dirty
	doc.DraftPending = false
	doc.UpdatedAt = time.Now()
	if doc.Path == "" {
		doc.Title = session.TitleFromContent(content, "")
	}
	a.recordBackgroundError("session persistence", a.store.WriteDraft(doc, content))
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	return a.sessionStateLocked()
}

func (a *App) SaveActive(content string, overwrite bool, expectedID ...string) (SaveResult, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc, err := a.activeDocumentForWrite(expectedID)
	if err != nil {
		return SaveResult{Session: a.sessionStateLocked()}, err
	}
	if doc.Path == "" {
		state, err := a.saveAsDialogLocked(doc, content)
		return SaveResult{Session: state}, err
	}
	if readOnlyDocument(doc) {
		return SaveResult{Session: a.sessionStateLocked()}, fmt.Errorf("read-only document: open externally to edit")
	}
	if doc.LargeEditor && len(content) > maxEditableFileSize {
		return SaveResult{Session: a.sessionStateLocked()}, fmt.Errorf("this editor saves files up to %d MiB; the draft remains open", maxEditableFileSize>>20)
	}
	if overwrite {
		err = a.store.OverwriteToDisk(doc, content)
	} else {
		err = a.store.SaveToDisk(doc, content)
	}
	if err != nil {
		var changed *session.ExternalChangeError
		if !errors.As(err, &changed) {
			return SaveResult{Session: a.sessionStateLocked()}, err
		}
		doc.Dirty = true
		doc.UpdatedAt = time.Now()
		if draftErr := a.store.WriteDraft(doc, content); draftErr != nil {
			return SaveResult{Session: a.sessionStateLocked()}, fmt.Errorf("preserve conflicted draft: %w", draftErr)
		}
		if persistErr := a.store.Save(a.sess); persistErr != nil {
			return SaveResult{Session: a.sessionStateLocked()}, fmt.Errorf("persist conflicted draft: %w", persistErr)
		}
		return SaveResult{
			Session:  a.sessionStateLocked(),
			Conflict: saveConflictInfo(changed),
		}, nil
	}
	a.recordBackgroundError("session persistence", a.store.SaveSnapshot(doc.ID, content, "save"))
	if err := a.store.Save(a.sess); err != nil {
		return SaveResult{Session: a.sessionStateLocked()}, err
	}
	a.refreshWindowTitle()
	return SaveResult{Session: a.sessionStateLocked()}, nil
}

// CheckExternalChange is a read-only source check for the active workspace.
// It deliberately does not read the document body or mutate the recovery
// draft, so polling cannot replace the user's in-app edits.
func (a *App) CheckExternalChange(id string) (*SaveConflictInfo, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return nil, nil
	}
	doc := a.sess.Find(id)
	if doc == nil || doc.Path == "" || readOnlyDocument(doc) {
		return nil, nil
	}
	changed, err := a.store.CheckExternalChange(doc)
	if err != nil {
		return nil, fmt.Errorf("check source file: %w", err)
	}
	return saveConflictInfo(changed), nil
}

// ReloadActiveFromDisk is an explicit conflict resolution. The Quillpane draft
// is saved in history before the disk version becomes the clean recovery copy.
func (a *App) ReloadActiveFromDisk(markpadContent string, expectedID ...string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc, err := a.activeDocumentForWrite(expectedID)
	if err != nil {
		return a.sessionStateLocked(), err
	}
	if doc.Path == "" {
		return a.sessionStateLocked(), fmt.Errorf("active note has no source file")
	}
	if readOnlyDocument(doc) {
		return a.sessionStateLocked(), fmt.Errorf("read-only document: open externally to reload")
	}
	diskContent, err := readEditableSource(doc)
	if err != nil {
		return a.sessionStateLocked(), fmt.Errorf("reload source file: %w", err)
	}
	oldDocument := *doc
	if doc.SourceState != nil {
		oldState := *doc.SourceState
		oldDocument.SourceState = &oldState
	}
	if err := a.store.RefreshSourceState(doc, diskContent); err != nil {
		*doc = oldDocument
		return a.sessionStateLocked(), fmt.Errorf("source changed again during reload: %w", err)
	}
	if err := a.store.SaveSnapshot(doc.ID, markpadContent, "before-external-reload"); err != nil {
		*doc = oldDocument
		return a.sessionStateLocked(), fmt.Errorf("protect %s draft before reload: %w", brand.ProductName, err)
	}
	content := string(diskContent)
	if err := a.store.SaveSnapshot(doc.ID, content, "external-reload"); err != nil {
		*doc = oldDocument
		return a.sessionStateLocked(), fmt.Errorf("record reloaded source: %w", err)
	}
	if err := a.store.WriteDraft(doc, content); err != nil {
		*doc = oldDocument
		return a.sessionStateLocked(), fmt.Errorf("store reloaded source: %w", err)
	}

	doc.Dirty = false
	doc.Title = session.TitleFromContent(content, doc.Path)
	doc.UpdatedAt = time.Now()
	if doc.SourceState != nil && !doc.SourceState.ModifiedAt.IsZero() {
		doc.SavedAt = doc.SourceState.ModifiedAt
	}
	if err := a.store.Save(a.sess); err != nil {
		*doc = oldDocument
		if draftErr := a.store.WriteDraft(doc, markpadContent); draftErr != nil {
			return a.sessionStateLocked(), fmt.Errorf("persist reload: %v; restore %s draft: %w", err, brand.ProductName, draftErr)
		}
		return a.sessionStateLocked(), fmt.Errorf("persist reload: %w", err)
	}
	a.refreshWindowTitle()
	return a.sessionStateLocked(), nil
}

func (a *App) SaveAsDialog(content string, expectedID ...string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc, err := a.activeDocumentForWrite(expectedID)
	if err != nil {
		return a.sessionStateLocked(), err
	}
	return a.saveAsDialogLocked(doc, content)
}

// A native open can change the active tab while the frontend is flushing a
// draft. Reject an editor payload that belongs to a different document.
func (a *App) activeDocumentForWrite(expectedID []string) (*session.Document, error) {
	if a.sess == nil {
		return nil, fmt.Errorf("session storage is unavailable")
	}
	doc := a.sess.Active()
	if doc == nil {
		return nil, fmt.Errorf("no active note")
	}
	if len(expectedID) > 0 && doc.ID != expectedID[0] {
		return nil, fmt.Errorf("the active file changed; switch back to continue")
	}
	return doc, nil
}

func (a *App) saveAsDialogLocked(doc *session.Document, content string) (SessionState, error) {
	if readOnlyDocument(doc) {
		return a.sessionStateLocked(), fmt.Errorf("read-only document: open externally to edit")
	}
	if doc.LargeEditor && len(content) > maxEditableFileSize {
		return a.sessionStateLocked(), fmt.Errorf("this editor saves files up to %d MiB; the draft remains open", maxEditableFileSize>>20)
	}
	defaultName := "Untitled." + draftExtension(doc.Format)
	if doc.Path != "" {
		defaultName = filepath.Base(doc.Path)
	}
	path, err := a.desktop.Dialog.SaveFileWithOptions(&application.SaveFileDialogOptions{
		Title:                "Save As",
		Filename:             defaultName,
		CanCreateDirectories: true,
		AllowOtherFileTypes:  true,
		Window:               a.window,
		Filters: []application.FileFilter{
			{DisplayName: "All Files", Pattern: "*"},
			{DisplayName: "Markdown", Pattern: "*.md;*.markdown;*.mdx"},
			{DisplayName: "Text", Pattern: "*.txt;*.log"},
		},
	}).PromptForSingleSelection()
	if err != nil {
		return a.sessionStateLocked(), err
	}
	if path == "" {
		return a.sessionStateLocked(), nil
	}
	if err := a.store.SaveAs(doc, path, content); err != nil {
		return a.sessionStateLocked(), err
	}
	a.sess.AddRecent(doc.Path)
	a.sess.RememberViewMode(doc, doc.ViewMode)
	a.recordBackgroundError("session persistence", a.store.SaveSnapshot(doc.ID, content, "save-as"))
	if err := a.store.Save(a.sess); err != nil {
		return a.sessionStateLocked(), err
	}
	a.refreshWindowTitle()
	return a.sessionStateLocked(), nil
}

func (a *App) RenameNote(id string, name string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil || doc.Path == "" {
		return a.sessionStateLocked(), fmt.Errorf("save the draft before renaming it")
	}
	name = strings.TrimSpace(name)
	if name == "" || name == "." || name == ".." || name != filepath.Base(name) || strings.ContainsAny(name, `/\`) {
		return a.sessionStateLocked(), fmt.Errorf("enter a file name, not a path")
	}
	oldPath := doc.Path
	newPath := filepath.Join(filepath.Dir(oldPath), name)
	if filepath.Clean(newPath) == filepath.Clean(oldPath) {
		return a.sessionStateLocked(), nil
	}
	if existing := a.sess.FindFile(newPath); existing != nil && existing.ID != doc.ID {
		return a.sessionStateLocked(), fmt.Errorf("that file is already open")
	}
	if _, err := os.Stat(newPath); err == nil {
		return a.sessionStateLocked(), fmt.Errorf("a file named %q already exists", name)
	} else if !os.IsNotExist(err) {
		return a.sessionStateLocked(), err
	}
	if err := os.Rename(oldPath, newPath); err != nil {
		return a.sessionStateLocked(), err
	}

	oldTitle, oldFormat := doc.Title, doc.Format
	doc.Path = newPath
	doc.Title = filepath.Base(newPath)
	doc.Format = strings.TrimPrefix(strings.ToLower(filepath.Ext(newPath)), ".")
	replaceSessionPath(a.sess, oldPath, newPath, doc.Title)
	if err := a.store.Save(a.sess); err != nil {
		_ = os.Rename(newPath, oldPath)
		replaceSessionPath(a.sess, newPath, oldPath, oldTitle)
		doc.Path, doc.Title, doc.Format = oldPath, oldTitle, oldFormat
		return a.sessionStateLocked(), err
	}
	if source := a.previewSources[id]; source != nil && !strings.EqualFold(filepath.Ext(oldPath), filepath.Ext(newPath)) {
		// A different extension can change the formatted preview and its offsets.
		replacement := &textPreviewSource{info: source.info, revision: source.revision + 1}
		replacement.index.Store(source.index.Load())
		a.previewSources[id] = replacement
	}
	a.refreshWindowTitle()
	return a.sessionStateLocked(), nil
}

func (a *App) OpenFileDialog() (SessionState, error) {
	path, err := a.desktop.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title:          "Open File",
		CanChooseFiles: true,
		Window:         a.window,
		Filters: []application.FileFilter{
			{DisplayName: "All Files", Pattern: "*"},
			{DisplayName: "Markdown", Pattern: "*.md;*.markdown;*.mdx"},
			{DisplayName: "Text & Logs", Pattern: "*.txt;*.log;*.csv;*.tsv;*.env;*.gitignore;*.editorconfig"},
			{DisplayName: "Data & Config", Pattern: "*.json;*.jsonc;*.jsonl;*.ndjson;*.yaml;*.yml;*.xml;*.toml;*.ini;*.cfg;*.conf;*.properties"},
			{DisplayName: "Code", Pattern: "*.py;*.js;*.ts;*.jsx;*.tsx;*.go;*.rs;*.rb;*.lua;*.java;*.c;*.cpp;*.h;*.cs;*.php;*.swift;*.kt;*.dart;*.r;*.sql"},
			{DisplayName: "Shell & Scripts", Pattern: "*.sh;*.bash;*.zsh;*.fish;*.ps1;*.bat;*.cmd"},
			{DisplayName: "Web", Pattern: "*.html;*.htm;*.css;*.scss;*.less;*.svg;*.vue;*.svelte"},
			{DisplayName: "Documents", Pattern: "*.pdf;*.epub;*.mobi;*.azw;*.azw3;*.fb2;*.doc;*.docx;*.odt;*.rtf;*.xls;*.xlsx;*.ods;*.ppt;*.pptx;*.odp"},
			{DisplayName: "Images & Archives", Pattern: "*.png;*.jpg;*.jpeg;*.gif;*.webp;*.zip;*.tar;*.gz;*.7z;*.rar"},
		},
	}).PromptForSingleSelection()
	if err != nil {
		return a.GetSession(), err
	}
	if path == "" {
		return a.GetSession(), nil
	}
	return a.openPath(path)
}

// OpenDroppedFile opens a file by path (used for drag-and-drop from OS).
func (a *App) OpenDroppedFile(path string) (SessionState, error) {
	return a.openPath(path)
}

func (a *App) openPath(path string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	err := a.openPathLocked(path)
	if err == nil {
		a.refreshWindowTitle()
	}
	return a.sessionStateLocked(), err
}

func (a *App) openPathLocked(path string) error {
	if a.sess == nil {
		return fmt.Errorf("session storage is unavailable")
	}
	path = strings.TrimSpace(path)
	if path == "" {
		return fmt.Errorf("empty path")
	}
	abs, err := filepath.Abs(path)
	if err == nil {
		path = filepath.Clean(abs)
	}
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return fmt.Errorf("open an individual file, not a folder")
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("only regular files can be opened")
	}
	path = canonicalPath(path)
	if doc := a.sess.FindFile(path); doc != nil {
		if err := a.ensureRecoveryContent(doc); err != nil {
			return err
		}
		previous, recents := a.sess.ActiveID, a.sess.RecentFiles
		a.sess.ActiveID = doc.ID
		a.sess.AddRecent(path)
		if err := a.store.Save(a.sess); err != nil {
			a.sess.ActiveID, a.sess.RecentFiles = previous, recents
			return err
		}
		return nil
	}
	var content string
	var snapshot bool
	if !isReadOnlyPath(path) {
		if info.Size() > maxInitialTextSize {
			return a.openTextPreviewLocked(path)
		}
		data, err := readFileWithinLimit(path, maxInitialTextSize)
		if err != nil {
			return err
		}
		if !isUTF8Text(data) {
			return fmt.Errorf("this file is not UTF-8 text; open it with its associated application")
		}
		if err := validateEditableShape(data); err != nil {
			return a.openTextPreviewLocked(path)
		}
		content = string(data)
		snapshot = true
	}
	doc := a.sess.AddFile(path, content)
	a.sess.AddRecent(path)
	a.recordBackgroundError("session persistence", a.store.WriteDraft(doc, content))
	if snapshot {
		a.recordBackgroundError("session persistence", a.store.SaveSnapshot(doc.ID, content, "open"))
	}
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	return nil
}

func (a *App) openTextPreviewLocked(path string) error {
	file, info, err := openTextSource(path, nil)
	if err != nil {
		return err
	}
	defer file.Close()
	if _, err := readTextRows(file, info.Size(), nil, 0, 1); err != nil {
		return err
	}
	if err := confirmTextSource(path, info); err != nil {
		return err
	}
	doc := a.sess.AddFile(path, "")
	doc.PreviewOnly = true
	doc.ViewMode = "viewer"
	doc.SourceState = nil
	if a.previewSources == nil {
		a.previewSources = make(map[string]*textPreviewSource)
	}
	a.previewSources[doc.ID] = &textPreviewSource{info: info, revision: 1}
	a.sess.AddRecent(path)
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	return nil
}

func (a *App) DeleteFile(path string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	path = strings.TrimSpace(path)
	if path == "" {
		return a.sessionStateLocked(), fmt.Errorf("file path is required")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return a.sessionStateLocked(), fmt.Errorf("resolve file path: %w", err)
	}
	abs = filepath.Clean(abs)

	doc := a.sess.FindFile(abs)
	if doc == nil {
		return a.sessionStateLocked(), fmt.Errorf("only an open document can be deleted")
	}
	validated, err := validateDeleteTarget(abs)
	if err != nil {
		return a.sessionStateLocked(), err
	}
	if doc.Path != validated {
		canonicalDoc := canonicalPath(doc.Path)
		if canonicalDoc != validated {
			return a.sessionStateLocked(), fmt.Errorf("open document path no longer matches the requested file")
		}
	}
	if err := os.Remove(validated); err != nil {
		return a.sessionStateLocked(), fmt.Errorf("delete file: %w", err)
	}

	a.removeDocument(doc, true, true)
	a.removePathReferences(validated)
	a.ensureDocumentExists()
	if err := a.store.Save(a.sess); err != nil {
		return a.sessionStateLocked(), fmt.Errorf("persist session after deleting file: %w", err)
	}
	a.refreshWindowTitle()
	return a.sessionStateLocked(), nil
}

func (a *App) GetHistory(id string) []session.HistoryEntry {
	store := a.historyStore(id)
	if store == nil {
		return []session.HistoryEntry{}
	}
	entries, err := store.ListHistory(id)
	if err != nil {
		return []session.HistoryEntry{}
	}
	return entries
}

func (a *App) GetHistoryContent(id string, timestamp string) string {
	store := a.historyStore(id)
	if store == nil {
		return ""
	}
	content, err := store.GetSnapshotContent(id, timestamp)
	if err != nil {
		return ""
	}
	return content
}

func (a *App) historyStore(id string) *session.Store {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return nil
	}
	if doc := a.sess.Find(id); doc == nil || doc.PreviewOnly {
		return nil
	}
	return a.store
}

func (a *App) RestoreVersion(id string, timestamp string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil {
		return a.sessionStateLocked(), fmt.Errorf("note not found")
	}
	if doc.PreviewOnly {
		return a.sessionStateLocked(), fmt.Errorf("the read-only preview has no editable history")
	}
	content, err := a.store.GetSnapshotContent(doc.ID, timestamp)
	if err != nil {
		return a.sessionStateLocked(), err
	}
	currentContent, err := a.store.ReadDraft(doc)
	if err != nil {
		return a.sessionStateLocked(), fmt.Errorf("read current content before restore: %w", err)
	}
	if err := a.store.SaveSnapshot(doc.ID, currentContent, "restore"); err != nil {
		return a.sessionStateLocked(), fmt.Errorf("protect current content before restore: %w", err)
	}
	before := *doc
	if doc.SourceState != nil {
		state := *doc.SourceState
		before.SourceState = &state
	}
	if err := a.store.WriteDraft(doc, content); err != nil {
		return a.sessionStateLocked(), fmt.Errorf("write restored content: %w", err)
	}
	doc.Dirty = true
	doc.UpdatedAt = time.Now()
	if err := a.store.Save(a.sess); err != nil {
		*doc = before
		if rollbackErr := a.store.WriteDraft(doc, currentContent); rollbackErr != nil {
			return a.sessionStateLocked(), fmt.Errorf("save restored session: %w; roll back draft: %v", err, rollbackErr)
		}
		return a.sessionStateLocked(), fmt.Errorf("save restored session: %w", err)
	}
	return a.sessionStateLocked(), nil
}

func (a *App) ToggleStar(id string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return a.sessionStateLocked(), nil
	}
	doc := a.sess.Find(id)
	if doc == nil || doc.Path == "" {
		return a.sessionStateLocked(), nil
	}
	next := *a.sess
	next.Bookmarks = append([]*session.Bookmark(nil), next.Bookmarks...)
	next.ToggleBookmark(doc.Path, "")
	return a.saveFileListsLocked(&next)
}

// Favorites have their own IDs and can outlive the open document or the file.
func (a *App) RemoveFavorite(id string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil || id == "" {
		return a.sessionStateLocked(), nil
	}
	next := *a.sess
	next.Bookmarks = append([]*session.Bookmark(nil), next.Bookmarks...)
	next.RemoveBookmark(id)
	if len(next.Bookmarks) == len(a.sess.Bookmarks) {
		return a.sessionStateLocked(), nil
	}
	return a.saveFileListsLocked(&next)
}

// Publish list changes only once the session write has succeeded. The caller
// copies the slice it edits because removal compacts entries in place.
func (a *App) saveFileListsLocked(next *session.Session) (SessionState, error) {
	if err := a.store.Save(next); err != nil {
		return a.sessionStateLocked(), err
	}
	a.sess.Bookmarks = next.Bookmarks
	a.sess.RecentFiles = next.RecentFiles
	return a.sessionStateLocked(), nil
}

func (a *App) OpenPathFromBookmark(path string) (SessionState, error) {
	if strings.TrimSpace(path) == "" {
		return a.GetSession(), nil
	}
	return a.openPath(path)
}

func (a *App) CloseNote(id string) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if strings.TrimSpace(id) == "" || a.sess == nil {
		return a.sessionStateLocked()
	}
	doc := a.sess.Find(id)
	if doc == nil || doc.Dirty {
		return a.sessionStateLocked()
	}
	a.removeDocument(doc, false, false)
	a.ensureDocumentExists()
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	a.refreshWindowTitle()
	debug.FreeOSMemory()
	return a.sessionStateLocked()
}

func (a *App) RemoveRecent(path string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil || path == "" {
		return a.sessionStateLocked(), nil
	}
	next := *a.sess
	next.RecentFiles = make([]*session.RecentFile, 0, len(a.sess.RecentFiles))
	for _, recent := range a.sess.RecentFiles {
		if filepath.Clean(recent.Path) != filepath.Clean(path) {
			next.RecentFiles = append(next.RecentFiles, recent)
		}
	}
	if len(next.RecentFiles) == len(a.sess.RecentFiles) {
		return a.sessionStateLocked(), nil
	}
	return a.saveFileListsLocked(&next)
}

func (a *App) DeleteNote(id string) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	target := a.sess.Find(id)
	if target == nil || target.Path != "" {
		return a.sessionStateLocked()
	}
	a.removeDocument(target, true, true)
	a.ensureDocumentExists()
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	a.refreshWindowTitle()
	debug.FreeOSMemory()
	return a.sessionStateLocked()
}

// DiscardNote is called after the frontend confirms that unsaved changes may
// be lost. Saved files are preserved; drafts are removed, as is app-owned
// history for an unsaved note that has no disk copy.
func (a *App) DiscardNote(id string) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil {
		return a.sessionStateLocked()
	}
	if doc.Path == "" {
		a.removeDocument(doc, true, true)
	} else {
		a.removeDocument(doc, true, false)
	}
	a.ensureDocumentExists()
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	a.refreshWindowTitle()
	return a.sessionStateLocked()
}

func (a *App) removeDocument(target *session.Document, removeDraft bool, removeHistory bool) {
	if target == nil {
		return
	}
	delete(a.previewSources, target.ID)
	filtered := make([]*session.Document, 0, max(0, len(a.sess.Documents)-1))
	for _, doc := range a.sess.Documents {
		if doc.ID != target.ID {
			filtered = append(filtered, doc)
		}
	}
	a.sess.Documents = filtered
	if a.sess.ActiveID == target.ID {
		a.sess.ActiveID = ""
		if len(filtered) > 0 {
			a.sess.ActiveID = filtered[0].ID
		}
	}
	if removeDraft {
		a.recordBackgroundError("remove document draft", a.store.RemoveDraft(target))
	}
	if removeHistory {
		a.recordBackgroundError("remove document history", a.store.RemoveHistory(target.ID))
	}
}

func (a *App) removePathReferences(path string) {
	bookmarks := a.sess.Bookmarks[:0]
	for _, bookmark := range a.sess.Bookmarks {
		if canonicalPath(bookmark.Path) != path {
			bookmarks = append(bookmarks, bookmark)
		}
	}
	a.sess.Bookmarks = bookmarks
	recents := a.sess.RecentFiles[:0]
	for _, recent := range a.sess.RecentFiles {
		if canonicalPath(recent.Path) != path {
			recents = append(recents, recent)
		}
	}
	a.sess.RecentFiles = recents
	for viewPath := range a.sess.ViewModes {
		if canonicalPath(viewPath) == path {
			delete(a.sess.ViewModes, viewPath)
		}
	}
}

func (a *App) ensureDocumentExists() {
	if len(a.sess.Documents) > 0 {
		if a.sess.Find(a.sess.ActiveID) == nil {
			a.sess.ActiveID = a.sess.Documents[0].ID
		}
		return
	}
	doc := session.NewDocument("", "")
	doc.Title = "Untitled"
	a.sess.Add(doc)
	a.recordBackgroundError("create fallback draft", a.store.WriteDraft(doc, ""))
}

func (a *App) refreshWindowTitle() {
	if a.window == nil || a.sess == nil {
		return
	}
	title := brand.ProductName
	if doc := a.sess.Active(); doc != nil {
		title = brand.WindowTitle(doc.Title)
	}
	setDesktopTitle(a.window, title)
}

// FileInfoResult describes the requested document, which may be a background tab.
type FileInfoResult struct {
	Name     string `json:"name"`
	Path     string `json:"path"`
	Folder   string `json:"folder"`
	Size     int64  `json:"size"`
	Kind     string `json:"kind"`
	Label    string `json:"label"`
	Modified string `json:"modified"`
	ReadOnly bool   `json:"readOnly"`
}

func (a *App) GetFileInfo(id string) FileInfoResult {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil {
		return FileInfoResult{}
	}
	if doc.Path == "" {
		kind := draftKind(doc.Format)
		label := strings.ToUpper(draftExtension(doc.Format))
		if kind == "markdown" {
			label = "Markdown"
		}
		if doc.TaskBoard {
			label = "Task board"
		}
		return FileInfoResult{Name: "Untitled draft", Kind: kind, Label: label}
	}
	kind := fileKind(doc.Path)
	labels := map[string]string{
		"markdown": "Markdown", "text": "Text", "code": "Code",
		"pdf": "PDF", "ebook": "Ebook", "office": "Office document",
		"image": "Image", "archive": "Archive",
	}
	label := labels[kind]
	if label == "" {
		label = "File"
	}
	modified := ""
	var size int64
	info, err := os.Stat(doc.Path)
	if err == nil {
		modified = info.ModTime().Format("2006-01-02 15:04:05")
		size = info.Size()
	}
	return FileInfoResult{
		Name:     filepath.Base(doc.Path),
		Path:     doc.Path,
		Folder:   filepath.Dir(doc.Path),
		Size:     size,
		Kind:     kind,
		Label:    label,
		Modified: modified,
		ReadOnly: readOnlyDocument(doc),
	}
}

func (a *App) OpenContainingFolder(path string) {
	if strings.TrimSpace(path) == "" {
		return
	}
	dir := filepath.Dir(path)
	abs, err := filepath.Abs(dir)
	if err == nil {
		dir = abs
	}
	openDir(dir)
}

func (a *App) GetStoragePath() string {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.store != nil {
		return a.store.Root()
	}
	return ""
}

// ReadFileBase64 reads file bytes and returns base64 for frontend rendering
func (a *App) ReadFileBase64(path string) (string, error) {
	if strings.TrimSpace(path) == "" {
		return "", fmt.Errorf("empty path")
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	// Limit to 50 MB to avoid memory issues
	if info.Size() > 50*1024*1024 {
		return "", fmt.Errorf("file too large (%s)", formatSize(info.Size()))
	}
	data, err := readOpenFile(path)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(data), nil
}

// ReadMarkdownAsset resolves an image beside a saved Markdown document and
// returns an embeddable URL. Browsers cannot directly load local file paths
// inside the desktop webview, so the native boundary supplies the bytes.
func (a *App) ReadMarkdownAsset(markdownPath, source string) (string, error) {
	path, err := resolveMarkdownAssetPath(markdownPath, source)
	if err != nil {
		return "", err
	}
	data, err := readFileWithinLimit(path, maxMarkdownImageSize)
	if err != nil {
		return "", err
	}
	mimeType := markdownImageMIMEType(path)
	return "data:" + mimeType + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

func formatSize(b int64) string {
	if b < 1024 {
		return fmt.Sprintf("%d B", b)
	}
	if b < 1024*1024 {
		return fmt.Sprintf("%.1f KB", float64(b)/1024)
	}
	return fmt.Sprintf("%.1f MB", float64(b)/(1024*1024))
}

func (a *App) OpenURL(url string) {
	if !isAllowedExternalURL(url) {
		return
	}
	if strings.TrimSpace(url) == "" {
		return
	}
	a.recordBackgroundError("open browser", a.desktop.Browser.OpenURL(url))
}

func openDir(dir string) {
	var cmd string
	var args []string
	switch goruntime.GOOS {
	case "darwin":
		cmd = "open"
		args = []string{dir}
	case "windows":
		cmd = "explorer"
		args = []string{dir}
	default:
		cmd = "xdg-open"
		args = []string{dir}
	}
	_ = exec.Command(cmd, args...).Start()
}

func (a *App) OpenExternalPath(path string) {
	if strings.TrimSpace(path) == "" {
		return
	}
	abs, err := filepath.Abs(path)
	if err == nil {
		path = abs
	}
	openDir(path)
}

func (a *App) ReorderNotes(ids []string) SessionState {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	byID := make(map[string]*session.Document, len(a.sess.Documents))
	for _, doc := range a.sess.Documents {
		byID[doc.ID] = doc
	}
	reordered := make([]*session.Document, 0, len(ids))
	for _, id := range ids {
		if doc, ok := byID[id]; ok {
			reordered = append(reordered, doc)
			delete(byID, id)
		}
	}
	for _, doc := range a.sess.Documents {
		if _, ok := byID[doc.ID]; ok {
			reordered = append(reordered, doc)
		}
	}
	a.sess.Documents = reordered
	a.recordBackgroundError("session persistence", a.store.Save(a.sess))
	return a.sessionStateLocked()
}

func fileKind(path string) string {
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(path)), ".")
	switch ext {
	case "md", "markdown", "mdx":
		return "markdown"
	case "txt", "log", "csv", "tsv":
		return "text"
	case "pdf":
		return "pdf"
	case "epub", "mobi", "azw", "azw3", "fb2":
		return "ebook"
	case "doc", "docx", "odt", "rtf", "pages", "xls", "xlsx", "ods", "ppt", "pptx", "odp":
		return "office"
	case "png", "jpg", "jpeg", "gif", "webp", "bmp", "tiff", "ico":
		return "image"
	case "zip", "tar", "gz", "bz2", "xz", "7z", "rar":
		return "archive"
	case "py", "js", "mjs", "cjs", "ts", "jsx", "tsx", "go", "rs", "rb", "lua", "sh", "bash", "zsh", "fish", "json", "jsonc", "jsonl", "ndjson", "yaml", "yml", "xml", "toml", "ini", "cfg", "conf", "properties", "env", "html", "htm", "css", "scss", "less", "svg", "vue", "svelte", "sql", "c", "cpp", "h", "hpp", "java", "cs", "kt", "swift", "dart", "r", "pl", "php", "ex", "exs", "zig", "nim", "ps1", "bat", "cmd", "gradle", "tf", "hcl", "diff", "patch":
		return "code"
	default:
		return "text"
	}
}

func draftKind(format string) string {
	switch strings.TrimPrefix(strings.ToLower(format), ".") {
	case "md", "markdown", "mdx", "":
		return "markdown"
	case "txt", "log", "csv", "tsv":
		return "text"
	default:
		return "code"
	}
}

func draftExtension(format string) string {
	format = strings.TrimPrefix(strings.ToLower(format), ".")
	switch format {
	case "txt", "json", "yaml":
		return format
	default:
		return "md"
	}
}

func replaceSessionPath(sess *session.Session, oldPath string, newPath string, title string) {
	for _, bookmark := range sess.Bookmarks {
		if filepath.Clean(bookmark.Path) == filepath.Clean(oldPath) {
			bookmark.Path = newPath
			bookmark.Title = title
		}
	}
	for _, recent := range sess.RecentFiles {
		if filepath.Clean(recent.Path) == filepath.Clean(oldPath) {
			recent.Path = newPath
			recent.Title = title
		}
	}
	for path, mode := range sess.ViewModes {
		if filepath.Clean(path) == filepath.Clean(oldPath) {
			delete(sess.ViewModes, path)
			sess.ViewModes[filepath.Clean(newPath)] = mode
		}
	}
}

func isReadOnlyPath(path string) bool {
	switch fileKind(path) {
	case "pdf", "ebook", "office", "image", "archive":
		return true
	default:
		return false
	}
}
