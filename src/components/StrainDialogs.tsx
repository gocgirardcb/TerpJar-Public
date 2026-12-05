import { useState, type FormEvent } from "react";
import type { StrainReviewInput, StrainSummary } from "../types/domain";
import { EFFECT_TAGS, NEGATIVE_TAGS, formatStrainTypeLabel } from "../types/domain";
import { similarStrains } from "../strainMatch";
import { Dialog, DlgSection, Field } from "./Dialog";

const STRAIN_SCORE_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

function countLine(s: StrainSummary) {
  const notes = s.notes_log.length + s.batches.reduce((n, b) => n + b.notes_log.length, 0);
  const parts = [`${s.batch_count} ${s.batch_count === 1 ? "buy" : "buys"}`];
  if (notes) parts.push(`${notes} ${notes === 1 ? "note" : "notes"}`);
  return parts.join(" · ");
}

/* ------------------------------------------------------------------ */

interface RenameStrainModalProps {
  summary: StrainSummary;
  strains: StrainSummary[];
  onClose: () => void;
  onRename: (name: string) => Promise<void>;
  /** Renaming onto a name that already exists: fold this strain into that one instead. */
  onMergeInstead: (target: StrainSummary) => void;
}

export function RenameStrainModal({ summary, strains, onClose, onRename, onMergeInstead }: RenameStrainModalProps) {
  const [name, setName] = useState(summary.strain.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();
  const clash = strains.find(
    (s) => s.strain.id !== summary.strain.id && s.strain.name.toLowerCase() === trimmed.toLowerCase(),
  );
  const unchanged = trimmed === summary.strain.name;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || unchanged || clash) return;
    setBusy(true);
    setError(null);
    try {
      await onRename(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't rename the strain.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker="Rename strain"
      title={summary.strain.name}
      subtitle={`Every buy and note (${countLine(summary)}) keeps pointing at this strain under its new name.`}
      onSubmit={submit}
      isDirty={() => !unchanged}
      onClose={onClose}
      footer={
        <>
          {error && (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !trimmed || unchanged || Boolean(clash)}>
            {busy ? "Saving…" : "Rename"}
          </button>
        </>
      }
    >
      <Field label="New name" htmlFor="rs-name">
        <input
          id="rs-name"
          className="input"
          value={name}
          maxLength={120}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      {clash && (
        <div className="callout" role="status">
          <p>
            <b>{clash.strain.name}</b> is already in your library ({countLine(clash)}). Two strains can't share a name,
            but you can merge this one into it.
          </p>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onMergeInstead(clash)}>
            Merge into {clash.strain.name}
          </button>
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

interface MergeStrainModalProps {
  source: StrainSummary;
  strains: StrainSummary[];
  initialTargetId?: string;
  onClose: () => void;
  onMerge: (targetId: string) => Promise<void>;
}

/**
 * Folds a duplicate (usually a typo) into the right strain: buys, reviews and
 * notes all move over, then the duplicate is deleted.
 */
export function MergeStrainModal({ source, strains, initialTargetId, onClose, onMerge }: MergeStrainModalProps) {
  const others = strains.filter((s) => s.strain.id !== source.strain.id);
  const suggested = similarStrains(source.strain.name, strains, source.strain.id);
  const suggestedIds = new Set(suggested.map((s) => s.strain.id));
  const rest = others
    .filter((s) => !suggestedIds.has(s.strain.id))
    .sort((a, b) => a.strain.name.localeCompare(b.strain.name, undefined, { sensitivity: "base" }));

  const [targetId, setTargetId] = useState(initialTargetId ?? suggested[0]?.strain.id ?? "");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = others.find((s) => s.strain.id === targetId) ?? null;

  const q = query.trim().toLowerCase();
  const match = (s: StrainSummary) => !q || s.strain.name.toLowerCase().includes(q);
  const list = [...suggested.filter(match), ...rest.filter(match)];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await onMerge(target.strain.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't merge the strains.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker="Merge strain"
      title={`Merge ${source.strain.name} into…`}
      subtitle="Use this when the same strain ended up in the library twice, like a typo on a new buy."
      onSubmit={submit}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">This can't be undone.</span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !target}>
            {busy ? "Merging…" : target ? `Merge into ${target.strain.name}` : "Pick a strain"}
          </button>
        </>
      }
    >
      {others.length === 0 ? (
        <p className="lib-fine">There's no other strain in the library to merge into.</p>
      ) : (
        <>
          <Field label="Find the right strain" htmlFor="ms-q">
            <input
              id="ms-q"
              className="input"
              type="search"
              placeholder="Search the library"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="pick-list" role="radiogroup" aria-label="Strain to merge into">
            {list.length === 0 && <p className="lib-fine">No strain matches “{query.trim()}”.</p>}
            {list.map((s) => (
              <label key={s.strain.id} className={`pick ${targetId === s.strain.id ? "on" : ""}`}>
                <input
                  type="radio"
                  name="merge-target"
                  checked={targetId === s.strain.id}
                  onChange={() => setTargetId(s.strain.id)}
                />
                <span className="pick-text">
                  <b>{s.strain.name}</b>
                  <span className="muted">
                    {formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct)} · {countLine(s)}
                  </span>
                </span>
                {suggestedIds.has(s.strain.id) && <span className="badge badge-accent">Looks like a match</span>}
              </label>
            ))}
          </div>
          {target && (
            <p className="callout">
              {countLine(source) === "0 buys" ? (
                <>
                  <b>{source.strain.name}</b> has no buys. Merging moves its notes to <b>{target.strain.name}</b> and
                  removes it.
                </>
              ) : (
                <>
                  {countLine(source)} move from <b>{source.strain.name}</b> to <b>{target.strain.name}</b>, then{" "}
                  <b>{source.strain.name}</b> is removed from the library. {target.strain.name}'s own type and lineage are
                  kept.
                </>
              )}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

interface StrainReviewModalProps {
  summary: StrainSummary;
  onClose: () => void;
  /** Saves your own review of the strain; null removes it. */
  onSave: (review: StrainReviewInput | null) => Promise<void>;
}

/** Your verdict on the strain itself. Batch reviews stay on each buy and never change it. */
export function StrainReviewModal({ summary, onClose, onSave }: StrainReviewModalProps) {
  const rev = summary.strain.review;
  const batchAvg = summary.batch_avg_rating != null ? Math.round(summary.batch_avg_rating * 2) / 2 : null;
  const [score, setScore] = useState(rev?.overall_rating ?? Math.max(1, batchAvg ?? 4));
  const [rebuy, setRebuy] = useState(rev?.would_buy_again ?? summary.buy_again_count > 0);
  const [effects, setEffects] = useState<string[]>(rev?.effects ?? []);
  const [negatives, setNegatives] = useState<string[]>(rev?.negatives ?? []);
  const [notes, setNotes] = useState(rev?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [start] = useState(() => JSON.stringify([score, rebuy, effects, negatives, notes]));
  const dirty = JSON.stringify([score, rebuy, effects, negatives, notes]) !== start;

  async function run(review: StrainReviewInput | null) {
    setBusy(true);
    setError(null);
    try {
      await onSave(review);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't save the strain review.");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    run({ overall_rating: score, would_buy_again: rebuy, effects, negatives, notes: notes.trim() });
  }

  return (
    <Dialog
      size="md"
      kicker={rev ? "Edit strain review" : "Strain review"}
      title={summary.strain.name}
      subtitle="What you think of the strain itself, across every time you've had it. Batch reviews stay on each jar and don't change this."
      onSubmit={submit}
      isDirty={() => dirty}
      dirtyMessage="Discard this strain review?"
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">Ctrl+Enter saves</span>
          )}
          {rev && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Remove your strain review? The batches will speak for this strain again.")) run(null);
              }}
            >
              Remove
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : rev ? "Save review" : "Add review"}
          </button>
        </>
      }
    >
      <section className="overall">
        <div className="overall-figure">
          <span className="overall-n num">{score.toFixed(1)}</span>
          <span className="overall-of">/ 5</span>
        </div>
        <div className="overall-side">
          <b>Your score for the strain</b>
          {batchAvg != null && batchAvg !== score ? (
            <button type="button" className="linkish" onClick={() => setScore(Math.max(1, batchAvg))}>
              Use the batch average ({batchAvg.toFixed(1)})
            </button>
          ) : batchAvg != null ? (
            <span>Same as the batch average.</span>
          ) : (
            <span>No batch has been reviewed yet.</span>
          )}
        </div>
        <div className="steps" role="radiogroup" aria-label="Strain rating">
          {STRAIN_SCORE_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={score === s}
              className={`step num ${score === s ? "on" : ""} ${s <= score ? "lit" : ""}`}
              onClick={() => setScore(s)}
            >
              {Number.isInteger(s) ? s : "½"}
            </button>
          ))}
        </div>
      </section>

      <DlgSection n="01" title="Effects">
        <div className="chips">
          {EFFECT_TAGS.map((tag) => {
            const on = effects.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected" : ""}`}
                onClick={() => setEffects(on ? effects.filter((x) => x !== tag) : [...effects, tag])}
              >
                {tag}
              </button>
            );
          })}
        </div>
      </DlgSection>

      <DlgSection n="02" title="Downsides">
        <p className="fld-hint">What this strain does to you every time, not what was wrong with one jar.</p>
        <div className="chips">
          {NEGATIVE_TAGS.map((tag) => {
            const on = negatives.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected-danger" : ""}`}
                onClick={() => setNegatives(on ? negatives.filter((x) => x !== tag) : [...negatives, tag])}
              >
                {tag}
              </button>
            );
          })}
        </div>
      </DlgSection>

      <DlgSection n="03" title="Verdict">
        <div className="verdict-row">
          <span className="fld-label">Would you buy this strain again?</span>
          <div className="segmented" role="radiogroup" aria-label="Would buy this strain again">
            {(
              [
                [true, "Yes"],
                [false, "No"],
              ] as [boolean, string][]
            ).map(([v, l]) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={rebuy === v}
                className={`segmented-btn ${rebuy === v ? "active" : ""}`}
                onClick={() => setRebuy(v)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <label className="fld-label" htmlFor="sr-notes">
          What you think of it
        </label>
        <textarea
          id="sr-notes"
          className="textarea"
          rows={4}
          placeholder="My evening default. Sweet gas, heavy and calm when it's fresh…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </DlgSection>
    </Dialog>
  );
}
