import { useEffect, useMemo, useRef, useState } from "react";
import type { AppSettings, Batch, UpsertReviewInput } from "../types/domain";
import {
  CONDITION_SECTION_COPY,
  EFFECT_TAGS,
  NEGATIVE_TAGS,
  batchTitle,
  conditionTagsForCategory,
  formatConcentrateKind,
  hasConcentrateKind,
  isConditionTag,
} from "../types/domain";
import { entriesOf } from "../tasting";
import { Dialog, DlgSection } from "./Dialog";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";

interface ReviewModalProps {
  batch: Batch;
  settings?: AppSettings;
  onClose: () => void;
  onSave: (input: UpsertReviewInput) => Promise<void>;
}

export const SCORE_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const VERDICTS: [number, string][] = [
  [4.75, "Exceptional"],
  [4.25, "Excellent"],
  [3.75, "Very good"],
  [3.25, "Good"],
  [2.75, "Fine"],
  [2.0, "Disappointing"],
  [0, "Poor"],
];

function verdict(score: number) {
  return VERDICTS.find(([min]) => score >= min)?.[1] ?? "";
}

function ScoreRow({ label, hint, value, onChange }: { label: string; hint: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="score-row">
      <span className="score-label">
        {label}
        <small>{hint}</small>
      </span>
      <input
        type="range"
        min={1}
        max={5}
        step={0.5}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="score-range"
        style={{ "--fill": `${((value - 1) / 4) * 100}%` } as React.CSSProperties}
        aria-label={label}
      />
      <span className="score-val num">{value.toFixed(1)}</span>
    </div>
  );
}

export function TagGroup({
  tags,
  selected,
  tone,
  onToggle,
}: {
  tags: readonly string[];
  selected: string[];
  tone?: "warn" | "danger";
  onToggle: (tag: string) => void;
}) {
  const onClass = tone === "danger" ? "selected-danger" : tone === "warn" ? "selected-amber" : "selected";
  return (
    <div className="chips">
      {tags.map((tag) => {
        const on = selected.includes(tag);
        return (
          <button key={tag} type="button" aria-pressed={on} className={`chip ${on ? onClass : ""}`} onClick={() => onToggle(tag)}>
            {tag}
          </button>
        );
      })}
    </div>
  );
}

export function ReviewModal({ batch, settings, onClose, onSave }: ReviewModalProps) {
  const rev = batch.review;
  const [flavor, setFlavor] = useState(rev?.flavor_score ?? 4.0);
  const [potency, setPotency] = useState(rev?.potency_score ?? 4.0);
  const [smoothness, setSmoothness] = useState(rev?.smoothness_score ?? 4.0);
  const [bagAppeal, setBagAppeal] = useState(rev?.bag_appeal_score ?? 4.0);
  const [valueScore, setValueScore] = useState(rev?.value_score ?? 4.0);
  const initialAverage = rev
    ? Math.round(
        ((rev.flavor_score + rev.potency_score + rev.smoothness_score + rev.bag_appeal_score + rev.value_score) / 5) *
          2,
      ) / 2
    : 4.0;
  const [overall, setOverall] = useState(rev?.overall_rating ?? 4.0);
  const [overallManual, setOverallManual] = useState(() =>
    Boolean(rev && Math.abs(rev.overall_rating - initialAverage) > 0.01),
  );
  const [effects, setEffects] = useState<string[]>(rev?.effects ?? []);
  // A new review starts from the aroma logged on opening the bag; taste is asked here for the first time
  const firstNose = useMemo(
    () => (rev ? null : entriesOf(batch).filter((e) => e.kind === "nose" && e.aromas.length > 0).at(-1) ?? null),
    [rev, batch],
  );
  const [aromas, setAromas] = useState<string[]>(rev?.aromas ?? firstNose?.aromas ?? []);
  const [flavors, setFlavors] = useState<string[]>(rev?.flavors ?? []);
  // A new review starts from the bud problems noted on the buy
  const [negatives, setNegatives] = useState<string[]>(rev?.negatives ?? batch.bud_flaws ?? []);
  const [wouldBuyAgain, setWouldBuyAgain] = useState(rev?.would_buy_again ?? true);
  const [notes, setNotes] = useState(rev?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const average = Math.round(((flavor + potency + smoothness + bagAppeal + valueScore) / 5) * 2) / 2;

  useEffect(() => {
    if (!overallManual) setOverall(average);
  }, [average, overallManual]);

  const snapshot = JSON.stringify([flavor, potency, smoothness, bagAppeal, valueScore, overall, effects, aromas, flavors, negatives, wouldBuyAgain, notes]);
  const initialSnapshot = useRef(snapshot);

  function toggle(list: string[], setList: (next: string[]) => void, tag: string) {
    setList(list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        batch_id: batch.id,
        overall_rating: overall,
        flavor_score: flavor,
        potency_score: potency,
        smoothness_score: smoothness,
        bag_appeal_score: bagAppeal,
        value_score: valueScore,
        effects,
        aromas,
        flavors,
        negatives,
        would_buy_again: wouldBuyAgain,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the review.");
    } finally {
      setBusy(false);
    }
  }

  const isEdible = batch.category === "edible";
  const isCart = batch.category === "cart";
  const isConcentrate = batch.category === "concentrate";
  const sub = [
    batch.product_name && batch.strain_name ? batch.strain_name : "",
    hasConcentrateKind(batch.category) && batch.concentrate_kind
      ? formatConcentrateKind(batch.concentrate_kind)
      : "",
    batch.grower,
    batch.purchase_date ? `bought ${shortDate(batch.purchase_date)}` : "",
    batch.thc_pct != null
      ? `${batch.thc_pct}% THC`
      : isEdible && batch.initial_amount > 0
        ? `${Math.round(batch.initial_amount)} ${batch.unit}`
        : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const conditionTags = useMemo(() => {
    const base = [...conditionTagsForCategory(batch.category, settings)];
    const hitNegSet = new Set<string>(NEGATIVE_TAGS);
    for (const f of [...(batch.bud_flaws ?? []), ...negatives]) {
      if (!base.includes(f) && (isConditionTag(f) || !hitNegSet.has(f))) {
        base.push(f);
      }
    }
    return base;
  }, [batch.category, batch.bud_flaws, negatives, settings]);

  const conditionSet = useMemo(() => new Set(conditionTags), [conditionTags]);
  const downsideTags = useMemo(
    () =>
      NEGATIVE_TAGS.filter((t) => {
        if (conditionSet.has(t)) return false;
        if (isEdible && (t === "Harsh Smoke" || t === "Muted Terps") && !negatives.includes(t)) {
          return false;
        }
        return true;
      }),
    [conditionSet, isEdible, negatives],
  );
  const showConditionDownsides = conditionTags.length > 0;

  return (
    <Dialog
      size="md"
      kicker={rev ? "Edit review" : "Review"}
      title={batchTitle(batch)}
      subtitle={sub || undefined}
      onSubmit={handleSubmit}
      isDirty={() => snapshot !== initialSnapshot.current}
      dirtyMessage="Discard this review?"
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
          <span className="overall-n num">{overall.toFixed(1)}</span>
          <span className="overall-of">/ 5</span>
        </div>
        <div className="overall-side">
          <b>{verdict(overall)}</b>
          {overallManual && overall !== average ? (
            <button type="button" className="linkish" onClick={() => setOverallManual(false)}>
              Set by you · use the scorecard average ({average.toFixed(1)})
            </button>
          ) : (
            <span>Averaged from the scorecard below. Pick a score to set it yourself.</span>
          )}
        </div>
        <div className="steps" role="radiogroup" aria-label="Overall rating">
          {SCORE_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={overall === s}
              className={`step num ${overall === s ? "on" : ""} ${s <= overall ? "lit" : ""}`}
              onClick={() => {
                setOverallManual(true);
                setOverall(s);
              }}
            >
              {Number.isInteger(s) ? s : "½"}
            </button>
          ))}
        </div>
      </section>

      <DlgSection n="01" title="Scorecard">
        <div className="scorecard">
          <ScoreRow
            label={isEdible ? "Taste & flavour" : "Flavour & terps"}
            hint={isEdible ? "taste and texture" : "aroma and taste together"}
            value={flavor}
            onChange={setFlavor}
          />
          <ScoreRow label="Potency" hint="strength for the dose" value={potency} onChange={setPotency} />
          <ScoreRow
            label={isEdible ? "Onset & feel" : isCart ? "Draw & smoothness" : "Smoothness"}
            hint={
              isEdible
                ? "how cleanly it comes on"
                : isCart
                  ? "airflow, throat hit"
                  : isConcentrate
                    ? "melt, vapor harshness"
                    : "burn, harshness"
            }
            value={smoothness}
            onChange={setSmoothness}
          />
          <ScoreRow
            label={
              isEdible
                ? "Consistency"
                : isCart
                  ? "Hardware & oil"
                  : isConcentrate
                    ? "Jar appeal"
                    : "Bag appeal"
            }
            hint={
              isEdible
                ? "even dosing, finish"
                : isCart
                  ? "build, oil clarity, fill"
                  : isConcentrate
                    ? "colour, texture, melt"
                    : "look, trim, cure"
            }
            value={bagAppeal}
            onChange={setBagAppeal}
          />
          <ScoreRow label="Value" hint="for what you paid" value={valueScore} onChange={setValueScore} />
        </div>
      </DlgSection>

      <DlgSection n="02" title="Effects">
        <TagGroup tags={EFFECT_TAGS} selected={effects} onToggle={(t) => toggle(effects, setEffects, t)} />
      </DlgSection>

      <DlgSection n="03" title={isEdible && batch.terpenes.length === 0 && aromas.length === 0 ? "Taste" : "Aroma & taste"}>
        {(!isEdible || batch.terpenes.length > 0 || aromas.length > 0) && (
          <>
            <div className="fld-head-row">
              <span className="fld-label">{isEdible ? "Aroma" : "Aroma · the nose, out of the jar"}</span>
              {aromas.length > 0 && (
                <button type="button" className="linkish fld-act" onClick={() => setAromas([])}>
                  Clear
                </button>
              )}
            </div>
            {firstNose && (
              <p className="fld-hint">
                Started from your first nose on {shortDate(firstNose.date)}. Change it if the jar smells different now.
              </p>
            )}
            <FlavorDrawer selected={aromas} onChange={setAromas} terpenes={batch.terpenes} />
          </>
        )}

        <div className="fld-head-row" style={(!isEdible || batch.terpenes.length > 0 || aromas.length > 0) ? { marginTop: 14 } : undefined}>
          <span className="fld-label">{isEdible ? "Taste" : "Taste · on the inhale and exhale"}</span>
          <span className="fld-head-actions">
            {aromas.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => setFlavors([...aromas])}>
                Same as aroma
              </button>
            )}
            {flavors.length > 0 && (
              <button type="button" className="linkish fld-act" onClick={() => setFlavors([])}>
                Clear
              </button>
            )}
          </span>
        </div>
        <FlavorDrawer selected={flavors} onChange={setFlavors} terpenes={batch.terpenes} />
      </DlgSection>

      <DlgSection n="04" title="Downsides">
        {showConditionDownsides && (
          <>
            <span className="fld-label">{CONDITION_SECTION_COPY[batch.category].reviewLabel}</span>
            <TagGroup tags={conditionTags} selected={negatives} tone="danger" onToggle={(t) => toggle(negatives, setNegatives, t)} />
          </>
        )}
        <span className="fld-label" style={showConditionDownsides ? { display: "block", marginTop: 14 } : undefined}>
          How it hit
        </span>
        <TagGroup tags={downsideTags} selected={negatives} tone="danger" onToggle={(t) => toggle(negatives, setNegatives, t)} />
      </DlgSection>

      <DlgSection n="05" title="Verdict">
        <div className="verdict-row">
          <span className="fld-label">Would you buy it again?</span>
          <div className="segmented" role="radiogroup" aria-label="Would buy again">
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
                aria-checked={wouldBuyAgain === v}
                className={`segmented-btn ${wouldBuyAgain === v ? "active" : ""}`}
                onClick={() => setWouldBuyAgain(v)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <label className="fld-label" htmlFor="rv-notes">
          Tasting notes
        </label>
        <textarea
          id="rv-notes"
          className="textarea"
          rows={4}
          placeholder={
            isEdible
              ? "Clean tart cherry taste, kicked in around 45 minutes, steady body high with no grogginess…"
              : isCart
                ? "Smooth ceramic draw, clean live-rosin citrus taste all the way through, no clogging…"
                : isConcentrate
                  ? "Clean puddle on the quartz at low temp, loud tropical terps on the exhale, heavy behind the eyes…"
                  : "White ash, loud gassy nose out of the jar, heavy behind the eyes after two rips…"
          }
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </DlgSection>
    </Dialog>
  );
}
