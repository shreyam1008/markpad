package main

import (
	"bytes"
	"encoding/json"
	"slices"
	"unicode/utf8"
)

// TextFold uses CodeMirror offsets: UTF-16 code units with single LF endings.
// Line is the one-based line of the opening delimiter; the delimiters stay
// visible when the range is collapsed.
type TextFold struct {
	From  int `json:"from"`
	To    int `json:"to"`
	Line  int `json:"line"`
	Depth int `json:"depth"`
}

func prepareJSONPreview(source []byte, layout string, preview *TextPreview) []byte {
	jsonSource := bytes.TrimPrefix(source, []byte("\xef\xbb\xbf"))
	if !json.Valid(jsonSource) {
		preview.Notice = "Invalid JSON · showing source."
		return source
	}

	fitsBuffer := validateEditableShape(source) == nil
	wantIndent := layout == "indent" ||
		(layout == "auto" && (!fitsBuffer || bytes.IndexByte(bytes.TrimSpace(source), '\n') < 0))
	preview.CanIndent = true
	if wantIndent {
		if formatted, ok := indentPreviewJSON(jsonSource); ok {
			source = formatted
			preview.Indented = true
			fitsBuffer = true
		} else {
			preview.CanIndent = false
			preview.Notice = "Indented JSON exceeds the preview limits · showing source."
		}
	} else if !fitsBuffer && !fitsJSONIndentBudget(jsonSource) {
		preview.CanIndent = false
	}
	if fitsBuffer {
		preview.Folds = jsonPreviewFolds(source)
	}
	return source
}

func indentPreviewJSON(source []byte) ([]byte, bool) {
	// json.Indent retains numeric and string lexemes, member order and duplicate
	// keys. Bound its possible whitespace expansion before allocating the result.
	source = bytes.Trim(source, " \t\r\n")
	if !fitsJSONIndentBudget(source) {
		return nil, false
	}
	var formatted bytes.Buffer
	if err := json.Indent(&formatted, source, "", "  "); err != nil {
		return nil, false
	}
	data := formatted.Bytes()
	return data, validateEditableShape(data) == nil
}

// The input has already been validated. Count literal bytes and the maximum
// whitespace json.Indent may add; neither strings nor escape sequences expand.
func fitsJSONIndentBudget(source []byte) bool {
	var quoted jsonQuote
	size, lines, depth := 0, 1, 0
	lineBytes := 0
	for _, char := range source {
		if !quoted.inside {
			switch char {
			case ' ', '\t', '\r', '\n':
				continue
			case '[', '{':
				depth++
				size += 1 + 2*depth
				lines++
			case ']', '}':
				depth--
				size += 1 + 2*depth
				lines++
			case ',':
				size += 1 + 2*depth
				lines++
			case ':':
				size++
			}
		}
		if quoted.consume(char) {
			lineBytes++
		} else {
			lineBytes = 0
		}
		size++
		if size > maxPreviewBuffer || lines > maxEditableLines || lineBytes > maxEditableLineBytes {
			return false
		}
	}
	return true
}

type jsonQuote struct {
	inside  bool
	escaped bool
}

// consume reports whether the byte belongs to a quoted string.
func (quote *jsonQuote) consume(char byte) bool {
	if !quote.inside {
		quote.inside = char == '"'
		return quote.inside
	}
	switch {
	case quote.escaped:
		quote.escaped = false
	case char == '\\':
		quote.escaped = true
	case char == '"':
		quote.inside = false
	}
	return true
}

func jsonPreviewFolds(data []byte) []TextFold {
	var quote jsonQuote
	var stack []TextFold
	byLine := make(map[int]TextFold)
	line, position := 1, 0
	for _, char := range data {
		if utf8.RuneStart(char) {
			position++
			if char >= 0xf0 {
				position++
			}
		}
		if quote.consume(char) {
			continue
		}
		switch char {
		case '\n':
			line++
		case '[', '{':
			stack = append(stack, TextFold{From: position, Line: line, Depth: len(stack)})
		case ']', '}':
			fold := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			if fold.Line < line {
				fold.To = position - 1
				// Of multiple openers on one line, the outermost useful
				// range closes last and owns the gutter control.
				byLine[fold.Line] = fold
			}
		}
	}
	folds := make([]TextFold, 0, len(byLine))
	for _, fold := range byLine {
		folds = append(folds, fold)
	}
	slices.SortFunc(folds, func(a, b TextFold) int { return a.Line - b.Line })
	return folds
}
