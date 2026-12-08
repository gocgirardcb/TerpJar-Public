import { useEffect, useId, useState } from "react";
import type { NoteEntry } from "../types/domain";
import { clockTime, formatDate } from "../prefs";
import { t } from "../i18n";

/** "Dec 2, 2026 · 21:42", in the chosen date style and clock. */
export function noteStamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${formatDate(d)} · ${clockTime(d)}`;
}

interface NotesLogProps {
  notes: NoteEntry[];
  onAdd: (body: string) => Promise<void>;
  onUpdate: (id: string, body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  placeholder: string;
  /** Shown under the box while there are no notes yet. */
  emptyText?: string;
  onDirtyChange?: (dirty: boolean) => void;
}

/** A dated note log: add a note on top, edit or delete any entry. Newest first. */
export function NotesLog({ notes, onAdd, onUpdate, onDelete, placeholder, emptyText, onDirtyChange }: NotesLogProps) {
  const inputId = useId();
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  useEffect(() => {
    const editedOriginal = editingId ? notes.find((n) => n.id === editingId)?.body ?? "" : "";
    const isDirty = draft.trim().length > 0 || (editingId !== null && editDraft.trim() !== editedOriginal.trim());
    onDirtyChange?.(isDirty);
  }, [draft, editingId, editDraft, notes, onDirtyChange]);

  async function add() {
    const body = draft.trim();
    if (!body || saving) return;
    setSaving(true);
    try {
      await onAdd(body);
      setDraft("");
    } catch {
      // the caller already showed the error; keep the draft so nothing is lost
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(id: string) {
    const body = editDraft.trim();
    if (!body) return;
    setSaving(true);
    try {
      await onUpdate(id, body);
      setEditingId(null);
    } catch {
      // keep editing
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="notes-log">
      <div className="notes-add">
        <label htmlFor={inputId} className="sr-only">
          {t("New note")}
        </label>
        <textarea
          id={inputId}
          className="textarea"
          rows={2}
          maxLength={4000}
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              // Inside a dialog Ctrl+Enter would otherwise reach the dialog's own handler
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
        />
        <div className="notes-add-actions">
          <span className="lib-fine">{t("Ctrl+Enter adds it. Each note keeps its date.")}</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={add} disabled={saving || !draft.trim()}>
            {saving && !editingId ? t("Adding…") : t("Add note")}
          </button>
        </div>
      </div>

      {notes.length === 0 ? (
        emptyText ? <p className="lib-fine">{emptyText}</p> : null
      ) : (
        <ol className="notes-list">
          {notes.map((n) => {
            const edited = n.updated_at && n.updated_at !== n.created_at;
            return (
              <li key={n.id} className="note">
                <div className="note-head">
                  <time className="note-date num" dateTime={n.created_at}>
                    {noteStamp(n.created_at)}
                  </time>
                  {edited && (
                    <span className="note-edited" title={t("Edited {when}", { when: noteStamp(n.updated_at) })}>
                      {t("edited")}
                    </span>
                  )}
                  {editingId !== n.id && (
                    <span className="note-actions">
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          setEditingId(n.id);
                          setEditDraft(n.body);
                        }}
                      >
                        {t("Edit")}
                      </button>
                      <button
                        type="button"
                        className="link-btn danger"
                        onClick={() => {
                          if (window.confirm(t("Delete this note?"))) onDelete(n.id).catch(() => {});
                        }}
                      >
                        {t("Delete")}
                      </button>
                    </span>
                  )}
                </div>
                {editingId === n.id ? (
                  <div className="note-edit">
                    <textarea
                      className="textarea"
                      rows={3}
                      maxLength={4000}
                      aria-label={t("Edit note")}
                      value={editDraft}
                      autoFocus
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          e.stopPropagation();
                          saveEdit(n.id);
                        }
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                    />
                    <div className="notes-add-actions">
                      <button type="button" className="btn btn-sm" onClick={() => setEditingId(null)} disabled={saving}>
                        {t("Cancel")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => saveEdit(n.id)}
                        disabled={saving || !editDraft.trim()}
                      >
                        {saving ? t("Saving…") : t("Save")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="note-body">{n.body}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
