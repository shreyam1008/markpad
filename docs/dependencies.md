# Dependencies

A separate development-only Happy DOM process exercises the actual DOMPurify
renderer and verifies large-document tree, text and sanitization fidelity.
Happy DOM is never imported by application code or included in the embedded assets.

Audited on 2026-12-06; the four new source grammars were checked against npm on
2026-12-09. The exact pins and `frontend/bun.lock` are verified by the frozen
installation in CI and release builds.

| Package | Version | Use | Declared license |
|---|---|---|---|
| `@codemirror/commands` | 6.11.2 | Browser | MIT |
| `@codemirror/lang-javascript` | 6.2.5 | Browser | MIT |
| `@codemirror/lang-json` | 6.0.2 | Browser | MIT |
| `@codemirror/lang-markdown` | 6.5.3 | Browser | MIT |
| `@codemirror/lang-yaml` | 6.1.3 | Browser | MIT |
| `@codemirror/language` | 6.13.1 | Browser | MIT |
| `@codemirror/legacy-modes` | 6.5.5 | Browser | MIT |
| `@codemirror/state` | 6.7.6 | Browser | MIT |
| `@codemirror/view` | 6.44.2 | Browser | MIT |
| `@codemovie/lezer-toml` | 1.1.1 | Browser | MIT |
| `@lezer/highlight` | 1.2.5 | Browser | MIT |
| `@lezer/markdown` | 1.8.3 | Browser (shared parser and fold configuration types) | MIT |
| `@shopify/lang-jsonc` | 1.0.1 | Browser | MIT |
| `@tanstack/react-hotkeys` | 0.33.0 | Browser | MIT |
| `@wailsio/runtime` | 3.1.0 | Desktop bridge | MIT |
| `dompurify` | 3.5.1 | Browser | (MPL-2.0 OR Apache-2.0) |
| `driver.js` | 1.14.0 | Browser | MIT |
| `highlight.js` | 11.12.0 | Browser | BSD-3-Clause |
| `lucide` | 1.88.0 | Browser | ISC |
| `marked` | 18.4.0 | Browser | MIT |
| `mermaid` | 12.4.1 | Browser | MIT |
| `react` | 19.3.1 | Browser | MIT |
| `react-dom` | 19.3.1 | Browser | MIT |
| `@types/react` | 19.3.3 | Build only | MIT |
| `@types/react-dom` | 19.3.0 | Build only | MIT |
| `bun-plugin-tailwind` | 0.1.2 | Build only | MIT |
| `happy-dom` | 21.0.4 | Tests only | MIT |
| `oxfmt` | 0.81.0 | Build only | MIT |
| `oxlint` | 1.96.0 | Build only | MIT |
| `tailwindcss` | 4.3.5 | Build only | MIT |
| `typescript` | 7.0.2 | Build only | Apache-2.0 |

React provides the UI; Marked and DOMPurify parse and sanitize Markdown. Mermaid
supplies offline diagrams. CodeMirror is the incremental code editor, while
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

[Bun 1.4.5](https://github.com/oven-sh/bun/releases/tag/bun-v1.4.5) bundles
browser code and Tailwind CSS. TypeScript, Oxlint and Oxfmt run at build time.
Build executables, Node, `node_modules`, tests and source maps are not embedded.

[Go 1.27.4](https://go.dev/dl/) is pinned in the module, CI and Snap build.
[Wails 3.1.0](https://github.com/wailsapp/wails/releases/tag/v3.1.0) is the
only direct Go dependency. The matching runtime is bundled locally with the
generated service bindings. Use the pinned CLI to regenerate them; the CLI
does not ship with the app. WebKit builds explicitly use the previous origin,
and the executable and user-data identifiers stay compatible. See
[desktop architecture](architecture.md#wails-3-development) for the upgrade
and build details. The OS WebView engine is updated independently of the app.

Direct browser/build packages and compatible Go runtime dependencies are
refreshed together. The Wails runtime's `coder/websocket` and PureGo
dependencies are pinned to 1.8.15 and 0.11.3 respectively. Preserve upstream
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
