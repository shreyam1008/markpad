# Quillpane

Migration: Quillpane and Markpad are one application. Use **Quillpane (formerly
Markpad)** publicly; the `markpad` APT package, executable, repository and data
paths remain compatible. Maintain one Store listing and one update stream.

Quillpane (formerly Markpad) is a tiny native Markdown notepad and local file viewer. Opens fast, saves your work, gets out of the way.

No Electron. No cloud. One small binary, pure local and offline.

[Download Quillpane for Windows, macOS, or Linux](https://quillpane.shreyam1008.com.np/#downloads) · [Install channels and store status](packaging/PUBLICATION-TODO.md) · [Large-file benchmarks](#large-file-performance)

![Quillpane split workspace](photo/markpad-split.png)

## Install

### Linux (one command)

```sh
curl -sL https://raw.githubusercontent.com/shreyam1008/markpad/main/install.sh | sh
```

This downloads the binary to `/usr/local/bin/markpad`, adds a desktop entry, and installs the icon. After that: type `markpad` in terminal or find it in your app launcher.

Or grab a package from [Releases](https://github.com/shreyam1008/markpad/releases):

| Format | How |
|--------|-----|
| `.deb` | `sudo dpkg -i markpad_*.deb` |
| `AppImage` (0.15.0+) | `chmod +x Markpad.AppImage && ./Markpad.AppImage` |

### Windows

Download the installer from [Releases](https://github.com/shreyam1008/markpad/releases) → `markpad-setup.exe`. Run it. Quillpane appears in Start Menu and Desktop; the installer filename remains `markpad-setup.exe` for compatibility.

### WinGet

```powershell
winget install --id ShreyamAdhikari.Markpad --exact
```

### Scoop (personal bucket)

```powershell
scoop bucket add shreyam https://github.com/shreyam1008/scoop-bucket
scoop install shreyam/quillpane
```

### macOS

On Apple silicon, download `Markpad.dmg` from [Releases](https://github.com/shreyam1008/markpad/releases), open it, and drag the app to Applications. The app displays as Quillpane.

### Build from source

```sh
# Prerequisites: Go 1.27.5+ and Bun 1.5.0

# Linux: also install WebKit2GTK
sudo apt-get install libgtk-3-dev libwebkit2gtk-4.1-dev

make setup
make build
./dist/markpad
```

The release binary embeds the compiled frontend and runs it in the system webview. Linux builds use Wails 3.2's `gtk3` tag with WebKitGTK 4.1. `make check` uses Bun 1.5's built-in TypeScript checker, linter and formatter. See the [build and runtime measurements](BUNDLE_BUDGET.md#quillpane-0158-2026-12-30).

## What It Does

**[0.15.8 · File actions and settings](TODO.md#0158--file-actions-and-settings)**
adds [right-click actions](docs/behavior.md#file-menus) for each sidebar list and the active tab.
Search Settings for `sidebar` to hide a list without losing its entries.
Press **F1** to search offline help or open the full shortcut list.

- **Guided tour** — Help → Tour walks through 16 steps using bundled Driver.js
- **Synchronized Split** — Editor and preview follow the same reading progress, with an off switch
- **File symbols and colors** — Distinct icons, extensions, and theme-aware colors identify file families
- **Single instance** — Only one window. Opening another file adds it to the existing window
- **Fast file switching** — `Ctrl+P` searches open files and actions. `Ctrl+Shift+T` reopens the last saved file you closed
- **Explicit file actions** — Open and save individual notes; permanent saved-file deletion warns before removing the file and any unsaved edits
- **Safe shared-file editing** — Saving pauses if another app changed, replaced, or deleted the source; reload preserves the Quillpane draft in history
- **Open anything** — Markdown, text, code, config, logs, PDFs, images, ebooks, office docs, archives
- **PDF handoff** — PDFs open in the operating system's default viewer without bundling a PDF engine
- **Image preview** — Inline image display for PNG, JPG, GIF, WebP, BMP, etc.
- **Relative Markdown images** — Saved notes resolve local image paths beside the `.md` file through a bounded native reader
- **Document modes** — Markdown has Editor, Split and Preview. Plain text and code have Editor and Viewer. PDFs use the OS viewer, images show inline, and other binary files get info cards
- **Pick up where you clicked** — [Carry the selection into Editor](docs/behavior.md#selecting-copying-and-changing-views), jump to a line with `Ctrl/Cmd+G`, or copy without line numbers and see a confirmation
- **Real code editing** — CodeMirror provides incremental language-aware editing, line numbers, bracket matching, and bounded undo history
- **Responsive source viewers** — Markdown and plain text wrap safely; long code lines stay inside their own local scroll region
- **Large files** — Scroll, search, and jump to lines in large UTF-8 files. Use a wider scrollbar, page and file-end buttons, and text zoom that keeps your place. Fold common source formats offline. JSON preview indentation leaves the source intact. Edit supported files up to 8 MiB
- **Split view** — Editor, side-by-side split, or preview. `Ctrl+Shift+E` to cycle
- **Version history** — Every save is a snapshot. Click any entry for a unified diff. Restore or go back. `Ctrl+H`
- **Session restore** — Reopen your notes, drafts, and favorites. Read-only large files can be reopened from Recents
- **Sidebar** — Favorites / Open / Recent sections. Star on left, close on right. Collapse sections, drag-and-drop reorder
- **Sidebar Outline** — Real-time markdown Table of Contents outline that scroll-syncs the editor and viewer panes
- **File menus** — Right-click or press `Shift+F10` to copy a name or path, open a folder, rename a file or manage Favorites and Recent
- **File info** — Choose **More → File information** for the name, path, size, type, modified date, and Open Folder
- **Format menu** — Open it in Markdown Editor or Split for bold, italic, headings, code, links, images, lists, tables and blockquotes
- **Auto-list continuation** — Enter continues bullets, numbered lists, task lists. Empty prefix ends the list
- **Find** — Select a word and press `Ctrl+F` to find it. Use **Aa** to match case. Large-file previews always match case
- **Autosaved drafts** — Unsaved work survives app close
- **Status bar** — Page controls, Copy selection, text zoom and file statistics. In numbered editors, click the position and type `12:4` to jump to line 12, column 4
- **In-app changelog** — Help > Changelog shows version history
- **Themes and settings** — Light, dark, system, six color themes, interface scale and reduced motion. Search **Settings → Keyboard** by command name or key combination
- **Smart quotes** — Enable English curly quotes and apostrophes in Settings → Writing

## A small planner, when you need one

Quillpane is a notepad first. **New → Task board** adds an optional Markdown file
for the next steps: movable workflow categories, independent tag pills, due dates,
List/Board/Calendar views, highlighted search and recoverable task Trash.
[Task guide](docs/tasks.md) · [Try the two-minute demo](docs/demo.md)

![A task board stored in one ordinary Markdown file](docs/photo/quillpane-tasks-board.png)

## Next: infinite canvas board

A local, portable canvas for arranging ideas and note references, with pan/zoom
and bounded rendering. **Planned.**
[Follow the canvas issue](https://github.com/shreyam1008/markpad/issues/13) · [Roadmap](docs/feature-roadmap.md)

## File Handling

Quillpane stays lightweight by treating file families differently:

| Family | Behavior |
|--------|----------|
| Markdown | Editor, Split, Preview, Format menu and read-only raw Markdown under More |
| Code/config | Editor and read-only Viewer with offline highlighting for supported formats |
| Text/logs | Numbered Editor and read-only Viewer with line jumps and text zoom |
| PDF | Read-only handoff to the operating system PDF viewer |
| Image | Inline preview with Open Externally button |
| Ebook/office/archive | Read-only info card with Open Externally |

Quillpane does not bundle or download a PDF engine. Images are read locally through Go and displayed as base64 data URLs.

## Large-file performance

**Released in v0.15.2.** Go reads files and checks revisions. Wails sends
bounded previews as raw UTF-8 to the system webview, where CodeMirror draws
the visible lines. Previews that exceed 16 MiB, 64 KiB per line, or 150,000
lines use a sparse disk index and small read windows. Both paths support
continuous scrolling, whole-file find, and line jumps offline. JSON indentation
is display-only, and **Copy original** in a buffered preview copies the
original text.

From a fresh app launch, one **5.06 MiB JSON file (8,701 lines)** reached first
content in **926 ms**, down from **1,011 ms** in the first continuous prototype.
Settled process-tree memory (PSS) went from **205.4 to 193.9 MiB**. One
**128 MiB log** reached first content in **832 ms** using disk windows.

**Since v0.15.3.** Eligible buffered previews and source editors
highlight and fold JSON, JSONC, Markdown, YAML, TOML, JavaScript, and TypeScript
offline. CodeMirror parses incrementally; strict JSON previews keep the
validated Go fold ranges. The original Markdown **Source** view is now
**More → View raw Markdown**. A shared cache with an estimated
16 MiB budget retains one buffered layout per file and evicts the least recently
used layouts first. Go checks the file's revision, metadata, and SHA-256
before reuse; a hit skips repeated formatting, transfer, and decoding. Eligible
UTF-8 files with LF line endings can still be loaded for editing up to 8 MiB.
The editor keeps CodeMirror's text between keystrokes and serializes it for
recovery drafts and saves.

| Workload | v0.15.2 | v0.15.3 |
| --- | ---: | ---: |
| First content from launch, one 3 MiB JSON file | 863 ms | 882 ms |
| First content from launch, one 2.3 MiB Markdown source file | 855 ms | 901 ms |
| First content from launch, one 128 MiB log | 834 ms | 859 ms |
| Build the sparse index for that 128 MiB log (3.05 million lines) | 88 ms | **50 ms** |
| Disk-window requests during 90 scroll steps on that log | 13 | **6** |
| Switch between two warm JSON previews, 3 MiB each | 49.5 ms | **41 ms** |
| Cycle three JSON previews, 3 MiB each | 48.5 ms | 53 ms |
| Switch among four recently used files with eight tabs open | 41 ms | 40 ms |
| Cycle all eight tabs | 42 ms | 47.5 ms |
| Type 24 keystrokes in one near-8 MiB JSON editor | 943 ms | 912 ms |

The eight-tab set used seven files of about 2.3 MiB each (one per language
above) plus a 9 KiB Markdown note. The four recently used tabs were JSON,
JSONC, YAML, and the note. The two-JSON pair used **3.2 MiB** more settled
PSS; cycling all eight exceeded the cache and used **10.1 MiB** more. These
are offline Linux/WebKitGTK medians. Startup runs used fresh profiles with
the OS file cache left intact; tab times are per switch from click to visible
source after opening the files.

**Why Go and CodeMirror.** On a delimiter scan of one 5.24 MB JSON fixture,
Go took 5.03 ms, JavaScript in Bun 3.64 ms, C via cgo 2.14 ms, and Rust via
cgo 2.35 ms. The roughly 3 ms scanner gain was an isolated result. Moving
editor parsing to native code would still require sending text or syntax
ranges across the webview boundary. Quillpane keeps disk work in Go, parses
edited source where it is rendered, and saves more time by skipping repeat
preview transfers. For JSONC, a dedicated grammar also beat reusing the
JavaScript grammar on a full parse of the fixture: 46.51 ms versus 102.96 ms.

[Benchmarks and R&D](docs/performance-source-editor-2026-12.md) ·
[v0.15.2 preview benchmarks](docs/performance-large-files-2026-12.md#reducing-copies-in-0152) ·
[Desktop architecture](docs/architecture.md#large-text-and-source-editing)

## Versions

| Version | Name | Highlights |
|---------|------|------------|
| 0.15.8 | File actions and settings | Keyboard-accessible file menus, sidebar options, writing preview, searchable Settings and offline Help |
| 0.15.7 | Finding your place | A three-button Markdown toolbar, Find from selection, Match case, line and column jumps, reopen closed files and searchable shortcuts |
| 0.15.6 | More room to read | Compact document and status bars, read-only selection, floating Find and stable Markdown views |
| 0.15.5 | Selection and editing | Shared positions, copy feedback, faster large-file typing, Markdown block indentation, recent tab Undo and draft recovery fixes |
| 0.15.4 | Text and JSON views | Numbered Editor and read-only Viewer, independent reading positions, undoable JSON formatting, and display-only indentation |
| 0.15.3 | Faster source reading | Wider scrollbars, page and file-end buttons, anchored zoom, offline folds for seven formats, and faster warm preview switches |
| 0.15.2 | Continuous large-file viewing | Continuous scrolling, line jumps, bidirectional find, and nested JSON folds in preview and editor |
| 0.15.1 | Large files open faster | Searchable previews for large text, display-only JSON indentation, and optional editing up to 8 MiB |
| 0.15.0 | Native runtime upgrade | Wails 3 with existing data locations, faster large Markdown previews, optional smart quotes, and a working Linux AppImage launcher |
| 0.14.4 | Safer reloads & updates | External-file change banner, draft-preserving disk reloads, History labels, and verified Windows/Linux update handoff; GitHub-only patch |
| 0.14.3 | Simple task filters | Inline card search with highlighted matches and compact All/Open/Done pills; GitHub-only patch |
| 0.14.2 | Smoother task boards | Ubuntu drag/drop and column ordering, contained vertical collapsed headers, clearer category colors and wrapped titles |
| 0.14.1 | Tasks, your way | Markdown task boards, workflow columns, tags, calendar agenda, OKLCH colors, highlighted search and context actions; updated toolchain and bounded rendering |
| 0.13.8 | A clearer home | Unified Help with version badges, updates, local data location, and project/creator links |
| 0.13.6 | Refinements | Detailed tour, synchronized Split scroll, file-type symbols, syntax fixes, and removal of folder workspaces |
| 0.13.5 | Help & updates | Visible Help and Settings updates, verified installer downloads, synchronized release packages, original icon everywhere |
| 0.13.4 | Preview clipboard hotfix | Native preview copying; Help update checks and guided downloads |
| 0.13.3 | Quillpane (formerly Markpad) | Public-name migration with the verified Quillpane domain canonical; Markpad executable, storage, package IDs, release URLs, and logo preserved |
| 0.13.2 | Quillpane (formerly Markpad) | Clean native Linux chrome without the duplicate GTK menu, with a subtle window edge and sharper controls |
| 0.13.1 | Quillpane (formerly Markpad) | WebKitGTK-safe production bundle and native rendered-window release smoke test |
| 0.13.0 | | Incremental CodeMirror editor, lazy language modes, bounded relative Markdown images, prose wrapping, exact wrapped-note navigation |
| 0.12.0 | | Responsive code/text viewers, keyboard settings, interface scale, dark-theme contrast, fresh screenshots |
| 0.11.0 | | Strict design system, custom window chrome, stable overlays, modern Markdown/Mermaid, Git-style history diffs, unified assets |
| 0.10.0 | | React + strict TypeScript frontend, command palette, Workspace Lite folder navigation/search, confirmed saved-file deletion |
| 0.9.0 | | Packaging and distribution groundwork |
| 0.8.0 | Falguni | Real-time Sidebar Outline (Table of Contents), memory optimizations (disabled JIT, tuned GCPercent), sidebar transitions, welcome draft close bypass |
| 0.7.0 | Eklavya | Scroll position memory, extended syntax highlighting, performance, Open Folder fix, BUNDLE_BUDGET.md |
| 0.6.0 | Dhruva | Single instance, PDF rendering, image preview, file info, rich context menu, changelog |
| 0.5.0 | Chitrakala | File verticals, read-only cards, collapsible sidebar, preferences |
| 0.4.0 | Balram | Drag-and-drop file open, per-type view modes, expanded file icons |
| 0.3.0 | Aaradhya | Split view, formatting toolbar, drag reorder, syntax highlighting |
| 0.2.0 | | Version history, find, zoom, menus |
| 0.1.0 | | Initial release |

## Roadmap

The [public feature roadmap](docs/feature-roadmap.md) is organized as Now / Next / Explore, with each active card backed by a GitHub issue. The v0.14 milestone focuses on distraction-free writing and recovering meaningful bundle headroom. Split scroll sync shipped in 0.13.6. Folder-based roadmap ideas need reconsideration following removal of that feature.

See the live cards in [GitHub Issues](https://github.com/shreyam1008/markpad/issues) or the compact checklist in [TODO.md](TODO.md).

## Philosophy

Quillpane exists because many "lightweight" editors ship a browser engine. This one uses your OS's built-in webview and embeds only compiled frontend assets in the Go executable. There's no telemetry, account, sync service, or runtime dependency download. Just local files and a notepad.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+N` | New note |
| `Ctrl+O` | Open file |
| `Ctrl+W` / `Ctrl+Shift+T` | Close file / reopen a closed saved file |
| `Ctrl+S` | Save |
| `Ctrl+Shift+S` | Save As |
| `Ctrl+Shift+E` | Cycle toolbar views (Editor → Split → Preview in Markdown) |
| `Ctrl+Shift+B` | Toggle sidebar |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Interface scale up / down / reset |
| `Ctrl+scroll` / `Ctrl+Alt+=` / `Ctrl+Alt+-` / `Ctrl+Alt+0` | Text zoom / reset |
| `Ctrl+H` | Version history |
| `Ctrl+F` | Find in file, starting with selected text |
| `Ctrl+G` | Go to line or `line:column` in numbered views (line only for disk-backed previews) |
| `Ctrl+P` | Find files and actions |
| `Ctrl+B/I/K` | Bold / Italic / Link |
| `Ctrl+Del` | Delete current file or draft (with confirmation) |
| `Esc` | Close panel |

## Storage

All data is local:

| Platform | Path |
|----------|------|
| Linux | `~/.config/markpad/` |
| macOS | `~/Library/Application Support/markpad/` |
| Windows | `%AppData%\markpad\` |

```
session.json    # notes, favorites, recents, active state
drafts/         # autosaved draft files
history/        # version snapshots (max 50 per note)
```

## Contributing

```sh
git clone https://github.com/shreyam1008/markpad.git
cd markpad
make setup
make run
```

- Go backend in `app.go` and `internal/session/`
- Frontend in `frontend/` - React, strict TypeScript, Tailwind CSS, and Bun
- Full checks: `make check`
- Canonical Go tests on Linux: `go test -tags production,gtk3 . ./internal/... ./tests`
- Wails development and binding generation: [desktop architecture](docs/architecture.md#wails-3-development)
- Format: `gofmt -w .`

PRs welcome. Keep it simple, keep it fast.

## Tech Stack

Go · Wails 3 · React · TypeScript · Tailwind CSS · Bun · Marked · highlight.js · DOMPurify · Lucide

## License

MIT. See [LICENSE](LICENSE).
