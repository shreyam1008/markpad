# Quillpane Agent Guide

> This is the source of truth for agents working on Quillpane. Read it completely before changing the repository.

## Product identity

Quillpane (formerly Markpad) is a small, native, local-first Markdown notepad built with Go, Wails 3, and the operating-system webview. It should feel immediate like a traditional notepad while providing live Markdown preview, recovery drafts, saved-version history, fast file navigation, and synchronized split reading.

Plain files remain the source of truth. Quillpane has no account, cloud service, telemetry, sync engine, or runtime network dependency.

## Hard constraints

| Rule | Reason |
|---|---|
| No Electron, CEF, Tauri, or bundled browser engine | Use the OS webview and keep release artifacts small. |
| Report production binary and asset sizes | The owner removed hard size ceilings; prioritize measured runtime efficiency and preserve offline operation. |
| No cloud client, telemetry, or account; only explicit Help release checks and verified update downloads may contact GitHub | User content stays local and private. |
| No runtime CDN, remote script, stylesheet, font, or renderer | The installed app must work offline. |
| No component suite or general state-management package | Prefer the existing React components, reducer, and narrow helpers. |
| Avoid new Go dependencies | Prefer the standard library; Wails is the only direct Go dependency. |
| Pin direct frontend dependencies and commit `bun.lock` | Clean builds must be reproducible. |
| Never silently discard or overwrite unsaved content | Dirty-state warnings and explicit confirmation are safety boundaries. |
| Never weaken or delete tests to make a change pass | Add or improve coverage instead. |
| Do not create files without a clear owner or purpose | Use the existing structure and documentation. |

Read `BUNDLE_BUDGET.md` before adding a dependency or allocation-heavy feature.

## Technology

| Layer | Technology |
|---|---|
| Desktop | Go 1.27.5+, Wails 3.2.0, native menus/dialogs, OS webview |
| Frontend | React 19, strict TypeScript, HTML entry point |
| Build and tests | Bun 1.5.0 built-in TypeScript checker, linter, formatter, bundler and test runner |
| Styling | Tailwind CSS 4 plus focused CSS in `frontend/src/styles.css` |
| Markdown | Marked, DOMPurify, highlight.js |
| Icons | Statically imported Lucide icon nodes |
| Persistence | Go JSON session, drafts, and bounded history in the app config directory |

Bun bundles browser dependencies into `frontend/dist`. Go embeds only that generated directory. Bun, TypeScript, tests, source maps, and `node_modules` are not part of the release runtime.

## Repository map

```text
main.go                         Wails startup, menus, window, single-instance behavior
app.go                          Main desktop API and document lifecycle
backend_safety.go               Filesystem/URL safety helpers
frontend_assets.go              Embeds frontend/dist
internal/session/               Session, draft, history, and atomic file persistence
frontend/
  index.html                    Bun HTML entry point
  build.ts                      Typed, minified production bundle
  bindings/                     Wails-generated TypeScript service and event contracts
  src/App.tsx                   Application orchestration and desktop commands
  src/commands.ts               Reusable fuzzy matcher/command registry
  src/components/               Sidebar, palette, editor workspace, history, icons
  src/preview/                  Sanitized Markdown and bounded code rendering
  src/workspace/                Typed desktop client, document rules, reducer, API types
  tests/                        Bun unit tests
docs/                           Product, architecture, behavior, packaging, and website
packaging/ and snap/            Platform packaging metadata and icons
```

## Frontend conventions

Read `DESIGN.md` before any visual or interaction change. It is the source of truth for semantic tokens, fixed shell geometry, no-layout-shift rules, window chrome, syntax colors, assets, motion, and visual QA.

- Keep TypeScript strict; do not add `any` to bypass API modeling.
- `App.tsx` coordinates desktop commands and application-level state. Put cohesive UI in `components/` and pure document logic in `workspace/` or `preview/`.
- `workspace/state.ts` is the reducer-owned browser state. Go session state remains authoritative for persisted document metadata.
- Use hooks at component scope with complete, stable dependency lists. Clean up timers and runtime subscriptions.
- Keep keyboard actions and native-menu events routed through the same callbacks as visible UI controls.
- Use semantic controls, labels, focus restoration, and keyboard navigation. Do not add clickable non-interactive elements.
- Do not use unsanitized HTML. Markdown output goes through Marked and DOMPurify; syntax highlighting is bounded.
- Preserve selection and editor/viewer scroll before switching documents. Workspace search results must select and reveal the exact match.
- Add styling to `frontend/src/styles.css`; avoid ad hoc inline styles except dynamic values that CSS cannot know.
- Statically import only required Lucide icon nodes so unused icons are removed from the bundle.
- Browser code must not fetch production dependencies or user content over the network.

## Desktop and Go conventions

- Keep platform dialogs, Wails events, external launching, and session conversion at the desktop boundary.
- Keep session and document algorithms independent from Wails so they can be tested directly.
- Normalize and validate filesystem paths before reads, writes, renames, creation, or deletion.
- Use atomic replacement for persisted session, draft, history, and user-file writes.
- Return descriptive errors; never panic for user input or ordinary filesystem failure.
- Read-only families (PDF, image, ebook, office, archive) never expose edit/save actions. PDFs use the OS viewer rather than a bundled renderer.
- Never follow a symlink when permanently deleting a saved file.
- Saved-file deletion is permanent and requires frontend confirmation. That warning must state when unsaved edits will also be lost. The backend refuses directories, unsafe paths, symlinks, and files that are not already-open saved files.

## Individual-file contract

Quillpane opens individual files and recovery drafts. The folder workspace feature was removed in 0.13.6 at the product owner's request, including scanning, folder search, draft filing, persisted roots, and their commands. Legacy session roots are ignored; documents and recovery drafts remain compatible.

- `Ctrl+O` opens files and `Ctrl+P` searches open documents and actions.
- `Ctrl+F` searches the active document. Favorites and recents reopen individual files.
- File badges use one compact extension label with semantic color; do not add a second icon beside MD/JSON/etc. Task boards use a single boxed board glyph in place of the MD label, with an accessible task label. Color is never the sole identifier.
- Split scroll sync follows normalized reading progress in either direction and can be turned off.
- Help exposes About, installed/latest versions, updates, and the offline Driver.js tour. Starting or leaving the tour must not change or save documents.
- Do not restore folder scanning, indexing, watchers, or workspace commands without separate approval.

## File behavior

Task files opt in with `<!-- quillpane:tasks -->` on their first line. New → Task board creates a normal Markdown draft with workflow stages Backlog/To do/Today/Done. Categories are workflow columns; tags are independent small pills (up to eight per task). Completion stays independent. Missing categories use No category. Older files retain legacy behavior until an explicit undoable upgrade converts their old categories to tags. Collapsed columns unmount cards and retain device-local per-document preferences; inline card creation replaces the permanent composer in workflow boards. Column grips support dragging and Alt+Left/Right ordering. Task layouts are centered below document modes. Board cards omit category selectors; right-click/Shift+F10 offers task actions. Categories/tags are managed in a native dialog with separately persisted, bounded OKLCH colors. Search filters cards in place with highlighted matches and compact All/Open/Done pills; Calendar places the agenda to the right. Custom category/tag/date controls share TaskControls; Escape restores anchor focus. Optional due metadata is a local date or date/time; Calendar shows the active file and unscheduled tasks without alarms. Descriptions remain indented Markdown and are rewritten only when edited explicitly. Task Trash is source within the file, not filesystem deletion. Keep source-line transforms in `workspace/tasks.ts`, route changes through `DocumentWorkspace`, and preserve notes/prose/line endings. Interactive limits are 500 tasks including Trash, 24 categories and 200,000 characters; larger files remain accessible in Editor. See `docs/tasks.md`.

| Family | Behavior |
|---|---|
| Markdown (`md`, `markdown`, `mdx`) | Editor, Split and rendered Preview; Format menu; More → View raw Markdown (read-only, persisted as `source`) |
| Code/config | Editor and read-only Viewer; bounded offline highlighting |
| Text/log/CSV | Numbered Editor and read-only Viewer |
| Image | Local inline preview; read-only |
| PDF | Read-only handoff to the operating-system viewer |
| Ebook/office/archive | Read-only information card and external handoff |

Saved files default to Viewer; new drafts default to Editor. View, cursor, editor scroll, and viewer scroll survive document switches where supported.

## Persistence and safety

- Session: `{config_dir}/markpad/session.json`
- Drafts: `{config_dir}/markpad/drafts/{id}.md`
- History: `{config_dir}/markpad/history/{doc-id}/{timestamp}.json`
- Saved-version history: at most 50 snapshots per document
- Browser edit history: at most 80 states and 1,000,000 characters
- Images: at most 50 MiB through the desktop boundary
- Highlighted source: at most 200,000 characters or 2,000 lines

Normal exit preserves dirty drafts. An explicit discard or confirmed permanent file deletion may remove recovery content only after user choice. A corrupt session must be preserved for recovery rather than overwritten silently.

Saved documents persist a content fingerprint for the source last opened or saved. A normal save must stop on an external modification, replacement, deletion, or unverifiable legacy baseline. Reload protects the Quillpane draft in saved-version history before adopting disk content; overwrite/recreate remains an explicit user choice.

## Commands and verification

From a clean checkout:

```sh
make setup          # bun install --frozen-lockfile
make check          # frontend build/tests/lint/format, Go tests, assets, release size
make build          # stripped production Linux binary
```

The canonical Go suite is:

```sh
go test -tags production,gtk3 . ./internal/... ./tests
```

This intentionally excludes ignored local experiments such as `ports/` while covering the root backend, session packages, and integration tests.

Regenerate the checked-in bindings with `make bindings` after changing the
bound Go methods, their models, or event registration. See
[`docs/architecture.md`](docs/architecture.md#wails-3-development) for the CLI
pin and WebView upgrade contracts.

Before committing:

1. Run focused tests while developing.
2. Run `make check` and read the complete output.
3. Run `git diff --check` and inspect `git diff` for unrelated changes.
4. Smoke-test affected native behavior when feasible; tests do not prove file-dialog or packaging UX.

## Performance and dependency rules

- Report production binary sizes without a hard ceiling; keep ordinary startup work bounded.
- Markdown render debounce: 120 ms; draft persistence debounce: 350 ms.
- Keep scans/search cancellable or bounded so rapid input cannot display stale results or block typing.
- Prefer standard-library directory walking and streaming/bounded reads over a database or search daemon.
- Before adding a package, document its need, installed/runtime size, offline behavior, and simpler alternatives in `BUNDLE_BUDGET.md` and `docs/dependencies.md`.

## Release process

1. Synchronize `X.Y.Z` in `main.go`, `frontend/package.json`, `snap/snapcraft.yaml`, `packaging/macos/Info.plist`, AppStream metadata, the website schema, About/Changelog UI, README, and TODO/roadmap.
2. Ensure every CI/release job installs the pinned Bun version, runs `bun install --frozen-lockfile`, and builds `frontend/dist` before any Go command that compiles `frontend_assets.go`.
3. Run `make setup`, `make check`, `git diff --check`, and relevant native smoke tests from clean state.
4. Confirm Windows `.ico` resources/installer icon and macOS `.icns` bundle icon are present.
5. Complete local checks and `python packaging/check-release-version.py`, then commit the exact release source.
6. For the user's single-push release flow, create an annotated tag and push `main` and only that tag atomically: `git push --atomic origin main vX.Y.Z`. The release workflow gates publication on matching versions and all platform checks. Never use `git push --tags`.
7. Verify the GitHub release contains the Linux binary, `.deb`, AppImage, Windows installer, matching MSIX, macOS DMG/ZIP, and Snap. The release calls signed APT/site publication afterward. Store-ready artifacts do not prove Store publication; credentials and external review remain separate.
8. Generate Scoop/WinGet hashes and Flatpak commit references only after release artifacts exist. Do not commit placeholder store manifests as if they were publishable.

### Required store follow-through (maintainer instruction)

For every application release, GitHub/APT publication alone is not completion.
Update every existing distribution/store listing to the same tested version.
Use the configured publishing workflow when available; otherwise use the signed-in
browser/Computer Use flow or coordinate a manual submission. Microsoft Store API
access is not a prerequisite: use Partner Center manually when that API is not set up.
Do not overwrite another in-progress store submission without inspecting it first.
Snap Store credentials are being configured separately; do not interfere with that
setup or invent publication success while the credentials are unavailable.

Before uploading, compare the artifact's actual version and checksum against the
release tag. After submission, verify and record each channel's exact state:
published version, submitted version awaiting review, or blocked with the concrete
next action. Update `packaging/PUBLICATION-TODO.md` with evidence. Never report all
stores as updated merely because matching MSIX/Snap files were built. Keep the
original Markpad icon on website, favicon, installed apps, and store artwork.
Store review can delay public availability; disclose the delay instead of claiming
simultaneous publication or silently leaving an old store release behind.

## Version history

| Version | Highlights |
|---|---|
| 0.15.8 | File menus at every interface scale, sidebar preferences, searchable Settings and offline Help |
| 0.15.7 | Three primary Markdown views, selected-text Find, Match case, line and column jumps, reopen closed files, Wails 3.2 and Bun 1.5 |
| 0.15.6 | Read-only selection, compact document and status bars, floating Format and Find, Markdown list markers |
| 0.15.5 | Visible selections, copy feedback, editing at the Viewer position, Markdown block edits, recent tab Undo and lower typing latency |
| 0.15.4 | Numbered Editor and Viewer for TXT and JSON, with undoable JSON formatting and display-only indentation |
| 0.15.3 | Wider source scrollbars, page navigation, anchored text zoom, offline folds in seven formats, and a validated preview cache |
| 0.15.2 | Continuous large-file scrolling and search, JSON folding in preview and editor |
| 0.15.1 | Searchable large-file previews, display-only JSON indentation, and optional editing up to 8 MiB |
| 0.15.0 | Wails 3, the same user data locations, and measured preview, draft and history improvements |
| 0.13.3 | Public Quillpane name and canonical custom domain with Markpad compatibility anchors preserved |
| 0.13.2 | Platform-aware Linux chrome without the duplicate GTK menu, with a subtle frame and sharper controls |
| 0.13.1 | WebKitGTK-safe production bundle and native rendered-window release smoke test |
| 0.13.0 | Incremental CodeMirror editing, lazy language modes, bounded local Markdown images, wrapped-note navigation |
| 0.12.0 | Responsive code/text viewers, keyboard settings, interface scale, dark-theme contrast, fresh screenshots |
| 0.11.0 | Strict design system, custom window chrome, stable overlays, modern Markdown/Mermaid, Git-style history diffs, unified assets |
| 0.10.0 | Typed React workspace, command palette, Workspace Lite folder navigation/search, confirmed saved-file deletion |
| 0.9.0 | Packaging and distribution groundwork |
| 0.8.0 | Sidebar outline and memory tuning |
| 0.7.0 | Scroll restoration, highlighting, history, performance |
| 0.6.0 | Single instance, image preview, file information |
| 0.1.0–0.5.0 | Core editor, split preview, recovery drafts, session, file verticals |
