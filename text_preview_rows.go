package main

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"io"
	"sort"
	"unicode/utf8"
)

const (
	textRowBytes    = 2 << 10
	initialTextRows = 80
	maxTextRows     = 1024
)

type TextRow struct {
	Text         string `json:"text"`
	Offset       int64  `json:"offset"`
	End          int64  `json:"end"`
	Line         int64  `json:"line"`
	Continuation bool   `json:"continuation,omitempty"`
}

type TextRows struct {
	First int64     `json:"first"`
	Rows  []TextRow `json:"rows"`
}

type textRowPosition struct {
	offset       int64
	row          int64
	line         int64
	continuation bool
}

func (position *textRowPosition) advance(data []byte) {
	position.offset += int64(len(data))
	position.row++
	position.continuation = !endsTextLine(data)
	if !position.continuation {
		position.line++
	}
}

type textRowIndex struct {
	checkpoints []textRowPosition
	count       int64
	lines       int64
}

// IndexTextPreview runs separately from the initial visible rows. Only sparse
// line offsets are kept in memory; windows come from the original file.
func (a *App) IndexTextPreview(ctx context.Context, id string, revision int) (int64, error) {
	file, source, err := a.openPreviewRevision(id, revision)
	if err != nil {
		return 0, err
	}
	defer file.Close()
	index := source.index.Load()
	if index == nil {
		index, err = buildTextRowIndex(ctx, file, source.info.Size())
		if err != nil {
			return 0, err
		}
	}
	if err := a.completeTextRead(ctx, id, source, file, source.info, nil); err != nil {
		return 0, err
	}
	source.index.CompareAndSwap(nil, index)
	return index.count, nil
}

func (a *App) ReadTextRows(ctx context.Context, id string, revision int, first, count int64) (TextRows, error) {
	file, source, err := a.openPreviewRevision(id, revision)
	if err != nil {
		return TextRows{}, err
	}
	defer file.Close()
	index := source.index.Load()
	if index == nil {
		return TextRows{}, fmt.Errorf("the preview is still indexing lines")
	}
	window, err := readTextRows(file, source.info.Size(), index, first, count)
	if err != nil {
		return TextRows{}, err
	}
	if err := a.completeTextRead(ctx, id, source, file, source.info, nil); err != nil {
		return TextRows{}, err
	}
	return window, nil
}

func buildTextRowIndex(ctx context.Context, file io.ReaderAt, size int64) (*textRowIndex, error) {
	position := textRowPosition{line: 1}
	index := &textRowIndex{checkpoints: []textRowPosition{position}}
	// Bound both the resident index and the read-ahead on a random seek,
	// including dense runs of empty lines and files with no line terminators.
	stride := size/32_768 + 1
	checkpointBytes, checkpointRows := max(256<<10, stride), max(512, stride)
	scanner := scanTextRows(file, size, position.offset)
	lines := int64(1)
	for scanner.Scan() {
		last := index.checkpoints[len(index.checkpoints)-1]
		if position.row-last.row >= checkpointRows || position.offset-last.offset >= checkpointBytes {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			index.checkpoints = append(index.checkpoints, position)
		}
		lines = position.line
		position.advance(scanner.Bytes())
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("index preview lines: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	index.count = position.row
	index.lines = lines
	return index, nil
}

func readTextRows(file io.ReaderAt, size int64, index *textRowIndex, first, count int64) (TextRows, error) {
	position := textRowPosition{line: 1}
	count = min(max(count, 1), maxTextRows)
	if index == nil {
		first = 0
	} else {
		first = min(max(0, first), max(0, index.count-1))
		next := sort.Search(len(index.checkpoints), func(i int) bool { return index.checkpoints[i].row > first })
		position = index.checkpoints[next-1]
	}
	window := TextRows{First: first, Rows: make([]TextRow, 0, count)}
	scanner := scanTextRows(file, size, position.offset)
	for int64(len(window.Rows)) < count && scanner.Scan() {
		data := scanner.Bytes()
		if position.row >= first {
			if !isUTF8Text(data) {
				return TextRows{}, fmt.Errorf("this section is not UTF-8 text; open the file externally")
			}
			window.Rows = append(window.Rows, TextRow{
				Text: string(data), Offset: position.offset, End: position.offset + int64(len(data)),
				Line: position.line, Continuation: position.continuation,
			})
		}
		position.advance(data)
	}
	if err := scanner.Err(); err != nil {
		return TextRows{}, fmt.Errorf("read preview lines: %w", err)
	}
	return window, nil
}

// LocateTextPreviewLine finds the first visual row of a source line. A
// checkpoint can start in a continuation, so seek from before the line.
func (a *App) LocateTextPreviewLine(ctx context.Context, id string, revision int, line int64) (int64, error) {
	file, source, err := a.openPreviewRevision(id, revision)
	if err != nil {
		return 0, err
	}
	defer file.Close()
	index := source.index.Load()
	if index == nil {
		return 0, fmt.Errorf("the preview is still indexing lines")
	}
	target := min(max(line, 1), index.lines)
	next := sort.Search(len(index.checkpoints), func(i int) bool { return index.checkpoints[i].line >= target })
	position := index.checkpoints[max(0, next-1)]
	scanner := scanTextRows(file, source.info.Size(), position.offset)
	for position.line < target && scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return 0, err
		}
		position.advance(scanner.Bytes())
	}
	if err := scanner.Err(); err != nil {
		return 0, err
	}
	if err := a.completeTextRead(ctx, id, source, file, source.info, nil); err != nil {
		return 0, err
	}
	return position.row, nil
}

func (index *textRowIndex) rowAtOffset(ctx context.Context, file io.ReaderAt, size, offset int64) (textRowPosition, error) {
	next := sort.Search(len(index.checkpoints), func(i int) bool { return index.checkpoints[i].offset > offset })
	position := index.checkpoints[next-1]
	scanner := scanTextRows(file, size, position.offset)
	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return textRowPosition{}, err
		}
		data := scanner.Bytes()
		if offset < position.offset+int64(len(data)) {
			return position, nil
		}
		position.advance(data)
	}
	if err := scanner.Err(); err != nil {
		return textRowPosition{}, fmt.Errorf("locate preview match: %w", err)
	}
	return textRowPosition{}, errTextChanged
}

func scanTextRows(file io.ReaderAt, size, start int64) *bufio.Scanner {
	scanner := bufio.NewScanner(io.NewSectionReader(file, start, size-start))
	scanner.Buffer(make([]byte, 64<<10), 64<<10)
	scanner.Split(splitTextRow)
	return scanner
}

// Pathologically long lines are continued as separate visual rows. Cuts never
// split a valid UTF-8 rune or CRLF; each row retains the original source bytes.
func splitTextRow(data []byte, atEOF bool) (int, []byte, error) {
	prefix := data[:min(len(data), textRowBytes)]
	i := bytes.IndexByte(prefix, '\n')
	if i >= 0 {
		prefix = prefix[:i]
	}
	// Look for a CR only before the first LF. IndexByte can scan full machine
	// words, and this keeps the second search short for ordinary LF lines.
	if cr := bytes.IndexByte(prefix, '\r'); cr >= 0 {
		i = cr
	}
	if i >= 0 {
		end := i + 1
		if data[i] == '\r' {
			if end == len(data) && !atEOF {
				return 0, nil, nil
			}
			if end < len(data) && data[end] == '\n' {
				end++
			}
		}
		return end, data[:end], nil
	}
	if len(data) > textRowBytes {
		cut := textRowBytes
		for cut > textRowBytes-utf8.UTFMax+1 && !utf8.RuneStart(data[cut]) {
			cut--
		}
		return cut, data[:cut], nil
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

func endsTextLine(data []byte) bool {
	last := data[len(data)-1]
	return last == '\r' || last == '\n'
}
