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
