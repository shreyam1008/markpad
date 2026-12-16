// DOM selection belongs to the rendered pane, independently of editor focus.
export function previewSelection(
  root: HTMLElement,
  selection: Selection | null,
  lineBreak = "\n",
): string {
  if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode)
    return "";
  if (!root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return "";
  // Syntax spans and layout blocks contain the normalized source. Browser
  // "rendered text" may add extra newlines at the boundary of two blocks.
  if (selection.rangeCount && root.firstElementChild?.classList.contains("viewer-code")) {
    return selection.getRangeAt(0).toString().replace(/\n/g, lineBreak);
  }
  return selection.toString();
}

// WebKit includes non-selectable gutters in Selection.toString(). Use the
// range only for the endpoints, and the loaded source rows for the bytes
// between them (including CRLFs, blank lines and long-line continuations).
export function diskSelection(
  root: HTMLElement,
  rows: readonly { text: string }[],
  selection: Selection | null,
): string {
  if (!selection?.rangeCount || selection.isCollapsed) return "";
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return "";
  const codes = root.querySelectorAll(".large-text-line code");
  if (codes.length !== rows.length) return "";

  function offset(code: Element, node: Node, position: number) {
    const prefix = root.ownerDocument.createRange();
    prefix.selectNodeContents(code);
    prefix.setEnd(node, position);
    return prefix.toString().length;
  }

  let result = "";
  codes.forEach((code, index) => {
    if (!range.intersectsNode(code)) return;
    const start = code.contains(range.startContainer)
      ? offset(code, range.startContainer, range.startOffset)
      : 0;
    const end = code.contains(range.endContainer)
      ? offset(code, range.endContainer, range.endOffset)
      : undefined;
    result += rows[index].text.slice(start, end);
  });
  return result;
}

export async function writeClipboard(text: string): Promise<void> {
  if (!text) return; // Never replace the clipboard with an empty preview selection.
  if (window.runtime?.ClipboardSetText) {
    if (!(await window.runtime.ClipboardSetText(text))) throw new Error("Clipboard write failed");
    return;
  }
  await navigator.clipboard.writeText(text);
}

// The GTK bridge sets both CLIPBOARD and PRIMARY. Replacing PRIMARY clears
// the user's selection in WebKit. Prefer the webview's copy event when
// copying a range, including from the selection button.
export async function writeSelection(text: string, data?: DataTransfer | null) {
  if (!text) return;
  if (data) {
    data.setData("text/plain", text);
    return;
  }
  if (document.documentElement.dataset.platform === "linux") {
    let handled = false;
    const supplyText = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      event.clipboardData.setData("text/plain", text);
      handled = true;
    };
    window.addEventListener("copy", supplyText, true);
    try {
      if (document.execCommand("copy") && handled) return;
    } finally {
      window.removeEventListener("copy", supplyText, true);
    }
  }
  await writeClipboard(text);
}
