import { useEffectEvent, useLayoutEffect, useRef } from "react";

const controls =
  ":is(button, input, select, textarea, a[href], summary):not(:disabled, [tabindex='-1'], [hidden])";

// WebKit clears native ranges when the document becomes inert. Capture only
// the endpoints, even for a selection spanning a very large rendered file.
function rememberPreviewSelection() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const pane = (anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement)?.closest(
    ".viewer-document, .large-text-disk",
  );
  if (!pane || !anchorNode || !focusNode || !pane.contains(focusNode)) return;
  const valid = (node: Node, offset: number) =>
    pane.contains(node) && offset <= (node.nodeValue?.length ?? node.childNodes.length);
  return () => {
    if (
      pane.isConnected &&
      !pane.closest("[inert]") &&
      valid(anchorNode, anchorOffset) &&
      valid(focusNode, focusOffset)
    ) {
      selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    }
  };
}

// These dialogs share the window with the title bar. Keep keyboard navigation
// inside the foreground dialog and return to the opener after dismissal.
export function useDialogFocus<T extends HTMLElement = HTMLElement>(
  open: boolean,
  onCancel: () => void,
  busy = false,
) {
  const ref = useRef<T>(null);
  // A held-key hint can re-render the parent during keydown. Keep one
  // capture listener in place while using the latest cancel handler.
  const dismiss = useEffectEvent(() => {
    if (!busy) onCancel();
  });

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    const restoreSelection = rememberPreviewSelection();
    // Run after the DOM and inert flags settle, even if a background WebView
    // has suspended animation frames. Don't wait a frame for keyboard input.
    queueMicrotask(() => {
      if (!dialog.isConnected || dialog.contains(document.activeElement)) return;
      const first =
        dialog.querySelector<HTMLElement>("[data-dialog-focus]") ??
        dialog.querySelector<HTMLElement>(controls);
      first?.focus({ preventScroll: true });
    });
    const keydown = (event: KeyboardEvent) => {
      if (dialog.closest("[inert]") || event.isComposing) return;
      if (event.key === "Escape") {
        if (
          event.target instanceof Element &&
          event.target.matches('.help-content input[type="search"]') &&
          (event.target as HTMLInputElement).value
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        dismiss();
        return;
      }
      // WebKitGTK reports Shift+Tab as key "Unidentified", code "Tab".
      if (event.key !== "Tab" && event.code !== "Tab") return;
      const buttons = dialog.querySelectorAll<HTMLElement>(controls);
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const active = document.activeElement;
      if (!first || !dialog.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener("keydown", keydown, true);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      queueMicrotask(() => {
        if (dialog.isConnected || document.activeElement !== document.body) return;
        if (previous instanceof HTMLElement && previous.isConnected) {
          previous.focus({ preventScroll: true });
        }
        restoreSelection?.();
      });
    };
  }, [open]);
  return ref;
}
