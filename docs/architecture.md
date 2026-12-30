# Architecture

Quillpane (formerly Markpad) is a local Wails desktop application with three deliberately small layers.

## Desktop boundary

`main.go` creates the Wails 3 application and its single native window, supplies
the embedded assets locally, and registers `App` as a Go service. `app.go` owns
file dialogs, filesystem operations, OS handoff, the note lifecycle, and the
conversion from persisted session data to frontend state. The Wails close
hook and application quit policy both use the unsaved-draft guard. The native
menu and file-open handlers deliver events to the existing React actions.

Platform-specific operations belong at this boundary. Session persistence must not depend on Wails or browser state.

## Wails 3 development

Use the [migration guide](https://wails.io/migration/v2-to-v3/) for application
and service lifecycles, the [bindings guide](https://wails.io/features/bindings/methods/)
for the TypeScript contract, and the [single-instance guide](https://wails.io/guides/single-instance/)
for passing file arguments between launches. On Linux use the GTK3 controller
in the pinned [Wails 3.2.0 release](https://github.com/wailsapp/wails/releases/tag/v3.2.0)
with WebKitGTK 4.1. This keeps the existing package requirements. A separate
GTK4/WebKitGTK 6.0 switch needs a distribution and native-dialog check.

```sh
go install -tags gtk3 github.com/wailsapp/wails/v3/cmd/wails3@v3.2.0
make bindings WAILS="$(go env GOPATH)/bin/wails3"
make dev WAILS="$(go env GOPATH)/bin/wails3"
```

Bindings are checked in so normal Bun builds and the offline packaging path
can run without the Wails CLI. The CLI generates both the service calls and
registered event types; the workspace client turns nullable wire collections
into arrays. `make dev` uses Wails' watcher with the same embedded frontend
build as `make build`. The release workflow keeps the existing installer
formats and identifiers.

WebKitGTK and WKWebView open `wails://wails/` explicitly. Both Wails versions
use `http://wails.localhost/` on Windows. Keep the executable named `markpad`
(`markpad.exe` on Windows) and the macOS bundle ID: the origin and the native
WebView profile identity together determine whether saved preferences are
visible. The legacy session directory still holds drafts and history. Linux
uses the previous D-Bus lock name outside Snap; the Snap package uses its
declared session-bus name with the same executable profile name. Windows
reserves both generations' mutex names and forwards absolute file paths
through the message window both versions understand.

### Why keep Wails for the Go desktop app?

The [December 2026 Linux comparison](../BUNDLE_BUDGET.md#wails-and-electrobun-with-go-on-linux)
found similar preview startup times and memory use with Electrobun's Go SDK.
Both hosts compile Go to native code and run the frontend in the system
WebView. Bun compiles the browser assets at build time. Its executable AOT
option has no role in either Go host.

Electrobun was faster at repeated small reads in the test. A switch would
still require adapting the [desktop bridge](../frontend/src/wails3.ts),
45 generated Go service calls and the [large-file preview endpoint](../frontend/src/workspace/text-preview.ts).
Keep Wails unless a full editor trial shows a user-visible benefit and
verifies keyboard focus, saved preferences across origins, file handoff,
close protection and draft recovery.

## Desktop updates

`updates.go` performs an on-demand, timeout-bounded GitHub stable-release check from Help. It sends no document data. Installer downloads are bounded by the release asset size and checked against its SHA-256 digest before installation. A clean session is required; Windows hands the verified setup to a detached wait-for-exit helper, and Linux updates the current portable executable or package with authorization when needed, then restarts the app. Store-managed installations keep their store update path.

## Session domain

`internal/session` owns open-document metadata, drafts, favorites, recent files, preferences, scroll state, bounded saved-version history, and the content fingerprint last opened or saved for each source file.

Session and draft writes are atomic. Dirty drafts survive ordinary application exit. Explicitly discarding an unsaved document may remove its draft. The active saved source can be checked read-only from the frontend on a bounded interval; this surfaces external modification, deletion, replacement, or an unverifiable legacy baseline without changing the draft. Normal saves still stream-hash the current source and stop before writing. Explicit conflict reload preserves the Quillpane draft and reloaded source in history first. Saved-version history is local and is not a version-control or synchronization system.

Session snapshots share file metadata lookups within one bridge call. Bounded
file reads reserve space from the opened file's size and still check for
growth past the limit. Draft titles stop scanning at the first usable line.
New history snapshots use compact JSON with the same fields and text as
older indented versions. The history timeline decodes
metadata without retaining each version's body; opening a version tries its
timestamp filename and falls back to the metadata timestamp for older files.

`MarkDirty` flags pending edits in memory, so the native close check cannot
mistake a stale empty recovery file for a blank editor during the draft delay.
The title-bar close action and quit confirmation flush pending writes. Restoring
a saved version also flushes first so the recovery snapshot includes recent edits.

## File safety

`delete_path.go` validates permanent deletion targets. Only already-open saved documents may be deleted after confirmation; directories, unsafe paths, and symlinks are rejected. No folder scanner, index, or persisted workspace root remains. Old session roots are ignored without discarding documents.

## Frontend

`frontend/index.html` is the Bun HTML entry point. React and TypeScript components under `frontend/src` own the browser-side controller. CodeMirror 6 owns incremental source editing and source undo/redo, while `DocumentWorkspace` keeps drafts and persistence authoritative and retains bounded snapshot history for textarea documents. Tailwind provides layout and component styling; handwritten CSS is limited to the editor, rendered Markdown, code blocks, split geometry, and accessibility behavior.

Bun bundles all production dependencies into `frontend/dist`, and Go embeds only that generated directory. All executable code, stylesheets, fonts, and document-rendering resources remain local. Linux and Windows defer the embedded classic Mermaid script until a diagram opens. macOS retains the combined bundle. Each platform has one ES-module entry. Large plain-text and unhighlighted code previews use newline-aligned blocks with offscreen layout containment; the entire text remains available to selection. Highlight grammars initialize on first use; syntax-limit checks stop without splitting all lines. Word counts, line navigation, and find avoid allocating a string or match array for every line or hit.

Heading-heavy Markdown can use smaller Marked inputs separated at top-level
ATX headings. Documents with potential fences, HTML or reference links stay
on the whole-document parser. Both paths use the same renderer, sanitization
and preview containment.

### Selection, navigation, and clipboard

`availableViews()` includes every supported mode, including the `source`
value saved by older Markdown sessions. `toolbarViews()` supplies the smaller
set for the document bar and **Cycle view**. **More → View raw Markdown**
opens `source` explicitly. WebKit can clear native ranges when the document
becomes inert. Palette commands run after dismissal restores the focus and
directed selection, so the new view can map the same occurrence.

`components/SourceNavigation.tsx` renders the active pane's actions into
the document bar and navigation into the status bar via React portals.
CodeMirror updates the line and column directly on the jump field. Dragging
a selection needs no full document conversion or application render.
The jump field uses one-based lines and UTF-16 columns. It clamps positions
to the document and line ends and avoids splitting a surrogate pair.
Disk-backed previews resolve line numbers through the native index.

The workspace keeps up to ten closed file paths in memory, newest first.
Only confirmed closes with a disk path enter the list. Reopening uses the
same recovery flush and native open operation as Recents. No document
content or undo history is stored in this list.

`workspace/source-editor.ts` provides the same selection decoration and
position capture to editable and read-only CodeMirror panes. A directed range,
scroll snapshot and fold set travel between compatible layouts. Open tabs retain
these small snapshots in memory. The editor keeps its own undo history across
mode switches. On Linux, Wails forwards the undo/redo accelerators consumed by
GTK to the same actions as the toolbar; auxiliary text fields use native undo.

Inactive Undo histories share a budget of eight tabs and one million charged
characters. The charge includes the saved baseline, draft, textarea snapshots
and changed CodeMirror ranges. Only the text and history fields survive from
an editable CodeMirror state; inactive tabs do not keep editor views or syntax
trees. Restoration checks the path, text and dirty flag. Large promoted buffers
retain position only when switching tabs.

For ordinary documents of at least 64,000 characters, subsequent word counts
and Markdown outline scans wait for a 120 ms typing pause. When editing large
JSON far beyond the parsed region, the parser can pause during a typing burst
and resume after 180 ms, on a viewport change or on a fold command.

The JSON layout mapper advances through corresponding whitespace runs in
strings or CodeMirror chunks, keeping duplicate keys and values distinct.
Markdown textarea offsets use LF; draft and clipboard text use the file's
line separator. `preview/navigation.ts` maps rendered text runs to source
positions on demand. Find paints a CSS highlight while the input has focus
and creates a native selection when the user closes Find. The bar reads a
selection before taking focus, since WebKit can clear it during the focus
change. Automatic queries are limited to one line and 256 UTF-16 code units.
The Markdown editor uses a temporary mirror with the same font and interface
scale to measure wrapped text. While Find owns focus, the editor paints
the measured rectangles over the native textarea. If the bar covers a hit,
it moves to the opposite edge of the pane without resizing the document.

`ClipboardFeedback` reports copy and cut results in a transient live region.
CodeMirror owns source copy and cut, including text outside its DOM viewport.
The preview header carries the file's first line separator for copying;
display positions and JSON folds continue to use single-LF offsets.
`preview/clipboard.ts` handles rendered selections and reconstructs disk-backed
ranges from loaded source rows. Selection copies prefer the webview copy event
on Linux: writing both GTK clipboards through the native bridge can clear the
selection. Whole-file and path commands use the native clipboard.

## Large text and source editing

In v0.15.2, Go owns preview file reads, revision checks, and sparse byte-to-row
indexing. Wails' local asset handler sends a small JSON header followed by raw
UTF-8 preview text, which the frontend decodes in chunks into a CodeMirror
`Text` buffer. CodeMirror lays out the viewport. Buffers are limited to 16 MiB,
64 KiB per line, and 150,000 lines. Larger layouts use bounded disk windows
while preserving continuous scrolling, line jumps, and whole-file search.
Strict JSON previews use validated Go fold ranges and display-only indentation.
Buffered **Copy original** reads from the source into the native clipboard;
disk-backed previews can copy the viewport. See the
[v0.15.2 large-file measurements](performance-large-files-2026-12.md#reducing-copies-in-0152).

Starting in **v0.15.3**, Go checks file identity, size,
modification time, and revision, then streams a SHA-256 digest over the original
bytes on a buffered cache lookup. On a match, the frontend reuses its
CodeMirror buffer without a new preview body. The window shares an estimated
16 MiB budget for retained layouts, one per file; the least recently used
entries are evicted first. The estimate accounts for displayed text, lines,
and fold metadata.

The disk-backed reader paints the initial rows while Go builds the index.
Scrolling requests another overlapping window as the viewport nears the
edge of the current one. The reader keeps its logical line position when
zoom changes its row height, even when the scrollbar represents millions
of rows on a limited-height track. Buffered and editable sources re-anchor
through CodeMirror's scroll snapshot.

Local incremental grammars provide syntax highlighting and folding for JSONC,
Markdown, YAML, TOML, JavaScript, and TypeScript in eligible buffered previews
and source editors. Strict JSON uses its tokenizer and Go ranges in previews
and the incremental JSON grammar in editors. Ordinary Markdown has a separate
read-only **Raw Markdown** view that wraps prose and shares text positions
with Editor. It falls back to plain text when nonblank lines or blocks exceed the parser budget
(2,048 or 8,192 UTF-16 code units, respectively). All parsing runs offline.

Large-file editing remains opt-in for eligible UTF-8 text with LF endings up
to 8 MiB and within the line limits. The promoted editor retains immutable
CodeMirror `Text` across edits and serializes it for recovery drafts, saves,
or explicit reads. Existing draft ordering, history, and save conflict checks
still go through Go. The [source editor report](performance-source-editor-2026-12.md)
records the scanner and parser experiments, rejected approaches, and paired
startup, switching, and memory measurements.

## Data flow

Opt-in Markdown task files use pure source-offset transforms in `workspace/tasks.ts`
and a focused `TaskDocument` view. Categories, completion and Trash persist in the
Markdown source. All mutations pass through the existing document history and
draft/save boundary; there is no task database or backend format change. Grouping
and ordering lookups are linear in the bounded task count. Input undo stays local
to text fields, while committed task changes use document undo and recovery drafts.

1. Wails starts the Go application and loads or creates the session.
2. The frontend requests session state through the bound application API.
3. Editing updates browser state immediately and writes a debounced draft through Go.
4. Explicit save writes the selected file and records a bounded history snapshot.
5. Go returns authoritative note, path, dirty, history, and persistence state to the frontend.
6. Native menus emit the same commands used by visible application controls.

## Design constraints

- Local-first and usable without network access.
- Linux is the primary platform while desktop-boundary code remains portable.
- No account, telemetry, cloud synchronization, component suite, or runtime CDN.
- Prefer explicit functions and narrow interfaces over service or repository layers.
- Preserve existing sessions and recovery drafts, including sessions with obsolete folder metadata.
