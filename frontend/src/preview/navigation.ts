import { headingID, outlineFromMarkdown } from "../workspace/documents";
import { FIND_SELECTION_LIMIT, findText } from "./text-blocks";

type Position = { anchor: number; head: number };

function caretAt(root: HTMLElement, x: number, y: number) {
  const doc = root.ownerDocument;
  const caret = doc.caretPositionFromPoint?.(x, y);
  if (caret && root.contains(caret.offsetNode))
    return { node: caret.offsetNode, offset: caret.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range && root.contains(range.startContainer))
    return { node: range.startContainer, offset: range.startOffset };
}

// Clicking inside an existing selection can remove *all* ranges in a
// non-editable WebKit pane. Retain that click as a caret, never a new range.
export function retainPreviewClick(root: HTMLElement, event: MouseEvent) {
  const selection = window.getSelection();
  if (!root.isConnected || !selection || selection.rangeCount) return;
  const caret = caretAt(root, event.clientX, event.clientY);
  if (caret) selection.collapse(caret.node, caret.offset);
}

export function previewHeading(root: HTMLElement, source: string, line: number) {
  const outline = outlineFromMarkdown(source);
  const target = outline.find((item) => item.line === line);
  if (!target) return;
  // Raw HTML and Setext headings can appear in the rendered tree as well.
  // Match the same slug and occurrence, not the nth heading on the page.
  const id = headingID(target.text);
  let occurrence = 0;
  for (const item of outline) {
    if (item === target) break;
    if (item.level === target.level && headingID(item.text) === id) occurrence++;
  }
  for (const node of root.querySelectorAll(`h${target.level}[id]`)) {
    if (node.id === id && occurrence-- === 0) return node;
  }
}

// An offset in textContent is independent of the syntax spans, links and
// containment blocks used to render the preview. No layout pass is needed.
function offsetAt(root: HTMLElement, node: Node, offset: number) {
  const prefix = root.ownerDocument.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(node, offset);
  return prefix.toString().length;
}

export function previewOffsets(
  root: HTMLElement,
  selection: Selection | null,
): Position | undefined {
  if (!selection?.rangeCount || !selection.anchorNode || !selection.focusNode) return;
  if (!root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return;
  const anchor = offsetAt(root, selection.anchorNode, selection.anchorOffset);
  const head = selection.isCollapsed
    ? anchor
    : offsetAt(root, selection.focusNode, selection.focusOffset);
  return { anchor, head };
}

// If the user has scrolled past a previous hit or never clicked, sample
// visible text rather than sending the editor to an old, offscreen range.
export function previewLocation(root: HTMLElement, source: string, selection: Selection | null) {
  let position = previewOffsets(root, selection);
  let anchorNode = selection?.anchorNode;
  const pane = root.parentElement;
  if (pane?.clientHeight) {
    const box = pane.getBoundingClientRect();
    const rect = position && selection?.getRangeAt(0).getBoundingClientRect();
    if (
      (!position && pane.scrollTop > 0) ||
      (rect && rect.height && (rect.bottom <= box.top || rect.top >= box.bottom))
    ) {
      const caret = caretAt(root, root.getBoundingClientRect().left + 40, box.top + 28);
      if (caret) {
        const point = offsetAt(root, caret.node, caret.offset);
        position = { anchor: point, head: point };
        anchorNode = caret.node;
      } else return;
    }
  }
  if (!position || root.classList.contains("viewer-code")) return position;
  return markdownPosition(root, source, position, "source", anchorNode);
}

// A word in a link destination, image description, or HTML attribute can be
// identical to the next visible word. Mask those regions without moving any
// offsets. Code spans still use the original, literal text.
function visibleMarkdown(text: string) {
  const mask = (match: string) => "\0".repeat(match.length);
  if (text.includes("<")) {
    text = text.replace(/<!--[\s\S]*?(?:-->|$)|<\/?[a-zA-Z][\w-]*(?:\s[^<>]*)?\/?>/g, mask);
  }
  if (text.includes("&")) text = text.replace(/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/gi, mask);
  if (!text.includes("]")) return text;
  return text
    .replace(/^ {0,3}\[[^\]\n]+\]:[^\n]*/gm, mask)
    .replace(/!\[[^[\]\n]*(?=\][([])/g, mask)
    .replace(/\]\[[^\]\n]*\]|\]\((?:[^()\\\n]|\\.|\([^()\n]*\))*\)/g, mask);
}

// Find literal pieces in document order. Most text nodes map in a single
// step. After entity decoding or stripped quote prefixes, try smaller pieces
// of the same node. Don't search the whole file for generated labels.
function* markdownRuns(root: HTMLElement, text: string) {
  const visible = visibleMarkdown(text);
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let cursor = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const run = node.nodeValue ?? "";
    const preview = offset;
    offset += run.length;
    if (!run.trim() || node.parentElement?.closest("svg, .mermaid")) continue;
    const source = /[<&\]]/.test(run) && node.parentElement?.closest("code") ? text : visible;
    const locate = (piece: string) => {
      if (piece.charCodeAt(0) > 32) {
        while (source.charCodeAt(cursor) <= 32) cursor++;
      } else {
        while (source[cursor] === "\0") cursor++;
      }
      return source.slice(cursor, cursor + piece.length + 4096).indexOf(piece);
    };
    const before = cursor;
    const index = locate(run);
    // A transformed run can have a literal twin later in the file. Try its
    // pieces first if the gap itself contains entities or escaped punctuation.
    if (index >= 0 && !(index > 0 && /[\0\\]/.test(source.slice(before, cursor + index)))) {
      cursor += index;
      yield { node, preview, source: cursor, length: run.length };
      cursor += run.length;
    } else {
      // Only use literal words as anchors here. Searching ahead for a
      // decoded punctuation character can skip to a later paragraph.
      for (const part of run.matchAll(/[\p{L}\p{N}\p{M}_]+/gu)) {
        const index = locate(part[0]);
        if (index < 0) continue;
        cursor += index;
        yield { node, preview: preview + part.index, source: cursor, length: part[0].length };
        cursor += part[0].length;
      }
    }
  }
}

export function markdownPosition(
  root: HTMLElement,
  source: string,
  position: Position,
  destination: "source" | "preview",
  anchorNode?: Node | null,
) {
  const text = source.replace(/\r\n?/g, "\n");
  const from = Math.min(position.anchor, position.head);
  const to = Math.max(position.anchor, position.head);
  const origin = destination === "source" ? "preview" : "source";
  let start: number | undefined;
  for (const run of markdownRuns(root, text)) {
    const base = run[origin];
    const target = run[destination];
    const limit = base + run.length;
    if (start === undefined) {
      if (from < base) {
        // Source punctuation (e.g. leading hashes) has no rendered width.
        if (destination === "preview") return { anchor: target, head: target };
        return;
      }
      if (
        from > limit ||
        (from === limit && (from !== to || (anchorNode && run.node !== anchorNode)))
      )
        continue;
      start = target + from - base;
    }
    if (to > limit) continue;
    const finish = target + to - base;
    // Never select intervening hidden markup for replacement by typing.
    if (to < base || finish - start !== to - from) break;
    if (from < base) {
      const sourceStart = destination === "source" ? start : from;
      const previewStart = destination === "source" ? from : start;
      if (
        text.slice(sourceStart, sourceStart + to - from) !==
        root.textContent.slice(previewStart, previewStart + to - from)
      )
        break;
    }
    return position.anchor <= position.head
      ? { anchor: start, head: finish }
      : { anchor: finish, head: start };
  }
  if (start !== undefined) return { anchor: start, head: start };
}

function revealPreviewRange(root: HTMLElement, range: Range) {
  const pane = root.parentElement;
  const rect = range.getBoundingClientRect();
  if (!pane || !rect.height) return;
  const box = pane.getBoundingClientRect();
  pane.scrollTop += (rect.top - box.top) * (pane.offsetHeight / box.height) - pane.clientHeight / 3;
  const pre = range.startContainer.parentElement?.closest("pre");
  if (pre && pre.scrollWidth > pre.clientWidth) {
    const bounds = pre.getBoundingClientRect();
    pre.scrollLeft +=
      (rect.left - bounds.left) * (pre.offsetWidth / bounds.width) - pre.clientWidth / 3;
  }
}

export function selectPreview(root: HTMLElement, { anchor, head }: Position, finding = false) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const from = Math.min(anchor, head);
  const to = Math.max(anchor, head);
  const range = root.ownerDocument.createRange();
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.nodeValue?.length ?? 0);
    if (from >= offset && from <= end) range.setStart(node, from - offset);
    if (to <= end) {
      range.setEnd(node, to - offset);
      const selection = window.getSelection();
      if (finding) {
        // Changing the native selection would move typing out of the find
        // input on WebKit. Make the hit a real selection when Find closes.
        CSS.highlights?.set("quillpane-find", new Highlight(range));
      } else if (anchor > head) {
        selection?.setBaseAndExtent(node, to - offset, range.startContainer, range.startOffset);
      } else {
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      // WebKit returns an empty rectangle inside skipped content. Lay out
      // only the relevant containment block, then restore normal skipping.
      const block = node.parentElement?.closest<HTMLElement>(
        ".code-view-block, .viewer-document > *",
      );
      if (block && !range.getBoundingClientRect().height) {
        const previous = block.style.contentVisibility;
        block.style.contentVisibility = "visible";
        revealPreviewRange(root, range);
        block.style.contentVisibility = previous;
      } else revealPreviewRange(root, range);
      return;
    }
    offset = end;
  }
}

// Count only the selected text nodes. Select All on a long preview should
// never build a string containing the whole document just to open Find.
export function selectedPreviewText(root: HTMLElement, selection: Selection | null) {
  if (!selection?.rangeCount || selection.isCollapsed) return "";
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return "";
  if (
    range.startContainer === range.endContainer &&
    range.startContainer.nodeType === Node.TEXT_NODE
  ) {
    return range.endOffset - range.startOffset <= FIND_SELECTION_LIMIT ? range.toString() : "";
  }
  const walker = root.ownerDocument.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
  );
  let length = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) {
      if (length) break;
      continue;
    }
    const start = range.startContainer === node ? range.startOffset : 0;
    const end = range.endContainer === node ? range.endOffset : (node.nodeValue?.length ?? 0);
    length += end - start;
    if (length > FIND_SELECTION_LIMIT) return "";
  }
  return range.toString();
}

export function findPreview(
  root: HTMLElement,
  query: string,
  backward: boolean,
  refine: boolean,
  last?: Position,
  caseSensitive = false,
) {
  const { anchor, head } = last ??
    previewOffsets(root, window.getSelection()) ?? { anchor: 0, head: 0 };
  const after = backward || refine ? Math.min(anchor, head) : Math.max(anchor, head);
  const result = findText(root.textContent ?? "", query, after, backward, caseSensitive);
  let match: Position | undefined;
  if (result.count) {
    const end = result.position + query.length;
    // Opening Find on a backward selection must keep the active end when
    // Escape returns to the same text.
    match =
      refine && head === result.position && anchor === end
        ? { anchor, head }
        : { anchor: result.position, head: end };
    selectPreview(root, match, true);
  } else CSS.highlights?.delete("quillpane-find");
  return { ...result, match };
}
