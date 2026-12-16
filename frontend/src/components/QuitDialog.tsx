import { PRODUCT_NAME } from "../brand";
import { useDialogFocus } from "../ui/dialog-focus";
import { AlertTriangle } from "./icons";

interface Props {
  dirtyCount: number;
  onCancel(): void;
  onDiscard(): void;
}

export function QuitDialog({ dirtyCount, onCancel, onDiscard }: Props) {
  const dialog = useDialogFocus(true, onCancel);

  const subject = dirtyCount === 1 ? "1 file has" : `${dirtyCount} files have`;

  return (
    <div className="close-overlay">
      <section
        ref={dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="quit-dialog-title"
        aria-describedby="quit-dialog-description quit-dialog-note"
        className="close-dialog"
      >
        <h2 id="quit-dialog-title" className="close-dialog-title quit-dialog-title">
          <AlertTriangle />
          <span>Quit {PRODUCT_NAME}?</span>
        </h2>
        <p id="quit-dialog-description">{subject} unsaved changes.</p>
        <p id="quit-dialog-note">
          {PRODUCT_NAME} will keep recovery drafts, but it will not update your files.
        </p>
        <div className="close-actions quit-actions">
          <button type="button" className="confirm-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="confirm-btn danger" onClick={onDiscard}>
            Quit Without Saving
          </button>
        </div>
      </section>
    </div>
  );
}
