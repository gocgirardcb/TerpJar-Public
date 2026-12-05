import { useEffect, useRef, useState } from "react";
import type { AddCheckInInput, Batch, CheckInTrend } from "../types/domain";
import { usePrefs } from "../prefs";
import { entriesOf } from "../tasting";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";
import { SCORE_STEPS } from "./ReviewModal";

const TRENDS: [CheckInTrend, string][] = [
  ["better", "Better"],
  ["same", "Same"],
  ["faded", "Faded"],
];

export const TREND_LABELS: Record<string, string> = {
  better: "Better than last time",
  same: "Same as last time",
  faded: "Faded since last time",
};

function daysSince(iso: string) {
  const then = new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
  return Number.isNaN(then) ? null : Math.max(0, Math.round((Date.now() - then) / 86_400_000));
}

interface CheckInFormProps {
  batch: Batch;
  onSave: (input: AddCheckInInput) => Promise<void>;
  onCancel: () => void;
  /** Offers the full five-score review instead. */
  onFullReview?: () => void;
}

/**
 * The quick re-review: one score, how it compares with last time, aroma and
 * taste tags, and a line. The last entry's tags start picked.
 */
export function CheckInForm({ batch, onSave, onCancel, onFullReview }: CheckInFormProps) {
  const prefs = usePrefs();
  const last = entriesOf(batch)[0] ?? null;
  // A first-nose entry has aroma but no score, so there is nothing to compare a trend against yet
  const lastScore = last?.overall ?? null;
  const [overall, setOverall] = useState(lastScore != null ? Math.round(lastScore * 2) / 2 : 4);
  const [trend, setTrend] = useState<CheckInTrend>(lastScore != null ? "same" : "");
  const [aromas, setAromas] = useState<string[]>(last?.aromas ?? []);
  const [tastes, setTastes] = useState<string[]>(last?.tastes ?? []);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = rootRef.current?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled])");
    first?.focus({ preventScroll: true });
  }, []);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({ batch_id: batch.id, overall_rating: overall, trend, aromas, tastes, note: note.trim() });
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the check-in.");
      setBusy(false);
    }
  }

  const days = daysSince(batch.purchase_date);
  const context = [
    batch.grower,
    `bought ${shortDate(batch.purchase_date)}`,
    days != null ? `day ${days}` : "",
    last ? `last entry ${shortDate(last.date)}` : "first entry",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      ref={rootRef}
      className="ci"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.stopPropagation();
          void save();
        }
      }}
    >
      <p className="ci-context">
        <b>Quick check-in</b> · {context}
      </p>

      <div className="ci-row">
        <span className="ci-label">Overall</span>
        <div className="steps" role="radiogroup" aria-label="Overall rating">
          {SCORE_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={overall === s}
              className={`step num ${overall === s ? "on" : ""} ${s <= overall ? "lit" : ""}`}
              onClick={() => setOverall(s)}
            >
              {Number.isInteger(s) ? s : "½"}
            </button>
          ))}
        </div>
      </div>

      {lastScore != null && (
        <div className="ci-row">
          <span className="ci-label">Since last time</span>
          <div className="segmented" role="radiogroup" aria-label="Since last time">
            {TRENDS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={trend === value}
                className={`segmented-btn ${trend === value ? "active" : ""}`}
                onClick={() => setTrend(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ci-row">
        <span className="ci-label">Aroma</span>
        <FlavorDrawer
          selected={aromas}
          onChange={setAromas}
          terpenes={batch.terpenes}
          smartFoldInitial={prefs.checkinSmartFold}
          emptyHint=""
        />
      </div>
      <div className="ci-row">
        <span className="ci-label">
          Taste
          {aromas.length > 0 && (
            <button
              type="button"
              className="linkish ci-copy"
              onClick={() => setTastes([...aromas])}
            >
              same as aroma
            </button>
          )}
        </span>
        <FlavorDrawer
          selected={tastes}
          onChange={setTastes}
          terpenes={batch.terpenes}
          smartFoldInitial={prefs.checkinSmartFold}
          emptyHint=""
        />
      </div>

      <div className="ci-row">
        <label className="ci-label" htmlFor={`ci-note-${batch.id}`}>
          One line
        </label>
        <input
          id={`ci-note-${batch.id}`}
          className="input"
          type="text"
          maxLength={300}
          placeholder="Orange peel still there, a bit harsher on the exhale…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className="ci-foot">
        {error ? (
          <span className="dlg-error" role="alert">
            {error}
          </span>
        ) : (
          <span className="lib-fine">{last ? "Your last tags are picked already." : "Ctrl+Enter saves."}</span>
        )}
        {onFullReview && (
          <button type="button" className="btn btn-sm" onClick={onFullReview}>
            Full review…
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save check-in"}
        </button>
      </div>
    </div>
  );
}
