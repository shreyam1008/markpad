# Quillpane feature roadmap

Updated for v0.15.8 on 2026-12-30. Help is visible in the title bar and Settings, with installed/latest versions and checksum-verified installer downloads. GitHub, Snap, MSIX, APT and desktop packages share a release tag. Store publication still requires the respective account credentials and certification. GitHub issues are the live cards; this document explains why they are ordered this way.

## Desktop baseline — v0.15.8

Quillpane (formerly Markpad) is a local Markdown notepad for individual files:

- Plain local files plus autosaved recovery drafts and bounded saved-version history.
- Keyboard-accessible file menus, optional Favorites and Recent lists, searchable settings, a writing preview and offline help topics.
- Markdown task files with List, Board, Calendar, movable/collapsible workflow columns, tags, due dates and times, editable OKLCH colors, highlighted search, context actions, and recoverable task Trash. See [task guide](tasks.md) and [visual verification](tasks-release-design-2026-09.md).
- Markdown Editor, Split and Preview on the toolbar, with read-only raw Markdown under More. Numbered Editor and Viewer for TXT and JSON, with undoable formatting or display-only indentation for JSON.
- Find from selection, Match case, line and column jumps, recently closed saved files and searchable keyboard shortcuts.
- Visible multiline selections, copy feedback, shared positions across views, rendered Markdown Find, block indentation and recent tab Undo.
- The document bar holds file actions and Markdown formatting. The status bar holds page controls, selection copying, line navigation and zoom.
- Local image preview and operating-system PDF handoff.
- Modern GFM, safe lazy Mermaid diagrams, and relative Markdown images resolved beside saved notes through a bounded native reader.
- `Ctrl+P` fuzzy navigation, current-file search, synchronized Split scrolling, and a detailed Help tour.
- Continuous large-file previews with page, line and file-end navigation, wider scrollbars, and text zoom that keeps your place. Editable source and eligible previews highlight and fold JSON, JSONC, Markdown, YAML, TOML, JavaScript, and TypeScript. See [the source reading measurements](performance-source-editor-2026-12.md).
- A strict semantic design system, custom Wails chrome, system/light/dark modes, six color themes, and one live keyboard catalog.
- External-change protection, confirmed disk deletion, and ordinary Save As for recovery drafts.
- Wails 3.2 with the existing system webview, preferences and plain-file storage. Bun 1.5 handles strict TypeScript checks, linting, formatting, tests and bundling.

Data remains plain files. Folder workspaces and their scanner/search/filing commands were removed at the owner's request in 0.13.6. Folder-based ideas below are deferred pending a new product decision.

## Product rules

1. Plain local files remain the source of truth.
2. Typing, switching, preview, and search stay responsive under explicit bounds.
3. Unsaved content is never silently discarded or overwritten.
4. New capabilities reuse the normal document lifecycle instead of creating parallel storage.
5. The app stays offline, account-free, with measured runtime and release sizes.
6. Every feature ships with empty, failure, reopen, keyboard, and narrow-window behavior.
7. Further runtime dependencies require a measured cost and clear purpose; the owner removed hard size ceilings. See BUNDLE_BUDGET.md.

## Next — infinite canvas board

### [#13 Infinite canvas board for local notes and ideas](https://github.com/shreyam1008/markpad/issues/13)

The owner-selected next feature is an optional spatial board. Quillpane stays a
Markdown notepad first; tasks and canvas support the notes workflow.

Start by proving pan/zoom, movable text cards and references to existing local
notes. Choose an open, documented file format. Save/reopen, undo, recovery and
external-change protection must use the existing document lifecycle. Render the
visible region efficiently; an infinite navigation surface must not allocate an
infinite document. Measure Windows and Linux memory and input latency before
selecting a canvas dependency or promising a release date.

This is roadmap work. Cloud collaboration,
web embeds and a drawing suite are outside the first version.

## Later — presentation and measured runtime improvements

### [#1 Focus mode: distraction-free writing](https://github.com/shreyam1008/markpad/issues/1)

Hide chrome without remounting the document, losing cursor state, or creating a second shell. This takes the useful core of ZenNotes' Zen mode and keeps it a reversible presentation state.

### [#2 Bounded source/preview scroll synchronization](https://github.com/shreyam1008/markpad/issues/2)

Normalized reading-progress sync shipped in 0.13.6. A later enhancement may keep Split view near the same Markdown block using headings and block anchors. It must avoid feedback loops, continuous full-document measurement, and jitter around images, tables, fences, or Mermaid diagrams.

### [#3 Performance baseline and bundle-headroom recovery](https://github.com/shreyam1008/markpad/issues/3)

Windows startup, private-memory, task scaling and rendering measurements are documented in BUNDLE_BUDGET.md and the release verification. Continue measuring ordinary-note idle RAM and native Linux PSS; task workflow measurements do not establish the runtime floor.

## Later — plain-file workflows

### [#4 Workspace task list](https://github.com/shreyam1008/markpad/issues/4)

The owner-selected per-file task board shipped in 0.14.1. Tasks stay in ordinary Markdown and edits use the existing undo, recovery, conflict-safe save and history paths. Cross-folder aggregation from this older issue remains deferred because folder workspaces were removed.

### [#5 Daily note quick open](https://github.com/shreyam1008/markpad/issues/5)

Open or create `YYYY-MM-DD.md` in a chosen workspace subfolder through the existing collision-safe file lifecycle. No scheduler, daemon, template marketplace, or hidden metadata.

## Explore — prove before promotion

### [#6 Pinned reference note](https://github.com/shreyam1008/markpad/issues/6)

Prototype one read-only reference beside the active document. Promotion requires stable geometry, keyboard focus, narrow-window fallback, session restore, and measured memory cost.

### Other candidates

- Refresh-on-focus after manual refresh behavior is measured.
- Bounded local HTML/PDF export.
- Signed/notarized macOS artifacts and verified store packages.
- Optional slash insertion only if it is faster than the existing toolbar and command palette.
- Wikilink navigation only after plain relative Markdown links are excellent; backlinks remain deferred without an on-demand bounded design.

## Ideas deliberately outside Quillpane's near-term scope

ZenNotes also demonstrates math engines, a CLI, MCP, sync, cloud backup/publishing, mobile clients, comments, backlinks, and a full vault model. Those are useful references, not automatic requirements. Quillpane will not add:

- Cloud sync, accounts, collaboration, publishing, or telemetry.
- A persistent full-text index or proprietary database.
- Background daemons or file watchers before on-focus refresh is justified.
- TikZ/JSXGraph/function-plot runtimes, an MCP server, or a bundled CLI without a separately approved use case and measured runtime cost.
- Multiple simultaneous workspaces, graph views, databases, or automatic bulk deletion. The optional local canvas above is the owner-approved exception to the earlier canvas deferral.

## Release policy

Before moving a card to shipped:

1. Meet the linked issue's acceptance criteria.
2. Run focused tests plus `make check` from frozen dependencies.
3. Exercise the native Windows/Linux/macOS flow that changed, including failure and reopen behavior.
4. Measure bundle and memory impact and update `BUNDLE_BUDGET.md`.
5. Update behavior, architecture, changelog, website, screenshots, and package metadata where relevant.

Inspiration reference: [ZenNotes](https://zennotes.org/) keeps notes as plain Markdown and exposes keyboard-first focus, tasks, daily notes, references, and navigation. Quillpane borrows only the slices that preserve its smaller local-notepad contract.
