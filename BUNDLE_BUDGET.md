# Bundle and runtime measurement policy

Rendering regression tests use `happy-dom` as a development-only DOM,
never an application import. This permits offline tests of the real sanitizer
and complete text/tree preservation; string mocks do not cover those behaviors.
Its contribution to embedded JavaScript is zero. Native layout/memory checks
remain separate.

Quillpane uses Go, Wails and the OS WebView. Go embeds only the generated production frontend. The owner removed the old Linux 16 MiB and Windows 16.1 MiB hard ceilings on 2026-09-12; sizes must still be measured and reported. No browser engine, Node, Bun, development dependency tree or source maps belong in release artifacts.

See [task planning and calendar](docs/tasks-release-design-2026-09.md) for earlier sizes, and the [badge/shared-renderer follow-up](docs/performance-followup-2026-09.md) for large-code measurements.

## Quillpane 0.15.6, 2026-12-30

The stripped local Linux amd64 build is **19,219,616 B** (+12,288 B
against the local 0.15.5 build). The main bundle contains **1,499,357 B**
of JavaScript and **183,495 B** of CSS. The deferred diagram script is
unchanged at **5,606,737 B**. No dependencies were added.

Published executable sizes: Linux amd64 **19,219,560 B**, Windows amd64
**19,644,416 B**, and macOS arm64 **17,965,250 B**. The AppImage is
7,238,848 B, Windows Setup is 7,210,816 B, and the macOS DMG is 7,518,410 B.

Across three paired WebKitGTK trials, median time to first content in
0.15.5 and 0.15.6 was **974 → 960 ms** for a 13 KB Markdown note,
**902 → 892 ms** for a synthetic 5 MiB JSON file and **843 → 835 ms** for
a 128 MiB disk-backed log. Warm switches between two 3 MiB JSON buffers
took **39.5 ms** on both builds. These are local measurements with
instrumentation and fresh profiles.

Eight paired trials measured the time from the first input of a 24-key
burst to the second animation frame after the last input. Medians were
**301.5 → 302.5 ms** for 37,000 lines of plain text and **220 → 234 ms**
for an 8 MiB JSON file. All recovery drafts matched the typed bytes.

## Quillpane 0.15.5, 2026-12-16

The stripped local Linux amd64 build is **19,207,328 B** (+28,672 B
against the local 0.15.4 build). The entry is **1,496,089 B** of JavaScript
and **172,710 B** of CSS. The deferred diagram script remains **5,606,737 B**.
There are no new dependencies.

Published executable sizes: Linux amd64 **19,207,272 B**, Windows amd64
**19,630,080 B**, and macOS arm64 **17,948,738 B**. The AppImage is
7,238,848 B, Windows Setup is 7,209,007 B, and the macOS DMG is 7,515,588 B.

Three paired WebKitGTK trials against v0.15.4 measured **990 → 945 ms** to
first content for a 13 KB Markdown note, **934 → 917 ms** for a 5.06 MiB JSON
preview and **856 → 809 ms** for a 128 MiB disk-backed log. Warm switches
between two 3 MiB JSON buffers took **39.5 → 37.5 ms**. A 24-key burst
took **1,734 → 301 ms** in 37,000-line TXT, **926 → 221 ms** in 8 MiB JSON
and **379 → 383 ms** in 20 KB JSON. See the
[editing and memory measurements](docs/performance-source-editor-2026-12.md#selection-and-editing-in-v0155).

## Quillpane 0.15.4, 2026-12-09

The stripped local Linux amd64 build is **19,178,656 B** (+4,096 B).
The entry is **1,471,695 B** of JavaScript and **170,993 B** of CSS.
The deferred diagram script remains 5,606,737 B. The numbered text and JSON
views reuse the existing CodeMirror bundle.

Published executable sizes: Linux amd64 **19,178,600 B**, Windows amd64
**19,603,456 B**, and macOS arm64 **17,932,226 B**. The AppImage is
7,230,656 B, Windows Setup is 7,200,597 B, and the macOS DMG is 7,504,666 B.

In three paired Linux/WebKitGTK runs, the 5.06 MiB JSON preview reached first
content in **935 → 938 ms** and used **188.7 → 188.5 MiB** of settled process-tree
PSS. Warm switches between two 3 MiB buffers took **40.5 → 40.0 ms**. A 24-key
editing burst in an 8 MiB fixture took **912 → 916 ms**, and the 128 MiB log
reached first content in **857 → 849 ms**. One ordinary Markdown fixture took
**953 → 980 ms** to first content. These results compare v0.15.3 to the
v0.15.4 feature build on the same fixtures.

## Quillpane 0.15.3, 2026-12-09

The stripped local Linux amd64 build is **19,174,560 B**, up 73,760 B from
the local 0.15.2 build. The entry is **1,468,214 B** of JavaScript
(+67,839 B) and **170,889 B** of CSS (+1,374 B). The deferred diagram script
is still 5,606,737 B. The new syntax grammars are embedded in the same
offline entry. See [startup, tab switching, disk indexing, and memory measurements](docs/performance-source-editor-2026-12.md#release-verification-runs).

Published executable sizes: Linux amd64 **19,170,408 B**, Windows amd64
**19,600,384 B**, and macOS arm64 **17,915,714 B**. The AppImage is
7,230,656 B, Windows Setup is 7,199,244 B, and the macOS DMG is 7,502,284 B.

## Quillpane 0.15.2, 2026-12-09

The stripped local Linux amd64 build is **19,100,800 B**. The Linux/Windows
entry is 1,400,375 B of JavaScript and 169,515 B of CSS; the deferred diagram
script is 5,606,737 B. The previous continuous candidate's entry was
1,391,802 B of JavaScript and 166,671 B of CSS.
[Measurements](docs/performance-large-files-2026-12.md#reducing-copies-in-0152)
compare open latency and process-tree PSS against the paged release and the
first continuous candidate.

Published executable sizes: Linux amd64 **19,100,744 B**, Windows amd64
**19,525,120 B**, and macOS arm64 **17,849,650 B**. The AppImage is
7,201,984 B, Windows Setup is 7,168,446 B, and the macOS DMG is 7,469,948 B.

Editable `.json` uses CodeMirror's JSON language package (10,751 B unpacked,
plus the small `@lezer/json` grammar). The legacy tokenizer highlights JSON
but cannot supply incremental object and array ranges. Reusing the JavaScript
grammar would accept JavaScript syntax and change JSON highlighting, and
rescanning the whole document on each edit would defeat incremental editing.
The parser is bundled offline and enabled only for editable `.json`; the
read-only preview keeps its bounded Go fold scan and lightweight highlighting.

## Quillpane 0.15.1, 2026-12-08

Published executable sizes: Linux amd64 **19,022,952 B**, Windows amd64
**19,442,176 B**, and macOS arm64 **17,766,770 B**. The Linux AppImage is
7,173,312 B, Windows Setup is 7,137,845 B, and the macOS DMG is 7,444,347 B.
[Large-file measurements](docs/performance-large-files-2026-12.md) cover open,
rendering, search, editing, and process-tree memory.

## Quillpane 0.15.0 local build, 2026-12-06

| Artifact | Bytes |
|---|---:|
| Stripped Linux amd64 executable | 18,965,384 |
| Stripped Windows amd64 executable | 19,386,880 |
| Stripped Windows arm64 executable | 18,409,472 |
| Linux and Windows initial JavaScript | 1,362,249 |
| Linux and Windows deferred diagram script | 5,606,737 |
| Linux and Windows CSS | 159,266 |
| macOS combined JavaScript | 6,949,794 |
| macOS CSS | 160,413 |

The published Linux 0.14.4 binary was 17,638,632 bytes; its source-equivalent
local build had a 6,600,221-byte JavaScript entry. Go 1.27.4, Wails 3.1.0 and Bun
1.4.5 build the candidate. Linux and Windows load the embedded diagram script
when a diagram needs it. Linux WebKitGTK rendered diagrams with networking
disabled.

## Runtime priorities

Measure the whole application tree. Windows private committed bytes are useful for comparisons; summed working set double-counts shared pages. Linux measurements should use process-tree PSS rather than summed RSS. Report pre/post-GC snapshots separately and do not label snapshots as peak memory.

Median time from launch to visible content and settled process-tree PSS, for
the published Linux binaries on Ubuntu 24.04 under Xvfb. Four trials per build
and workload, with fresh profiles, rotated build order, and networking disabled:

| Workload | 0.14.4 paint | 0.15.0 paint | Settled PSS (0.14.4 → 0.15.0) |
|---|---:|---:|---:|
| Ordinary Markdown note | 470 ms | 367 ms | 293.3 → 268.2 MiB |
| First Mermaid flowchart | 438 ms | 350 ms | 322.3 → 330.3 MiB |
| 14,000 Markdown headings | No paint within 12 s in 4/4 runs | 2.46 s | Unavailable → 408.4 MiB |

The ordinary-note X11 window was detected at 98 ms on 0.14.4 and 209 ms on
0.15.0. A separate candidate comparison isolated the app optimizations: with
those changes on Wails 2, ordinary and heading-heavy notes painted in 359 ms
and 2.45 s. The Wails 3 candidate used about 5 MiB more settled memory than that
optimized Wails 2 build on the ordinary note. See [the earlier measurements](docs/performance-2026-09.md)
for the long-text and highlighting tradeoffs.

Keep per-document costs bounded: ordinary text opens as a whole up to 2 MiB.
Larger text previews keep a virtualized buffer up to 16 MiB, 64 KiB per line,
and 150,000 lines. Beyond that, scrolling reads bounded windows from disk.
The opt-in large-file editor is capped at 8 MiB and the same line limits.
The image boundary is 50 MiB, the static viewer syntax-highlight cutoff is
200,000 characters or 2,000 lines, and saved history keeps up to 50 snapshots
per document. The textarea history keeps at most 80 states/1,000,000 characters
(retaining the minimum large undo states). Pre-save verification hashes at most
10 MiB. Relative Markdown images retain their existing count/byte limits. PDF
data is handed to the OS. Atomic persistence, recoverable drafts and
external-modification protection must not be weakened to save RAM.
See the [large-file measurements](docs/performance-large-files-2026-12.md)
for the preview and editor.

## Dependency and verification rules

- Keep direct frontend versions exact and the Bun lockfile committed; document versions, purpose and declared licenses in `docs/dependencies.md`.
- Keep all assets offline. No Electron, bundled browser engine, CDN, telemetry, cloud client, component suite or general state framework.
- Keep one ES-module entry. Linux and Windows defer a local classic script for diagrams; macOS retains its combined entry.
- Run frozen installation, frontend checks, canonical Go tests, native platform smoke tests, asset checks and stripped builds. `make check-size` and Windows CI now report size instead of imposing the historical ceilings.
- Compare like-for-like workloads and document the engine, toolchain, sampling method, native coverage and regressions. Size reduction alone does not prove lower RAM or faster startup.
