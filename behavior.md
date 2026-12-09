# Current behavior contract

This document defines the behavior Quillpane should preserve while it is cleaned up.

## Documents

Quillpane opens local Markdown, plain-text, source-code, image, and PDF files. Text content can be edited and saved. Images are displayed locally. PDFs are represented by a read-only handoff card and open in the operating system's default PDF application. Images and PDFs do not expose editor, split, formatting, undo, revert, or save actions.

UTF-8 text above 2 MiB, or with unusually long lines or a very high line count,
opens in a continuous, read-only preview. Use the scrollbar, keyboard, **Go to
line**, or **Find in file** (case-sensitive literal search with Enter and
Shift+Enter to move between matches). **Refresh preview** adopts changes
made on disk. Failed opens show an error in the app or a native dialog for
launch and second-instance requests.

Large previews and Markdown Source have wider scrollbars and buttons to go
to the beginning, move a page up or down, or go to the end. In a focused
read-only source view, Home, End, Page Up, and Page Down do the same.
The text size buttons, **Ctrl/Cmd + scroll**, and the existing text size
shortcuts share the Writing preference. Click the size to reset it. Source
zoom keeps the current reading position where it fits. Promoted large
editors offer the buttons alongside their normal editing keys.

For preview buffers up to 16 MiB, with at most 150,000 lines and 64 KiB per
line, Quillpane shows line numbers and syntax highlighting for
supported languages. JSON objects and arrays with multiple lines can be
folded from the gutter; **Collapse sections** shows the top-level entries,
and finding a match opens the folds that hide it. Compact JSON gets a
display-only indentation pass when it fits the same bounds. **Indent JSON**
switches between layouts; **Copy original** copies the unchanged file.

Files beyond the preview buffer's bounds use a disk-backed source view with
the same continuous scrolling and whole-file find. Exceptionally long lines
continue on additional rows. **Copy viewport** copies the original text of
the visible rows. Read-only previews stay in Recents and do not create
recovery drafts or history entries.

**Edit file** loads the full source into a virtualized editor when the file is
at most 8 MiB, has UTF-8 text with LF line endings, and stays within 64 KiB per
line and 150,000 lines. Saving a large edit is capped at 8 MiB, with recovery and
the usual external-change checks. Files that exceed those limits stay readable
in the preview; the app explains why editing isn't available. In editable
`.json`, use the gutter and **Collapse sections** / **Expand all** controls
to fold multiline objects and arrays. Search and line jumps unfold the
sections that hide their targets. Folds are view state; saving uses the
complete source, including the folded text.

New unsaved notes are stored as drafts. Markdown is the default; the New menu can also create text, JSON, and YAML drafts. Normal application exit preserves dirty drafts. Choosing **Don't Save** while closing explicitly discards the dirty content.

Opening another file never writes the current draft to its source path. Pending edits are first copied to local recovery storage. Reopening a file that is already in the Open list focuses that document and preserves its recovery content instead of rereading the disk copy.

## Views

Ordinary Markdown supports Editor, Split, Preview, and read-only Source with its own reading position. Other ordinary editable text-based formats, including plain text, JSON, YAML, config, and source files, support Editor and Viewer/Code View without Split. Images, PDFs, and other binary formats expose only their dedicated read-only view. Large files use the continuous preview or the large-file editor. Controls for unsupported views are not shown.

Saved files open in Viewer by default. The selected view mode is remembered by canonical file path across switching, application restarts, and close/reopen. New drafts open in Editor so they are immediately writable. Unsupported or stale stored modes fall back to Viewer.

The active view, selection, and scroll position should remain stable while switching among open documents during a session.

**Settings → Writing → Smart quotes** inserts curly English quotation marks
and apostrophes when typing in Markdown prose and `.txt` notes. It is off by
default. Existing and pasted text is preserved, and code and Markdown syntax
keep literal quotes.

## Saving and recovery

Save writes to the current path. Save As chooses a new path. Failed writes must leave editor content intact and produce a visible error. Quillpane checks the active saved source periodically and shows a non-blocking external-change banner when the disk version changes, while leaving the in-app draft untouched. Reload uses the same protected path as a save conflict: it records the Quillpane draft and disk version in History before adopting the newer file. If the source is replaced, disappears, or cannot be verified after a legacy-session restore, a normal save pauses before writing. The user must explicitly choose to keep editing, save a copy, reload the disk version, overwrite it, or recreate a deleted file.

Conflict reload first records the current Quillpane draft in Version History, then makes the verified disk content the clean recovery copy. Overwrite and recreate are explicit destructive choices.

Saved files can be renamed from the command palette, with `F2`, or from the file context menu. Rename stays within the current directory and updates the open document, favorites, recents, and session metadata.

A saved file can be permanently deleted only after a clear frontend confirmation. If it has unsaved edits, the warning states that those edits and local recovery history will also be removed. The backend refuses directories, symlinks, unsafe paths, and files that are not already-open saved files. Deleting an unsaved draft remains a separate local-recovery action.

## Individual-file contract

Quillpane opens individual files and recovery drafts. The folder workspace feature was removed in 0.13.6 at the product owner's request, including scanning, folder search, draft filing, persisted roots, and their commands. Legacy session roots are ignored; documents and recovery drafts remain compatible.

- `Ctrl+O` opens files and `Ctrl+P` searches open documents and actions.
- `Ctrl+F` searches the active document. Favorites and recents reopen individual files.
- File badges combine a symbol, extension, and semantic color; color is never the sole identifier.
- Split scroll sync follows normalized reading progress in either direction and can be turned off.
- Help exposes About, installed/latest versions, updates, and the offline Driver.js tour. Starting or leaving the tour must not change or save documents.
- Do not restore folder scanning, indexing, watchers, or workspace commands without separate approval.

## Keyboard workflow

`Ctrl+P` opens the command palette, which searches visibly separated Files and Actions; prefixing a query with `>` limits it to actions. `Ctrl+F` searches the active file. Arrow keys select results and Enter opens or runs them. `Ctrl+Tab` and `Ctrl+Shift+Tab` move between open documents. `Ctrl+1`, `Ctrl+2`, and `Ctrl+3` select Editor, Split, and Preview/Code View when supported. Holding Ctrl or Command reveals shortcut badges on primary controls.

The session file, drafts, and history are stored below the user configuration directory. Writes use replacement through a temporary file so interrupted writes do not partially overwrite the previous state.

If the main session file cannot be decoded or contains an unsafe/invalid structure, Quillpane preserves the unreadable file, starts a recoverable clean session, and tells the user what happened.

## History

History contains a bounded list of local snapshots created around open, save, Save As, and restore operations. Restoring a version first protects the current content with a snapshot. History is not synchronization, branching, or source control.

## Favorites and recent files

Favorites are user-managed shortcuts. Recent files are derived from opened files. Canonically equivalent paths should appear only once. Missing files remain identifiable and removable rather than failing silently.

## Offline and privacy

All parsing, sanitizing, syntax highlighting, document rendering, persistence, and history are local. Quillpane has no telemetry and must not download runtime dependencies. External URLs open only after an explicit user action.
