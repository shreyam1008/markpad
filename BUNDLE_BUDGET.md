# Bundle and runtime measurement policy

Rendering regression tests use `happy-dom` as a development-only DOM,
never an application import. This permits offline tests of the real sanitizer
and complete text/tree preservation; string mocks do not cover those behaviors.
Its contribution to embedded JavaScript is zero. Native layout/memory checks
remain separate.

Quillpane uses Go, Wails and the OS WebView. Go embeds only the generated production frontend. The owner removed the old Linux 16 MiB and Windows 16.1 MiB hard ceilings on 2026-09-12; sizes must still be measured and reported. No browser engine, Node, Bun, development dependency tree or source maps belong in release artifacts.

See [task planning and calendar](docs/tasks-release-design-2026-09.md) for earlier sizes, and the [badge/shared-renderer follow-up](docs/performance-followup-2026-09.md) for large-code measurements.

## Quillpane 0.15.8, 2026-12-30

File menus, Settings and Help use the existing Wails 3.2.0 WebView and
frontend dependencies. `make check` passed the offline asset scan.

| Local Linux amd64 build, bytes | 0.15.7 | 0.15.8 |
|---|---:|---:|
| Stripped executable | 16,439,584 | 16,460,064 |
| Initial JavaScript | 1,545,137 | 1,553,399 |
| CSS | 168,057 | 173,872 |
| Deferred Mermaid script | 2,653,976 | 2,653,976 |

The executable grew by 20 KiB (0.12%). The five embedded files total
4,383,238 bytes, including the HTML entry and SVG mark.

### Memory with a small note

Median process-tree proportional set size (PSS), in MiB, over four offline
pairs with alternating launch order. The comparison used the published
0.15.7 Linux binary and a stripped local 0.15.8 build. Each run used a fresh
profile, WebKitGTK under Xvfb, the same 1,073-character Markdown note and
no inspector. The test summed `Pss` from `/proc/*/smaps_rollup` for the
application and descendants 650 ms after rendering and after each action.

| State, in order | 0.15.7 | 0.15.8 |
|---|---:|---:|
| Note open | 172.56 | 172.67 |
| Help open | 178.19 | 176.42 |
| Settings open after closing Help | 180.84 | 179.29 |
| Both closed | 181.29 | 179.50 |

The differences are small compared with run-to-run variation. This sample
does not establish a general memory reduction or measure large-file editing.

### Published downloads

All ten [release files](https://github.com/shreyam1008/markpad/releases/tag/v0.15.8)
matched their workflow artifacts. The Linux executable contains the five
frontend files measured above, byte for byte. The macOS executable is inside
both the DMG and the ZIP. The Snap also has a 94-byte SHA-256 file.

| File, bytes | 0.15.7 | 0.15.8 | Increase |
|---|---:|---:|---:|
| Linux x64 executable | 16,439,496 | 16,459,976 | 20,480 |
| Windows x64 executable | 16,869,376 | 16,888,320 | 18,944 |
| macOS arm64 executable | 15,277,762 | 15,294,274 | 16,512 |
| Debian package | 5,399,428 | 5,403,106 | 3,678 |
| AppImage | 6,644,928 | 6,649,024 | 4,096 |
| Snap | 81,596,416 | 81,600,512 | 4,096 |
| Windows Setup | 6,613,935 | 6,619,600 | 5,665 |
| Windows MSIX | 6,680,645 | 6,690,242 | 9,597 |
| macOS DMG | 6,825,508 | 6,833,604 | 8,096 |
| macOS ZIP | 5,993,297 | 5,997,266 | 3,969 |

## Quillpane 0.15.7, 2026-12-30

### Bun 1.5 development tools

Both isolated installs used Bun 1.5.0 on Linux amd64 and the same source
before the Markdown toolbar change. The baseline used TypeScript 7.1.2,
Oxlint 1.100.0 and Oxfmt 0.85.0. Switching to Bun's built-ins reduced the
direct frontend package count from 31 to 28. The `node_modules` trees
measured **185.7 → 114.4 MiB** in file sizes (−38.4%) and **230.1 →
157.2 MiB** in allocated blocks (−31.7%). The latter depends on the filesystem,
shared links and package cache.

Median wall time for `bun run` in `frontend/`, with one warmup and ten
alternating pairs per command, network disabled:

| Command | Standalone tools | Bun built-ins | Change |
|---|---:|---:|---:|
| `typecheck` | 180.2 ms | 56.8 ms | −68.5% |
| `lint` | 108.9 ms | 47.9 ms | −56.0% |
| `fmt:check` | 44.7 ms | 6.9 ms | −84.6% |
| `build` including type check | 409.9 ms | 286.8 ms | −30.0% |
| `check` including tests | 3,060.2 ms | 2,820.0 ms | −7.8% |

Each command finished faster in all ten pairs. Both installs used the
same strict project, 179 configured lint rules and 98 formatting inputs.
Both checkers rejected nullability, implicit `any`, invalid JSX
and primitive type errors in a separate fixture. The new lint script also
fails on warnings, verified with an image missing its `alt` attribute.
Both format checks rejected the unformatted fixture. All five production
assets had identical SHA-256 digests across toolchains. Removing development
packages alone makes no difference to the installed app.

### Desktop build

Local production builds use Go 1.27.5, Wails 3.2.0 and Bun 1.5.0.
The [dependency refresh](docs/dependencies.md) adds no direct dependencies.

| Artifact | Bytes |
|---|---:|
| Stripped Linux amd64 executable | 16,439,584 |
| Local Debian amd64 package | 5,389,776 |
| Local x86-64 AppImage | 6,644,928 |
| Cross-built Windows amd64 executable | 16,869,376 |
| Cross-built Windows arm64 executable | 15,870,464 |
| Linux and Windows initial JavaScript | 1,545,137 |
| Linux and Windows CSS | 168,057 |
| Linux and Windows deferred Mermaid script | 2,653,976 |
| macOS combined JavaScript | 4,211,954 |
| macOS CSS | 168,938 |

Compared with the local 0.15.6 build, the Linux executable shrank by
2,780,032 B (14.5%). The initial JavaScript grew by 45,780 B and CSS
shrank by 15,438 B, a net increase of 1.8% in startup assets. The deferred
Mermaid 13 script shrank by 52.7%. Linux and Windows load it only on
the first diagram. macOS keeps the combined entry; only its frontend
was built on Linux.

### Release builds

The [tag workflow](https://github.com/shreyam1008/markpad/actions/runs/52706658555)
built the following files on their respective platforms. Sizes are in
bytes. The change column compares 0.15.7 with 0.15.6.

| File | 0.15.4 | 0.15.5 | 0.15.6 | 0.15.7 | Change |
|---|---:|---:|---:|---:|---:|
| Linux x64 executable | 19,178,600 | 19,207,272 | 19,219,560 | 16,439,496 | −14.5% |
| Windows x64 executable | 19,603,456 | 19,630,080 | 19,644,416 | 16,869,376 | −14.1% |
| macOS arm64 executable | 17,932,226 | 17,948,738 | 17,965,250 | 15,277,762 | −15.0% |
| Debian package | 5,817,756 | 5,826,346 | 5,828,000 | 5,399,428 | −7.4% |
| AppImage | 7,230,656 | 7,238,848 | 7,238,848 | 6,644,928 | −8.2% |
| Snap | 82,079,744 | 82,083,840 | 82,087,936 | 81,596,416 | −0.6% |
| Windows Setup | 7,200,597 | 7,209,007 | 7,210,816 | 6,613,935 | −8.3% |
| Windows MSIX | 7,305,170 | 7,310,134 | 7,311,606 | 6,680,645 | −8.6% |
| macOS DMG | 7,504,666 | 7,515,588 | 7,518,410 | 6,825,508 | −9.2% |
| macOS ZIP | 6,553,085 | 6,562,904 | 6,566,934 | 5,993,297 | −8.7% |

With networking disabled and neither Bun nor Node.js on `PATH`, the
Linux release build opened a file, jumped to a line and column, copied
the selection, closed and reopened the file and found a phrase. WebKitGTK
and JavaScriptCore run the bundled frontend on Linux. Bun's ahead-of-time
compilation for Bun executables does not apply to the WebView.

### Large-file reads and history

Compared with the same Go 1.27.5 build before these two changes, reserving
the size reported by the open file cut allocation per 8 MiB read by 50.8%.
An independent limit still rejects a file that grows beyond the cap during
the read. Saving a compact JSON snapshot removes the indentation pass.
Both 0.15.6 and 0.15.7 opened a mixed history with the original Unicode,
CRLFs and edits intact in a Linux upgrade and downgrade test.

| Operation | Median time | Go bytes allocated per operation |
|---|---:|---:|
| Read an 8 MiB regular file | 5.23 → 2.84 ms (−45.6%) | 16.28 → 8.01 MiB |
| Save an approximately 8 MiB history snapshot | 14.94 → 11.07 ms (−25.9%) | 19.77 → 17.10 MiB |

Six alternating pairs of five operations per build used a warm filesystem
cache. Allocation totals measure temporary Go heap traffic. The process
memory measurements below also include the desktop bridge and WebView.
To repeat the two benchmarks after building the frontend:

```sh
go test -tags production,gtk3 -run '^$' -bench '^Benchmark(ReadBounded|Snapshot)$' -benchtime=5x -benchmem .
```

### Desktop runtime

Eight paired trials for each of six workloads compared instrumented
builds of 0.15.6 and 0.15.7 on Linux amd64 with GTK 3.24.52 and
WebKitGTK 2.52.6 under Xvfb. All 96 launches used fresh profiles with
networking disabled. Run order alternated. Values are medians; percentages
use the unrounded times.

First content measures from process start through two animation frames
after text appears in the viewer. Memory is the proportional set size
(PSS) of the whole process tree, sampled about 550 ms later.

| File | First content, ms | Change | PSS, MiB |
|---|---:|---:|---:|
| 13 KB Markdown | 946.9 → 855.4 | −9.7% | 221.0 → 220.8 |
| 5 MiB synthetic JSON | 868.5 → 862.8 | −0.7% | 234.0 → 234.9 |
| 128 MiB disk-backed log | 820.6 → 831.6 | +1.3% | 217.8 → 219.0 |

Markdown appeared sooner in all eight pairs. The disk-backed log took
longer in seven. Warm switches between two 3 MiB JSON buffers improved
in all eight pairs (**40.5 → 36.0 ms**, −11.1%). Cycling through three
improved in seven (**52.25 → 47.0 ms**, −10.0%).

The editing test appended 24 spaces at the end of each file. It timed
the first input through the second frame after the final input, then
checked the recovery file byte for byte. All 32 drafts matched. Settled
PSS was sampled 750 ms after recovery and, for JSON, the return of visible
syntax highlighting.

| File | 24-key burst, ms | Change | Settled PSS, MiB |
|---|---:|---:|---:|
| 37,000-line plain text | 302.5 → 303.0 | +0.2% | 246.2 → 252.1 |
| Near the 8 MiB JSON editing limit | 227.5 → 221.0 | −2.9% | 275.0 → 283.8 |

Typing times varied in both directions. JSON highlighting returned in
4.69 → 4.58 seconds after the burst. Settled memory increased in all
eight pairs for both formats, by about **6 MiB for text** and **9 MiB
for JSON** when comparing the medians.

Four additional pairs per format sampled the native host and WebKit
processes separately. Before the recovery write, the host's median PSS
was lower in 0.15.7. After recovery, the median paired change in host PSS
was +4.6 MiB for text and +11.4 MiB for JSON. The corresponding WebKit
content process changes were +0.4 and −0.1 MiB.

To check whether that gap kept growing, two more pairs per format made
12 separate edits per launch with Go garbage collection tracing enabled.
Each edit waited for a matching recovery draft before the next keystroke.
All 96 writes matched and the source files stayed unchanged. In 0.15.7
the Go heap reported live at the last collection held at 6 MB for text
and 25 MB for JSON across the 12 writes (0.15.6: 2 MB and 9 MB).
The higher memory use appeared on the first write. It did not grow by
another document's worth on each edit. This short test does not establish
long-term memory use.

### Wails and Electrobun with Go on Linux

**December 30, 2026.** Two small Go hosts ran the same split view: a
textarea and Quillpane 0.15.7's [Markdown renderer](frontend/src/preview/render.ts).
The [desktop decision](docs/architecture.md#why-keep-wails-for-the-go-desktop-app)
is to keep Wails. Startup ranges overlapped and median memory use differed
by less than 1 MiB. These measurements cover one preview, with the rest
of the editor excluded.

| Linux x64, system WebView | Wails 3.2.0 | [Electrobun 2.0.8](https://github.com/blackboardsh/electrobun/releases/tag/v2.0.8) |
|---|---:|---:|
| Launch to preview, median (range) | 249.8 ms (243.3–253.3) | 255.2 ms (251.6–258.1) |
| Process-tree PSS, median | 146.4 MiB | 147.3 MiB |
| 16 sequential reads through Go, median (range) | 7 ms (6–7) | 3 ms (3–4) |
| Uncompressed files needed to run | 10,610,048 B | 12,806,834 B |
| Same files in a tar archive, Zstandard level 3 | 4.14 MiB | 3.62 MiB |

Both ran on the same four logical CPUs of an Intel Core Ultra 7 270K Plus
under Ubuntu 26.04.1, with Go 1.27.5 (`-trimpath -ldflags="-s -w"`),
GTK 3.24.52, WebKitGTK 2.52.6, software rendering and JavaScriptCore
JIT disabled. Bun 1.5.0 built the same 330,546 bytes of HTML and JavaScript.
Wails embedded the files. Electrobun used its Go SDK, core, native wrapper,
`libasar`, preload scripts and loose assets. Sizes exclude system libraries,
installers and update tools. Neither host bundled Chromium or used a Bun
or Cottontail runtime.

One warm-up per host preceded four alternating pairs on the same Xvfb
display and session bus. Each launch used a fresh profile with IPv4 and
IPv6 sockets blocked. Timing ran from process launch to a Go acknowledgement
after two animation frames with the preview populated. We omitted the
150 ms sleep in [Electrobun's Go example](https://github.com/blackboardsh/electrobun/blob/v2.0.8/docs/src/content/docs/electrobun/guides/hello-world-go.mdx#L127)
so neither host waited artificially. Wails ran first and started desktop
portal services. The warm-ups took 475 ms for Wails and 256 ms for
Electrobun. Process-tree PSS includes the Go host and WebKit's network
and content processes, sampled 550 ms after the acknowledgement.

Go read a 15,818-byte UTF-8 note with 80 sections, Devanagari text and a Go
code block. The separate batch timed 16 more reads of the same cached file
from JavaScript, checking each reply. Wails used `Call.ByName`; Electrobun
used native JSON messages and a small cgo adapter for the core's queue
wakeup descriptor. The batch excludes rendering. Its 4 ms difference
does not predict large-file or typing performance.

All eight 590 × 760 preview images matched pixel for pixel. After clicking
the editor, appending `!` and copying all text returned the expected 15,819
bytes in every run. In two additional keyboard-only trials per host, Wails
accepted the edit both times. Electrobun did not acknowledge it within two
seconds either time; clicking and retrying worked in the second trial.
This needs a check with a desktop window manager before drawing conclusions
about focus on other systems.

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
