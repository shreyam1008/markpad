import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { writeClipboard, writeSelection } from "../preview/clipboard";
import { AlertTriangle, Check } from "./icons";

type Feedback = (message: string, failed?: boolean) => void;
const FeedbackContext = createContext<Feedback>(() => {});

export function useCopyFeedback() {
  return useContext(FeedbackContext);
}

export function useCopyText(onStatus?: (message: string) => void) {
  const report = useCopyFeedback();
  return useCallback(
    async (text: string, message = "Copied selection", selection?: DataTransfer | null) => {
      if (!text) return;
      try {
        if (selection === undefined) await writeClipboard(text);
        else await writeSelection(text, selection);
        report(message);
        onStatus?.(message);
      } catch {
        const error = "Could not copy text. Please try again.";
        report(error, true);
        onStatus?.(error);
      }
    },
    [onStatus, report],
  );
}

export function ClipboardFeedback({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ message: string; failed: boolean }>();
  const report = useCallback<Feedback>((message, failed = false) => {
    setNotice({ message, failed });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), notice.failed ? 3500 : 1800);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    // Observe completed editor commands, not key presses. CodeMirror supplies
    // the actual text (including virtualized lines) and owns cut/undo.
    const copied = (event: ClipboardEvent) => {
      const target = event.target;
      if (!event.isTrusted || !(target instanceof Element)) return;
      // Cut may have removed the target span before this event bubbles.
      const content = event
        .composedPath()
        .find((el) => el instanceof Element && el.matches(".cm-content"));
      if (
        !(content instanceof Element) ||
        !event.defaultPrevented ||
        !event.clipboardData?.types.includes("text/plain")
      )
        return;
      const cut = event.type === "cut" && !content.matches('[aria-readonly="true"]');
      report(cut ? "Cut to clipboard" : "Copied to clipboard");
    };
    document.addEventListener("copy", copied);
    document.addEventListener("cut", copied);
    return () => {
      document.removeEventListener("copy", copied);
      document.removeEventListener("cut", copied);
    };
  }, [report]);

  return (
    <FeedbackContext value={report}>
      {children}
      <output className="copy-feedback" aria-live="polite" aria-atomic="true">
        {notice && (
          <span className="copy-notice" data-failed={notice.failed}>
            {notice.failed ? <AlertTriangle /> : <Check />}
            {notice.message}
          </span>
        )}
      </output>
    </FeedbackContext>
  );
}
