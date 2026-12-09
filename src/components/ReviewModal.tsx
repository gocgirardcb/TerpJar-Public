import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type {
  AddCheckInInput,
  AppSettings,
  Batch,
  CheckIn,
  LogHitInput,
  Review,
  StrainReviewInput,
  StrainSummary,
  TrichomeCheck,
  UpdateCheckInInput,
  UpsertReviewInput,
} from "../types/domain";
import {
  CONDITION_SECTION_COPY,
  EFFECT_TAGS,
  NEGATIVE_TAGS,
  batchTitle,
  conditionTagsForCategory,
  formatConcentrateKind,
  hasConcentrateKind,
  isConditionTag,
  trichomeCheckOrNull,
} from "../types/domain";
import { t } from "../i18n";
import { entriesOf } from "../tasting";
import {
  CheckInForm,
  SCORE_STEPS,
  type CheckInFormHandle,
  type CheckInFormStateSummary,
  type SeshMixDraft,
} from "./CheckInForm";
import { Dialog } from "./Dialog";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";
import { SESH_STEPS, STRAIN_STEPS, StepBar, StepNav, batchStepsFor } from "./ReviewSteps";
import {
  StrainReviewPanel,
  type StrainReviewPanelHandle,
  type StrainReviewPanelState,
} from "./StrainDialogs";
import { EMPTY_TRICHOMES, TrichomeStep } from "./TrichomeStep";

export type ReviewDialogMode = "sesh" | "batch" | "strain";

// Presets fill the free-text label, so they are written in the language of the page.
const CHECKPOINT_PRESETS = [t("Fresh crack"), t("Mid jar"), t("2 weeks cured"), t("Bottom of jar"), t("Revisit")];

const VERDICTS: [number, string][] = [
  [9.5, t("Exceptional")],
  [8.5, t("Excellent")],
  [7.5, t("Very good")],
  [6.5, t("Good")],
  [5.5, t("Fine")],
  [4.0, t("Disappointing")],
  [0, t("Poor")],
];

function verdict(score: number) {
  return VERDICTS.find(([min]) => score >= min)?.[1] ?? "";
}

function handleTabListKeyDown(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')];
  if (tabs.length === 0) return;
  const currentIdx = tabs.indexOf(document.activeElement as HTMLButtonElement);
  if (currentIdx === -1) return;
  e.preventDefault();
  let nextIdx = currentIdx;
  if (e.key === "ArrowRight") nextIdx = (currentIdx + 1) % tabs.length;
  else if (e.key === "ArrowLeft") nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = tabs.length - 1;
  const nextTab = tabs[nextIdx];
  nextTab.focus();
  nextTab.click();
}

function AxisScoreRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const changedRef = useRef(false);
  const isSet = value > 0;
  const fillPct = isSet ? ((value - 1) / 9) * 100 : 0;
  return (
    <div className={`score-row ${isSet ? "" : "is-unrated"}`}>
      <span className="score-label">
        {label}
        <small>{hint}</small>
      </span>
      <input
        type="range"
        min={1}
        max={10}
        step={0.5}
        value={isSet ? value : 1}
        onPointerDown={() => {
          changedRef.current = false;
        }}
        onChange={(e) => {
          changedRef.current = true;
          onChange(parseFloat(e.target.value));
        }}
        onClick={(e) => {
          if (!isSet && !changedRef.current && parseFloat(e.currentTarget.value) === 1) {
            onChange(1);
          }
        }}
        onKeyDown={(e) => {
          if (!isSet && (e.key === "Home" || e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onChange(1);
          }
        }}
        className="score-range"
        style={{ "--fill": `${fillPct}%` } as CSSProperties}
        aria-label={label}
      />
      <span className="score-val-wrap">
        <span className={`score-val num ${isSet ? "is-set" : "is-unset"}`}>
          {isSet ? value.toFixed(1) : "—"}
        </span>
        {isSet && (
          <button
            type="button"
            className="linkish score-clear"
            title={t("Clear {label}", { label })}
            aria-label={t("Clear {label}", { label })}
            onClick={() => onChange(0)}
          >
            ×
          </button>
        )}
      </span>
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
          <button
            key={tag}
            type="button"
            aria-pressed={on}
            className={`chip ${on ? onClass : ""}`}
            onClick={() => onToggle(tag)}
          >
            {t(tag)}
          </button>
        );
      })}
    </div>
  );
}

function getBatchReviews(b: Batch | null | undefined): Review[] {
  if (!b) return [];
  if (b.reviews && b.reviews.length > 0) return b.reviews;
  return b.review ? [b.review] : [];
}

function computeAxisAverage(scores: number[]): number | null {
  const rated = scores.filter((v) => v > 0);
  if (rated.length === 0) return null;
  return Math.round((rated.reduce((s, v) => s + v, 0) / rated.length) * 2) / 2;
}

interface ReviewModalProps {
  initialMode?: ReviewDialogMode;
  /** Step to open on. */
  initialStep?: number;
  batch?: Batch | null;
  batches?: Batch[];
  strains?: StrainSummary[];
  initialStrainId?: string | null;
  initialReviewId?: string | null;
  initialCreateNew?: boolean;
  editingCheckin?: CheckIn | null;
  initialMix?: SeshMixDraft | null;
  initialMethod?: string;
  linkedHitId?: string | null;
  linkedHitLabel?: string;
  settings?: AppSettings;
  onClose: () => void;
  onSaveReview: (input: UpsertReviewInput) => Promise<void>;
  onDeleteReview?: (reviewId: string) => Promise<void>;
  onAddCheckin: (input: AddCheckInInput) => Promise<void>;
  onUpdateCheckin?: (checkinId: string, input: UpdateCheckInInput) => Promise<void>;
  onLogHitAndCheckin?: (
    hitInput: LogHitInput,
    buildCheckin: (hitId?: string | null) => AddCheckInInput,
  ) => Promise<void>;
  onSaveStrainReview?: (summary: StrainSummary, review: StrainReviewInput | null) => Promise<void>;
}

export function ReviewModal({
  initialMode,
  initialStep = 0,
  batch,
  batches: batchesProp,
  strains = [],
  initialStrainId,
  initialReviewId,
  initialCreateNew = false,
  editingCheckin,
  initialMix,
  initialMethod,
  linkedHitId,
  linkedHitLabel,
  settings,
  onClose,
  onSaveReview,
  onDeleteReview,
  onAddCheckin,
  onUpdateCheckin,
  onLogHitAndCheckin,
  onSaveStrainReview,
}: ReviewModalProps) {
  const orderedBatches = useMemo(() => {
    const raw = batchesProp?.length ? batchesProp : batch ? [batch] : [];
    const seen = new Set<string>();
    const out: Batch[] = [];
    const priorityIds = new Set(
      [batch?.id, editingCheckin?.batch_id, initialMix?.flowerBatchId].filter(Boolean) as string[],
    );
    const sorted = [...raw].sort((a, b) => {
      const pa = priorityIds.has(a.id) ? 0 : a.status === "active" ? 1 : 2;
      const pb = priorityIds.has(b.id) ? 0 : b.status === "active" ? 1 : 2;
      return pa - pb || (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
    });
    for (const item of sorted) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }, [batchesProp, batch, editingCheckin, initialMix]);

  const initialBatch = useMemo(() => {
    const byId = (id?: string | null) => (id ? orderedBatches.find((b) => b.id === id) ?? null : null);
    if (editingCheckin?.batch_id) return byId(editingCheckin.batch_id) ?? batch ?? orderedBatches[0] ?? null;
    if (batch) return byId(batch.id) ?? batch;
    if (initialMix?.flowerBatchId) return byId(initialMix.flowerBatchId) ?? orderedBatches[0] ?? null;
    if (initialStrainId) {
      const s = strains.find((x) => x.strain.id === initialStrainId);
      if (s?.batches[0]) return byId(s.batches[0].id) ?? s.batches[0];
    }
    return orderedBatches[0] ?? null;
  }, [orderedBatches, batch, editingCheckin, initialMix, initialStrainId, strains]);

  const [mode, setMode] = useState<ReviewDialogMode>(
    // New live seshes are gone; the sesh form only opens to edit one logged earlier
    () => (editingCheckin ? initialMode ?? "sesh" : initialMode === "strain" ? "strain" : "batch"),
  );
  const [selectedBatchId, setSelectedBatchId] = useState<string>(initialBatch?.id ?? "");
  const [selectedStrainId, setSelectedStrainId] = useState<string>(
    () => initialStrainId ?? initialBatch?.strain_id ?? strains[0]?.strain.id ?? "",
  );

  const selectedBatch = useMemo(
    () => orderedBatches.find((b) => b.id === selectedBatchId) ?? initialBatch ?? null,
    [orderedBatches, selectedBatchId, initialBatch],
  );
  const selectedStrain = useMemo(
    () => strains.find((s) => s.strain.id === selectedStrainId) ?? strains[0] ?? null,
    [strains, selectedStrainId],
  );

  const batchReviews = useMemo(() => getBatchReviews(selectedBatch), [selectedBatch]);

  const initialRev = useMemo(() => {
    if (initialCreateNew) return null;
    if (initialReviewId) return batchReviews.find((r) => r.id === initialReviewId) ?? batchReviews[0] ?? null;
    return batchReviews[0] ?? null;
  }, [batchReviews, initialCreateNew, initialReviewId]);

  const [creatingNew, setCreatingNew] = useState<boolean>(
    () => Boolean(initialCreateNew) || batchReviews.length === 0,
  );
  const [activeReviewId, setActiveReviewId] = useState<string | null>(initialRev?.id ?? null);
  const activeRev = creatingNew
    ? null
    : batchReviews.find((r) => r.id === activeReviewId) ?? batchReviews[0] ?? null;

  const firstNoseForBatch = (b: Batch | null) =>
    b ? entriesOf(b).filter((e) => e.kind === "nose" && e.aromas.length > 0).at(-1) ?? null : null;

  const [trichomes, setTrichomes] = useState<TrichomeCheck>(() => initialRev?.trichomes ?? EMPTY_TRICHOMES);
  // Asked for flower; still shown on another kind of jar whose review already has some
  const batchSteps = useMemo(
    () => batchStepsFor((selectedBatch?.category ?? "flower") === "flower" || trichomeCheckOrNull(trichomes) != null),
    [selectedBatch, trichomes],
  );

  // Each kind of review remembers its own step
  const [stepByMode, setStepByMode] = useState<Record<ReviewDialogMode, number>>(() => ({
    sesh: 0,
    batch: 0,
    strain: 0,
    [mode]: initialStep,
  }));
  const steps = mode === "sesh" ? SESH_STEPS : mode === "strain" ? STRAIN_STEPS : batchSteps;
  const stepIndex = Math.min(Math.max(0, stepByMode[mode]), steps.length - 1);
  const lastStep = stepIndex === steps.length - 1;
  const batchStep = batchSteps[Math.min(Math.max(0, stepByMode.batch), batchSteps.length - 1)].key;
  const topRef = useRef<HTMLSpanElement>(null);
  function goStep(index: number) {
    setStepByMode((prev) => ({ ...prev, [mode]: Math.min(Math.max(0, index), steps.length - 1) }));
    topRef.current?.closest(".dlg-body")?.scrollTo({ top: 0 });
  }
  const stepBar = <StepBar steps={steps} index={stepIndex} onGo={goStep} />;
  const stepNav = <StepNav count={steps.length} index={stepIndex} onGo={goStep} />;
  const saveClass = `btn ${lastStep ? "btn-primary" : ""}`;
  const [label, setLabel] = useState(() => initialRev?.label ?? "");
  const [flavor, setFlavor] = useState(() => initialRev?.flavor_score ?? 0);
  const [potency, setPotency] = useState(() => initialRev?.potency_score ?? 0);
  const [smoothness, setSmoothness] = useState(() => initialRev?.smoothness_score ?? 0);
  const [burn, setBurn] = useState(() => initialRev?.burn_score ?? 0);
  const [bagAppeal, setBagAppeal] = useState(() => initialRev?.bag_appeal_score ?? 0);
  const [valueScore, setValueScore] = useState(() => initialRev?.value_score ?? 0);
  const [overall, setOverall] = useState(() => initialRev?.overall_rating ?? 8.0);
  const [overallManual, setOverallManual] = useState(() => {
    if (!initialRev) return false;
    const avg = computeAxisAverage([
      initialRev.flavor_score,
      initialRev.potency_score,
      initialRev.smoothness_score,
      initialRev.burn_score ?? 0,
      initialRev.bag_appeal_score,
      initialRev.value_score,
    ]);
    return avg == null || Math.abs(initialRev.overall_rating - avg) > 0.01;
  });
  const [effects, setEffects] = useState<string[]>(() => initialRev?.effects ?? []);
  const [aromas, setAromas] = useState<string[]>(
    () => initialRev?.aromas ?? firstNoseForBatch(initialBatch)?.aromas ?? [],
  );
  const [flavors, setFlavors] = useState<string[]>(() => initialRev?.flavors ?? []);
  const [negatives, setNegatives] = useState<string[]>(
    () => initialRev?.negatives ?? initialBatch?.bud_flaws ?? [],
  );
  const [wouldBuyAgain, setWouldBuyAgain] = useState(() => initialRev?.would_buy_again ?? true);
  const [notes, setNotes] = useState(() => initialRev?.notes ?? "");
  const [confirmDeleteBatchReview, setConfirmDeleteBatchReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialBatchSnap = useRef(
    JSON.stringify([
      initialRev?.id ?? "new",
      initialRev?.label ?? "",
      initialRev?.flavor_score ?? 0,
      initialRev?.potency_score ?? 0,
      initialRev?.smoothness_score ?? 0,
      initialRev?.burn_score ?? 0,
      initialRev?.bag_appeal_score ?? 0,
      initialRev?.value_score ?? 0,
      initialRev?.overall_rating ?? 8.0,
      initialRev?.effects ?? [],
      initialRev?.aromas ?? firstNoseForBatch(initialBatch)?.aromas ?? [],
      initialRev?.flavors ?? [],
      initialRev?.negatives ?? initialBatch?.bud_flaws ?? [],
      initialRev?.would_buy_again ?? true,
      initialRev?.notes ?? "",
      initialRev?.trichomes ?? EMPTY_TRICHOMES,
    ]),
  );

  const average = computeAxisAverage([flavor, potency, smoothness, burn, bagAppeal, valueScore]);

  useEffect(() => {
    if (!overallManual && average != null) {
      setOverall(average);
    }
  }, [average, overallManual]);

  const batchSnapshot = JSON.stringify([
    creatingNew ? "new" : activeRev?.id ?? "new",
    label,
    flavor,
    potency,
    smoothness,
    burn,
    bagAppeal,
    valueScore,
    overall,
    effects,
    aromas,
    flavors,
    negatives,
    wouldBuyAgain,
    notes,
    trichomes,
  ]);
  const batchDirty = batchSnapshot !== initialBatchSnap.current;

  function loadBatchReviewIntoForm(b: Batch | null, rev: Review | null, asNew: boolean, skipConfirm = false): boolean {
    if (
      !skipConfirm &&
      b?.id === selectedBatch?.id &&
      ((asNew && creatingNew) || (!asNew && !creatingNew && activeRev?.id === rev?.id))
    ) {
      return true;
    }
    if (!skipConfirm && batchDirty && !window.confirm(t("Discard your unsaved review changes?"))) {
      return false;
    }
    setCreatingNew(asNew);
    setActiveReviewId(asNew ? null : rev?.id ?? null);
    setConfirmDeleteBatchReview(false);
    setError(null);
    const fNose = rev ? null : firstNoseForBatch(b);
    const f = rev?.flavor_score ?? 0;
    const p = rev?.potency_score ?? 0;
    const sm = rev?.smoothness_score ?? 0;
    const bn = rev?.burn_score ?? 0;
    const ba = rev?.bag_appeal_score ?? 0;
    const v = rev?.value_score ?? 0;
    const avg = computeAxisAverage([f, p, sm, bn, ba, v]);
    const ov = rev?.overall_rating ?? avg ?? 8.0;
    const manual = rev ? avg == null || Math.abs(ov - avg) > 0.01 : false;

    const nextLabel = rev?.label ?? "";
    const nextEff = rev?.effects ?? [];
    const nextAromas = rev?.aromas ?? fNose?.aromas ?? [];
    const nextFlavs = rev?.flavors ?? [];
    const nextNegs = rev?.negatives ?? b?.bud_flaws ?? [];
    const nextRebuy = rev?.would_buy_again ?? true;
    const nextNotes = rev?.notes ?? "";
    const nextTrichomes = rev?.trichomes ?? EMPTY_TRICHOMES;

    setLabel(nextLabel);
    setFlavor(f);
    setPotency(p);
    setSmoothness(sm);
    setBurn(bn);
    setBagAppeal(ba);
    setValueScore(v);
    setOverall(ov);
    setOverallManual(manual);
    setEffects(nextEff);
    setAromas(nextAromas);
    setFlavors(nextFlavs);
    setNegatives(nextNegs);
    setWouldBuyAgain(nextRebuy);
    setNotes(nextNotes);
    setTrichomes(nextTrichomes);
    initialBatchSnap.current = JSON.stringify([
      asNew ? "new" : rev?.id ?? "new",
      nextLabel,
      f,
      p,
      sm,
      bn,
      ba,
      v,
      ov,
      nextEff,
      nextAromas,
      nextFlavs,
      nextNegs,
      nextRebuy,
      nextNotes,
      nextTrichomes,
    ]);
    return true;
  }

  // The Live Sesh and Strain forms keep their own state. Once opened they stay mounted
  // (hidden) while another tab is shown, so a look at a different tab loses nothing.
  const [visited, setVisited] = useState<Partial<Record<ReviewDialogMode, boolean>>>(() => ({
    [mode]: true,
  }));

  // Embedded Live Sesh & Strain Review child bridges
  const seshFormRef = useRef<CheckInFormHandle>(null);
  const [seshState, setSeshState] = useState<CheckInFormStateSummary>({
    busy: false,
    error: null,
    dirty: false,
    isEditing: Boolean(editingCheckin),
  });
  const strainPanelRef = useRef<StrainReviewPanelHandle>(null);
  const [strainState, setStrainState] = useState<StrainReviewPanelState>({
    busy: false,
    error: null,
    dirty: false,
    hasReview: Boolean(selectedStrain?.strain.review),
    confirmRemove: false,
  });

  function switchMode(next: ReviewDialogMode) {
    if (next === mode) return;
    setVisited((v) => (v[next] ? v : { ...v, [next]: true }));
    if (next === "strain") {
      if (selectedBatch?.strain_id && strains.some((s) => s.strain.id === selectedBatch.strain_id)) {
        setSelectedStrainId(selectedBatch.strain_id);
      }
    } else if (mode === "strain" && selectedStrain) {
      if (!selectedBatch || selectedBatch.strain_id !== selectedStrain.strain.id) {
        const target = selectedStrain.batches[0] ?? selectedBatch;
        if (target) {
          const targetRevs = getBatchReviews(target);
          if (!loadBatchReviewIntoForm(target, targetRevs[0] ?? null, targetRevs.length === 0)) {
            return;
          }
          setSelectedBatchId(target.id);
        }
      }
    }
    setMode(next);
  }

  function handleSelectBatch(nextBatchId: string): boolean {
    if (nextBatchId === selectedBatch?.id) return true;
    if (batchDirty && !window.confirm(t("Discard your unsaved review changes?"))) return false;
    setSelectedBatchId(nextBatchId);
    const nextB = orderedBatches.find((b) => b.id === nextBatchId) ?? null;
    if (nextB?.strain_id && strains.some((s) => s.strain.id === nextB.strain_id)) {
      setSelectedStrainId(nextB.strain_id);
    }
    const nextRevs = getBatchReviews(nextB);
    loadBatchReviewIntoForm(nextB, nextRevs[0] ?? null, nextRevs.length === 0, true);
    return true;
  }

  function toggle(list: string[], setList: (next: string[]) => void, tag: string) {
    setList(list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag]);
  }

  async function submitBatchReview() {
    if (!selectedBatch || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSaveReview({
        id: creatingNew ? undefined : activeRev?.id,
        create_new: creatingNew || !activeRev,
        batch_id: selectedBatch.id,
        label: label.trim(),
        overall_rating: overall,
        flavor_score: flavor,
        potency_score: potency,
        smoothness_score: smoothness,
        burn_score: burn,
        bag_appeal_score: bagAppeal,
        value_score: valueScore,
        effects,
        aromas,
        flavors,
        negatives,
        trichomes: trichomeCheckOrNull(trichomes),
        would_buy_again: wouldBuyAgain,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save the batch review."));
      setBusy(false);
    }
  }

  async function handleConfirmDeleteBatchReview() {
    if (!activeRev || !onDeleteReview || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDeleteReview(activeRev.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not delete the batch review."));
      setBusy(false);
    }
  }

  const firstNose = activeRev ? null : firstNoseForBatch(selectedBatch);
  // Kept in view on later reviews too: what the jar smelled like the day it was bought
  const boughtNose = firstNoseForBatch(selectedBatch);
  const category = selectedBatch?.category ?? "flower";
  const isEdible = category === "edible";
  const isCart = category === "cart";
  const isConcentrate = category === "concentrate";

  const sub = selectedBatch
    ? [
        selectedBatch.product_name && selectedBatch.strain_name ? selectedBatch.strain_name : "",
        hasConcentrateKind(selectedBatch.category) && selectedBatch.concentrate_kind
          ? t(formatConcentrateKind(selectedBatch.concentrate_kind))
          : "",
        selectedBatch.grower,
        selectedBatch.purchase_date ? t("bought {date}", { date: shortDate(selectedBatch.purchase_date) }) : "",
        selectedBatch.thc_pct != null
          ? `${selectedBatch.thc_pct}% THC`
          : isEdible && selectedBatch.initial_amount > 0
            ? `${Math.round(selectedBatch.initial_amount)} ${selectedBatch.unit}`
            : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const conditionTags = useMemo(() => {
    if (!selectedBatch) return [];
    const base = [...conditionTagsForCategory(selectedBatch.category, settings)];
    const hitNegSet = new Set<string>(NEGATIVE_TAGS);
    for (const f of [...(selectedBatch.bud_flaws ?? []), ...negatives]) {
      if (!base.includes(f) && (isConditionTag(f) || !hitNegSet.has(f))) {
        base.push(f);
      }
    }
    return base;
  }, [selectedBatch, negatives, settings]);

  const conditionSet = useMemo(() => new Set(conditionTags), [conditionTags]);
  const downsideTags = useMemo(
    () =>
      NEGATIVE_TAGS.filter((tag) => {
        if (conditionSet.has(tag)) return false;
        if (isEdible && (tag === "Harsh Smoke" || tag === "Muted Terps") && !negatives.includes(tag)) {
          return false;
        }
        return true;
      }),
    [conditionSet, isEdible, negatives],
  );

  const canStrainReview = Boolean(onSaveStrainReview && strains.length > 0 && selectedStrain);
  const activeModeEnabled =
    mode === "sesh" || (mode === "batch" && Boolean(selectedBatch)) || (mode === "strain" && canStrainReview);

  const modeTabs = (
    <div className="rv-mode-tabs" role="tablist" aria-label={t("Review type")} onKeyDown={handleTabListKeyDown}>
      {editingCheckin && (
      <button
        type="button"
        role="tab"
        aria-selected={mode === "sesh"}
        tabIndex={mode === "sesh" || !activeModeEnabled ? 0 : -1}
        className={`rv-mode-tab ${mode === "sesh" ? "active" : ""}`}
        onClick={() => switchMode("sesh")}
      >
        {t("Live sesh")}
      </button>
      )}
      <button
        type="button"
        role="tab"
        aria-selected={mode === "batch"}
        tabIndex={mode === "batch" ? 0 : -1}
        disabled={!selectedBatch}
        className={`rv-mode-tab ${mode === "batch" ? "active" : ""}`}
        onClick={() => switchMode("batch")}
      >
        {t("Batch review")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "strain"}
        tabIndex={mode === "strain" ? 0 : -1}
        disabled={!canStrainReview}
        title={canStrainReview ? undefined : t("Link a jar to a strain to review it across buys.")}
        className={`rv-mode-tab ${mode === "strain" ? "active" : ""}`}
        onClick={() => switchMode("strain")}
      >
        {t("Strain review")}
      </button>
    </div>
  );

  const dialogTitle =
    mode === "strain"
      ? selectedStrain?.strain.name ?? t("Strain review")
      : mode === "sesh"
        ? editingCheckin
          ? t("Edit live sesh")
          : selectedBatch
            ? t("Live sesh · {jar}", { jar: batchTitle(selectedBatch) })
            : t("Live sesh")
        : selectedBatch
          ? batchTitle(selectedBatch)
          : t("Batch review");

  const dialogSubtitle =
    mode === "strain"
      ? t("Your verdict across every buy of this cultivar. Batch reviews never overwrite this.")
      : mode === "sesh"
        ? t("In-session impression. Log aroma, taste, effects, method, or notes right as you puff.")
        : sub || t("Detailed dated evaluation of this specific jar.");

  // Closing must warn about unsaved work on any tab, including the hidden ones
  const activeDirty =
    batchDirty || (Boolean(visited.sesh) && seshState.dirty) || (Boolean(visited.strain) && strainState.dirty);

  function renderFooter() {
    if (mode === "sesh") {
      return (
        <>
          {seshState.error ? (
            <span className="dlg-error" role="alert">
              {seshState.error}
            </span>
          ) : (
            <span className="dlg-foot-note">{t("Ctrl+Enter saves")}</span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          {stepNav}
          <button type="submit" className={saveClass} disabled={seshState.busy || !selectedBatch}>
            {seshState.busy ? t("Saving…") : seshState.isEditing ? t("Save sesh") : t("Save live sesh")}
          </button>
        </>
      );
    }

    if (mode === "strain") {
      if (strainState.confirmRemove) {
        return (
          <>
            <span className="dlg-error">{t("Remove your strain review? Batches will speak for it again.")}</span>
            <button
              type="button"
              className="btn"
              disabled={strainState.busy}
              onClick={() => strainPanelRef.current?.cancelRemove()}
            >
              {t("Keep review")}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={strainState.busy}
              onClick={() => strainPanelRef.current?.confirmDelete()}
            >
              {strainState.busy ? t("Removing…") : t("Yes, remove")}
            </button>
          </>
        );
      }
      return (
        <>
          {strainState.error ? (
            <span className="dlg-error" role="alert">
              {strainState.error}
            </span>
          ) : (
            <span className="dlg-foot-note">{t("Ctrl+Enter saves")}</span>
          )}
          {strainState.hasReview && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={strainState.busy}
              onClick={() => strainPanelRef.current?.startRemove()}
            >
              {t("Remove")}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          {stepNav}
          <button type="submit" className={saveClass} disabled={strainState.busy || !selectedStrain}>
            {strainState.busy ? t("Saving…") : strainState.hasReview ? t("Save strain review") : t("Add strain review")}
          </button>
        </>
      );
    }

    if (confirmDeleteBatchReview && activeRev && onDeleteReview) {
      return (
        <>
          <span className="dlg-error">
            {activeRev.label
              ? t("Delete “{label}”? This can't be undone.", { label: activeRev.label })
              : t("Delete the review from {date}? This can't be undone.", { date: shortDate(activeRev.created_at) })}
          </span>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => setConfirmDeleteBatchReview(false)}
          >
            {t("Keep review")}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void handleConfirmDeleteBatchReview()}
          >
            {busy ? t("Deleting…") : t("Yes, delete review")}
          </button>
        </>
      );
    }

    return (
      <>
        {error ? (
          <span className="dlg-error" role="alert">
            {error}
          </span>
        ) : (
          <span className="dlg-foot-note">{t("Ctrl+Enter saves")}</span>
        )}
        {activeRev && !creatingNew && onDeleteReview && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => setConfirmDeleteBatchReview(true)}
          >
            {t("Delete")}
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          {t("Cancel")}
        </button>
        {stepNav}
        <button type="submit" className={saveClass} disabled={busy || !selectedBatch}>
          {busy ? t("Saving…") : creatingNew || !activeRev ? t("Add batch review") : t("Save changes")}
        </button>
      </>
    );
  }

  return (
    <Dialog
      size="lg"
      kicker={modeTabs}
      title={dialogTitle}
      subtitle={dialogSubtitle}
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === "sesh") {
          void seshFormRef.current?.submit();
        } else if (mode === "strain") {
          strainPanelRef.current?.submit();
        } else {
          void submitBatchReview();
        }
      }}
      isDirty={() => activeDirty}
      dirtyMessage={t("Discard unsaved review changes?")}
      onClose={onClose}
      footer={renderFooter()}
    >
      <span ref={topRef} hidden />
      {(mode === "sesh" || visited.sesh) && (
        <div style={{ display: mode === "sesh" ? "contents" : "none" }}>
        {mode === "sesh" && stepBar}
        <CheckInForm
          key={`${selectedBatch?.id ?? "none"}-${editingCheckin?.id ?? "new"}`}
          batch={selectedBatch ?? undefined}
          batches={orderedBatches}
          settings={settings}
          existingCheckin={editingCheckin}
          initialMix={initialMix}
          initialMethod={initialMethod}
          linkedHitId={linkedHitId}
          linkedHitLabel={linkedHitLabel}
          onSave={onAddCheckin}
          onUpdate={onUpdateCheckin}
          onLogHitAndSave={onLogHitAndCheckin}
          onCancel={onClose}
          hideFooter
          step={SESH_STEPS[Math.min(Math.max(0, stepByMode.sesh), SESH_STEPS.length - 1)].key}
          onStateChange={setSeshState}
          formRef={seshFormRef}
        />
        </div>
      )}

      {(mode === "strain" || visited.strain) && selectedStrain && onSaveStrainReview && (
        <div style={{ display: mode === "strain" ? "contents" : "none" }}>
          {strains.length > 1 && (
            <div className="rv-picker-bar">
              <label htmlFor="rv-strain-pick" className="lbl">
                {t("Strain")}
              </label>
              <select
                id="rv-strain-pick"
                className="select"
                value={selectedStrain.strain.id}
                onChange={(e) => setSelectedStrainId(e.target.value)}
              >
                {strains.map((s) => (
                  <option key={s.strain.id} value={s.strain.id}>
                    {s.strain.name}
                    {s.strain.review ? ` · ${s.strain.review.overall_rating.toFixed(1)}★` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          {mode === "strain" && stepBar}
          <StrainReviewPanel
            key={selectedStrain.strain.id}
            step={STRAIN_STEPS[Math.min(Math.max(0, stepByMode.strain), STRAIN_STEPS.length - 1)].key}
            summary={selectedStrain}
            onSave={(r) => onSaveStrainReview(selectedStrain, r)}
            onClose={onClose}
            onOpenBatch={(bid) => {
              if (handleSelectBatch(bid)) setMode("batch");
            }}
            onStateChange={setStrainState}
            panelRef={strainPanelRef}
          />
        </div>
      )}

      {mode === "batch" && selectedBatch && (
        <>
          {orderedBatches.length > 1 && (
            <div className="rv-picker-bar">
              <label htmlFor="rv-jar-pick" className="lbl">
                {t("Jar")}
              </label>
              <select
                id="rv-jar-pick"
                className="select"
                value={selectedBatch.id}
                onChange={(e) => handleSelectBatch(e.target.value)}
              >
                {orderedBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {batchTitle(b)}
                    {b.grower ? ` · ${b.grower}` : ""}
                    {b.purchase_date ? ` · ${shortDate(b.purchase_date)}` : ""}
                    {b.status !== "active" ? ` (${t(b.status)})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {batchReviews.length > 0 && (
            <div className="rv-history-bar" role="navigation" aria-label={t("Dated batch reviews")}>
              {batchReviews.map((r) => {
                const active = !creatingNew && activeRev?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`rv-hist-pill ${active ? "active" : ""}`}
                    onClick={() => loadBatchReviewIntoForm(selectedBatch, r, false)}
                  >
                    <span>{r.label || shortDate(r.created_at || r.updated_at)}</span>
                    <b className="num">{r.overall_rating.toFixed(1)}★</b>
                  </button>
                );
              })}
              <button
                type="button"
                className={`rv-hist-pill rv-hist-add ${creatingNew ? "active" : ""}`}
                onClick={() => loadBatchReviewIntoForm(selectedBatch, null, true)}
              >
                + {t("New dated review")}
              </button>
            </div>
          )}

          {stepBar}

          {batchStep === "score" && (
            <>
              <section className="overall">
                <div className="overall-figure">
                  <span className="overall-n num">{overall.toFixed(1)}</span>
                  <span className="overall-of">/ 10</span>
                </div>
                <div className="overall-side">
                  <b>{verdict(overall)}</b>
                  {average != null && overallManual && overall !== average ? (
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => setOverallManual(false)}
                    >
                      {t("Manual score · use rated axes average ({avg})", { avg: average.toFixed(1) })}
                    </button>
                  ) : average != null ? (
                    <span>{t("Averaged from the axes you rated. Tap any overall step to override.")}</span>
                  ) : (
                    <span>{t("Overall verdict for this review. Sub-scores below are optional.")}</span>
                  )}
                </div>
                <div className="steps" role="radiogroup" aria-label={t("Overall rating")}>
                  {SCORE_STEPS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={Math.abs(overall - s) < 0.01}
                      className={`step num ${Math.abs(overall - s) < 0.01 ? "on" : ""} ${s <= overall ? "lit" : ""}`}
                      onClick={() => {
                        setOverallManual(true);
                        setOverall(s);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>

              <div className="rv-checkpoint">
                <label className="fld-label" htmlFor="rv-label">
                  {t("Checkpoint label")} <small className="muted">({t("optional")})</small>
                </label>
                <div className="rv-checkpoint-row">
                  <input
                    id="rv-label"
                    type="text"
                    className="input"
                    maxLength={80}
                    placeholder={t("e.g. Fresh crack, 2 weeks cured, Bottom of jar…")}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                  <div className="chips">
                    {CHECKPOINT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`chip chip-xs ${label === preset ? "selected" : ""}`}
                        onClick={() => setLabel(label === preset ? "" : preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

            </>
          )}

          {batchStep === "trichomes" && <TrichomeStep value={trichomes} onChange={setTrichomes} />}

          {batchStep === "scorecard" && (
              <div className="rv-axes-box">
                <div className="fld-head-row">
                  <span className="fld-label">{t("Optional scorecard axes")}</span>
                  <span className="fld-hint" style={{ margin: 0 }}>
                    {t("Slide to score from 1 to 10. Unrated axes don't affect averages.")}
                  </span>
                </div>
                <div className="scorecard">
                  <AxisScoreRow
                    label={isEdible ? t("Taste & flavour") : t("Flavour & terps")}
                    hint={isEdible ? t("taste and texture") : t("aroma and taste together")}
                    value={flavor}
                    onChange={setFlavor}
                  />
                  <AxisScoreRow
                    label={t("Potency")}
                    hint={t("strength for the dose")}
                    value={potency}
                    onChange={setPotency}
                  />
                  <AxisScoreRow
                    label={isEdible ? t("Onset & feel") : isCart ? t("Draw & smoothness") : t("Smoothness")}
                    hint={
                      isEdible
                        ? t("how cleanly it comes on")
                        : isCart
                          ? t("airflow, throat hit")
                          : isConcentrate
                            ? t("melt, vapor harshness")
                            : t("throat hit, harshness")
                    }
                    value={smoothness}
                    onChange={setSmoothness}
                  />
                  {(!isEdible || burn > 0) && (
                    <AxisScoreRow
                      label={isConcentrate ? t("Burn & melt") : isCart ? t("Burn & coil") : t("Burn")}
                      hint={
                        isConcentrate
                          ? t("clean melt, residue")
                          : isCart
                            ? t("wicking, no burnt taste")
                            : t("ash, oil ring, even burn")
                      }
                      value={burn}
                      onChange={setBurn}
                    />
                  )}
                  <AxisScoreRow
                    label={
                      isEdible
                        ? t("Consistency")
                        : isCart
                          ? t("Hardware & oil")
                          : isConcentrate
                            ? t("Jar appeal")
                            : t("Bag appeal")
                    }
                    hint={
                      isEdible
                        ? t("even dosing, finish")
                        : isCart
                          ? t("build, oil clarity, fill")
                          : isConcentrate
                            ? t("colour, texture, melt")
                            : t("look, trim, cure")
                    }
                    value={bagAppeal}
                    onChange={setBagAppeal}
                  />
                  <AxisScoreRow
                    label={t("Value")}
                    hint={t("for what you paid")}
                    value={valueScore}
                    onChange={setValueScore}
                  />
                </div>
              </div>
          )}

          {batchStep === "score" && (
              <div className="verdict-row">
                <span className="fld-label">{t("Would you buy this batch again?")}</span>
                <div className="segmented" role="radiogroup" aria-label={t("Would buy again")}>
                  {(
                    [
                      [true, t("Yes")],
                      [false, t("No")],
                    ] as [boolean, string][]
                  ).map(([v, l]) => (
                    <button
                      key={String(v)}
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
          )}

          {batchStep === "note" && (
            <>
              <label className="fld-label" htmlFor="rv-notes">
                {t("Tasting & cure notes")}
              </label>
              <textarea
                id="rv-notes"
                className="textarea"
                rows={3}
                placeholder={
                  isEdible
                    ? t("Clean tart cherry taste, kicked in around 45 minutes, steady body high…")
                    : isCart
                      ? t("Smooth ceramic draw, clean live-rosin citrus taste all the way through…")
                      : isConcentrate
                        ? t("Clean puddle on the quartz at low temp, loud tropical terps on the exhale…")
                        : t("White ash, loud gassy nose out of the jar, heavy behind the eyes after two rips…")
                }
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </>
          )}

          {batchStep === "palate" && (
            <div className="rv-tab-pane">
              {(!isEdible || selectedBatch.terpenes.length > 0 || aromas.length > 0) && (
                <>
                  <div className="fld-head-row">
                    <span className="fld-label">{isEdible ? t("Aroma") : t("Aroma · the nose out of the jar")}</span>
                    {aromas.length > 0 && (
                      <button type="button" className="linkish fld-act" onClick={() => setAromas([])}>
                        {t("Clear")}
                      </button>
                    )}
                  </div>
                  {firstNose && (
                    <p className="fld-hint">
                      {t("Started from your first impression on {date}. Update it if the jar evolved.", {
                        date: shortDate(firstNose.date),
                      })}
                    </p>
                  )}
                  {!firstNose && boughtNose && (
                    <p className="fld-hint">
                      {t("First impression on {date}: {tags}", {
                        date: shortDate(boughtNose.date),
                        tags: boughtNose.aromas.map((tag) => t(tag)).join(", "),
                      })}
                    </p>
                  )}
                  <FlavorDrawer selected={aromas} onChange={setAromas} terpenes={selectedBatch.terpenes} />
                </>
              )}

              <div className="fld-head-row" style={{ marginTop: 14 }}>
                <span className="fld-label">{isEdible ? t("Taste") : t("Taste · inhale and exhale")}</span>
                <span className="fld-head-actions">
                  {aromas.length > 0 && (
                    <button type="button" className="btn btn-sm" onClick={() => setFlavors([...aromas])}>
                      {t("Same as aroma")}
                    </button>
                  )}
                  {flavors.length > 0 && (
                    <button type="button" className="linkish fld-act" onClick={() => setFlavors([])}>
                      {t("Clear")}
                    </button>
                  )}
                </span>
              </div>
              <FlavorDrawer selected={flavors} onChange={setFlavors} terpenes={selectedBatch.terpenes} />
            </div>
          )}

          {batchStep === "effects" && (
            <div className="rv-tab-pane">
              <div className="rv-effect-group">
                <span className="fld-label">{t("Effects felt")}</span>
                <TagGroup tags={EFFECT_TAGS} selected={effects} onToggle={(tag) => toggle(effects, setEffects, tag)} />
              </div>

              {conditionTags.length > 0 && (
                <div className="rv-condition-box">
                  <div className="fld-head-row">
                    <span className="fld-label">{t(CONDITION_SECTION_COPY[selectedBatch.category].reviewLabel)}</span>
                    <span className="fld-hint" style={{ margin: 0 }}>
                      {t("Jar-only cure / trim issues — never blamed on the strain")}
                    </span>
                  </div>
                  <TagGroup
                    tags={conditionTags}
                    selected={negatives}
                    tone="warn"
                    onToggle={(tag) => toggle(negatives, setNegatives, tag)}
                  />
                </div>
              )}

              <div className="rv-effect-group">
                <span className="fld-label">{t("How it hit · downsides")}</span>
                <TagGroup
                  tags={downsideTags}
                  selected={negatives}
                  tone="danger"
                  onToggle={(tag) => toggle(negatives, setNegatives, tag)}
                />
              </div>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}

