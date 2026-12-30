package session

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	historyDir     = "history"
	maxSnapshots   = 50
	snapshotSuffix = ".json"
)

type snapshotMetadata struct {
	Timestamp time.Time `json:"timestamp"`
	Source    string    `json:"source"`
	Bytes     int       `json:"bytes"`
	Lines     int       `json:"lines"`
	Preview   string    `json:"preview"`
}

type Snapshot struct {
	snapshotMetadata
	Content string `json:"content,omitempty"`
}

// Validate the field without decoding or retaining a copy of the snapshot body.
type skippedSnapshotContent struct{}

func (skippedSnapshotContent) UnmarshalJSON(data []byte) error {
	if data[0] == '"' || bytes.Equal(data, []byte("null")) {
		return nil
	}
	return fmt.Errorf("snapshot content must be text")
}

type HistoryEntry struct {
	Timestamp string `json:"timestamp"`
	Source    string `json:"source"`
	Bytes     int    `json:"bytes"`
	Lines     int    `json:"lines"`
	Preview   string `json:"preview"`
	TimeAgo   string `json:"timeAgo"`
}

func (s *Store) historyDir(docID string) string {
	return filepath.Join(s.root, historyDir, docID)
}

func (s *Store) SaveSnapshot(docID string, content string, source string) error {
	s.historyMu.Lock()
	defer s.historyMu.Unlock()

	dir := s.historyDir(docID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}

	now, err := nextSnapshotTimestamp(dir, time.Now())
	if err != nil {
		return err
	}
	snap := Snapshot{
		snapshotMetadata: snapshotMetadata{
			Timestamp: now,
			Source:    source,
			Bytes:     len(content),
			Lines:     1 + strings.Count(content, "\n"),
			Preview:   snapshotPreview(content),
		},
		Content: content,
	}

	// Indenting the snapshot would process the entire escaped document again.
	data, err := json.Marshal(snap)
	if err != nil {
		return err
	}

	filename := fmt.Sprintf("%d%s", now.UnixNano(), snapshotSuffix)
	if err := atomicWrite(filepath.Join(dir, filename), bytes.NewReader(data), 0o644); err != nil {
		return err
	}

	return s.pruneHistory(docID)
}

// nextSnapshotTimestamp makes the timestamp both the public history key and a
// collision-free filename. Some Windows clocks return the same time for
// several consecutive calls, so time.Now alone can silently overwrite the
// previous snapshot. Advancing by one nanosecond preserves ordering without a
// sleep or platform-specific clock assumptions.
func nextSnapshotTimestamp(dir string, candidate time.Time) (time.Time, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return time.Time{}, err
	}

	nextUnixNano := candidate.UnixNano()
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), snapshotSuffix) {
			continue
		}
		stem := strings.TrimSuffix(entry.Name(), snapshotSuffix)
		existingUnixNano, parseErr := strconv.ParseInt(stem, 10, 64)
		if parseErr != nil || existingUnixNano < nextUnixNano {
			continue
		}
		if existingUnixNano == int64(1<<63-1) {
			return time.Time{}, fmt.Errorf("snapshot timestamp range exhausted")
		}
		nextUnixNano = existingUnixNano + 1
	}

	if nextUnixNano == candidate.UnixNano() {
		return candidate, nil
	}
	return time.Unix(0, nextUnixNano).In(candidate.Location()), nil
}

func (s *Store) ListHistory(docID string) ([]HistoryEntry, error) {
	dir := s.historyDir(docID)
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return []HistoryEntry{}, nil
		}
		return nil, err
	}

	now := time.Now()
	snaps := make([]snapshotMetadata, 0, len(entries))

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), snapshotSuffix) {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			continue
		}
		var snap struct {
			snapshotMetadata
			Content skippedSnapshotContent `json:"content"`
		}
		if err := json.Unmarshal(data, &snap); err != nil {
			continue
		}
		snaps = append(snaps, snap.snapshotMetadata)
	}

	sort.Slice(snaps, func(i, j int) bool {
		return snaps[i].Timestamp.After(snaps[j].Timestamp)
	})

	result := make([]HistoryEntry, 0, len(snaps))
	for _, snap := range snaps {
		result = append(result, HistoryEntry{
			Timestamp: snap.Timestamp.Format(time.RFC3339Nano),
			Source:    snap.Source,
			Bytes:     snap.Bytes,
			Lines:     snap.Lines,
			Preview:   snap.Preview,
			TimeAgo:   timeAgo(now, snap.Timestamp),
		})
	}

	return result, nil
}

func (s *Store) GetSnapshotContent(docID string, timestamp string) (string, error) {
	dir := s.historyDir(docID)
	ts, err := time.Parse(time.RFC3339Nano, timestamp)
	if err != nil {
		return "", fmt.Errorf("invalid timestamp: %w", err)
	}
	filename := strconv.FormatInt(ts.UnixNano(), 10) + snapshotSuffix
	read := func(name string) (string, bool) {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return "", false
		}
		var snap Snapshot
		if json.Unmarshal(data, &snap) != nil || !snap.Timestamp.Equal(ts) {
			return "", false
		}
		return snap.Content, true
	}
	if content, ok := read(filename); ok {
		return content, nil
	}

	// Older imported histories can use names that differ from the timestamp in JSON.
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	for _, entry := range entries {
		if entry.IsDir() || entry.Name() == filename || !strings.HasSuffix(entry.Name(), snapshotSuffix) {
			continue
		}
		if content, ok := read(entry.Name()); ok {
			return content, nil
		}
	}

	return "", fmt.Errorf("snapshot not found")
}

func (s *Store) RemoveHistory(docID string) error {
	docID = filepath.Base(strings.TrimSpace(docID))
	if docID == "" || docID == "." || docID == ".." {
		return nil
	}
	err := os.RemoveAll(s.historyDir(docID))
	if err != nil {
		return fmt.Errorf("remove document history: %w", err)
	}
	return nil
}

func (s *Store) pruneHistory(docID string) error {
	dir := s.historyDir(docID)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}

	var files []os.DirEntry
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), snapshotSuffix) {
			files = append(files, e)
		}
	}

	if len(files) <= maxSnapshots {
		return nil
	}

	sort.Slice(files, func(i, j int) bool {
		return files[i].Name() < files[j].Name()
	})

	toRemove := len(files) - maxSnapshots
	for i := 0; i < toRemove; i++ {
		_ = os.Remove(filepath.Join(dir, files[i].Name()))
	}

	return nil
}

func snapshotPreview(content string) string {
	lines := strings.SplitN(content, "\n", 4)
	var preview []string
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			preview = append(preview, trimmed)
		}
		if len(preview) >= 2 {
			break
		}
	}
	result := strings.Join(preview, " ")
	if len(result) > 120 {
		result = result[:117] + "..."
	}
	return result
}

func timeAgo(now, t time.Time) string {
	d := now.Sub(t)
	switch {
	case d < time.Minute:
		return "just now"
	case d < time.Hour:
		m := int(d.Minutes())
		if m == 1 {
			return "1 min ago"
		}
		return fmt.Sprintf("%d min ago", m)
	case d < 24*time.Hour:
		h := int(d.Hours())
		if h == 1 {
			return "1 hour ago"
		}
		return fmt.Sprintf("%d hours ago", h)
	case d < 7*24*time.Hour:
		days := int(d.Hours() / 24)
		if days == 1 {
			return "yesterday"
		}
		return fmt.Sprintf("%d days ago", days)
	default:
		return t.Format("Jan 2, 2006")
	}
}
