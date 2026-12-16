package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"unicode/utf8"

	"markpad/internal/session"
)

const (
	maxEditableLineBytes = 64 << 10
	maxEditableLines     = 150_000
	maxTextQueryBytes    = 1024
	maxPreviewBuffer     = 16 << 20
	maxMarkdownBlock     = 8 << 10 // UTF-16 units; matches source-editor.ts.
	maxMarkdownLine      = 2 << 10
)

type textPreviewSource struct {
	info     os.FileInfo
	revision int
	index    atomic.Pointer[textRowIndex]
}

type TextPreview struct {
	Buffered        bool       `json:"buffered"`
	FirstRows       *TextRows  `json:"firstRows"`
	Folds           []TextFold `json:"folds"`
	CanIndent       bool       `json:"canIndent"`
	Indented        bool       `json:"indented"`
	Notice          string     `json:"notice,omitempty"`
	Revision        int        `json:"revision"`
	Size            int64      `json:"size"`
	EditLimit       int64      `json:"editLimit"`
	CacheKey        string     `json:"cacheKey,omitempty"`
	LineBreak       string     `json:"lineBreak,omitempty"`
	MarkdownLimited bool       `json:"markdownLimited,omitempty"`
	unchanged       bool
}

type TextMatch struct {
	Offset int64 `json:"offset"`
	End    int64 `json:"end"`
	Row    int64 `json:"row"`
	Line   int64 `json:"line"`
}

func (a *App) prepareTextPreview(ctx context.Context, id, layout string, refresh bool, cachedKey string) (TextPreview, []byte, error) {
	if layout != "auto" && layout != "source" && layout != "indent" {
		return TextPreview{}, nil, fmt.Errorf("unknown text preview layout")
	}
	path, source, err := a.textSource(id)
	if err != nil {
		return TextPreview{}, nil, err
	}
	expected := source.info
	if refresh {
		expected = nil
	}
	file, info, err := openTextSource(path, expected)
	if err != nil {
		return TextPreview{}, nil, err
	}
	defer file.Close()

	preview := TextPreview{Revision: source.revision, Size: info.Size(), EditLimit: maxEditableFileSize}
	var replacement *textPreviewSource
	if refresh {
		preview.Revision++
		replacement = &textPreviewSource{info: info, revision: preview.Revision}
	}
	isJSON := strings.EqualFold(filepath.Ext(path), ".json")
	var body []byte
	if preview.Size <= maxPreviewBuffer {
		if !refresh && reusableTextPreview(file, preview.Size, source.revision, cachedKey) {
			if err := a.completeTextRead(ctx, id, source, file, info, nil); err != nil {
				return TextPreview{}, nil, err
			}
			return TextPreview{unchanged: true}, nil, nil
		}
		data, err := readPreviewBuffer(file, preview.Size)
		if err != nil {
			return TextPreview{}, nil, err
		}
		digest := sha256.Sum256(data)
		preview.CacheKey = previewCacheKey(preview.Revision, digest[:])
		data, preview.LineBreak = normalizePreviewLines(data)
		if isJSON {
			data = prepareJSONPreview(data, layout, &preview)
		}
		if validateEditableShape(data) == nil {
			preview.Buffered = true
			switch strings.ToLower(filepath.Ext(path)) {
			case ".md", ".markdown", ".mdx":
				preview.MarkdownLimited = !markdownPreviewBlocksFit(data)
			}
			body = data
		}
	}
	if !preview.Buffered {
		rows, err := readTextRows(file, preview.Size, nil, 0, initialTextRows)
		if err != nil {
			return TextPreview{}, nil, err
		}
		preview.FirstRows = &rows
		if isJSON && preview.Notice == "" && !preview.CanIndent {
			preview.Notice = "JSON folding and indentation are unavailable for this file size or line length."
		}
	}
	if err := a.completeTextRead(ctx, id, source, file, info, replacement); err != nil {
		return TextPreview{}, nil, err
	}
	return preview, body, nil
}

func markdownPreviewBlocksFit(data []byte) bool {
	units := 0
	for line := range bytes.SplitSeq(data, []byte{'\n'}) {
		if len(bytes.Trim(line, " \t")) == 0 {
			units = 0
			continue
		}
		lineUnits := 0
		for _, char := range line {
			if utf8.RuneStart(char) {
				lineUnits++
				if char >= 0xf0 {
					lineUnits++
				}
			}
		}
		units += lineUnits + 1
		if lineUnits > maxMarkdownLine || units > maxMarkdownBlock {
			return false
		}
	}
	return true
}

func previewCacheKey(revision int, digest []byte) string {
	return fmt.Sprintf("%d:%x", revision, digest)
}

func reusableTextPreview(file io.ReaderAt, size int64, revision int, key string) bool {
	if !strings.HasPrefix(key, strconv.Itoa(revision)+":") {
		return false
	}
	// An in-place write can preserve size and mtime. Hash the bounded source
	// without building a second preview buffer or parsing/transferring it.
	hash := sha256.New()
	count, err := io.Copy(hash, io.NewSectionReader(file, 0, size))
	return err == nil && count == size && key == previewCacheKey(revision, hash.Sum(nil))
}

const textPreviewAssetPath = "/__quillpane/text-preview"

// Use Wails' local asset transport for the large body. Only the metadata is
// JSON; the following UTF-8 bytes can be decoded straight into lines.
func (a *App) textPreviewMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != textPreviewAssetPath {
			next.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		// The custom request header requires a same-origin fetch. This
		// handler neither permits CORS nor accepts paths from the caller.
		if r.Method != http.MethodGet || r.Header.Get("X-Quillpane-Preview") != "1" {
			http.NotFound(w, r)
			return
		}
		query := r.URL.Query()
		preview, data, err := a.prepareTextPreview(r.Context(), query.Get("id"), query.Get("layout"), query.Get("refresh") == "1", query.Get("cachedKey"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if preview.unchanged {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		writeTextPreview(w, preview, data)
	})
}

func writeTextPreview(w http.ResponseWriter, preview TextPreview, data []byte) {
	header, err := json.Marshal(preview)
	if err != nil {
		http.Error(w, "could not prepare text preview", http.StatusInternalServerError)
		return
	}
	header = append(header, '\n')
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(len(header)+len(data)))
	if _, err := w.Write(header); err == nil && len(data) > 0 {
		_, _ = w.Write(data)
	}
}

func (a *App) completeTextRead(ctx context.Context, id string, source *textPreviewSource, file *os.File, info os.FileInfo, replacement *textPreviewSource) error {
	if err := confirmTextSource(file.Name(), info); err != nil {
		return err
	}
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if a.previewSources[id] != source {
		return errTextChanged
	}
	if replacement != nil {
		a.previewSources[id] = replacement
	}
	return nil
}

func (a *App) textSource(id string) (string, *textPreviewSource, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return "", nil, fmt.Errorf("session storage is unavailable")
	}
	doc := a.sess.Find(id)
	source := a.previewSources[id]
	if doc == nil || !doc.PreviewOnly || source == nil {
		return "", nil, fmt.Errorf("large-file preview is no longer open")
	}
	return doc.Path, source, nil
}

func (a *App) openPreviewRevision(id string, revision int) (*os.File, *textPreviewSource, error) {
	path, source, err := a.textSource(id)
	if err != nil {
		return nil, nil, err
	}
	if source.revision != revision {
		return nil, nil, errTextChanged
	}
	file, _, err := openTextSource(path, source.info)
	return file, source, err
}

var errTextChanged = errors.New("file changed on disk; refresh the preview")

func openTextSource(path string, expected os.FileInfo) (*os.File, os.FileInfo, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, fmt.Errorf("only regular files can be previewed")
	}
	if expected != nil && !sameTextSource(expected, info) {
		return nil, nil, errTextChanged
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	opened, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, nil, err
	}
	if !sameTextSource(info, opened) {
		file.Close()
		return nil, nil, errTextChanged
	}
	return file, opened, nil
}

func sameTextSource(before, after os.FileInfo) bool {
	return before != nil && after != nil && os.SameFile(before, after) &&
		before.Size() == after.Size() && before.ModTime().Equal(after.ModTime())
}

func confirmTextSource(path string, opened os.FileInfo) error {
	current, err := os.Stat(path)
	if err != nil {
		return err
	}
	if !sameTextSource(opened, current) {
		return errTextChanged
	}
	return nil
}

func readPreviewBuffer(file io.ReaderAt, size int64) ([]byte, error) {
	if size > maxPreviewBuffer {
		return nil, fmt.Errorf("file exceeds the %d MiB preview buffer", maxPreviewBuffer>>20)
	}
	data := make([]byte, size)
	if _, err := io.ReadFull(io.NewSectionReader(file, 0, size), data); err != nil {
		return nil, fmt.Errorf("read text preview: %w", err)
	}
	if !isUTF8Text(data) {
		return nil, fmt.Errorf("file is not UTF-8 text; open the file externally")
	}
	return data, nil
}

func normalizePreviewLines(data []byte) ([]byte, string) {
	first := bytes.IndexByte(data, '\r')
	if first < 0 {
		return data, "\n"
	}
	// The display and fold offsets use LF. Remember the first separator for
	// copying selections, just as ordinary editors do. Copy original still
	// reads the unchanged file, including any mixture of line endings.
	separator := "\r"
	if bytes.IndexByte(data[:first], '\n') >= 0 {
		separator = "\n"
	} else if first+1 < len(data) && data[first+1] == '\n' {
		separator = "\r\n"
	}
	normalized := data[:first]
	for i := first; i < len(data); i++ {
		char := data[i]
		if char == '\r' {
			char = '\n'
			if i+1 < len(data) && data[i+1] == '\n' {
				i++
			}
		}
		normalized = append(normalized, char)
	}
	return normalized, separator
}

// CopyOriginalTextPreview sends original bytes to the native clipboard without
// transferring a second copy of the buffer to the webview.
func (a *App) CopyOriginalTextPreview(ctx context.Context, id string, revision int) error {
	file, source, err := a.openPreviewRevision(id, revision)
	if err != nil {
		return err
	}
	defer file.Close()
	data, err := readPreviewBuffer(file, source.info.Size())
	if err != nil {
		return err
	}
	if err := a.completeTextRead(ctx, id, source, file, source.info, nil); err != nil {
		return err
	}
	if a.desktop == nil || !a.desktop.Clipboard.SetText(string(data)) {
		return fmt.Errorf("could not copy original text to the clipboard")
	}
	return nil
}

// FindTextPreview searches a disk-backed preview and wraps once. Search offsets
// are source bytes, so a hit can cross read blocks and visual row boundaries.
func (a *App) FindTextPreview(ctx context.Context, id string, revision int, query string, start int64, backward bool) (*TextMatch, error) {
	if query == "" || len(query) > maxTextQueryBytes || !utf8.ValidString(query) {
		return nil, fmt.Errorf("enter a search term up to %d UTF-8 bytes", maxTextQueryBytes)
	}
	file, source, err := a.openPreviewRevision(id, revision)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	index := source.index.Load()
	if index == nil {
		return nil, fmt.Errorf("the preview is still indexing lines")
	}
	size := source.info.Size()
	start = min(max(start, 0), size)
	first, last := start, size
	wrapFirst, wrapLast := int64(0), start
	if backward {
		first, last, wrapFirst, wrapLast = wrapFirst, wrapLast, first, last
	}
	offset, err := findTextOffset(ctx, file, []byte(query), first, last, size, backward)
	if err == nil && offset < 0 {
		offset, err = findTextOffset(ctx, file, []byte(query), wrapFirst, wrapLast, size, backward)
	}
	if err != nil {
		return nil, err
	}
	var match *TextMatch
	if offset >= 0 {
		position, err := index.rowAtOffset(ctx, file, size, offset)
		if err != nil {
			return nil, err
		}
		match = &TextMatch{Offset: offset, End: offset + int64(len(query)), Row: position.row, Line: position.line}
	}
	if err := a.completeTextRead(ctx, id, source, file, source.info, nil); err != nil {
		return nil, err
	}
	return match, nil
}

func findTextOffset(ctx context.Context, file io.ReaderAt, query []byte, start, stop, size int64, backward bool) (int64, error) {
	if start >= stop {
		return -1, ctx.Err()
	}
	const blockSize = 256 << 10
	window := make([]byte, blockSize+len(query)-1)
	find := bytes.Index
	if backward {
		find = bytes.LastIndex
	}
	for start < stop {
		if err := ctx.Err(); err != nil {
			return -1, err
		}
		length := min(int64(blockSize), stop-start)
		offset := start
		if backward {
			offset = stop - length
			stop = offset
		} else {
			start += length
		}
		// Include trailing bytes so matches can cross both scan blocks and
		// the cursor used when wrapping to the start of the file.
		data := window[:min(length+int64(len(query)-1), size-offset)]
		if _, err := file.ReadAt(data, offset); err != nil {
			return -1, fmt.Errorf("search file: %w", err)
		}
		if index := find(data, query); index >= 0 {
			return offset + int64(index), nil
		}
	}
	return -1, nil
}

// EditTextPreview promotes the active preview after reading the complete source
// and establishing the same save baseline as other editable documents.
func (a *App) EditTextPreview(id string) (SessionState, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return a.sessionStateLocked(), fmt.Errorf("session storage is unavailable")
	}
	doc := a.sess.Active()
	if doc == nil || doc.ID != id || isReadOnlyPath(doc.Path) || (!doc.PreviewOnly && !doc.LargeEditor) {
		return a.sessionStateLocked(), fmt.Errorf("select the text preview before editing")
	}
	if doc.LargeEditor {
		return a.sessionStateLocked(), nil
	}
	source := a.previewSources[id]
	if source == nil {
		return a.sessionStateLocked(), errTextChanged
	}
	expected := source.info
	if err := confirmTextSource(doc.Path, expected); err != nil {
		return a.sessionStateLocked(), err
	}
	data, err := readFileWithinLimit(doc.Path, maxEditableFileSize)
	if err != nil {
		return a.sessionStateLocked(), fmt.Errorf("cannot load the full file for editing: %w", err)
	}
	if err := validateLargeEdit(data); err != nil {
		return a.sessionStateLocked(), err
	}
	before := *doc
	if err := a.store.RefreshSourceState(doc, data); err != nil {
		return a.sessionStateLocked(), fmt.Errorf("could not confirm the source before editing: %w", err)
	}
	if err := confirmTextSource(doc.Path, expected); err != nil {
		*doc = before
		return a.sessionStateLocked(), err
	}
	content := string(data)
	if err := a.store.WriteDraft(doc, content); err != nil {
		*doc = before
		return a.sessionStateLocked(), fmt.Errorf("prepare recovery for editing: %w", err)
	}
	doc.PreviewOnly = false
	doc.LargeEditor = true
	doc.ViewMode = "markdown"
	if err := a.store.Save(a.sess); err != nil {
		*doc = before
		a.recordBackgroundError("remove unused preview draft", a.store.RemoveDraft(doc))
		return a.sessionStateLocked(), err
	}
	delete(a.previewSources, id)
	a.recordBackgroundError("record opened source", a.store.SaveSnapshot(doc.ID, content, "open"))
	return a.sessionStateLocked(), nil
}

func validateLargeEdit(data []byte) error {
	if !isUTF8Text(data) {
		return fmt.Errorf("editing is unavailable: the full file must be UTF-8 text")
	}
	// The editor's offsets and undo state use single-character line endings.
	if bytes.IndexByte(data, '\r') >= 0 {
		return fmt.Errorf("editing is unavailable: this large file uses CRLF or CR line endings")
	}
	return validateEditableShape(data)
}

func isUTF8Text(data []byte) bool {
	return utf8.Valid(data) && bytes.IndexByte(data, 0) < 0
}

func validateEditableShape(data []byte) error {
	// Short files cannot reach either limit.
	if len(data) <= maxEditableLineBytes {
		return nil
	}
	lines := 0
	for line := range bytes.SplitSeq(data, []byte{'\n'}) {
		lines++
		if len(line) > maxEditableLineBytes {
			return fmt.Errorf("editing is unavailable: a line exceeds %d KiB", maxEditableLineBytes>>10)
		}
		if lines > maxEditableLines {
			return fmt.Errorf("editing is unavailable: the file has more than %d lines", maxEditableLines)
		}
	}
	return nil
}

func readEditableSource(doc *session.Document) ([]byte, error) {
	if doc.LargeEditor {
		data, err := readFileWithinLimit(doc.Path, maxEditableFileSize)
		if err != nil {
			return nil, err
		}
		return data, validateLargeEdit(data)
	}
	data, err := readFileWithinLimit(doc.Path, maxInitialTextSize)
	if err != nil {
		return nil, err
	}
	if !isUTF8Text(data) {
		return nil, fmt.Errorf("source file is no longer UTF-8 text")
	}
	return data, nil
}

func readOnlyDocument(doc *session.Document) bool {
	return doc.PreviewOnly || isReadOnlyPath(doc.Path)
}
