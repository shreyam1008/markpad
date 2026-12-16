# Source highlighting, folding, and tab switching

Quillpane 0.15.3 keeps Go in charge of opening, validating, indexing and
saving files. The WebView uses CodeMirror to lay out visible source. Common
languages have local syntax parsers and work offline. The comparison
baseline is `3e61884` (Quillpane 0.15.2 source). See the
[desktop architecture](architecture.md#large-text-and-source-editing) for the
buffered and disk-backed paths and their limits.

## Decisions

| Surface | Highlighting and folds |
| --- | --- |
| Strict JSON | The existing editor grammar and section controls. Buffered read-only previews keep the lightweight tokenizer, validated Go ranges, and display-only indentation. |
| JSONC | The Shopify grammar recognizes comments and trailing commas. Objects and arrays fold in buffered previews and editors. Editors also have Collapse sections and Expand all. |
| Markdown | The **Source** view for ordinary notes is a read-only CodeMirror view with Markdown highlighting, heading and block folds, find, line jump, and exact full-source copy. The existing Editor, Split, rendered Preview, and task board keep their behavior. Large buffered previews and promoted editors share the same Markdown grammar. |
| YAML | CodeMirror's YAML grammar folds block entries, flow collections and multiline scalars. |
| TOML | CodeMovie's TOML grammar supplies syntax for table headers, arrays and multiline strings. A fold keeps the table header visible, including headers with quoted keys. |
| JavaScript and TypeScript | Use the existing incremental grammars with fold gutters and folding shortcuts in both buffered previews and the editor. |

Folding is structural, so a heading in a Markdown fence, a key in a YAML
scalar, or a table header in a TOML string does not create a fold of its own.
[CodeMirror](https://codemirror.net/docs/guide/#viewport) normally parses
around the viewport, and [Lezer](https://lezer.codemirror.net/docs/guide/#incremental-parsing)
can reuse unchanged parts of a tree. Markdown sections and blocks, YAML
indentation blocks, and TOML tables wait for a parsed boundary. Strict JSON
and JSONC editor section collapse completes the parse in short slices on request.
Source Markdown keeps files with a nonblank line above 2 Ki UTF-16 units
or a run of nonblank lines above 8 Ki units plain. The Markdown parser
can process an entire paragraph in a single step, and long whitespace
or delimiter runs made those steps expensive on Node and Bun.
Go checks this budget during buffered preview preparation. The editor checks
the current document at mount and the affected blocks as edits join lines.
If an edit crosses the limit, reopening the editor rechecks the document.
Markdown Source has its own in-session reading position. It leaves the
saved position of the rendered Preview intact.
The existing static Code View and ordinary Markdown textarea are still the
default surfaces where they were before. The disk-backed fallback is
unchanged: previews outside the 16 MiB, 64 KiB line or 150,000-line limits can
still scroll, jump, search and copy a viewport without buffering the file.

Recent buffered previews share a **16 MiB estimated retention budget** across
the window. The estimate charges two bytes per displayed UTF-16 unit, 48 per
line, 64 per Go fold range and 1 KiB per entry. It accounts for the formatted
display and metadata. One layout per open file competes for the budget; the
least recently used entries leave first. Go reopens and checks file identity,
size, modification time, revision and a hash of the original bytes. A hit
streams the bounded source into SHA-256 but skips allocating the preview body,
formatting, bridge transfer and line-tree construction. A rewrite with the
same timestamp and size returns a new body and invalidates the old fold
positions. Closing, promotion and refresh release cache entries. The active
view may be larger than the retention budget. This
is a working-set cache: inactive tabs do not keep editor views, parsed trees,
or disk windows alive.

Promoted editors retain CodeMirror's immutable line tree between keystrokes.
Undo and equality use the shared tree; recovery and Save still send complete
text through the existing bridge, with the same draft ordering and
external-change checks. Ordinary notes continue using their existing string
path. This defers serialization without introducing incremental writes,
which would change recovery and conflict semantics.

## Experiments

The isolated scanner workload is a 5,242,443-byte synthetic JSON object with
an array of repeated records, escaped quotes and braces, and a non-BMP key.
The four implementations produce the same digest of delimiter positions in
UTF-16 units. This scan assumes valid input; it does not validate JSON or
build a tree. Numbers are medians after warm-up (nine batches). C and Rust
include the cgo call against the Go-owned slice with no transfer or conversion
inside the loop.

| Scan | Median |
| --- | ---: |
| Go on UTF-8 bytes | 5.03 ms |
| C (`-O3`) through cgo | 2.14 ms |
| Rust (`-C opt-level=3`) through cgo | 2.35 ms |
| JavaScript on an existing UTF-16 string, Bun | 3.64 ms |
| JavaScript over CodeMirror's line iterator, Bun | 3.63 ms |

An almost empty cgo call took 18 ns on this machine. A native scanner can save
about 3 ms in this loop, but the editor would still need the text and offsets
in the WebView. Moving editor parsing across that boundary also needs revision
tracking, edit batches, syntax ranges, and separate platform builds. The
existing Go scanner already runs beside the original source bytes. Keep it
there; use the measured result to prioritize crossing the WebView boundary
less often. This was not a Tree-sitter or LSP benchmark: project indexing and
semantic services solve a different problem from local source folds.

The parser experiment uses the same fixture through a CodeMirror `Text` input.
“First region” parses the first 6,000 UTF-16 units, and “edit” passes fragments
from a complete previous parse after changing one letter near EOF. These are
Bun samples of parser work alone; they are not WebKit rendering timings.

| Parser | First region | Full initial parse | Edit with fragments |
| --- | ---: | ---: | ---: |
| Legacy JSON stream mode | 0.04 ms | 32.94 ms | 0.02 ms |
| Incremental JSON grammar | 0.53 ms | 51.36 ms | 0.16 ms |
| JavaScript `SingleExpression` | 0.11 ms | 102.96 ms | 0.13 ms |
| Dedicated JSONC grammar | 0.47 ms | 46.51 ms | 0.20 ms |

The stream tokenizer is a good fit for strict JSON previews with precomputed
fold ranges. It cannot tell the editor where an object ends. Reusing the
JavaScript grammar for JSONC worked on comments and trailing commas, but its
full parse was over twice as slow and it recognizes unrelated JS syntax.
A dedicated incremental grammar worked with the existing JSON fold controls.
For TOML, the old stream mode styles a header by scanning to the first `]`;
`[app."a]b"]` and strings containing header-like text are better handled by the
structural grammar. Markdown and YAML also need grammar context for fences,
nested sections and literal scalars.

## Native Linux measurements

Ubuntu 26.04.1 amd64, Intel Core Ultra 7 270K Plus, WebKitGTK 2.52.6, Xvfb
1280×800×24, Go 1.27.4, Bun 1.4.5 and Wails 3.1.0. The scanner also used GCC
15.2 and Rust 1.99.1. Each desktop timing uses three alternating launches per
build and workload, with a fresh profile and networking disabled. The OS
file cache was not flushed. A small build overlay marks the second animation
frame with visible document content; the local WebKit inspector reads that
timestamp. For tab switches the clock starts at the sidebar click and ends
one frame after the new tab's identifying source is in the DOM. Memory is
process-tree proportional set size (PSS), not peak RAM.

| Isolated desktop experiment | 0.15.2 base | Prototype |
| --- | ---: | ---: |
| Switch between two buffered 3 MiB JSON files | 47 ms / 180.5 MiB | 36 ms / 186.0 MiB |
| Cycle three buffered 3 MiB JSON files | 49 ms / 182.3 MiB | 48.5 ms / 186.5 MiB |
| Response headers, buffer miss vs validated hit | 9 ms | 4 ms on hit |
| 24 keystrokes at EOF in the near-8 MiB JSON editor | 955 ms / 242.2 MiB | 911 ms / 241.4 MiB |

The cache-only prototype hit on all measured switches in the two-file pair
and missed on the three-file cycle: their display budgets add up to more than
16 MiB. The pair improved by 23%, with about 5.5 MiB more settled PSS.
Keeping all open previews would remove these evictions but make retention
grow with the number of open files. The editor prototype took about 44 ms off the
24-key burst. Its PSS was sampled after the byte-exact write reached the
recovery draft; the small memory difference is within run-to-run variation.

### Robustness and parser placement

The first integrated build reused content based on metadata alone. An in-place
rewrite with the same size and mtime showed old content on return while
0.15.2's full reread showed the new bytes. Streaming digest validation fixed
that regression. Early Markdown and YAML folds also hid only the parsed
prefix of a long section in some cases; the candidate waits for the boundary.
Very long sections may take longer to become foldable as parsing progresses.

An 8.46 MB Markdown paragraph made of short lines did not paint within
12 seconds with the unbounded grammar. Skipping inline parsing of giant runs
still painted at 1.28 s versus 0.89 s in the baseline. The plain-source
fallback painted at 0.88 s and kept scrolling and navigation available.
Checking the block budget in JavaScript on each buffered mount made the
2.3 MiB Markdown tab take 75 ms in the full mixed cycle (two comparisons).
Moving that check to Go brought the Markdown switch down to 52–54 ms. The
editor still checks local edits in JavaScript, where it has the line tree.
Using CodeMirror's Markdown language directly also saved about 75 KB of
embedded JavaScript compared with importing its nested HTML integration.

### Integrated candidate before the reading controls

These runs include the cache, parser and reading-position fixes. The last
follow-up fixes for quoted headings and asynchronously loaded images are
covered by the separate regression checks below.

| Startup workload | Base: first content / PSS | Candidate: first content / PSS |
| --- | ---: | ---: |
| Ordinary Markdown | 952 ms / 167.4 MiB | 968 ms / 167.8 MiB |
| 3 MiB JSON | 884 ms / 175.1 MiB | 861 ms / 175.6 MiB |
| 2.3 MiB Markdown source | 846 ms / 171.4 MiB | 888 ms / 174.0 MiB |
| 2.3 MiB YAML source | 890 ms / 172.8 MiB | 875 ms / 174.1 MiB |
| 128 MiB disk-backed log | 837 ms / 164.4 MiB | 826 ms / 164.7 MiB |

| Workload | Base: interaction / PSS | Candidate: interaction / PSS |
| --- | ---: | ---: |
| Switch between two 3 MiB JSON previews | 51.5 ms / 181.5 MiB | 38 ms / 184.4 MiB |
| Cycle three 3 MiB JSON previews | 51 ms / 183.4 MiB | 51 ms / 187.1 MiB |
| Eight tabs open, switch within four recently used files | 43 ms / 184.2 MiB | 37 ms / 192.5 MiB |
| Cycle all eight mixed files | 43 ms / 188.0 MiB | 46 ms / 194.6 MiB |
| 24-key burst in promoted JSON editor | 956 ms / 240.9 MiB | 910 ms / 241.2 MiB |

The pair takes about **26% less time** to switch, with **2.9 MiB** more settled
PSS from the unrounded samples. A validated hit reaches response headers in a
median of 4.5 ms versus 11 ms in the base, without sending the source body.
The eight-file cycle is larger than the cache and runs 3 ms slower with
6.5 MiB more settled PSS. Its 95th percentile switch went from 52 to 58 ms.
Startup differences in the final paired medians range from −23 to +42 ms,
with under 3 MiB PSS difference. The median 24-key burst is 46 ms shorter.
Results vary with parser, file shape and working set.

Across three sets of 24 scripted scroll frames, the 95th percentile frame
interval was 17 ms for JSON and YAML in both builds and went from 17 to
21 ms in Markdown. The largest YAML interval was 39 ms in the candidate
versus 22 ms in the baseline. Finding the second match near EOF took a
median of 14 ms in JSON, 27 ms in Markdown and 15 ms in YAML (base: 14,
21 and 17 ms). Folding a visible section took 10, 17 and 9 ms,
respectively. The base offered those folds
only for JSON. Measuring occasional slower frames separately from the
median makes the grammar cost visible.

### Reading and navigation in v0.15.3

The source viewers use a 16 px WebKit scrollbar track with a minimum
36 px thumb; the previous track was 8 px. The page and file-end buttons
scroll the viewport without editing text or disturbing the selection. The
same group appears in Markdown Source and the promoted large-file editor.
Read-only source handles Home, End, Page Up, and Page Down. Text size uses
the existing Writing preference, including Ctrl/Cmd+wheel. CodeMirror
anchors zoom to a source position and the disk viewer anchors to a logical
row, including in the compressed scrollbar on multi-million-row files.

Go now finds LF and the first preceding CR with separate `IndexByte`
searches. In an isolated 16 MiB splitter benchmark (median of three runs),
LF logs went from **9.29 to 2.61 ms**, CRLF from **8.92 to 4.22 ms**, and
CR-only from **9.32 to 9.18 ms**. A single long line went from **2.87 to
0.64 ms**. The same scanner still preserves original CR, LF, CRLF and
UTF-8 bytes at row boundaries. This isolates delimiter scanning in memory;
it excludes the disk, the sparse index bookkeeping, and the WebView.

The disk reader keeps its first 80 rows while they cover the viewport and
read-ahead margin. It then reads a new overlapping window near either edge
of the current one. It renders the same small viewport; the prefetched
window holds up to 64 extra rows compared with the old request size.

### Release verification runs

Three alternating fresh launches per build and workload, offline, using
the same Linux/WebKitGTK setup above. The earlier integration run is kept
for comparison; these measurements include the release's reader changes.
Cold-launch timings include app and WebView startup with
the OS file cache left intact. Tab timings start at the click after the
files are open. PSS is settled process-tree proportional memory.

| Startup workload | v0.15.2 first content / PSS | v0.15.3 first content / PSS |
| --- | ---: | ---: |
| Ordinary Markdown note | 957 ms / 177.7 MiB | 968 ms / 178.1 MiB |
| One 3 MiB JSON preview | 863 ms / 185.4 MiB | 882 ms / 186.3 MiB |
| One 2.3 MiB Markdown source | 855 ms / 181.9 MiB | 901 ms / 183.8 MiB |
| One 2.3 MiB YAML source | 910 ms / 183.1 MiB | 913 ms / 183.9 MiB |
| One 128 MiB disk-backed log | 834 ms / 174.7 MiB | 859 ms / 175.1 MiB |

| Already-open workload | v0.15.2 median / settled PSS | v0.15.3 median / settled PSS |
| --- | ---: | ---: |
| Warm switches between two 3 MiB JSON previews | 49.5 ms / 191.6 MiB | 41 ms / 194.7 MiB |
| Cycle three 3 MiB JSON previews | 48.5 ms / 193.8 MiB | 53 ms / 198.9 MiB |
| Switch among four recently used files with eight tabs open | 41 ms / 193.7 MiB | 40 ms / 200.4 MiB |
| Cycle all eight mixed files | 42 ms / 194.1 MiB | 47.5 ms / 204.2 MiB |
| 24 keystrokes in one near-8 MiB JSON editor | 943 ms / 249.6 MiB | 912 ms / 251.8 MiB |

The two-file switch improved by **8.5 ms** at the median and **7 ms**
at p95 (58 → 51 ms), with **3.2 MiB** more settled PSS using the
unrounded values. A validated cache hit returned response headers in
4 ms in v0.15.3, versus 9 ms for preview replies in the baseline.
The mixed set used seven files of about 2.3 MiB each and a 9 KiB note.
The full cycle exceeded the cache and cost **5.5 ms** and **10.1 MiB**
more. Its switch p95 went from 52 to 57 ms. The scripted 24-step scroll
p95 was 17 ms in both builds for JSON, Markdown, and YAML in this run.

The 128 MiB log contains **3,050,403 lines**. From a preview refresh,
the sparse-index call took **88 → 50 ms**. At the top, the new viewer
reused the first window and made no additional request (median 1 in
v0.15.2). In 90 successive 120 px wheel steps it issued **13 → 6**
disk-window requests. Indexing and window requests are measured separately
from startup, so the indexing gain does not imply earlier first content.

There is no single minimum latency across platforms or file shapes. The
release keeps the gains that survived native measurements with validation,
syntax, scrolling, search, and recovery enabled.

Native Linux QA verified highlighting and folding in both buffered and
promoted source for all seven languages, cache hit restoration and disk
change rejection even with unchanged file metadata, exact original and
selected clipboard content, and Markdown Source plus ordinary list
continuation and undo. Joining two long Markdown blocks suspended the
parser and preserved the exact edit. Native checks also covered minified
JSON indentation, rejection of an oversized edit, a line jump past two
million lines in a disk-backed log, byte-exact undo/redo/revert, and save and
recovery after an external change. `make check`, Go vet, targeted Go tests
with the race detector, and a Windows amd64 cross-build passed. Windows and
macOS GUI behavior was not measured in this run.

### Reproducing the comparisons

Build the baseline and candidate with the same Bun dependencies locked to each
checkout, `make frontend-build`, and `go build -tags production,gtk3,devtools`
for the instrumented runs. The benchmark fixtures are generated, with no user
source embedded in their outputs. The mixed set opens seven approximately
2.3 MiB files (JSON, JSONC, YAML, TOML, Markdown, JavaScript and TypeScript) plus
a 9 KiB ordinary Markdown note. It switches among JSON/JSONC/YAML/the note
four times after warming them, then cycles all eight three times. The pair
and triplet tests use 3 MiB targets filled with JSON object rows to
show both sides of the retention limit. The near-8 MiB editor fixture begins
with a 45 KiB line, has many normal JSON rows and space to append 24 characters.
Measure elapsed time from the first `beforeinput` to two animation frames
after the last event. Check draft bytes and sample PSS.

Local scripts and raw samples are under
`.artifacts/source-editor/2026-12-09/`, in particular `bench-native.py`,
`source-native.py`, `build-profile.sh`, `fold-probe.*` and `parser-probe.mjs`.
The matched samples for the earlier integrated candidate are `reviewed-native.jsonl` and
`reviewed-mixed.jsonl`. Each scroll run samples 24 animation-frame intervals
while moving the viewport 540 CSS pixels per frame. Switch sequences wait
for the requested tab's content before beginning the next switch.
The subsequent release runs are in `.artifacts/release-0.15.3/2026-12-09/`
(`native-final.jsonl`, `mixed-final.jsonl`, `disk-final.jsonl` and
`index-probe.log`). The disk run instruments the existing Go calls in the
WebView and drives the same scrolling gesture across builds. Native QA
used the 720 px Linux window, real scrollbar dragging, Ctrl+wheel,
start/end, page and line jumps, zoom around line 2 million, the clipboard,
Markdown Source, and the promoted JSON editor. Mode switches sample the
reading position synchronously, before the old pane can unmount; a native
test switches immediately after scrolling to exercise that case.
The existing [large-file benchmark](performance-large-files-2026-12.md#benchmark-method)
describes the Linux sandbox, fixture boundaries, and memory accounting.

## Independent review

Devin Opus timed out without returning a review. A separate reviewer checked
the working-tree diff against `3e61884` and reproduced three issues:

- Long runs of spaces or delimiters could still stall the original Markdown
  budget or raise a stack error while accepting an edit. The line and block
  limits now apply before activation of the parser and before it sees such
  an edit.
- TOML tables and Markdown blockquotes could fold at the partial parse
  endpoint. Both now use the parsed-boundary check alongside YAML and the
  separate Markdown heading check.
- Markdown Source and rendered Preview shared a pixel scroll offset. They
  now retain independent positions, and Source restores its scroll after
  CodeMirror measures the viewport.

Regression checks covered partial TOML and Markdown folds, both scroll
positions through repeated view and tab switches, a file with 60,000 spaces
in one line, and a native paste containing a 40,001-character emphasis run.
The paste reached the recovery draft byte for byte.

A follow-up review found two more cases. Quoted headings now keep the
next heading's newline and quote marker outside the fold. Rendered Preview
retries a clamped scroll restore as local images expand the layout, until the
saved offset fits or the user takes over. A fold regression test and a native
test with deliberately delayed local images passed.

The review also confirmed two existing limitations outside these changes.
Rapid repeated tab shortcuts can select the same next tab while activation is
pending; the switch benchmarks wait for each activation. A disk-backed
preview's sparse index still uses file metadata for freshness; an in-place
rewrite that preserves metadata can require an explicit refresh.

## Selection and editing in v0.15.5

These are medians of three paired runs of v0.15.4 and the 0.15.5 changes,
alternating which build went first. Both ran on the same Linux/WebKitGTK
host with an isolated profile, no network, a warm OS file cache and the same
timing probe. First content measures launch to visible text. Switches measure
click to visible text after opening the files. Memory is process-tree PSS.

| Reading workload | v0.15.4 | v0.15.5 |
| --- | ---: | ---: |
| 13 KB rendered Markdown | 990 ms / 229.9 MiB | 945 ms / 229.8 MiB |
| 5.06 MiB JSON preview | 934 ms / 241.7 MiB | 917 ms / 243.4 MiB |
| 128 MiB disk-backed log | 856 ms / 227.2 MiB | 809 ms / 227.1 MiB |
| Alternate two 3 MiB JSON previews | 39.5 ms / 250.5 MiB | 37.5 ms / 249.5 MiB |
| Cycle three 3 MiB JSON previews | 51 ms / 255.1 MiB | 50 ms / 257.2 MiB |

For editing, the harness jumped to the last blank line and sent 24 spaces
with `xdotool` and no inter-key delay. The timer runs from the first
`beforeinput` through two animation frames after the last input. Every
recovery draft had to match the original bytes plus exactly 24 spaces.
These are burst times, not per-key latency or disk save times.

| Editing workload | v0.15.4 burst / settled PSS | v0.15.5 burst / settled PSS |
| --- | ---: | ---: |
| 37,000-line TXT | 1,734 ms / 254.5 MiB | 301 ms / 255.6 MiB |
| 8 MiB JSON | 926 ms / 281.6 MiB | 221 ms / 280.7 MiB |
| 20 KB JSON | 379 ms / 239.2 MiB | 383 ms / 240.6 MiB |
| 12 KB log | 301 ms / 238.4 MiB | 256 ms / 237.6 MiB |

The median longest gap between animation frames during the burst fell from
116 to 15 ms on TXT and 106 to 13 ms on large JSON. On the latter, syntax
highlighting at the end of the document appeared **10.47 → 4.88 seconds**
after the burst. The text remained editable during parsing. We sampled
settled PSS 750 ms after recovery verification and, for large JSON, after
highlighting returned. At the earlier recovery check, TXT used 6.5 MiB more
than before; the settled difference was 1.1 MiB. The small JSON burst was
4 ms slower at the median, within the variation across runs (366–384 ms
versus 368–416 ms). Three trials cannot resolve differences that small.

The original editor could recount every word between consecutive keys and
render the shell on key down and up. Status scans on longer documents now
wait for a pause. The shell observes only the two modifier keys that reveal
shortcut hints. On a long jump into unparsed JSON, CodeMirror could also
spend 20 ms synchronously parsing on each edit. The editor defers that work
until the burst ends, then uses short frame slices alongside the regular
parser until it reaches the viewport. A separate native test verified syntax
at both ends, collapse and expand, Undo, Redo and byte-exact saves.

In a separate functional pass the 8 MiB JSON file opened for editing in
68 ms and saved in 310 ms. The 128 MiB log scrolled with a 4 ms median,
16 ms maximum frame interval. These are single runs, not paired comparisons.

On the stripped production builds, clicking line 27, column 20 in Viewer,
switching to Editor and typing one character previously lost the keystroke.
The new build inserted exactly that character at the clicked offset in both
TXT and JSON. Select All and Copy immediately after opening the TXT fixture
returned all 15,680 original bytes instead of a 2,300-byte fragment with UI
labels. A separate buffered CRLF selection copied all 2,352,000 bytes.
