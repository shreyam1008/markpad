# Large local text files

Quillpane 0.15.0 rejected most text files above 2 MiB before reading the contents.
The Wails bridge, recovery storage, history, and the renderer all expected an
entire document. Raising the limit keeps those costs on the open path and does
little to help a minified document with one very long line.

## Design

- [CodeMirror's viewport guide](https://codemirror.net/docs/guide/#viewport)
  and [huge-document demo](https://codemirror.net/examples/million/) describe
  viewport rendering and time-limited parsing. Quillpane uses that editor for
  explicitly loaded large edits. Rendering a viewport alone still requires a
  complete CodeMirror document, so the initial preview uses a disk-backed
  source.
- [VS Code's text-buffer analysis](https://code.visualstudio.com/blogs/2018/03/23/text-buffer-reimplementation)
  shows why file bytes, line count, cross-runtime copies, and line endings
  affect editing independently. The large editor therefore checks size, line
  length, line count, and line endings before creating the recovery copy.
- [Go `io.ReaderAt`](https://pkg.go.dev/io#ReaderAt) and
  [`io.SectionReader`](https://pkg.go.dev/io#SectionReader) provide positional
  reads. A page is nominally 16 KiB, with up to 1 KiB of lookback to align
  adjacent pages. It does not split a UTF-8 rune or CRLF. Finding a literal
  scans with a reusable 256 KiB block and enough overlap to catch boundary
  matches. Page reads and search check file identity, size, and modification
  time; editing additionally verifies the full content fingerprint through
  the existing save path.
- [CSS `content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility)
  helps the existing whole-source viewer skip offscreen layout. It cannot
  reduce the bytes handed across the bridge or split a single huge text node.
  Page-local syntax highlighting and wrapping bound that work for large files.

The JSON indentation option scans a bounded prefix for nesting, quotes, and
escapes, then indents the displayed page. It does not parse and reserialize
values, so numeric lexemes, escaped strings, and duplicate keys are preserved.
For `.json` over 16 MiB the preview shows raw source. When a page would expand
beyond the indentation budget, the app keeps that page readable as raw text.
The source clipboard action always uses the original page.

## Benchmark method

Ubuntu 26.04 with GTK 3.24.52 and WebKitGTK 2.52.6 under Xvfb, Go 1.27.4,
Wails 3.1.0, and Bun 1.4.5. The
compared builds use the same browser engine and a local inspector for timing.
Each launch used a fresh profile inside a network-isolated sandbox. Fresh
profiles measure process startup; the runs do not flush the filesystem cache.

Window detection used X11, independent of a render signal. First content is
the second animation frame after a visible source or document element appears.
Page and find timings run until the requested text reaches the DOM. Memory
is process-tree proportional set size (PSS), sampled after first content
settles. The fixtures range from ordinary files to an 8 MiB single-line JSON
document and a 128 MiB log. The user's `knowledge.json` is only read in the
sandbox; edits and recovery testing use synthetic text.

## Results

Three launches per fixture (medians below). The baseline for ordinary files
is the 0.15.0 source. All six small-file comparisons (JSON, Markdown, log,
CSV, Go, and YAML; 12–20 KB) were within 15 ms and 0.1 MiB PSS of baseline.
The larger fixtures use the paged preview:

| File | Size | First content | Next page | Whole-file find | Settled PSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| `knowledge.json` | 5.06 MiB | 847 ms | 27 ms | — | 166.8 MiB |
| Multiline JSON | 5 MiB | 854 ms | 23 ms | 15 ms | 166.5 MiB |
| Single-line JSON, one long string | 8 MiB | 852 ms | 40 ms | 18 ms | 165.8 MiB |
| Minified JSON, many short objects | 4 MiB | 928 ms | 92 ms | 21 ms | 177.0 MiB |
| Markdown | 5 MiB | 861 ms | 23 ms | 15 ms | 165.7 MiB |
| Log | 128 MiB | 859 ms | 24 ms | 33 ms | 164.2 MiB |
| CSV with CRLF | 16 MiB | 854 ms | 28 ms | 22 ms | 166.3 MiB |
| Go | 5 MiB | 923 ms | 46 ms | 18 ms | 171.5 MiB |
| YAML | 5 MiB | 902 ms | 56 ms | 20 ms | 172.2 MiB |

The X11 window was detected before any document content, typically around
120 ms. Scrolling within a large page completed in 16–17 ms for the tested
scroll step. The user file's first-page DOM text and clipboard matched the
source; reconstructing all 324 Wails pages produced the same SHA-256 as the
read-only original.

### Iterations

- Raising the eager open limit to 8 MiB in a comparison build took **2.66 s**
  and 219.8 MiB PSS for `knowledge.json`. The eager 8 MiB single-line JSON
  took **3.71 s** and 552.0 MiB PSS. The eager build showed its line and
  character counts when inspected directly; window titles alone did not
  indicate that content had painted.
- Shrinking the preview page from 32 to 16 KiB cut median page navigation for
  the dense minified JSON from **153 to 92 ms** and settled PSS from
  **188.1 to 177.0 MiB**. A direct page jump or whole-file find still reaches
  any position.
- The initial large editor recomputed whole-document word counts on state
  changes. After removing that scan, an **8 MiB** multiline JSON fixture
  (8,388,036 bytes, with a 45 KiB line) loaded the editor in **183 ms**,
  painted a tail edit in **44 ms** after a separate 29 ms end jump, saved in
  **189 ms**, and reopened its unsaved draft in **713 ms**. Editor PSS was
  212.7 MiB. The recovered draft and the saved file were compared byte for
  byte; a conflicting external change remained untouched. Single trials of
  5 MiB LF Markdown, log, CSV, Go, and YAML editors painted changes in
  42–58 ms and saved in 119–138 ms.

## Coverage and limits

The read-only viewer was exercised through launch arguments, native
second-instance handoff, the file dialog, favorites, and the Wails drop event.
Failed opens were visible, including a drop batch with one bad file and one
valid file. JSON indentation and the raw clipboard were checked in the native
viewer. The stripped Linux build also opened `knowledge.json` and copied its
first page exactly without the inspector. Windows amd64 and macOS arm64
cross-builds passed. Large editing currently requires UTF-8 with LF, a maximum 64 KiB
line, and at most 150,000 lines. A single-line 8 MiB document is viewable;
the editor explains the line limit when asked to load it. Dense pages and
tokens spanning page boundaries have best-effort highlighting. Large
Markdown is shown as source. Native runtime measurements are Linux-only.
