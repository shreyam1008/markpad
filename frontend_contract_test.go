package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"markpad/internal/session"
)

func TestSessionSnapshotTracksFilesAndBookmarkAliases(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "source.md")
	alias := filepath.Join(dir, "alias.md")
	if err := os.WriteFile(path, []byte("note"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(path, alias); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}
	sess := &session.Session{}
	sess.AddFile(path, "note")
	sess.BookmarkFile(alias, "")
	sess.AddRecent(path)
	app := &App{sess: sess}

	got := app.GetSession()
	if !got.Notes[0].Star || got.Notes[0].Size != 4 || got.Favorites[0].Size != 4 || got.Recents[0].Missing {
		t.Fatalf("unexpected live file snapshot: %+v", got)
	}
	if err := os.Rename(path, filepath.Join(dir, "moved.md")); err != nil {
		t.Fatal(err)
	}
	got = app.GetSession()
	if got.Notes[0].Star || got.Notes[0].Size != 0 || got.Favorites[0].Size != 0 || !got.Recents[0].Missing {
		t.Fatalf("unexpected snapshot after moving the file: %+v", got)
	}
}

func TestRemoveFavoriteLeavesFilesAndDraftsAlone(t *testing.T) {
	dir := t.TempDir()
	store, err := session.NewStoreAt(filepath.Join(dir, "profile"))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "favorite.txt")
	if err := os.WriteFile(path, []byte("original"), 0o600); err != nil {
		t.Fatal(err)
	}
	doc := session.NewDocument("", "keep this draft")
	sess := &session.Session{ActiveID: doc.ID, Documents: []*session.Document{doc}}
	sess.AddRecent(path)
	bookmark := sess.BookmarkFile(path, "")
	missing := sess.BookmarkFile(filepath.Join(dir, "moved.md"), "")
	app := &App{store: store, sess: sess}
	for _, id := range []string{missing.ID, missing.ID, bookmark.ID} {
		state, err := app.RemoveFavorite(id)
		if err != nil || state.ActiveID != doc.ID || len(state.Notes) != 1 || len(state.Recents) != 1 {
			t.Fatalf("remove favorite: %+v, %v", state, err)
		}
		if id == missing.ID && (len(state.Favorites) != 1 || state.Favorites[0].ID != bookmark.ID) {
			t.Fatal("removing a missing file changed another favorite")
		}
	}
	reloaded, err := store.Load()
	if err != nil || len(reloaded.Bookmarks) != 0 {
		t.Fatalf("favorites after restart: %+v, %v", reloaded, err)
	}
	if data, err := os.ReadFile(path); err != nil || string(data) != "original" {
		t.Fatalf("favorite file changed: %q, %v", data, err)
	}
}

func TestFileListsSurviveSessionWriteFailure(t *testing.T) {
	dir := t.TempDir()
	store, err := session.NewStoreAt(dir)
	if err != nil {
		t.Fatal(err)
	}
	// A directory at the final path prevents atomic replacement, even as root.
	if err := os.Mkdir(filepath.Join(dir, "session.json"), 0o700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "sample.txt")
	doc := session.NewDocument(path, "saved")
	draft := session.NewDocument("", "unsaved")
	draft.Format = "json"
	sess := &session.Session{ActiveID: draft.ID, Documents: []*session.Document{doc, draft}}
	sess.BookmarkFile(filepath.Join(dir, "another.md"), "")
	bookmark := sess.BookmarkFile(path, "")
	sess.AddRecent(path)
	app := &App{store: store, sess: sess}
	if info := app.GetFileInfo(draft.ID); info.Label != "JSON" || info.Path != "" {
		t.Fatalf("incorrect draft information: %+v", info)
	}
	if info := app.GetFileInfo(doc.ID); info.Path != path {
		t.Fatalf("incorrect background file: %+v", info)
	}
	for _, op := range []struct {
		fn  func(string) (SessionState, error)
		key string
	}{{app.RemoveFavorite, bookmark.ID}, {app.ToggleStar, doc.ID}, {app.RemoveRecent, path}} {
		state, err := op.fn(op.key)
		if err == nil || len(state.Favorites) != 2 || state.Favorites[0].ID != bookmark.ID ||
			!state.Notes[0].Star || len(state.Recents) != 1 || state.ActiveID != draft.ID {
			t.Fatalf("failed write changed file lists: %+v, %v", state, err)
		}
	}
}

func TestSessionSnapshotDuringDraftEdits(t *testing.T) {
	store, err := session.NewStoreAt(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	doc := session.NewDocument("", "Starting text")
	id := doc.ID
	app := &App{store: store, sess: &session.Session{ActiveID: id, Documents: []*session.Document{doc}}}
	var workers sync.WaitGroup
	workers.Go(func() {
		for range 30 {
			app.MarkDirty(id)
			if err := app.UpdateContent(id, "# Edited text", true); err != nil {
				t.Error(err)
			}
		}
	})
	workers.Go(func() {
		for range 30 {
			state := app.GetSession()
			if state.ActiveID != id || len(state.Notes) != 1 || state.Notes[0].ID != id {
				t.Errorf("invalid session during editing: %+v", state)
			}
		}
	})
	workers.Wait()
	if state := app.GetSession(); state.Notes[0].Title != "Edited text" || !state.Notes[0].Dirty {
		t.Fatalf("final snapshot did not retain the edit: %+v", state)
	}
}

func TestEmptySessionUsesFrontendSafeArrays(t *testing.T) {
	app := NewApp()
	app.sess = &session.Session{}

	encoded, err := json.Marshal(app.GetSession())
	if err != nil {
		t.Fatalf("marshal empty frontend session: %v", err)
	}

	var payload map[string]json.RawMessage
	if err := json.Unmarshal(encoded, &payload); err != nil {
		t.Fatalf("decode empty frontend session: %v", err)
	}
	for _, field := range []string{"notes", "favorites", "recents"} {
		if string(payload[field]) != "[]" {
			t.Fatalf("%s must serialize as an array, got %s", field, payload[field])
		}
	}
}

func TestUnavailableSessionUsesFrontendSafeArrays(t *testing.T) {
	encoded, err := json.Marshal(NewApp().GetSession())
	if err != nil {
		t.Fatalf("marshal unavailable frontend session: %v", err)
	}
	if string(encoded) != `{"activeId":"","notes":[],"favorites":[],"recents":[]}` {
		t.Fatalf("unexpected unavailable session payload: %s", encoded)
	}
}

func TestUnsavedDocumentCountIgnoresEmptyDrafts(t *testing.T) {
	store, err := session.NewStoreAt(t.TempDir())
	if err != nil {
		t.Fatalf("create session store: %v", err)
	}

	empty := session.NewDocument("", "")
	empty.Dirty = true
	file := session.NewDocument("saved.md", "saved")
	file.Dirty = true
	draft := session.NewDocument("", "changed")
	if err := store.WriteDraft(draft, "changed"); err != nil {
		t.Fatalf("write draft: %v", err)
	}

	app := NewApp()
	app.store = store
	app.sess = &session.Session{Documents: []*session.Document{empty, file, draft}}

	if got := app.unsavedDocumentCount(); got != 2 {
		t.Fatalf("unsaved document count = %d, want 2", got)
	}
}

func TestFirstEditProtectsNewDraftBeforeRecoveryWrite(t *testing.T) {
	store, err := session.NewStoreAt(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	sess, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	app := &App{store: store, sess: sess}
	empty := sess.Active()
	if empty.Dirty || app.beforeClose() {
		t.Fatal("a new blank editor should not prompt")
	}
	if content, err := app.GetActiveContent(); err != nil || content != "" {
		t.Fatalf("expected empty editor: %q, %v", content, err)
	}
	app.MarkDirty(empty.ID)
	if !app.beforeClose() {
		t.Fatal("expected a pending edit to block closing")
	}
	if err := app.UpdateContent(empty.ID, "", true); err != nil {
		t.Fatal(err)
	}
	if app.beforeClose() {
		t.Fatal("an acknowledged empty draft should stop prompting")
	}
}
