package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"markpad/internal/session"
)

const (
	textPageBytes        = 16 << 10
	lineLookback         = 1024
	maxEditableLineBytes = 64 << 10
	maxEditableLines     = 150_000
	maxTextQueryBytes    = 1024
)

type TextPage struct {
	Content      string `json:"content"`
	Display      string `json:"display,omitempty"`
	IndentNotice string `json:"indentNotice,omitempty"`
	CanIndent    bool   `json:"canIndent"`
	Index        int64  `json:"index"`
	PageCount    int64  `json:"pageCount"`
	Start        int64  `json:"start"`
	End          int64  `json:"end"`
	Size         int64  `json:"size"`
	EditLimit    int64  `json:"editLimit"`
}

type TextMatch struct {
	Page   TextPage `json:"page"`
	Offset int64    `json:"offset"`
	From   int      `json:"from"`
	To     int      `json:"to"`
}

// ReadTextPage serves a bounded window of an open read-only text preview.
func (a *App) ReadTextPage(id string, index int64, indent, refresh bool) (TextPage, error) {
	path, expected, err := a.textSource(id)
	if err != nil {
		return TextPage{}, err
	}
	var baseline os.FileInfo
	if !refresh {
		baseline = expected
	}
	page, info, err := readPreview(path, baseline, index, indent)
	if err != nil {
		return TextPage{}, err
	}
	if err := a.rememberTextPage(id, path, expected, info, page.Index); err != nil {
		return TextPage{}, err
	}
	return page, nil
}

func (a *App) rememberTextPage(id, path string, expected, current os.FileInfo, index int64) error {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	doc := a.sess.Find(id)
	if doc == nil || !doc.PreviewOnly || doc.Path != path || !sameTextSource(expected, a.previewSources[id]) {
		return errTextChanged
	}
	a.previewSources[id] = current
	doc.ViewTop = int(index)
	return nil
}

func (a *App) textSource(id string) (string, os.FileInfo, error) {
	a.contentMu.Lock()
	defer a.contentMu.Unlock()
	if a.sess == nil {
		return "", nil, fmt.Errorf("session storage is unavailable")
	}
	doc := a.sess.Find(id)
	if doc == nil || !doc.PreviewOnly {
		return "", nil, fmt.Errorf("large-file preview is no longer open")
	}
	return doc.Path, a.previewSources[id], nil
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

func readPreview(path string, expected os.FileInfo, index int64, indent bool) (TextPage, os.FileInfo, error) {
	file, info, err := openTextSource(path, expected)
	if err != nil {
		return TextPage{}, nil, err
	}
	defer file.Close()
	page, err := readTextPage(file, info.Size(), index)
	if err != nil {
		return TextPage{}, nil, err
	}
	page.CanIndent = canIndentJSON(path, page.Size)
	if indent && page.CanIndent {
		page.Display, err = indentJSONPage(file, page.Start, page.Content)
		if errors.Is(err, errIndentBudget) {
			page.IndentNotice = err.Error()
		} else if err != nil {
			return TextPage{}, nil, err
		}
	}
	if err := confirmTextSource(path, info); err != nil {
		return TextPage{}, nil, err
	}
	return page, info, nil
}

func readTextPage(file io.ReaderAt, size, index int64) (TextPage, error) {
	count := int64(1)
	if size > 0 {
		count = (size-1)/textPageBytes + 1
	}
	index = min(max(index, 0), count-1)
	start := index * textPageBytes
	end := start + min(int64(textPageBytes), size-start)
	base := max(0, start-lineLookback)
	// Include the byte at the ending cut to detect a split UTF-8 rune or CRLF.
	through := end
	if end < size {
		through++
	}
	window := make([]byte, through-base)
	if _, err := file.ReadAt(window, base); err != nil && len(window) != 0 {
		return TextPage{}, fmt.Errorf("read preview page: %w", err)
	}
	first := textPageBoundary(window, int(start-base))
	last := len(window)
	if end < size {
		last = textPageBoundary(window, int(end-base))
	}
	content := window[first:last]
	if !isUTF8Text(content) {
		return TextPage{}, fmt.Errorf("this section is not UTF-8 text; open the file externally")
	}
	return TextPage{
		Content:   string(content),
		Index:     index,
		PageCount: count,
		Start:     base + int64(first),
		End:       base + int64(last),
		Size:      size,
		EditLimit: maxEditableFileSize,
	}, nil
}

// The two pages on either side of a cut use the same lookback window.
func textPageBoundary(data []byte, cut int) int {
	if cut == 0 {
		return 0
	}
	start := max(0, cut-lineLookback)
	if newline := bytes.LastIndexByte(data[start:cut], '\n'); newline >= 0 {
		return start + newline + 1
	}
	if data[cut] == '\n' && data[cut-1] == '\r' {
		return cut - 1
	}
	for cut > start && !utf8.RuneStart(data[cut]) {
		cut--
	}
	return cut
}

func canIndentJSON(path string, size int64) bool {
	return strings.EqualFold(filepath.Ext(path), ".json") && size <= maxIndentJSONBytes
}

// FindTextPreview searches bytes from start and wraps once. It holds no session
// lock while scanning; cancelling the Wails call stops between disk reads.
func (a *App) FindTextPreview(ctx context.Context, id, query string, start int64) (*TextMatch, error) {
	if query == "" || len(query) > maxTextQueryBytes || !utf8.ValidString(query) {
		return nil, fmt.Errorf("enter a search term up to %d UTF-8 bytes", maxTextQueryBytes)
	}
	path, expected, err := a.textSource(id)
	if err != nil {
		return nil, err
	}
	file, info, err := openTextSource(path, expected)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	size := info.Size()
	start = min(max(start, 0), size)
	offset, err := findTextOffset(ctx, file, []byte(query), start, size, size)
	if err == nil && offset < 0 && start > 0 {
		offset, err = findTextOffset(ctx, file, []byte(query), 0, start, size)
	}
	if err != nil {
		return nil, err
	}
	if offset < 0 {
		return nil, confirmTextSource(path, info)
	}

	index := offset / textPageBytes
	page, err := readTextPage(file, size, index)
	if err == nil && offset >= page.End {
		page, err = readTextPage(file, size, index+1)
	}
	if err != nil {
		return nil, err
	}
	if err := confirmTextSource(path, info); err != nil {
		return nil, err
	}
	if err := a.rememberTextPage(id, path, expected, info, page.Index); err != nil {
		return nil, err
	}
	page.CanIndent = canIndentJSON(path, size)
	from := utf16Length(page.Content[:offset-page.Start])
	through := min(offset+int64(len(query)), page.End)
	to := from + utf16Length(page.Content[offset-page.Start:through-page.Start])
	return &TextMatch{Page: page, Offset: offset, From: from, To: to}, nil
}

func findTextOffset(ctx context.Context, file io.ReaderAt, query []byte, start, stop, size int64) (int64, error) {
	const blockSize = 256 << 10
	window := make([]byte, blockSize+len(query)-1)
	for offset := start; offset < stop; {
		if err := ctx.Err(); err != nil {
			return -1, err
		}
		length := min(int64(blockSize), stop-offset)
		// Include trailing bytes so matches can cross both scan blocks and
		// the cursor used when wrapping to the start of the file.
		data := window[:min(length+int64(len(query)-1), size-offset)]
		if _, err := file.ReadAt(data, offset); err != nil {
			return -1, fmt.Errorf("search file: %w", err)
		}
		if index := bytes.Index(data, query); index >= 0 && int64(index) < length {
			return offset + int64(index), nil
		}
		offset += length
	}
	return -1, nil
}

func utf16Length(text string) int {
	length := 0
	for _, character := range text {
		length++
		if character > 0xffff {
			length++
		}
	}
	return length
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
	expected := a.previewSources[id]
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
