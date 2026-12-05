import { useRef } from "react";
import type { Batch } from "../types/domain";
import { batchTitle } from "../types/domain";
import { Dialog } from "./Dialog";
import { NotesLog } from "./NotesLog";
import { shortDate } from "./JarParts";

interface JarNotesModalProps {
  batch: Batch;
  acc?: string;
  onClose: () => void;
  onAdd: (batchId: string, body: string) => Promise<void>;
  onUpdate: (noteId: string, body: string) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
}

/** Quick dated notes on one jar: "harsher near the bottom", "better in the bong". */
export function JarNotesModal({ batch: b, acc, onClose, onAdd, onUpdate, onDelete }: JarNotesModalProps) {
  const dirtyRef = useRef(false);
  const sub = [
    acc,
    b.product_name && b.strain_name ? b.strain_name : "",
    b.grower,
    b.purchase_date ? `bought ${shortDate(b.purchase_date)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Dialog
      size="sm"
      kicker={b.category === "edible" ? "Item notes" : "Jar notes"}
      title={batchTitle(b)}
      subtitle={sub || undefined}
      isDirty={() => dirtyRef.current}
      dirtyMessage="Discard your unsaved note?"
      onClose={onClose}
      footer={
        <>
          <span className="dlg-foot-note">
            {b.strain_id
              ? "These also show under this buy on the strain's Library page."
              : "Saved with this item in Jars."}
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <NotesLog
        notes={b.notes_log}
        onAdd={(body) => onAdd(b.id, body)}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onDirtyChange={(dirty) => {
          dirtyRef.current = dirty;
        }}
        placeholder="How's this jar? e.g. harsher near the bottom, better in the bong, great before bed."
        emptyText="No notes on this jar yet."
      />
    </Dialog>
  );
}
