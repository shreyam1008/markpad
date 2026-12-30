# Dependencies

A separate development-only Happy DOM process exercises the actual DOMPurify
renderer and verifies large-document tree, text and sanitization fidelity.
Happy DOM is never imported by application code or included in the embedded assets.

All 28 direct frontend packages were checked against the npm registry on
2026-12-30. CI and release builds use the exact pins and a frozen
`frontend/bun.lock` installation.

| Package | Version | Use | Declared license |
|---|---|---|---|
| `@codemirror/commands` | 6.11.2 | Browser | MIT |
| `@codemirror/lang-javascript` | 6.2.5 | Browser | MIT |
| `@codemirror/lang-json` | 6.0.2 | Browser | MIT |
| `@codemirror/lang-markdown` | 6.5.3 | Browser | MIT |
| `@codemirror/lang-yaml` | 6.1.4 | Browser | MIT |
| `@codemirror/language` | 6.13.1 | Browser | MIT |
| `@codemirror/legacy-modes` | 6.5.5 | Browser | MIT |
| `@codemirror/state` | 6.7.6 | Browser | MIT |
| `@codemirror/view` | 6.44.5 | Browser | MIT |
| `@codemovie/lezer-toml` | 1.1.1 | Browser | MIT |
| `@lezer/highlight` | 1.2.5 | Browser | MIT |
| `@lezer/markdown` | 1.8.3 | Browser (shared parser and fold configuration types) | MIT |
| `@shopify/lang-jsonc` | 1.0.1 | Browser | MIT |
| `@tanstack/react-hotkeys` | 1.1.0 | Browser | MIT |
| `@wailsio/runtime` | 3.2.0 | Desktop bridge | MIT |
| `dompurify` | 3.5.2 | Browser | (MPL-2.0 OR Apache-2.0) |
| `driver.js` | 1.14.0 | Browser | MIT |
| `highlight.js` | 11.13.0 | Browser | BSD-3-Clause |
| `lucide` | 1.97.0 | Browser | ISC |
| `marked` | 18.4.5 | Browser | MIT |
| `mermaid` | 13.0.0 | Browser | MIT |
| `react` | 19.3.1 | Browser | MIT |
| `react-dom` | 19.3.1 | Browser | MIT |
| `@types/react` | 19.3.4 | Build only | MIT |
| `@types/react-dom` | 19.3.0 | Build only | MIT |
| `bun-plugin-tailwind` | 0.1.2 | Build only | MIT |
| `happy-dom` | 21.0.4 | Tests only | MIT |
| `tailwindcss` | 4.3.5 | Build only | MIT |

React provides the UI; Marked and DOMPurify parse and sanitize Markdown. Mermaid
13 renders offline diagrams with SVG labels in strict mode. Quillpane keeps the
original source visible if a diagram fails. CodeMirror is the incremental code editor, while
Highlight.js is the bounded static renderer. Lucide imports remain static.
TanStack Hotkeys handles shortcut lifecycles, and Driver.js supplies the offline tour.
The bundled CodeMirror languages supply local syntax ranges. Strict JSON uses
its existing grammar in the editor and validated Go ranges in large previews.
Shopify's JSONC grammar recognizes comments and trailing commas. CodeMirror's
YAML and Markdown grammars distinguish indentation, scalar text, headings and
fences from literal text. CodeMovie's TOML grammar distinguishes tables, arrays
and multiline strings. All four plug into CodeMirror's existing syntax and
viewport machinery.
See the [comparison](performance-source-editor-2026-12.md) and the
[bundle budget](../BUNDLE_BUDGET.md).

[Bun 1.5.0](https://github.com/oven-sh/bun/releases/tag/bun-v1.5.0) bundles
browser code and Tailwind CSS. Its built-in `check`, `lint` and `fmt`
replace the standalone `typescript`, `oxlint` and `oxfmt` packages. The
package scripts pass `--no-script` to reach the built-ins even when a
script has the same name. Keep `tsconfig.json` strict, the Oxlint flavor
with React, JSX accessibility and import checks, and `.oxfmtrc.json`.
Lint warnings fail the check. Run `bun run check` in `frontend/` for the
entire frontend suite.

The [paired measurements](../BUNDLE_BUDGET.md#quillpane-0157-2026-12-30)
separate these development savings from desktop performance. Bun's AOT
option requires a compiled Bun executable. Wails runs a browser bundle in
the OS WebView. Build executables, `node_modules`, tests and source maps
stay out of the app.

[Go 1.27.5](https://go.dev/dl/) is pinned in the module, CI and Snap build.
[Wails 3.2.0](https://github.com/wailsapp/wails/releases/tag/v3.2.0) is the
only direct Go dependency. The matching runtime is bundled locally with the
generated service bindings. Use the pinned CLI to regenerate them; the CLI
does not ship with the app. WebKit builds explicitly use the previous origin,
and the executable and user-data identifiers stay compatible. See
[desktop architecture](architecture.md#wails-3-development) for the upgrade
and build details. The OS WebView engine is updated independently of the app.

Direct browser/build packages and compatible Go runtime dependencies are
refreshed together. The Wails runtime's `coder/websocket` and PureGo
dependencies are pinned to 1.8.17 and 0.11.3 respectively. Preserve upstream
version constraints for transitive build and CLI dependencies. Flatpak keeps
its pinned source and matching offline dependencies until its packaging is refreshed.

## Updating and measuring

Review upstream changes and declared licenses, update exact direct pins,
regenerate the lockfile, then run `make check`, Go vet and native smoke tests.
Use [Go profiles](https://go.dev/doc/diagnostics) and paired workloads to
identify bottlenecks before changing the native boundary.

Report production binary and asset sizes. Keep all production assets embedded
and offline. Keep one ES-module entry on WebKitGTK, and verify ordinary notes
and first-use diagram rendering in the native window.
