package main

import (
	"errors"
	"io"
	"strings"
)

const (
	maxIndentJSONBytes = 16 << 20
	maxIndentedPage    = 128 << 10
	maxIndentDepth     = 16
)

var errIndentBudget = errors.New("this page is too dense to indent; showing original text")

type jsonLayout struct {
	depth    int
	inString bool
	escaped  bool
}

func (layout *jsonLayout) consume(char byte) {
	if layout.inString {
		switch {
		case layout.escaped:
			layout.escaped = false
		case char == '\\':
			layout.escaped = true
		case char == '"':
			layout.inString = false
		}
		return
	}
	switch char {
	case '"':
		layout.inString = true
	case '{', '[':
		layout.depth++
	case '}', ']':
		layout.depth = max(0, layout.depth-1)
	}
}

func (layout *jsonLayout) Write(data []byte) (int, error) {
	for _, char := range data {
		layout.consume(char)
	}
	return len(data), nil
}

// Indent the display of a page without parsing values or reserializing JSON.
// Scan the bounded prefix for nesting and string state so even a page starting
// partway through a string cannot mistake literal punctuation for structure.
func indentJSONPage(file io.ReaderAt, start int64, content string) (string, error) {
	var layout jsonLayout
	if _, err := io.Copy(&layout, io.NewSectionReader(file, 0, start)); err != nil {
		return "", err
	}
	const spaces = "                                "
	var display strings.Builder
	display.Grow(len(content))
	newLine := !layout.inString
	var previous byte
	for index := 0; index < len(content); index++ {
		char := content[index]
		if layout.inString {
			display.WriteByte(char)
			layout.consume(char)
			if display.Len() > maxIndentedPage {
				return "", errIndentBudget
			}
			continue
		}
		switch char {
		case ' ', '\t', '\r', '\n':
			continue
		case '}', ']':
			layout.consume(char)
			newLine = previous != '{' && previous != '['
		case ',', ':':
			newLine = false
		}
		if newLine {
			if display.Len() > 0 {
				display.WriteByte('\n')
			}
			display.WriteString(spaces[:min(layout.depth, maxIndentDepth)*2])
		}
		display.WriteByte(char)
		if char != '}' && char != ']' {
			layout.consume(char)
		}
		newLine = char == '{' || char == '[' || char == ','
		if char == ':' {
			display.WriteByte(' ')
		}
		previous = char
		if display.Len() > maxIndentedPage {
			return "", errIndentBudget
		}
	}
	return display.String(), nil
}
