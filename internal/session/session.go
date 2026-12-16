package session

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"markpad/internal/brand"
)

const (
	sessionFile                = "session.json"
	corruptSessionStem         = "session.corrupt-"
	defaultDraftContent        = "# Untitled\n\nStart writing. " + brand.ProductName + " will keep this draft even if you close the app.\n"
	previewDefaultDraftContent = "# Untitled\n\nStart writing. " + brand.PreviewProductName + " will keep this draft even if you close the app.\n"
	legacyDefaultDraftContent  = "# Untitled\n\nStart writing. " + brand.LegacyProductName + " will keep this draft even if you close the app.\n"
	draftsDir                  = "drafts"
)

func IsDefaultDraftContent(content string) bool {
	trimmed := strings.TrimSpace(content)
	return trimmed == "" || trimmed == strings.TrimSpace(defaultDraftContent) ||
		trimmed == strings.TrimSpace(previewDefaultDraftContent) ||
		trimmed == strings.TrimSpace(legacyDefaultDraftContent)
}

type Document struct {
	TaskBoard   bool         `json:"task_board,omitempty"`
	PreviewOnly bool         `json:"-"`
	LargeEditor bool         `json:"large_editor,omitempty"`
	ID          string       `json:"id"`
	Title       string       `json:"title"`
	Path        string       `json:"path,omitempty"`
	Format      string       `json:"format,omitempty"`
	ViewMode    string       `json:"view_mode,omitempty"`
	DraftFile   string       `json:"draft_file"`
	Dirty       bool         `json:"dirty"`
	UpdatedAt   time.Time    `json:"updated_at"`
	SavedAt     time.Time    `json:"saved_at,omitempty"`
	ScrollTop   int          `json:"scroll_top,omitempty"`
	ViewTop     int          `json:"view_top,omitempty"`
	Cursor      int          `json:"cursor,omitempty"`
	SourceState *SourceState `json:"source_state,omitempty"`

	// The editor has reported a pending change since the last recovery write.
	DraftPending bool `json:"-"`
}

type Bookmark struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Path         string    `json:"path"`
	AddedAt      time.Time `json:"added_at"`
	LastOpenedAt time.Time `json:"last_opened_at,omitempty"`
}

type Preferences struct {
	ReducedMotion    bool `json:"reduced_motion"`
	CompactMode      bool `json:"compact_mode"`
	SidebarCollapsed bool `json:"sidebar_collapsed"`
}

type RecentFile struct {
	Path     string    `json:"path"`
	Title    string    `json:"title"`
	OpenedAt time.Time `json:"opened_at"`
}

type Session struct {
	ActiveID    string            `json:"active_id"`
	Documents   []*Document       `json:"documents"`
	Bookmarks   []*Bookmark       `json:"bookmarks,omitempty"`
	RecentFiles []*RecentFile     `json:"recent_files,omitempty"`
	ViewModes   map[string]string `json:"view_modes,omitempty"`
	Preferences Preferences       `json:"preferences"`
}

type Store struct {
	root                 string
	draft                string
	recoveredSessionPath string
	historyMu            sync.Mutex
}

func NewStore(appName string) (*Store, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	return NewStoreAt(filepath.Join(dir, appName))
}

func NewStoreAt(root string) (*Store, error) {
	store := &Store{
		root:  root,
		draft: filepath.Join(root, draftsDir),
	}
	if err := os.MkdirAll(store.draft, 0o755); err != nil {
		return nil, err
	}
	return store, nil
}

func (s *Store) Root() string {
	return s.root
}

func (s *Store) RecoveredSessionPath() string {
	return s.recoveredSessionPath
}

func (s *Store) Load() (*Session, error) {
	s.recoveredSessionPath = ""
	path := filepath.Join(s.root, sessionFile)
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return newDefaultSession(), nil
	}
	if err != nil {
		return nil, err
	}

	var sess Session
	if err := json.Unmarshal(data, &sess); err != nil {
		return s.recoverCorruptSession(data, err)
	}
	if len(sess.Documents) == 0 {
		doc := NewDocument("", "")
		sess.Documents = []*Document{doc}
		sess.ActiveID = doc.ID
	}
	if err := normalizeAndValidateSession(&sess); err != nil {
		return s.recoverCorruptSession(data, err)
	}
	for _, doc := range sess.Documents {
		s.migrateSourceState(doc)
		s.refreshTaskIdentity(doc)
	}
	if sess.ActiveID == "" || sess.Find(sess.ActiveID) == nil {
		sess.ActiveID = sess.Documents[0].ID
	}
	return &sess, nil
}

func newDefaultSession() *Session {
	// A new profile opens a blank editor. Only the first edit should mark it
	// dirty, so the native close guard can tell it from an untouched draft.
	doc := NewDocument("", "")
	return &Session{ActiveID: doc.ID, Documents: []*Document{doc}}
}

func (s *Store) recoverCorruptSession(data []byte, loadErr error) (*Session, error) {
	backupPath, err := s.preserveCorruptSession(data)
	if err != nil {
		return nil, fmt.Errorf("load session: %w; preserve unreadable session: %v", loadErr, err)
	}
	sess := newDefaultSession()
	if err := s.WriteDraft(sess.Active(), defaultDraftContent); err != nil {
		return nil, fmt.Errorf("unreadable session preserved at %q, but clean draft initialization failed: %w", backupPath, err)
	}
	if err := s.Save(sess); err != nil {
		return nil, fmt.Errorf("unreadable session preserved at %q, but clean session initialization failed: %w", backupPath, err)
	}
	s.recoveredSessionPath = backupPath
	return sess, nil
}

func (s *Store) preserveCorruptSession(data []byte) (string, error) {
	for attempts := 0; attempts < 10; attempts++ {
		backupPath := filepath.Join(s.root, corruptSessionStem+NewID()+".json")
		file, err := os.OpenFile(backupPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		if _, err := file.Write(data); err != nil {
			_ = file.Close()
			_ = os.Remove(backupPath)
			return "", err
		}
		if err := file.Sync(); err != nil {
			_ = file.Close()
			_ = os.Remove(backupPath)
			return "", err
		}
		if err := file.Close(); err != nil {
			_ = os.Remove(backupPath)
			return "", err
		}
		return backupPath, nil
	}
	return "", errors.New("could not allocate a unique recovery file")
}

func (s *Store) Save(sess *Session) error {
	return s.save(sess, false)
}

// SaveIfChanged preserves the same atomic persistence as Save, without replacing
// a session whose on-disk bytes already match. Reading the file rather than
// caching acknowledgements also repairs missing files and retries failed saves.
func (s *Store) SaveIfChanged(sess *Session) error {
	return s.save(sess, true)
}

func (s *Store) save(sess *Session, skipIdentical bool) error {
	if err := os.MkdirAll(s.root, 0o755); err != nil {
		return err
	}
	persisted := *sess
	for index, doc := range sess.Documents {
		if !doc.PreviewOnly {
			continue
		}
		// A preview has no recovery copy. Keep its path in Recents rather than
		// restoring it as an editable tab in an older version of the app.
		persisted.Documents = append([]*Document{}, sess.Documents[:index]...)
		for _, remaining := range sess.Documents[index+1:] {
			if !remaining.PreviewOnly {
				persisted.Documents = append(persisted.Documents, remaining)
			}
		}
		if persisted.Find(persisted.ActiveID) == nil {
			persisted.ActiveID = ""
		}
		break
	}
	data, err := json.MarshalIndent(&persisted, "", "  ")
	if err != nil {
		return err
	}
	path := filepath.Join(s.root, sessionFile)
	if skipIdentical && persistedFileMatches(path, string(data)) {
		return nil
	}
	return atomicWrite(path, bytes.NewReader(data), 0o644)
}

func (s *Store) DraftPath(doc *Document) string {
	normalizeDocument(doc)
	return filepath.Join(s.draft, doc.DraftFile)
}

func (s *Store) ReadDraft(doc *Document) (string, error) {
	data, err := os.ReadFile(s.DraftPath(doc))
	if errors.Is(err, os.ErrNotExist) {
		if doc.Path != "" {
			file, readErr := os.ReadFile(doc.Path)
			if readErr == nil {
				return string(file), nil
			}
		}
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return string(data), nil
}

func (s *Store) WriteDraft(doc *Document, content string) error {
	if err := os.MkdirAll(s.draft, 0o755); err != nil {
		return err
	}
	if err := atomicWrite(s.DraftPath(doc), strings.NewReader(content), 0o644); err != nil {
		return err
	}
	doc.TaskBoard = isMarkdownDocument(doc) && isTaskContent(content)
	return nil
}

// WriteDraftIfChanged reports whether recovery bytes were written. A missing
// draft must be recreated even when ReadDraft could fall back to the saved file.
func (s *Store) WriteDraftIfChanged(doc *Document, content string) (bool, error) {
	if persistedFileMatches(s.DraftPath(doc), content) {
		// Path/format may have changed without a content edit (for example rename).
		doc.TaskBoard = isMarkdownDocument(doc) && isTaskContent(content)
		return false, nil
	}
	if err := s.WriteDraft(doc, content); err != nil {
		return false, err
	}
	return true, nil
}

// Compare using a fixed buffer, not another full-size copy of a large draft.
// Close the read handle before any caller attempts atomic replacement on Windows.
func persistedFileMatches(path, expected string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != int64(len(expected)) {
		return false
	}
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	var buffer [4096]byte
	for offset := 0; offset < len(expected); {
		length := min(len(buffer), len(expected)-offset)
		if _, err := io.ReadFull(file, buffer[:length]); err != nil || string(buffer[:length]) != expected[offset:offset+length] {
			return false
		}
		offset += length
	}
	// A file that grew after the size check is not identical either.
	n, err := file.Read(buffer[:1])
	return n == 0 && err == io.EOF
}

const taskMarker = "<!-- quillpane:tasks -->"

func isTaskContent(content string) bool {
	return strings.HasPrefix(content, taskMarker+"\n") || strings.HasPrefix(content, taskMarker+"\r\n")
}

func isMarkdownDocument(doc *Document) bool {
	format := doc.Format
	if doc.Path != "" {
		format = formatFromPath(doc.Path)
	}
	return format == "md" || format == "markdown" || format == "mdx"
}

// Hydrate cached display identity once on startup, reading only the marker.
// Task content remains authoritative; GetSession never scans document bodies.
func (s *Store) refreshTaskIdentity(doc *Document) {
	doc.TaskBoard = false
	if !isMarkdownDocument(doc) {
		return
	}
	file, err := os.Open(s.DraftPath(doc))
	if errors.Is(err, os.ErrNotExist) && doc.Path != "" {
		file, err = os.Open(doc.Path)
	}
	if err != nil {
		return
	}
	defer file.Close()
	var header [32]byte
	n, _ := file.Read(header[:])
	doc.TaskBoard = isTaskContent(string(header[:n]))
	if doc.TaskBoard && doc.Path == "" && strings.HasPrefix(doc.Title, "<!-- quillpane:") {
		doc.Title = "Tasks"
	}
}

func (s *Store) RemoveDraft(doc *Document) error {
	if doc == nil {
		return nil
	}
	err := os.Remove(s.DraftPath(doc))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (s *Store) SaveToDisk(doc *Document, content string) error {
	return s.saveToDisk(doc, content, false)
}

// OverwriteToDisk is the explicit conflict-resolution path. Normal saves must
// always use SaveToDisk so an external edit cannot be replaced silently.
func (s *Store) OverwriteToDisk(doc *Document, content string) error {
	return s.saveToDisk(doc, content, true)
}

func (s *Store) saveToDisk(doc *Document, content string, overwrite bool) error {
	if doc.Path == "" {
		return errors.New("document has no save path")
	}
	mode := os.FileMode(0o644)
	if overwrite {
		if info := sourceInfo(doc.Path); info != nil {
			mode = info.Mode().Perm()
		}
	} else if current, err := checkExternalChange(doc); err != nil {
		return err
	} else if current != nil && current.Mode != 0 {
		mode = os.FileMode(current.Mode)
	}
	// The recovery copy must be durable before replacing the user-selected
	// file. If this fails, leave the destination untouched and the document
	// dirty so the edit remains recoverable.
	if err := s.WriteDraft(doc, content); err != nil {
		return err
	}
	if err := atomicWrite(doc.Path, strings.NewReader(content), mode); err != nil {
		return err
	}
	now := time.Now()
	doc.SourceState = sourceStateForPath(doc.Path, []byte(content))
	doc.Dirty = false
	doc.SavedAt = now
	doc.UpdatedAt = now
	doc.Title = TitleFromContent(content, doc.Path)
	return nil
}

func (s *Store) SaveAs(doc *Document, path string, content string) error {
	path = strings.TrimSpace(path)
	if path == "" {
		return errors.New("save path is required")
	}
	abs, err := filepath.Abs(path)
	if err == nil {
		path = abs
	}
	oldPath, oldFormat, oldState := doc.Path, doc.Format, doc.SourceState
	doc.Path = path
	doc.Format = formatFromPath(path)
	doc.SourceState = nil
	if err := s.OverwriteToDisk(doc, content); err != nil {
		doc.Path, doc.Format, doc.SourceState = oldPath, oldFormat, oldState
		return err
	}
	return nil
}

func (sess *Session) Find(id string) *Document {
	for _, doc := range sess.Documents {
		if doc.ID == id {
			return doc
		}
	}
	return nil
}

func (sess *Session) FindFile(path string) *Document {
	for _, doc := range sess.Documents {
		if samePath(doc.Path, path) {
			return doc
		}
	}
	return nil
}

func (sess *Session) Active() *Document {
	if doc := sess.Find(sess.ActiveID); doc != nil {
		return doc
	}
	if len(sess.Documents) == 0 {
		return nil
	}
	sess.ActiveID = sess.Documents[0].ID
	return sess.Documents[0]
}

func (sess *Session) Add(doc *Document) {
	if existing := sess.Find(doc.ID); existing != nil {
		sess.ActiveID = existing.ID
		return
	}
	sess.Documents = append([]*Document{doc}, sess.Documents...)
	sess.ActiveID = doc.ID
}

func (sess *Session) AddFile(path string, content string) *Document {
	abs, err := filepath.Abs(path)
	if err == nil {
		path = abs
	}
	for _, doc := range sess.Documents {
		if samePath(doc.Path, path) {
			sess.ActiveID = doc.ID
			return doc
		}
	}
	doc := NewDocument(path, content)
	doc.ViewMode = sess.ViewModeForPath(path)
	doc.Dirty = false
	doc.SavedAt = time.Now()
	sess.Add(doc)
	sess.TouchBookmark(path)
	return doc
}

func (sess *Session) ViewModeForPath(path string) string {
	for storedPath, mode := range sess.ViewModes {
		if samePath(storedPath, path) {
			return mode
		}
	}
	return ""
}

func (sess *Session) RememberViewMode(doc *Document, mode string) {
	if doc == nil {
		return
	}
	doc.ViewMode = mode
	if doc.Path == "" {
		return
	}
	if sess.ViewModes == nil {
		sess.ViewModes = make(map[string]string)
	}
	sess.ViewModes[filepath.Clean(doc.Path)] = mode
}

func (sess *Session) BookmarkFile(path string, content string) *Bookmark {
	abs, err := filepath.Abs(path)
	if err == nil {
		path = abs
	}
	if existing := sess.FindBookmark(path); existing != nil {
		existing.LastOpenedAt = time.Now()
		existing.Title = TitleFromContent(content, path)
		return existing
	}
	now := time.Now()
	bookmark := &Bookmark{
		ID:           NewID(),
		Title:        TitleFromContent(content, path),
		Path:         path,
		AddedAt:      now,
		LastOpenedAt: now,
	}
	sess.Bookmarks = append([]*Bookmark{bookmark}, sess.Bookmarks...)
	return bookmark
}

func (sess *Session) ToggleBookmark(path string, content string) bool {
	if strings.TrimSpace(path) == "" {
		return false
	}
	if existing := sess.FindBookmark(path); existing != nil {
		sess.RemoveBookmark(existing.ID)
		return false
	}
	sess.BookmarkFile(path, content)
	return true
}

func (sess *Session) IsBookmarked(path string) bool {
	return sess.FindBookmark(path) != nil
}

func (sess *Session) FindBookmark(path string) *Bookmark {
	if strings.TrimSpace(path) == "" {
		return nil
	}
	for _, bookmark := range sess.Bookmarks {
		if samePath(bookmark.Path, path) {
			return bookmark
		}
	}
	return nil
}

func (sess *Session) TouchBookmark(path string) {
	if bookmark := sess.FindBookmark(path); bookmark != nil {
		bookmark.LastOpenedAt = time.Now()
	}
}

func (sess *Session) RemoveBookmark(id string) {
	filtered := sess.Bookmarks[:0]
	for _, bookmark := range sess.Bookmarks {
		if bookmark.ID != id {
			filtered = append(filtered, bookmark)
		}
	}
	sess.Bookmarks = filtered
}

func (sess *Session) AddRecent(path string) {
	if strings.TrimSpace(path) == "" {
		return
	}
	// Remove existing entry for this path
	filtered := make([]*RecentFile, 0, len(sess.RecentFiles))
	for _, r := range sess.RecentFiles {
		if !samePath(r.Path, path) {
			filtered = append(filtered, r)
		}
	}
	// Prepend
	recent := &RecentFile{
		Path:     path,
		Title:    filepath.Base(path),
		OpenedAt: time.Now(),
	}
	sess.RecentFiles = append([]*RecentFile{recent}, filtered...)
	// Keep max 10
	if len(sess.RecentFiles) > 10 {
		sess.RecentFiles = sess.RecentFiles[:10]
	}
}

func NewDocument(path string, content string) *Document {
	now := time.Now()
	id := NewID()
	doc := &Document{
		ID:        id,
		Title:     TitleFromContent(content, path),
		Path:      path,
		Format:    formatFromPath(path),
		DraftFile: id + ".md",
		Dirty:     path == "" && strings.TrimSpace(content) != "",
		UpdatedAt: now,
	}
	doc.TaskBoard = isMarkdownDocument(doc) && isTaskContent(content)
	if info := sourceInfo(path); info != nil {
		doc.SourceState = sourceStateForPath(path, []byte(content))
	}
	return doc
}

func NewID() string {
	var b [6]byte
	if _, err := rand.Read(b[:]); err == nil {
		return fmt.Sprintf("%d-%s", time.Now().UnixNano(), hex.EncodeToString(b[:]))
	}
	return fmt.Sprintf("%d", time.Now().UnixNano())
}

func TitleFromContent(content string, path string) string {
	if path != "" {
		return filepath.Base(path)
	}
	taskBoard := isTaskContent(content)
	for line := range strings.SplitSeq(content, "\n") {
		line = strings.TrimSpace(line)
		if taskBoard && strings.HasPrefix(line, "<!-- quillpane:") {
			continue
		}
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "#") {
			line = strings.TrimLeft(line, "#")
			line = strings.TrimSpace(line)
		}
		if line != "" {
			return truncate(line, 80)
		}
	}
	return "Untitled"
}

func normalizeDocument(doc *Document) {
	if doc.ID == "" {
		doc.ID = NewID()
	}
	if doc.DraftFile == "" {
		doc.DraftFile = doc.ID + ".md"
	}
	doc.DraftFile = filepath.Base(doc.DraftFile)
	if doc.Title == "" {
		doc.Title = "Untitled"
	}
	if doc.Format == "" {
		doc.Format = formatFromPath(doc.Path)
	}
	switch doc.ViewMode {
	case "", "markdown", "split", "viewer", "source":
	default:
		doc.ViewMode = ""
	}
	if doc.Path != "" {
		if abs, err := filepath.Abs(doc.Path); err == nil {
			doc.Path = abs
		}
	}
}

func normalizeAndValidateSession(sess *Session) error {
	seenIDs := make(map[string]struct{}, len(sess.Documents))
	seenDrafts := make(map[string]struct{}, len(sess.Documents))
	for index, doc := range sess.Documents {
		if doc == nil {
			return fmt.Errorf("document %d is null", index)
		}
		if doc.ID != "" && !safeStorageName(doc.ID, 200) {
			return fmt.Errorf("document %d has an unsafe id", index)
		}
		if doc.DraftFile != "" && !safeStorageName(doc.DraftFile, 240) {
			return fmt.Errorf("document %d has an unsafe draft filename", index)
		}
		normalizeDocument(doc)
		foldedID := strings.ToLower(doc.ID)
		if _, exists := seenIDs[foldedID]; exists {
			return fmt.Errorf("document %d duplicates id %q", index, doc.ID)
		}
		seenIDs[foldedID] = struct{}{}
		foldedDraft := strings.ToLower(doc.DraftFile)
		if _, exists := seenDrafts[foldedDraft]; exists {
			return fmt.Errorf("document %d duplicates draft filename %q", index, doc.DraftFile)
		}
		seenDrafts[foldedDraft] = struct{}{}
	}

	seenBookmarkIDs := make(map[string]struct{}, len(sess.Bookmarks))
	for index, bookmark := range sess.Bookmarks {
		if bookmark == nil {
			return fmt.Errorf("bookmark %d is null", index)
		}
		if bookmark.ID != "" && !safeStorageName(bookmark.ID, 200) {
			return fmt.Errorf("bookmark %d has an unsafe id", index)
		}
		normalizeBookmark(bookmark)
		foldedID := strings.ToLower(bookmark.ID)
		if _, exists := seenBookmarkIDs[foldedID]; exists {
			return fmt.Errorf("bookmark %d duplicates id %q", index, bookmark.ID)
		}
		seenBookmarkIDs[foldedID] = struct{}{}
	}
	for index, recent := range sess.RecentFiles {
		if recent == nil {
			return fmt.Errorf("recent file %d is null", index)
		}
	}
	return nil
}

func safeStorageName(value string, maxLength int) bool {
	if value == "" || len(value) > maxLength || value == "." || value == ".." || strings.HasSuffix(value, ".") {
		return false
	}
	for _, char := range value {
		switch {
		case char >= 'a' && char <= 'z':
		case char >= 'A' && char <= 'Z':
		case char >= '0' && char <= '9':
		case char == '.', char == '-', char == '_':
		default:
			return false
		}
	}
	stem := strings.ToUpper(strings.SplitN(value, ".", 2)[0])
	if stem == "CON" || stem == "PRN" || stem == "AUX" || stem == "NUL" ||
		(len(stem) == 4 && (strings.HasPrefix(stem, "COM") || strings.HasPrefix(stem, "LPT")) && stem[3] >= '1' && stem[3] <= '9') {
		return false
	}
	return true
}

func formatFromPath(path string) string {
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(path)), ".")
	if ext == "" {
		return "md"
	}
	return ext
}

func normalizeBookmark(bookmark *Bookmark) {
	if bookmark.ID == "" {
		bookmark.ID = NewID()
	}
	if bookmark.Path != "" {
		if abs, err := filepath.Abs(bookmark.Path); err == nil {
			bookmark.Path = abs
		}
	}
	if bookmark.Title == "" {
		bookmark.Title = TitleFromContent("", bookmark.Path)
	}
	if bookmark.AddedAt.IsZero() {
		bookmark.AddedAt = time.Now()
	}
}

func atomicWrite(path string, data io.WriterTo, mode os.FileMode) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	if _, err := data.WriteTo(tmp); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Chmod(mode); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

func truncate(value string, max int) string {
	if len(value) <= max {
		// A title can outlive the document content it came from.
		return strings.Clone(value)
	}
	end := max - 1
	for end > 0 && !utf8.RuneStart(value[end]) {
		end--
	}
	return strings.TrimSpace(value[:end]) + "..."
}

func samePath(a string, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return a == b || CanonicalPath(a) == CanonicalPath(b)
}

// CanonicalPath resolves aliases for session lookups. Keep the absolute path
// when the file is missing (for example, a recent file on an unplugged drive).
func CanonicalPath(path string) string {
	if path == "" {
		return ""
	}
	if abs, err := filepath.Abs(path); err == nil {
		path = abs
	}
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		path = resolved
	}
	return filepath.Clean(path)
}
