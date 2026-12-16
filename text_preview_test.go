package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestPreviewAssetServesMetadataAndRawUTF8(t *testing.T) {
	t.Parallel()
	app := newDocumentTestApp(t)
	path := filepath.Join(t.TempDir(), "source.log")
	source := "\ufeff<source> 🪶\r\n" + strings.Repeat(strings.Repeat("a", 1024)+"\r", 2048) + "end\r\n"
	if err := os.WriteFile(path, []byte(source), 0o600); err != nil {
		t.Fatal(err)
	}
	state, err := app.OpenPathFromBookmark(path)
	if err != nil || !app.sess.Find(state.ActiveID).PreviewOnly {
		t.Fatalf("expected the source to open as a preview: %v", err)
	}
	asset := app.textPreviewMiddleware(http.NotFoundHandler())
	url := textPreviewAssetPath + "?id=" + state.ActiveID + "&layout=source"
	request := httptest.NewRequest(http.MethodGet, url, nil)
	blocked := httptest.NewRecorder()
	asset.ServeHTTP(blocked, request)
	if blocked.Code != http.StatusNotFound {
		t.Fatal("the asset accepted a request without the preview header")
	}

	request.Header.Set("X-Quillpane-Preview", "1")
	response := httptest.NewRecorder()
	asset.ServeHTTP(response, request)
	if response.Code != http.StatusOK ||
		response.Header().Get("Content-Type") != "application/octet-stream" ||
		response.Header().Get("Content-Length") != strconv.Itoa(response.Body.Len()) {
		t.Fatalf("invalid preview response: status=%d headers=%v", response.Code, response.Header())
	}
	header, body, ok := bytes.Cut(response.Body.Bytes(), []byte{'\n'})
	var info TextPreview
	if !ok || json.Unmarshal(header, &info) != nil || !info.Buffered || info.Size != int64(len(source)) {
		t.Fatal("preview metadata did not describe the original source")
	}
	want := strings.ReplaceAll(strings.ReplaceAll(source, "\r\n", "\n"), "\r", "\n")
	if string(body) != want || info.LineBreak != "\r\n" {
		t.Fatal("expected LF display positions and the original first separator for copying")
	}

	try := func(query string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, url+query, nil)
		req.Header.Set("X-Quillpane-Preview", "1")
		recorder := httptest.NewRecorder()
		asset.ServeHTTP(recorder, req)
		if recorder.Code != status {
			t.Fatalf("preview request %s: got status %d, want %d", query, recorder.Code, status)
		}
		return recorder
	}
	cached := "&cachedKey=" + info.CacheKey
	if try(cached, http.StatusNoContent).Body.Len() != 0 {
		t.Fatal("a validated preview must not resend its payload")
	}
	stat, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	rewritten := strings.Replace(source, "end", "new", 1)
	if err := os.WriteFile(path, []byte(rewritten), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, stat.ModTime(), stat.ModTime()); err != nil {
		t.Fatal(err)
	}
	changed := try(cached, http.StatusOK)
	changedHeader, changedBody, ok := bytes.Cut(changed.Body.Bytes(), []byte{'\n'})
	var updated TextPreview
	if !ok || json.Unmarshal(changedHeader, &updated) != nil || updated.CacheKey == info.CacheKey ||
		!bytes.HasSuffix(changedBody, []byte("new\n")) {
		t.Fatal("a rewrite with the same metadata must return new source")
	}
	try("&cachedKey="+updated.CacheKey, http.StatusNoContent)
	if _, err := app.RenameNote(state.ActiveID, "renamed.txt"); err != nil {
		t.Fatal(err)
	}
	afterRename := try("&cachedKey="+updated.CacheKey, http.StatusOK)
	renamedHeader, _, _ := bytes.Cut(afterRename.Body.Bytes(), []byte{'\n'})
	if err := json.Unmarshal(renamedHeader, &updated); err != nil {
		t.Fatal(err)
	}
	path = filepath.Join(filepath.Dir(path), "renamed.txt")
	if err := os.WriteFile(path, []byte("changed"), 0o600); err != nil {
		t.Fatal(err)
	}
	current := "&cachedKey=" + updated.CacheKey
	try(current, http.StatusBadRequest)
	try(current+"&refresh=1", http.StatusOK)
	try(current, http.StatusOK)
}

func TestBufferedPreviewLineEndings(t *testing.T) {
	for _, separator := range []string{"\r", "\r\n", "\n"} {
		source := "α🪶" + separator + separator + "end" + separator
		normalized, ending := normalizePreviewLines([]byte(source))
		if string(normalized) != "α🪶\n\nend\n" || strings.ReplaceAll(string(normalized), "\n", ending) != source {
			t.Fatalf("lost separator %q in display or copy", separator)
		}
	}
	if _, ending := normalizePreviewLines([]byte("first\nsecond\r\n")); ending != "\n" {
		t.Fatal("mixed files should follow the first line ending")
	}
}

func TestTextWindowsPreserveAllBytes(t *testing.T) {
	t.Parallel()
	content := strings.Repeat("a", textRowBytes-1) + "🪶" +
		strings.Repeat("b", textRowBytes-5) + "\r\n" + strings.Repeat("row\nnext\r\nlast\r", 900) + "end"
	source := strings.NewReader(content)
	size := int64(len(content))
	index, err := buildTextRowIndex(t.Context(), source, size)
	if err != nil {
		t.Fatal(err)
	}
	first, err := readTextRows(source, size, index, 0, 3)
	if err != nil {
		t.Fatal(err)
	}
	if !first.Rows[1].Continuation || first.Rows[1].Line != 1 || first.Rows[2].Line != 2 ||
		!strings.HasSuffix(first.Rows[1].Text, "\r\n") {
		t.Fatal("long-line continuation or CRLF did not retain its source line")
	}
	var reassembled strings.Builder
	for start := int64(0); start < index.count; {
		window, err := readTextRows(source, size, index, start, 131)
		if err != nil {
			t.Fatal(err)
		}
		if window.First != start || len(window.Rows) == 0 {
			t.Fatal("a window could not seek to the requested row")
		}
		for _, row := range window.Rows {
			if row.Offset != int64(reassembled.Len()) || int64(len(row.Text)) != row.End-row.Offset {
				t.Fatalf("row has inconsistent byte bounds: %d–%d", row.Offset, row.End)
			}
			reassembled.WriteString(row.Text)
			start++
		}
	}
	if reassembled.String() != content {
		t.Fatal("UTF-8, CRLF, or long-line bytes were lost at a window boundary")
	}
}

func TestMarkdownPreviewBlockBudgetCountsUTF16(t *testing.T) {
	t.Parallel()
	line := strings.Repeat("🪶", 1_000) + "\n"
	block := strings.Repeat(line, 4)
	if !markdownPreviewBlocksFit([]byte(block)) {
		t.Fatal("the budget must use UTF-16 units, not UTF-8 bytes")
	}
	if markdownPreviewBlocksFit([]byte(block + block)) {
		t.Fatal("short lines can still form an oversized Markdown block")
	}
	if !markdownPreviewBlocksFit([]byte(block + " \t\n" + block)) {
		t.Fatal("a blank Markdown line must separate blocks")
	}
	if markdownPreviewBlocksFit([]byte("text" + strings.Repeat(" ", 60_000) + "end")) {
		t.Fatal("a long nonblank line must not reach the inline parser")
	}
}

func TestLargeTextFindAndRefreshBeyondEditableLimit(t *testing.T) {
	t.Parallel()
	app := newDocumentTestApp(t)
	const query = "X🪶match"
	prefix := strings.Repeat("x", (256<<10)-2)
	content := prefix + query + strings.Repeat("x", maxEditableFileSize)
	path := filepath.Join(t.TempDir(), "long.log")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	state, err := app.OpenPathFromBookmark(path)
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	preview, _, err := app.prepareTextPreview(ctx, state.ActiveID, "auto", false, "")
	if err != nil || preview.Buffered || preview.FirstRows == nil {
		t.Fatalf("expected a disk-backed first view: %v", err)
	}
	count, err := app.IndexTextPreview(ctx, state.ActiveID, preview.Revision)
	if err != nil {
		t.Fatal(err)
	}
	match, err := app.FindTextPreview(ctx, state.ActiveID, preview.Revision, query, 0, false)
	if err != nil || match == nil || match.Offset != int64(len(prefix)) {
		t.Fatalf("could not find a match across a read block and visual row boundary: %v", err)
	}
	hit, err := app.ReadTextRows(ctx, state.ActiveID, preview.Revision, match.Row, 2)
	if err != nil || len(hit.Rows) != 2 || match.End-match.Offset != int64(len(query)) ||
		!strings.HasSuffix(hit.Rows[0].Text, "X") || !strings.HasPrefix(hit.Rows[1].Text, "🪶match") {
		t.Fatalf("the match did not locate both rows of the hit: %v", err)
	}
	wrapped, err := app.FindTextPreview(ctx, state.ActiveID, preview.Revision, query, match.End, false)
	if err != nil || wrapped == nil || wrapped.Offset != match.Offset {
		t.Fatal("search did not wrap")
	}
	back, err := app.FindTextPreview(ctx, state.ActiveID, preview.Revision, query, match.Offset, true)
	if err != nil || back == nil || *back != *match {
		t.Fatalf("backward search did not wrap across the split query: %v", err)
	}
	line, err := app.LocateTextPreviewLine(ctx, state.ActiveID, preview.Revision, match.Line)
	if err != nil || line != 0 {
		t.Fatalf("line jump did not skip continuation checkpoints: %v", err)
	}
	if _, err := app.EditTextPreview(state.ActiveID); err == nil {
		t.Fatal("oversized file was opened for editing")
	}
	tail, err := app.ReadTextRows(ctx, state.ActiveID, preview.Revision, 999_999, 8)
	if err != nil || tail.First != count-1 || len(tail.Rows) != 1 || tail.Rows[0].End != int64(len(content)) {
		t.Fatalf("last row beyond editing budget was not accessible: %v", err)
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := app.FindTextPreview(cancelled, state.ActiveID, preview.Revision, query, 0, false); !errors.Is(err, context.Canceled) {
		t.Fatalf("search ignored cancellation: %v", err)
	}
	if err := os.WriteFile(path, []byte("refreshed\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := app.ReadTextRows(ctx, state.ActiveID, preview.Revision, 0, 8); !errors.Is(err, errTextChanged) {
		t.Fatalf("a changed file was read without refreshing: %v", err)
	}
	refreshed, body, err := app.prepareTextPreview(ctx, state.ActiveID, "auto", true, "")
	if err != nil || !refreshed.Buffered || string(body) != "refreshed\n" {
		t.Fatalf("could not refresh changed file: %v", err)
	}
	if _, err := app.ReadTextRows(ctx, state.ActiveID, preview.Revision, 0, 8); !errors.Is(err, errTextChanged) {
		t.Fatalf("a stale window was allowed to read from the replacement: %v", err)
	}
}

func TestJSONPreviewKeepsLexemesAndFoldsByUTF16Position(t *testing.T) {
	t.Parallel()
	const input = `{"huge":90071992547409932345,"large":1e400,"same":0.0120,"same":[1,{}],"🪶":{"string":"\u002c,\"{}[]"}}`
	var preview TextPreview
	display := string(prepareJSONPreview([]byte(input), "auto", &preview))
	if !preview.Indented || !strings.Contains(display, `  "large": 1e400,`) ||
		!strings.Contains(display, `"huge": 90071992547409932345`) ||
		!strings.Contains(display, `"same": 0.0120,`) {
		t.Fatalf("numeric lexemes changed while indenting: %q", display)
	}
	if !strings.Contains(display, "\"same\": [\n") || !strings.Contains(display, `"string": "\u002c,\"{}[]"`) {
		t.Fatalf("indentation changed duplicate names or string bytes: %q", display)
	}
	if len(preview.Folds) != 3 || preview.Folds[0].Depth != 0 || preview.Folds[2].Depth != 1 {
		t.Fatalf("unexpected JSON fold structure: %+v", preview.Folds)
	}
	fold := preview.Folds[2]
	units := utf16.Encode([]rune(display))
	if units[fold.From-1] != '{' || units[fold.To] != '}' ||
		!strings.Contains(string(utf16.Decode(units[fold.From:fold.To])), `"string"`) {
		t.Fatal("a non-BMP key or escaped quote moved a fold off its JSON delimiters")
	}
}

func TestDenseOrInvalidJSONKeepsReadableSource(t *testing.T) {
	t.Parallel()
	deep := strings.Repeat("[", 5000) + "0" + strings.Repeat("]", 5000)
	dense := `{"value":"` + strings.Repeat("x", maxEditableLineBytes) + `"}`
	for _, input := range []string{deep, dense, `{"unfinished": [`} {
		var preview TextPreview
		data := string(prepareJSONPreview([]byte(input), "indent", &preview))
		if data != input || preview.Indented || preview.CanIndent || preview.Notice == "" {
			t.Fatal("invalid or excessive indentation should explain the limit and retain source")
		}
	}
}

func TestLongLineUsesPreviewBelowInitialSizeLimit(t *testing.T) {
	t.Parallel()
	app := newDocumentTestApp(t)
	path := filepath.Join(t.TempDir(), "minified.json")
	content := `{"payload":"` + strings.Repeat("x", maxEditableLineBytes) + `"}`
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	state, err := app.OpenDroppedFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if doc := app.sess.Find(state.ActiveID); doc == nil || !doc.PreviewOnly {
		t.Fatal("an unusually long line did not use the read-only preview")
	}
	if _, err := app.EditTextPreview(state.ActiveID); err == nil || !strings.Contains(err.Error(), "a line exceeds") {
		t.Fatalf("editing did not report the long-line limit: %v", err)
	}
}
