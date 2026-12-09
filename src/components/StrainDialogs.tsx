import { useEffect, useImperativeHandle, useMemo, useState, type FormEvent, type ReactNode, type Ref } from "react";
import type { RebuyTier, StrainReviewInput, StrainSummary } from "../types/domain";
import {
  EFFECT_TAGS,
  NEGATIVE_TAGS,
  REBUY_TIER_LABELS,
  TIME_OF_DAY_TAGS,
  formatStrainTypeLabel,
} from "../types/domain";
import { strainClock } from "../clock";
import { getLocale, t, tn, tx } from "../i18n";
import { similarStrains } from "../strainMatch";
import { profileOf, strainNoteTags } from "../tasting";
import { Dialog, DlgSection, Field } from "./Dialog";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";
import { STRAIN_STEPS, StepBar, StepNav, type StrainStep } from "./ReviewSteps";
import { TerpFingerprint } from "./TerpFingerprint";

const STRAIN_SCORE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const REBUY_TIER_ORDER: Exclude<RebuyTier, "">[] = ["staple", "rebuy", "grower", "pass"];

function noteCount(s: StrainSummary) {
  return s.notes_log.length + s.batches.reduce((n, b) => n + b.notes_log.length, 0);
}

function countLine(s: StrainSummary) {
  const notes = noteCount(s);
  const parts = [tn(s.batch_count, "{n} buy", "{n} buys")];
  if (notes) parts.push(tn(notes, "{n} note", "{n} notes"));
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
      setError(err instanceof Error ? err.message : t("Couldn't rename the strain."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker={t("Rename strain")}
      title={summary.strain.name}
      subtitle={t("Every buy and note ({counts}) keeps pointing at this strain under its new name.", {
        counts: countLine(summary),
      })}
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
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !trimmed || unchanged || Boolean(clash)}>
            {busy ? t("Saving…") : t("Rename")}
          </button>
        </>
      }
    >
      <Field label={t("New name")} htmlFor="rs-name">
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
            {tx(
              "{name} is already in your library ({counts}). Two strains can't share a name, but you can merge this one into it.",
              { name: <b>{clash.strain.name}</b>, counts: countLine(clash) },
            )}
          </p>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onMergeInstead(clash)}>
            {t("Merge into {name}", { name: clash.strain.name })}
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
    .sort((a, b) => a.strain.name.localeCompare(b.strain.name, getLocale(), { sensitivity: "base" }));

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
      setError(err instanceof Error ? err.message : t("Couldn't merge the strains."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker={t("Merge strain")}
      title={t("Merge {name} into…", { name: source.strain.name })}
      subtitle={t("Use this when the same strain ended up in the library twice, like a typo on a new buy.")}
      onSubmit={submit}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">{t("This can't be undone.")}</span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !target}>
            {busy ? t("Merging…") : target ? t("Merge into {name}", { name: target.strain.name }) : t("Pick a strain")}
          </button>
        </>
      }
    >
      {others.length === 0 ? (
        <p className="lib-fine">{t("There's no other strain in the library to merge into.")}</p>
      ) : (
        <>
          <Field label={t("Find the right strain")} htmlFor="ms-q">
            <input
              id="ms-q"
              className="input"
              type="search"
              placeholder={t("Search the library")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="pick-list" role="radiogroup" aria-label={t("Strain to merge into")}>
            {list.length === 0 && <p className="lib-fine">{t("No strain matches “{query}”.", { query: query.trim() })}</p>}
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
                    {t(formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct))} · {countLine(s)}
                  </span>
                </span>
                {suggestedIds.has(s.strain.id) && <span className="badge badge-accent">{t("Looks like a match")}</span>}
              </label>
            ))}
          </div>
          {target && (
            <p className="callout">
              {source.batch_count === 0 && noteCount(source) === 0
                ? tx("{source} has no buys. Merging moves its notes to {target} and removes it.", {
                    source: <b>{source.strain.name}</b>,
                    target: <b>{target.strain.name}</b>,
                  })
                : tx(
                    "{counts} move from {source} to {target}, then {source} is removed from the library. {targetName}'s own type and lineage are kept.",
                    {
                      counts: countLine(source),
                      source: <b>{source.strain.name}</b>,
                      target: <b>{target.strain.name}</b>,
                      targetName: target.strain.name,
                    },
                  )}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

interface UseStrainReviewEditorOpts {
  summary: StrainSummary;
  onSave: (review: StrainReviewInput | null) => Promise<void>;
  onClose: () => void;
}

export function useStrainReviewEditor({ summary, onSave, onClose }: UseStrainReviewEditorOpts) {
  const rev = summary.strain.review;
  const batchAvg = summary.batch_avg_rating != null ? Math.round(summary.batch_avg_rating * 2) / 2 : null;
  const initTier: Exclude<RebuyTier, ""> =
    (rev?.rebuy_tier && rev.rebuy_tier in REBUY_TIER_LABELS
      ? (rev.rebuy_tier as Exclude<RebuyTier, "">)
      : rev
        ? rev.would_buy_again
          ? "rebuy"
          : "pass"
        : summary.buy_again_count > 0
          ? "rebuy"
          : "pass");

  const [score, setScore] = useState(
    // The picker has whole steps only; a 7.5 average would save with nothing highlighted
    rev?.overall_rating ?? Math.max(1, Math.round(batchAvg ?? 8)),
  );
  const [rebuyTier, setRebuyTier] = useState<Exclude<RebuyTier, "">>(initTier);
  const [timeOfDay, setTimeOfDay] = useState<string[]>(rev?.time_of_day ?? []);
  const [aromas, setAromas] = useState<string[]>(rev?.aromas ?? []);
  const [flavors, setFlavors] = useState<string[]>(rev?.flavors ?? []);
  const [effects, setEffects] = useState<string[]>(rev?.effects ?? []);
  const [negatives, setNegatives] = useState<string[]>(rev?.negatives ?? []);
  const [notes, setNotes] = useState(rev?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [start] = useState(() =>
    JSON.stringify([
      score,
      rebuyTier,
      timeOfDay,
      aromas,
      flavors,
      effects,
      negatives,
      notes,
    ]),
  );
  const dirty =
    JSON.stringify([score, rebuyTier, timeOfDay, aromas, flavors, effects, negatives, notes]) !== start;

  async function run(review: StrainReviewInput | null) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(review);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("Couldn't save the strain review."));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (busy) return;
    const wouldBuy = rebuyTier === "staple" || rebuyTier === "rebuy";
    void run({
      overall_rating: score,
      would_buy_again: wouldBuy,
      rebuy_tier: rebuyTier,
      time_of_day: timeOfDay,
      aromas,
      flavors,
      effects,
      negatives,
      notes: notes.trim(),
    });
  }

  return {
    rev,
    batchAvg,
    score,
    setScore,
    rebuyTier,
    setRebuyTier,
    timeOfDay,
    setTimeOfDay,
    aromas,
    setAromas,
    flavors,
    setFlavors,
    effects,
    setEffects,
    negatives,
    setNegatives,
    notes,
    setNotes,
    busy,
    confirmRemove,
    setConfirmRemove,
    error,
    dirty,
    run,
    save,
  };
}

export type StrainReviewEditorState = ReturnType<typeof useStrainReviewEditor>;

export function StrainReviewFooter({
  editor,
  onCancel,
  stepIndex,
  onStep,
}: {
  editor: StrainReviewEditorState;
  onCancel: () => void;
  stepIndex?: number;
  onStep?: (index: number) => void;
}) {
  const lastStep = stepIndex === undefined || stepIndex >= STRAIN_STEPS.length - 1;
  if (editor.confirmRemove) {
    return (
      <>
        <span className="dlg-error">{t("Remove your strain review? Batches will speak for it again.")}</span>
        <button
          type="button"
          className="btn"
          disabled={editor.busy}
          onClick={() => editor.setConfirmRemove(false)}
        >
          {t("Keep review")}
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={editor.busy}
          onClick={() => void editor.run(null)}
        >
          {editor.busy ? t("Removing…") : t("Yes, remove")}
        </button>
      </>
    );
  }
  return (
    <>
      {editor.error ? (
        <span className="dlg-error" role="alert">
          {editor.error}
        </span>
      ) : (
        <span className="dlg-foot-note">{t("Ctrl+Enter saves")}</span>
      )}
      {editor.rev && (
        <button
          type="button"
          className="btn btn-danger"
          disabled={editor.busy}
          onClick={() => editor.setConfirmRemove(true)}
        >
          {t("Remove")}
        </button>
      )}
      <button type="button" className="btn" onClick={onCancel}>
        {t("Cancel")}
      </button>
      {stepIndex !== undefined && onStep && (
        <StepNav count={STRAIN_STEPS.length} index={stepIndex} onGo={onStep} />
      )}
      <button type="submit" className={`btn ${lastStep ? "btn-primary" : ""}`} disabled={editor.busy}>
        {editor.busy ? t("Saving…") : editor.rev ? t("Save strain review") : t("Add strain review")}
      </button>
    </>
  );
}

export function StrainReviewBody({
  summary,
  editor,
  onOpenBatch,
  step,
}: {
  summary: StrainSummary;
  editor: StrainReviewEditorState;
  onOpenBatch?: (batchId: string) => void;
  /** Shows one step of the review at a time. */
  step?: StrainStep;
}) {
  const on = (s: StrainStep) => step === undefined || step === s;
  // In steps the step bar already says what is asked, so the numbered headings go
  const Sec = ({ n, title, children }: { n: string; title: string; children: ReactNode }) =>
    step === undefined ? (
      <DlgSection n={n} title={title}>
        {children}
      </DlgSection>
    ) : (
      <div className="rv-step-pane">{children}</div>
    );
  const clockModel = useMemo(() => strainClock(summary.batches), [summary.batches]);
  const terps = useMemo(
    () =>
      profileOf(summary.batches)
        .filter((terp) => terp.pct > 0)
        .sort((a, b) => b.pct - a.pct)
        .slice(0, 4),
    [summary.batches],
  );
  const commonPalate = useMemo(() => strainNoteTags(summary), [summary]);

  function toggleTag(list: string[], setList: (next: string[]) => void, tag: string) {
    setList(list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag]);
  }

  return (
    <>
      {on("palate") && (
      <section className="sr-dossier">
        <div className="sr-dossier-clock">
          <TerpFingerprint model={clockModel} size={84} labels={false} weight />
        </div>
        <div className="sr-dossier-info">
          <div className="sr-dossier-meta">
            <span className={`badge badge-${summary.strain.strain_type}`}>
              {t(formatStrainTypeLabel(summary.strain.strain_type, summary.strain.sativa_pct))}
            </span>
            {summary.strain.lineage && <span className="muted">{summary.strain.lineage}</span>}
            <span className="muted num">
              {tn(summary.batch_count, "{n} buy", "{n} buys")}
            </span>
            {editor.batchAvg != null && (
              <span className="muted num">{t("Batch avg {n}", { n: editor.batchAvg.toFixed(1) })}</span>
            )}
          </div>
          {terps.length > 0 && (
            <div className="sr-dossier-terps">
              {terps.map((terp) => (
                <span key={terp.name} className="sr-terp-pill num">
                  {t(terp.name)} {terp.pct.toFixed(2)}%
                </span>
              ))}
            </div>
          )}
          {(commonPalate.aromas.length > 0 || commonPalate.tastes.length > 0) && (
            <div className="sr-dossier-palate">
              {commonPalate.aromas.length > 0 && (
                <span>
                  <b>{t("Jar aroma:")}</b> {commonPalate.aromas.slice(0, 4).map((tag) => t(tag)).join(", ")}
                </span>
              )}
              {commonPalate.tastes.length > 0 && (
                <span>
                  <b>{t("Jar taste:")}</b> {commonPalate.tastes.slice(0, 4).map((tag) => t(tag)).join(", ")}
                </span>
              )}
            </div>
          )}
          {summary.batches.length > 0 && (
            <div className="sr-buys">
              {summary.batches.slice(0, 5).map((b) => {
                const label = `${shortDate(b.purchase_date)}${b.grower ? ` · ${b.grower}` : ""}${b.review ? ` · ${b.review.overall_rating.toFixed(1)}★` : ""}`;
                return onOpenBatch ? (
                  <button
                    key={b.id}
                    type="button"
                    className="sr-buy-pill"
                    onClick={() => onOpenBatch(b.id)}
                  >
                    {label}
                  </button>
                ) : (
                  <span key={b.id} className="sr-buy-pill">
                    {label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </section>
      )}

      {on("score") && (
      <>
      <section className="overall">
        <div className="overall-figure">
          <span className="overall-n num">{editor.score.toFixed(1)}</span>
          <span className="overall-of">/ 10</span>
        </div>
        <div className="overall-side">
          <b>{t("Your score for the strain")}</b>
          {editor.batchAvg != null && editor.batchAvg !== editor.score ? (
            <button
              type="button"
              className="linkish"
              onClick={() => editor.setScore(Math.max(1, editor.batchAvg!))}
            >
              {t("Use the batch average ({n})", { n: editor.batchAvg.toFixed(1) })}
            </button>
          ) : editor.batchAvg != null ? (
            <span>{t("Same as the batch average.")}</span>
          ) : (
            <span>{t("No batch has been reviewed yet.")}</span>
          )}
        </div>
        <div className="steps" role="radiogroup" aria-label={t("Strain rating")}>
          {STRAIN_SCORE_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={Math.abs(editor.score - s) < 0.01}
              className={`step num ${Math.abs(editor.score - s) < 0.01 ? "on" : ""} ${s <= editor.score ? "lit" : ""}`}
              onClick={() => editor.setScore(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </section>
      </>
      )}

      {on("score") && Sec({ n: "01", title: t("Verdict & time of day"), children: (
        <>
        <div className="sr-tiers" role="radiogroup" aria-label={t("Rebuy tier")}>
          {REBUY_TIER_ORDER.map((tier) => {
            const info = REBUY_TIER_LABELS[tier];
            const active = editor.rebuyTier === tier;
            return (
              <button
                key={tier}
                type="button"
                role="radio"
                aria-checked={active}
                className={`sr-tier-btn ${active ? "active" : ""}`}
                onClick={() => editor.setRebuyTier(tier)}
              >
                <strong>{t(info.label)}</strong>
                <span>{t(info.hint)}</span>
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: 12 }}>
          <span className="fld-label">{t("Best time of day")}</span>
          <div className="chips">
            {TIME_OF_DAY_TAGS.map((tod) => {
              const on = editor.timeOfDay.includes(tod);
              return (
                <button
                  key={tod}
                  type="button"
                  aria-pressed={on}
                  className={`chip ${on ? "selected" : ""}`}
                  onClick={() => toggleTag(editor.timeOfDay, editor.setTimeOfDay, tod)}
                >
                  {t(tod)}
                </button>
              );
            })}
          </div>
        </div>
        </>
      ) })}

      {on("palate") && Sec({ n: "02", title: t("Signature palate"), children: (
        <>
        <div className="fld-head-row">
          <span className="fld-label">{t("Signature aroma")}</span>
          <span className="fld-head-actions">
            {commonPalate.aromas.length > 0 && editor.aromas.length === 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => editor.setAromas(commonPalate.aromas)}
              >
                {t("Pull from jars")}
              </button>
            )}
            {editor.aromas.length > 0 && (
              <button type="button" className="linkish fld-act" onClick={() => editor.setAromas([])}>
                {t("Clear")}
              </button>
            )}
          </span>
        </div>
        <FlavorDrawer selected={editor.aromas} onChange={editor.setAromas} terpenes={terps} />

        <div className="fld-head-row" style={{ marginTop: 12 }}>
          <span className="fld-label">{t("Signature taste")}</span>
          <span className="fld-head-actions">
            {editor.aromas.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => editor.setFlavors([...editor.aromas])}
              >
                {t("Same as aroma")}
              </button>
            )}
            {commonPalate.tastes.length > 0 && editor.flavors.length === 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => editor.setFlavors(commonPalate.tastes)}
              >
                {t("Pull from jars")}
              </button>
            )}
            {editor.flavors.length > 0 && (
              <button type="button" className="linkish fld-act" onClick={() => editor.setFlavors([])}>
                {t("Clear")}
              </button>
            )}
          </span>
        </div>
        <FlavorDrawer selected={editor.flavors} onChange={editor.setFlavors} terpenes={terps} />
        </>
      ) })}

      {on("effects") && Sec({ n: "03", title: t("Effects & downsides"), children: (
        <>
        <span className="fld-label">{t("Effects")}</span>
        <div className="chips">
          {EFFECT_TAGS.map((tag) => {
            const on = editor.effects.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected" : ""}`}
                onClick={() => toggleTag(editor.effects, editor.setEffects, tag)}
              >
                {t(tag)}
              </button>
            );
          })}
        </div>
        <p className="fld-hint" style={{ marginTop: 12 }}>
          {t("Recurring downsides across batches (jar-only cure or trim flaws belong on the batch review).")}
        </p>
        <div className="chips">
          {NEGATIVE_TAGS.map((tag) => {
            const on = editor.negatives.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected-danger" : ""}`}
                onClick={() => toggleTag(editor.negatives, editor.setNegatives, tag)}
              >
                {t(tag)}
              </button>
            );
          })}
        </div>
        </>
      ) })}

      {on("note") && Sec({ n: "04", title: t("Overall impression"), children: (
        <>
        <label className="fld-label" htmlFor="sr-notes">
          {t("What you think of {name}", { name: summary.strain.name })}
        </label>
        <textarea
          id="sr-notes"
          className="textarea"
          rows={3}
          placeholder={t("Evening staple. Sweet gas, calm heavy drop when the cure is fresh…")}
          value={editor.notes}
          onChange={(e) => editor.setNotes(e.target.value)}
        />
        </>
      ) })}
    </>
  );
}

export interface StrainReviewPanelState {
  busy: boolean;
  error: string | null;
  dirty: boolean;
  hasReview: boolean;
  confirmRemove: boolean;
}

export interface StrainReviewPanelHandle {
  submit: () => void;
  startRemove: () => void;
  cancelRemove: () => void;
  confirmDelete: () => void;
}

export function StrainReviewPanel({
  summary,
  onSave,
  onClose,
  onOpenBatch,
  onStateChange,
  panelRef,
  step,
}: {
  step?: StrainStep;
  summary: StrainSummary;
  onSave: (review: StrainReviewInput | null) => Promise<void>;
  onClose: () => void;
  onOpenBatch?: (batchId: string) => void;
  onStateChange?: (state: StrainReviewPanelState) => void;
  panelRef?: Ref<StrainReviewPanelHandle>;
}) {
  const editor = useStrainReviewEditor({ summary, onSave, onClose });

  useEffect(() => {
    onStateChange?.({
      busy: editor.busy,
      error: editor.error,
      dirty: editor.dirty,
      hasReview: Boolean(editor.rev),
      confirmRemove: editor.confirmRemove,
    });
  }, [editor.busy, editor.error, editor.dirty, editor.rev, editor.confirmRemove, onStateChange]);

  useImperativeHandle(panelRef, () => ({
    submit: () => editor.save(),
    startRemove: () => editor.setConfirmRemove(true),
    cancelRemove: () => editor.setConfirmRemove(false),
    confirmDelete: () => void editor.run(null),
  }));

  return <StrainReviewBody summary={summary} editor={editor} onOpenBatch={onOpenBatch} step={step} />;
}

interface StrainReviewModalProps {
  summary: StrainSummary;
  onClose: () => void;
  /** Saves your own review of the strain; null removes it. */
  onSave: (review: StrainReviewInput | null) => Promise<void>;
}

/** Your verdict on the strain itself. Batch reviews stay on each buy and never change it. */
export function StrainReviewModal({
  summary,
  onClose,
  onSave,
}: StrainReviewModalProps) {
  const editor = useStrainReviewEditor({ summary, onSave, onClose });
  const [stepIndex, setStepIndex] = useState(0);

  function submit(e: FormEvent) {
    e.preventDefault();
    editor.save();
  }

  return (
    <Dialog
      size="lg"
      kicker={editor.rev ? t("Edit strain review") : t("Strain review")}
      title={summary.strain.name}
      subtitle={t("Across every buy of this cultivar. Batch reviews stay on each jar and never alter this verdict.")}
      onSubmit={submit}
      isDirty={() => editor.dirty}
      dirtyMessage={t("Discard this strain review?")}
      onClose={onClose}
      footer={<StrainReviewFooter editor={editor} onCancel={onClose} stepIndex={stepIndex} onStep={setStepIndex} />}
    >
      <StepBar steps={STRAIN_STEPS} index={stepIndex} onGo={setStepIndex} />
      <StrainReviewBody summary={summary} editor={editor} step={STRAIN_STEPS[stepIndex].key} />
    </Dialog>
  );
}

