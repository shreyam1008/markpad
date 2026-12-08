package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTextPagesPreserveAllBytes(t *testing.T) {
	t.Parallel()
	content := strings.Repeat("a", textPageBytes-1) + "🪶" +
		strings.Repeat("b", textPageBytes-4) + "\r\n" + strings.Repeat("row\r\n", textPageBytes)
	source := strings.NewReader(content)
	var reassembled strings.Builder
	for index := int64(0); ; index++ {
		page, err := readTextPage(source, int64(len(content)), index)
		if err != nil {
			t.Fatal(err)
		}
		if page.Start != int64(reassembled.Len()) || int64(len(page.Content)) != page.End-page.Start {
			t.Fatalf("page %d has inconsistent byte bounds: %d–%d", index, page.Start, page.End)
		}
		reassembled.WriteString(page.Content)
		if index == page.PageCount-1 {
			break
		}
	}
	if reassembled.String() != content {
		t.Fatal("UTF-8, CRLF, or long-line bytes were lost at a page boundary")
	}
}

func TestLargeTextFindAndRefreshBeyondEditableLimit(t *testing.T) {
	t.Parallel()
	app := newDocumentTestApp(t)
	const query = "🪶match"
	prefix := strings.Repeat("x", (256<<10)-1)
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
	match, err := app.FindTextPreview(ctx, state.ActiveID, query, 0)
	if err != nil || match == nil || match.Offset != int64(len(prefix)) {
		t.Fatalf("could not find a match across a read block and nominal page boundary: %v", err)
	}
	if match.To-match.From != 7 || !strings.Contains(match.Page.Content, query) {
		t.Fatal("the match did not point to the complete UTF-16 selection")
	}
	wrapped, err := app.FindTextPreview(ctx, state.ActiveID, query, match.Offset+int64(len(query)))
	if err != nil || wrapped == nil || wrapped.Offset != match.Offset {
		t.Fatal("search did not wrap")
	}
	if _, err := app.EditTextPreview(state.ActiveID); err == nil {
		t.Fatal("oversized file was opened for editing")
	}
	if _, err := app.ReadTextPage(state.ActiveID, 999_999, false, false); err != nil {
		t.Fatalf("last page beyond editing budget was not accessible: %v", err)
	}
	if err := os.WriteFile(path, []byte("refreshed\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := app.ReadTextPage(state.ActiveID, 0, false, false); !errors.Is(err, errTextChanged) {
		t.Fatalf("a changed file was read without refreshing: %v", err)
	}
	page, err := app.ReadTextPage(state.ActiveID, 0, false, true)
	if err != nil || page.Content != "refreshed\n" {
		t.Fatalf("could not refresh changed file: %v", err)
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := app.FindTextPreview(cancelled, state.ActiveID, query, 0); !errors.Is(err, context.Canceled) {
		t.Fatalf("search ignored cancellation: %v", err)
	}
}

func TestIndentJSONKeepsStringsAndNumericLexemes(t *testing.T) {
	t.Parallel()
	const input = `{"huge":90071992547409932345,"large":1e400,"same":0.0120,"same":[1,{}],"string":"\u002c,\"{}"}`
	display, err := indentJSONPage(strings.NewReader(input), 0, input)
	if err != nil || !strings.Contains(display, `  "large": 1e400,`) || !strings.Contains(display, `"same": 0.0120`) {
		t.Fatalf("numeric lexemes changed while indenting: %q, %v", display, err)
	}
	if !strings.Contains(display, "\"same\": [\n") || !strings.Contains(display, `"string": "\u002c,\"{}"`) {
		t.Fatalf("indentation changed names or string bytes: %q", display)
	}

	start := strings.Index(input, `\"{}`) + 1 // the next page starts on an escaped quote
	tail, err := indentJSONPage(strings.NewReader(input), int64(start), input[start:])
	if err != nil || tail != "\"{}\"\n}" {
		t.Fatalf("string punctuation was treated as structure at a page boundary: %q, %v", tail, err)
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
		t.Fatal("an unusually long line did not use the paged preview")
	}
	if _, err := app.EditTextPreview(state.ActiveID); err == nil || !strings.Contains(err.Error(), "a line exceeds") {
		t.Fatalf("editing did not report the long-line limit: %v", err)
	}
}
