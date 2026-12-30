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

Text workspaces share a bottom bar with beginning/end, page up/down, and
text-size controls. Click the size to reset it. These buttons, **Ctrl/Cmd +
scroll**, and the text-size shortcuts share the Writing preference. Numbered
source panes have wider scrollbars and keep their place when zooming where
the new size allows it. Home, End, Page Up, and Page Down scroll the focused
read-only source; editors keep their normal editing keys.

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

New unsaved notes are stored as drafts. Markdown is the default; the New menu can also create text, JSON, and YAML drafts. An untouched blank note starts clean. **Revert** returns to the text last saved or opened in the current tab. Use **Undo** in Editor to bring the edits back.

**Quit Without Saving** keeps recovery drafts without writing to the original files. If a pending recovery write fails, the window stays open and reports the error. **Cancel** returns to the document. Choosing **Don't Save** while closing an individual tab explicitly discards the dirty content.

Opening another file never writes the current draft to its source path. Pending edits are first copied to local recovery storage. Reopening a file that is already in the Open list focuses that document and preserves its recovery content instead of rereading the disk copy.

## Views

Ordinary Markdown has **Editor** for changing the raw Markdown, **Source**
for reading it with line numbers, **Preview**
for the rendered document, and **Split** for Editor and Preview side by side.
Open **Format** in Editor or Split to apply Markdown to the selection.
The link button in Split toggles synchronized scrolling. Find and Format
open over the document so the top of the page stays put.

In **Viewer** and **Source**, the editing caret and current-line highlight
are hidden. The status bar holds page navigation, **Copy selection** and
text zoom. On narrow windows, use **More document actions** for extra
commands. If you switch to reading with unsaved edits, you can still save
or revert the draft.

For TXT and JSON, **Viewer** sits next to **Editor** in the document bar.
Both show line numbers and offer **Go to line** and **Find**. Editor changes
the draft; Viewer opens the current draft read-only.
Code and config files also use Editor and Viewer; a few languages
use a bounded, static highlighted Viewer. Images, PDFs, and other binary
formats have a dedicated read-only view. Eligible large text and code files
gain both modes after **Edit file**; large Markdown uses only Editor after
promotion.

In a JSON Editor, **Format JSON** indents the draft in one undoable edit.
In Viewer, **Indent JSON** changes the display and **Copy original** copies
the unmodified draft text. Both indentation actions in an editable workspace
are bounded to 200,000 input characters and 1,000,000 output characters.

Saved files open in their reading view by default: Preview for Markdown and Viewer for text and code. The selected mode is remembered by canonical file path across switching, application restarts, and close/reopen when that mode is available. New drafts open in Editor.

### Selecting, copying, and changing views

- Click a character in Viewer, then choose **Editor** to type there. Drag in
  either direction to carry a selection instead. Numbered views share the
  reading position, including horizontal scrolling and compatible folds.
  If you scroll away from an old cursor, switching starts in the visible text.
- **Edit file** carries the position from a buffered preview. When JSON
  indentation changes, the selection follows the same occurrence in the new
  layout. Display-only indentation never changes the draft.
- Markdown **Source** and **Editor** share text positions. In **Preview** or the
  preview side of **Split**, click or select literal text to follow it back
  to Editor. In **Preview**, Find searches the rendered text. Use Enter or Shift+Enter,
  then Escape to select the match. Use **Source** to find Markdown syntax.
  When a selection spans hidden markup, switching to edit places the cursor
  at the start of the mapped text rather than selecting the hidden syntax.
- Use **Ctrl/Cmd+C** or **Copy selection** in the bottom bar. A brief message
  confirms the copy or reports a failure. Preview copies rendered text;
  numbered panes copy the selected text without line numbers. Ordinary and
  buffered text views use the file's first line ending. Use **Copy original**
  to retain mixed endings. A disk-backed selection uses the loaded rows,
  preserving each source line ending and joining long-line continuations
  without inserting extra breaks.
- The open document takes keyboard focus when ready. **Ctrl/Cmd+A** selects
  the entire text in ordinary and buffered views, including lines outside
  the viewport. In disk-backed previews it selects the same visible rows as
  **Copy viewport**, with a status message explaining the limit.
- Returning to an open document restores its view and reading position.
  Directed selections and folds are in-session state; reloading or restoring
  another version discards stale ranges.
- In a numbered view, click the line and column in the status bar or press
  **Ctrl/Cmd+G** to focus **Go to line**. Enter a line
  number and press **Enter** to jump or **Escape** to keep your place.
- In Markdown, **Tab** indents the selected lines and **Shift+Tab** removes
  one indent. Either change takes one Undo. Select link text and press
  **Ctrl/Cmd+K** to type the URL. With no text selected, type straight over
  the formatting placeholder.
- **Ctrl/Cmd+Z** undoes edits, including Revert. **Ctrl/Cmd+Shift+Z** or
  **Ctrl+Y** redoes them. Undo history stays available for recently edited
  tabs within a shared memory limit. Large files may lose their Undo history
  when switching tabs. Closing the file or restarting clears that history.
- Switching tabs with **Ctrl/Cmd+Tab** leaves selected Markdown intact. Valid
  task-card edits are included when switching tabs or saving from the keyboard.
  In confirmation dialogs, **Tab** and **Shift+Tab** cycle through the choices;
  **Escape** cancels and returns focus to the previous control.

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

`Ctrl+P` opens the command palette, which searches visibly separated Files and Actions; prefixing a query with `>` limits it to actions. `Ctrl+F` searches the active file. Arrow keys select results and Enter opens or runs them. `Ctrl+Tab` and `Ctrl+Shift+Tab` move between open documents. `Ctrl+1`, `Ctrl+2`, and `Ctrl+3` select Editor, Split, and Preview or Viewer when supported. Holding Ctrl or Command reveals shortcut badges on primary controls.

The session file, drafts, and history are stored below the user configuration directory. Writes use replacement through a temporary file so interrupted writes do not partially overwrite the previous state.

If the main session file cannot be decoded or contains an unsafe/invalid structure, Quillpane preserves the unreadable file, starts a recoverable clean session, and tells the user what happened.

## History

History contains a bounded list of local snapshots created around open, save, Save As, and restore operations. Restoring a version first protects the current content with a snapshot. History is not synchronization, branching, or source control.

## Favorites and recent files

Favorites are user-managed shortcuts. Recent files are derived from opened files. Canonically equivalent paths should appear only once. Missing files remain identifiable and removable rather than failing silently.

## Offline and privacy

All parsing, sanitizing, syntax highlighting, document rendering, persistence, and history are local. Quillpane has no telemetry and must not download runtime dependencies. External URLs open only after an explicit user action.
