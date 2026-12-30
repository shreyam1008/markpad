# TODO

## 0.15.8 — File actions and settings

- [x] Align file actions at the pointer across 80–150% scale. Support the active tab, sidebar lists, keyboard navigation and small windows.
- [x] Keep the menu open through recovery writes. Verify unsaved changes, cancellation and background file actions with two edited documents.
- [x] Separate favorite and recent entry removal from file deletion. Preserve both lists when writing the session fails.
- [x] Add preference search, a live writing sample, per-category reset, optional sidebar lists and a copyable storage path.
- [x] Make Help searchable offline and connect it to the full shortcut list. Keep update checks manual and block installation after a failed draft write.
- [x] Check all ten [0.15.8 downloads](https://github.com/shreyam1008/markpad/releases/tag/v0.15.8), signed APT and the Linux upgrade from 0.15.7. Record [store submissions and remaining checks](packaging/PUBLICATION-TODO.md#current-release-0158).

## 0.15.7 — Finding your place

- [x] Refresh the desktop runtime, Go, Bun, frontend packages and build workflows. Keep diagrams offline and show the original text if rendering fails.
- [x] Use Bun 1.5's built-in checker, linter and formatter. Measure build times, dependencies and desktop performance separately.
- [x] Keep Editor, Split and Preview on the Markdown toolbar. Put the numbered read-only view under More, preserve older Source sessions and carry backward selections through the menu.
- [x] Start Find with the selection, allow matching case and keep the result visible without shifting the toolbar or document.
- [x] Accept `line:column` in numbered editors and buffered views. Keep line jumps available for disk-backed files.
- [x] List all available commands in More and let users search Settings → Keyboard by name or key combination.
- [x] Add Save As destinations to Recents and reopen recently closed saved files with `Ctrl/Cmd+Shift+T`.
- [x] Keep Settings categories and shortcut search usable at 720 × 480 and 150% scale. Check view switching, draft migration and offline diagrams on Linux.
- [x] Profile typing and recovery at the 8 MiB JSON editing limit. Reduce temporary allocations in bounded file reads and history writes. Keep the existing recovery delay, syntax highlighting and fold controls.
- [x] Check native heap usage over 12 successive recovery writes in each build. All 96 drafts matched and the live heap reported by Go stayed level after the first write.
- [x] Check the Debian package, AppImage launcher, both Windows executable versions and the macOS frontend build. Reject stale Windows resources and package names during release checks.
- [x] Publish [0.15.7](https://github.com/shreyam1008/markpad/releases/tag/v0.15.7) and compare all ten downloads with the release workflow. Verify the signed APT package, the Linux updater and the strict Snap's version and checksum.
- [ ] Exercise Windows and macOS GUI upgrades and a strictly confined Snap installation. Track store publication in the [distribution checklist](packaging/PUBLICATION-TODO.md).

The Linux upgrade from 0.15.6 preserved an unsaved draft, Editor mode,
theme, scale, text size and reduced motion. A saved Source session reopened
in Raw Markdown. Both builds read the same history after upgrading and
downgrading. Four diagram types rendered offline in light and dark modes;
an invalid diagram kept its source. The document area and controls stayed
in place across 1,802 frames in ten formats at 720 and 1180 px.

The stripped Linux binary and extracted AppImage launcher passed an
offline test of `line:column`, copying, closing, reopening and Find. The
Debian package contains the identical binary with root ownership. Windows
amd64 and arm64 report 0.15.7 in their file and product resources.

Across [eight pairs per workload](BUNDLE_BUDGET.md#desktop-runtime),
Markdown opened 9.7% sooner and all 32 recovery drafts matched. After
editing, median process memory rose by about 6 MiB for the text file and
9 MiB for the JSON file. Opening the 128 MiB log took 11 ms longer.

## 0.15.6 — More room to read

- [x] Move document actions and navigation into the existing header and status bar.
- [x] Hide editing cues in Viewer and Source while retaining selection, copying and position.
- [x] Check Markdown lists, floating Format and Find, and stable pane geometry at 80–150% interface scale.

## 0.15.5 — Selection and editing

- [x] Keep selections visible, confirm copying and carry the current position into Editor.
- [x] Fix Markdown block indentation and formatting, rendered Find, tab Undo and recovery on exit.
- [x] Reduce typing latency in large text and JSON and check syntax, folding and saved bytes.

## 0.15.4 — Text and JSON views

- [x] Use numbered Editor and read-only Viewer for TXT and JSON, with line jumps, find, and shared page and zoom controls.
- [x] Format JSON as an undoable edit or indent it only for reading.
- [x] Verify narrow windows, recovery, clipboard fidelity, and continuous large-file navigation.

## 0.15.3 — Faster source reading

- [x] Cache recently used buffered previews and validate the original bytes before reuse.
- [x] Highlight and fold common source formats offline, including a Markdown Source view.
- [x] Add wider scrollbars, page and file-end controls, and text zoom that keeps the reading position.

## 0.15.2 — Continuous large-file viewing

- [x] Replace preview pages with continuous scrolling, whole-file find, and line jumps.
- [x] Fold nested JSON in read-only previews and in the editor.
- [x] Reduce preview memory by avoiding a JSON-encoded copy across the desktop bridge.

## 0.15.1 — Large files

- [x] Preview and search large local text files.
- [x] Indent JSON in the preview and offer editing for supported files up to 8 MiB.
- [x] Show errors when a file can't be opened or edited.

## 0.15.0 — Native runtime upgrade

- [x] Adopt Wails 3 services, generated TypeScript bindings, typed events, and native window APIs.
- [x] Keep the legacy file paths, executable name, and WebView origins.
- [x] Carry the optimized preview, draft, file-switching and history paths into the release build.
- [x] Test against the published 0.14.4 executable on Linux and Windows.
- [x] Test Markdown rendering and relative second launch under strict Snap confinement.
- [ ] Verify packaged upgrades on Windows, macOS, and strict Snap before publication.
- [ ] Record published or submitted versions for each distribution channel.

## Completed (v0.14.3)

- [x] Inline task filtering and highlighted matches without a sidebar
- [x] Compact All/Open/Done pills instead of the completion dropdown
- [x] GitHub-only patch; other distribution updates held for a larger release

## Completed (v0.14.4)

- [x] Surface external edits to open files with explicit keep-editing and disk-reload actions
- [x] Preserve Quillpane drafts and disk versions in History during an external reload
- [x] Verify and hand off clean Windows/Linux updates after open documents are saved
- [x] GitHub-only patch; store and other distribution submissions held for later

## Completed (v0.14.2)

- [x] Restore Ubuntu native task drops and column ordering; preserve Windows drop policy
- [x] Keep collapsed category labels/counts inside their rail and reserve wrapped-title action space
- [x] Distinct category headers and subtle full-card tint

## Completed (v0.1–v0.13.5)

- [x] Driver.js detailed Help tour with restart, keyboard exit, and narrow-window behavior
- [x] Bidirectional Split scroll synchronization with visible off switch
- [x] File-family symbols and semantic colors; corrected missing editor language modes
- [x] Removed entire folder workspace feature and obsolete code; legacy drafts preserved
- [x] Visible Help button, F1, Settings Help & updates, and About/version actions
- [x] Checksum-verified installer downloads with progress
- [x] Same-tag release builds for GitHub, MSIX, Snap, and automatic signed APT publication

- [x] Native preview clipboard copy and non-destructive preview Cut
- [x] Help release checks and guided update downloads

- [x] Go + Wails v2 app scaffold (replaced Gio)
- [x] Editor, Split, Preview modes with resizable divider
- [x] Formatting toolbar with SVG icons
- [x] Autosaved drafts, session restore, favorites, recent files
- [x] Version history with LCS-based unified diffs
- [x] Find bar with wrap-around (Ctrl+F)
- [x] Zoom (Ctrl+=/-/0, Ctrl+scroll)
- [x] Drag-and-drop reorder notes, drag-and-drop file open from OS
- [x] Right-click context menu: Star, File Info, Open Folder, Copy Path, Close, Delete
- [x] File verticals: Markdown, Code, Text, PDF, Image, Ebook/Office/Archive
- [x] Syntax highlighting for code files (highlight.js, capped at 5000 lines)
- [x] Lightweight PDF handoff to the operating system viewer
- [x] Image inline preview (base64 data URL)
- [x] Read-only document cards for ebook/office/archive
- [x] Single instance lock (second launch opens files in existing window)
- [x] CLI file arguments open on startup
- [x] File info modal with path, size, type, modified, Open Folder
- [x] Collapsible sidebar sections (Favorites / Open / Recent)
- [x] Sidebar: star on left, close on right
- [x] Status bar: file type, line/word/char counts, reading time, encoding
- [x] In-app changelog (Help > Changelog)
- [x] Preferences panel with file handling overview
- [x] Improved history diff contrast
- [x] Native OS file dialogs (Open, Save, Save As)
- [x] Auto-list continuation (bullets, numbered, task lists)
- [x] GitHub Actions CI/CD (Linux deb/AppImage, Windows exe, macOS dmg)
- [x] Native Linux rendered-window smoke test and WebKitGTK-safe embedded frontend bundle
- [x] Platform-aware Linux chrome without the duplicate native application menu
- [x] GitHub Pages website with SEO
- [x] Scroll position memory per note (editor + viewer + cursor)
- [x] Extended syntax highlighting (lua, dart, toml, dockerfile, cmake, elixir, nim, zig + full lang map)
- [x] Open Folder fix (xdg-open/open/explorer instead of file:// URL)
- [x] PDF dirty indicator fix (read-only files never show "NOT SAVED")
- [x] Performance: bounded local syntax highlighting and external PDF handoff
- [x] BUNDLE_BUDGET.md: size/memory cost tracking for every feature
- [x] Comprehensive agents.md with guardrails for AI-assisted development
- [x] React 19 + strict TypeScript component architecture with Bun build and tests
- [x] Fully bundled offline frontend with pinned direct dependencies
- [x] Command palette with fuzzy open-file/action switching (`Ctrl+P`)
- [x] Tab-style switching (`Ctrl+Tab` / `Ctrl+Shift+Tab`)
- [x] Workspace Lite: persist one local folder and browse supported relative paths
- [x] Workspace file navigation through `Ctrl+P`
- [x] Bounded exact workspace content search with file/line/snippet and match selection (`Ctrl+Shift+F`)
- [x] Manual workspace refresh, change, clear, and collision-safe note creation
- [x] Confirmed permanent saved-file deletion with dirty-edit warning and path-safety guards
- [x] Clean-checkout CI/release builds compile the embedded frontend before Go
- [x] Windows and macOS release icon resources restored
- [x] External-change protection before saving, with reload/overwrite/save-a-copy resolution
- [x] Title-derived, collision-safe filing of recovery drafts into Workspace Lite
- [x] Strict semantic design system, custom Wails chrome, unified icons, themes, and stable overlays
- [x] Shared keyboard catalog with interface scale, settings, and native menu labels
- [x] Responsive code/plain-text viewers with local overflow containment
- [x] Fresh privacy-safe screenshots for the website and README
- [x] Incremental CodeMirror editor with lazy language modes and bounded change history
- [x] Relative Markdown images resolved through the native boundary with bounded sequential hydration
- [x] Prose-first Markdown source wrapping and exact search/outline navigation across wrapped lines

## Live feature board

GitHub issues are the actionable cards; [the roadmap](docs/feature-roadmap.md) explains sequencing and product constraints.

### Now — v0.14.0

- [ ] [#1 Focus mode: distraction-free writing](https://github.com/shreyam1008/markpad/issues/1)
- [ ] [#2 Bounded source/preview scroll synchronization](https://github.com/shreyam1008/markpad/issues/2)
- [ ] [#3 Performance baseline and Windows bundle-headroom recovery](https://github.com/shreyam1008/markpad/issues/3)

### Next — validated plain-file workflows

- [ ] [#4 Workspace task list derived from Markdown checkboxes](https://github.com/shreyam1008/markpad/issues/4)
- [ ] [#5 Daily note quick open using ordinary workspace files](https://github.com/shreyam1008/markpad/issues/5)

### Explore — prove interaction and cost first

- [ ] [#6 Pinned reference note beside the active document](https://github.com/shreyam1008/markpad/issues/6)
- [ ] Refresh-on-focus after manual refresh behavior is measured
- [ ] Bounded local HTML/PDF export
- [ ] Signed/notarized macOS builds and tested store packages

### Performance backlog

- [ ] Recover at least 256 KiB of Windows amd64 bundle headroom before another runtime dependency
- [ ] Benchmark cold/warm start, private memory/PSS, typing latency, and folder scan/search
- [ ] Keep 1 MiB and 2 MiB fixture corpora outside release artifacts
- [ ] Investigate a rope or piece table only if the existing 2 MiB editable-file boundary changes

## 0.14.0

- [x] Markdown task workflow, tags, calendar, colors, contextual actions and search.
- [ ] Verify published artifacts and record each distribution channel in packaging/PUBLICATION-TODO.md.
