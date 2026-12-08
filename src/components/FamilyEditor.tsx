import { useState, type FormEvent } from "react";
import type { TerpeneFamilyDef, TerpeneLayout } from "../types/domain";
import { CLOCK_TERPENES, TERPENE_FAMILIES, TERPENE_INFO, builtinFamilyColor, isDefaultLayout } from "../types/domain";
import { Dialog } from "./Dialog";
import { t, tn } from "../i18n";

interface FamilyEditorProps {
  onClose: () => void;
  /** Saves the smell families and clock spokes; null puts the defaults back. */
  onSave: (layout: TerpeneLayout | null) => Promise<void>;
}

/** A colour input needs a hex, so the app's own colour is read off the stylesheet. */
function hexOf(color: string): string {
  const v = /^var\((--[\w-]+)\)$/.exec(color);
  const raw = v ? getComputedStyle(document.documentElement).getPropertyValue(v[1]).trim() : color;
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : "#8f8f88";
}

/** Rename, recolour, reorder, add and remove the smell families drawn around the clock. */
export function FamilyEditor({ onClose, onSave }: FamilyEditorProps) {
  const [start] = useState<TerpeneFamilyDef[]>(() => TERPENE_FAMILIES.map((f) => ({ ...f })));
  const [rows, setRows] = useState<TerpeneFamilyDef[]>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usedBy = (id: string) => Object.values(TERPENE_INFO).filter((info) => info.family === id).length;
  const dirty = JSON.stringify(rows) !== JSON.stringify(start);
  const labels = rows.map((f) => f.label.trim().toLowerCase());
  const problem = labels.some((l) => !l)
    ? t("Every family needs a name.")
    : new Set(labels).size !== labels.length
      ? t("Two families share a name.")
      : null;

  const patch = (i: number, p: Partial<TerpeneFamilyDef>) => setRows((r) => r.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, by: number) =>
    setRows((r) => {
      const next = [...r];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || problem) return;
    if (!dirty) return onClose();
    setBusy(true);
    setError(null);
    try {
      const layout = { families: rows.map((f) => ({ ...f, label: f.label.trim() })), clock: [...CLOCK_TERPENES] };
      await onSave(isDefaultLayout(layout) ? null : layout);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("Couldn't save the families."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="md"
      kicker={t("Smell families")}
      title={t("Edit families")}
      subtitle={t(
        "The arcs around the clock. A terpene's family decides its arc, where it is listed, and its colour when it has none of its own.",
      )}
      onSubmit={submit}
      isDirty={() => dirty}
      onClose={onClose}
      footer={
        <>
          <span className={error || problem ? "dlg-error" : "dlg-foot-note"} role={error || problem ? "alert" : undefined}>
            {error ?? problem ?? ""}
          </span>
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || Boolean(problem)}>
            {busy ? t("Saving…") : t("Save")}
          </button>
        </>
      }
    >
      <div className="tfam-list">
        {rows.map((f, i) => {
          const used = usedBy(f.id);
          return (
            <div key={f.id} className="tfam-row">
              <input
                type="color"
                value={f.color ?? hexOf(builtinFamilyColor(f.id))}
                aria-label={f.label ? t("Colour of the {name} family", { name: t(f.label) }) : t("Colour of this family")}
                onChange={(e) => patch(i, { color: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={!f.color}
                title={t("Put this family's colour back")}
                aria-label={
                  f.label
                    ? t("Reset the colour of the {name} family", { name: t(f.label) })
                    : t("Reset the colour of this family")
                }
                onClick={() => patch(i, { color: null })}
              >
                ↺
              </button>
              <input
                className="input"
                value={f.label}
                maxLength={40}
                placeholder={t("Family name")}
                aria-label={t("Family name")}
                onChange={(e) => patch(i, { label: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={i === 0}
                aria-label={t("Move earlier on the clock")}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={i === rows.length - 1}
                aria-label={t("Move later on the clock")}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={used > 0 || rows.length < 2}
                title={used > 0 ? tn(used, "{n} terpene uses it", "{n} terpenes use it") : undefined}
                onClick={() => setRows((r) => r.filter((_, j) => j !== i))}
              >
                {t("Delete")}
              </button>
            </div>
          );
        })}
      </div>
      <p className="tfam-add">
        <button
          type="button"
          className="btn btn-sm"
          disabled={rows.length >= 12}
          onClick={() => setRows((r) => [...r, { id: `f${Date.now().toString(36)}`, label: "", color: null }])}
        >
          {t("+ Add a family")}
        </button>
      </p>
      <p className="lib-fine">
        {t(
          "The order here is the order around the clock, starting at 12. A picked colour is used in both light and dark mode. A family can be deleted once no terpene uses it.",
        )}
      </p>
    </Dialog>
  );
}
