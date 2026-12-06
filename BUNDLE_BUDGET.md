# Bundle and runtime measurement policy

Rendering regression tests use `happy-dom` as a development-only DOM,
never an application import. This permits offline tests of the real sanitizer
and complete text/tree preservation; string mocks do not cover those behaviors.
Its contribution to embedded JavaScript is zero. Native layout/memory checks
remain separate. No new production rendering dependency is introduced.

Quillpane uses Go, Wails and the OS WebView. Go embeds only the generated production frontend. The owner removed the old Linux 16 MiB and Windows 16.1 MiB hard ceilings on 2026-09-12; sizes must still be measured and reported. No browser engine, Node, Bun, development dependency tree or source maps belong in release artifacts.

See [task planning and calendar](docs/tasks-release-design-2026-09.md) for earlier sizes, and the [badge/shared-renderer follow-up](docs/performance-followup-2026-09.md) for large-code measurements.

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

In four Linux trials per build, median ordinary-note paint went from 467 ms in
published 0.14.4 to 371 ms in 0.15.0, with settled process-tree PSS going from
293.5 to 270.1 MiB. The same optimizations on Wails 2 produced 359 ms and
264.9 MiB. The 14,000-heading fixture painted at 2.44 s in 0.15.0; all four
published-binary runs exceeded the 12 s observation limit. The refreshed
Wails 2 build produced 2.45 s. These gains come from the app changes; the
framework migration adds about 5 MiB to the ordinary-note workload relative
to the optimized Wails 2 build. See [the earlier measurements](docs/performance-2026-09.md)
for the long-text and highlighting tradeoffs.

Keep per-document costs bounded: the existing editable-file boundary is 2 MiB, image boundary 50 MiB, syntax-highlight cutoff 200,000 characters or 2,000 lines, browser history at most 80 states/1,000,000 characters (retaining the minimum large undo states), saved history 50 snapshots per document, and pre-save verification at most 10 MiB. Relative Markdown images retain their existing count/byte limits. PDF data is handed to the OS. Atomic persistence, recoverable drafts and external-modification protection must not be weakened to save RAM.

## Dependency and verification rules

- Keep direct frontend versions exact and the Bun lockfile committed; document versions, purpose and declared licenses in `docs/dependencies.md`.
- Keep all assets offline. No Electron, bundled browser engine, CDN, telemetry, cloud client, component suite or general state framework.
- Keep one ES-module entry. Linux and Windows defer a local classic script for diagrams; macOS retains its combined entry.
- Run frozen installation, frontend checks, canonical Go tests, native platform smoke tests, asset checks and stripped builds. `make check-size` and Windows CI now report size instead of imposing the historical ceilings.
- Compare like-for-like workloads and document the engine, toolchain, sampling method, native coverage and regressions. Size reduction alone does not prove lower RAM or faster startup.
