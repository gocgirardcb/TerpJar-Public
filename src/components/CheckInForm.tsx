import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type {
  AddCheckInInput,
  AppSettings,
  Batch,
  CheckIn,
  CheckInTrend,
  ConcentrateKind,
  HitMethod,
  LogHitInput,
  SeshMoment,
  UpdateCheckInInput,
} from "../types/domain";
import {
  EFFECT_TAGS,
  NEGATIVE_TAGS,
  batchTitle,
  defaultMethodForCategory,
  formatMethodLabel,
  methodForCartType,
  methodsForCategory,
  unitForMethod,
} from "../types/domain";
import { t, tx } from "../i18n";
import { usePrefs } from "../prefs";
import { entriesOf } from "../tasting";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";
import type { SeshStep } from "./ReviewSteps";

export const SCORE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const TRENDS: [CheckInTrend, string][] = [
  ["better", t("Better")],
  ["same", t("Same")],
  ["faded", t("Faded")],
];

export const TREND_LABELS: Record<string, string> = {
  better: t("Better than last time"),
  same: t("Same as last time"),
  faded: t("Faded since last time"),
};

export interface SeshMixDraft {
  flowerBatchId?: string | null;
  flowerAmount?: number | null;
  concentrateBatchId?: string | null;
  concentrateKind?: ConcentrateKind | null;
  concentrateAmount?: number | null;
  method?: HitMethod;
  hitId?: string | null;
  summary?: string;
}

export interface CheckInFormHandle {
  submit: () => Promise<void>;
}

function daysSince(iso: string) {
  const then = new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
  return Number.isNaN(then) ? null : Math.max(0, Math.round((Date.now() - then) / 86_400_000));
}

export interface CheckInFormStateSummary {
  busy: boolean;
  error: string | null;
  dirty: boolean;
  isEditing: boolean;
}

interface CheckInFormProps {
  batch?: Batch;
  batches?: Batch[];
  settings?: AppSettings;
  existingCheckin?: CheckIn | null;
  initialMix?: SeshMixDraft | null;
  initialMethod?: string;
  linkedHitId?: string | null;
  linkedHitLabel?: string;
  onSave: (input: AddCheckInInput) => Promise<void>;
  onUpdate?: (checkinId: string, input: UpdateCheckInInput) => Promise<void>;
  onLogHitAndSave?: (
    hitInput: LogHitInput,
    buildCheckin: (hitId?: string | null) => AddCheckInInput,
  ) => Promise<void>;
  onCancel: () => void;
  /** Offers the full five-score batch review instead. */
  onFullReview?: () => void;
  /** When hosted inside Dialog, let Dialog control the sticky footer & dirty check. */
  hideFooter?: boolean;
  /** Shows one step of the review at a time; the host draws the step bar and Back / Next. */
  step?: SeshStep;
  onStateChange?: (state: CheckInFormStateSummary) => void;
  formRef?: Ref<CheckInFormHandle>;
}

/**
 * Live Sesh Review composer: supports Single Jar or Herb+Concentrate Mix,
 * method/setup notes, optional stash hit deduction, effects/downsides,
 * aroma & taste drawers, and edit mode.
 */
/** The method a new session on this jar starts with: a cart's type decides it, otherwise the format's default. */
function defaultMethodForBatch(b: Batch, settings?: AppSettings | null): string {
  const fallback = defaultMethodForCategory(b.category, settings);
  return b.category === "cart" ? methodForCartType(b.cart_type, methodsForCategory("cart", settings), fallback) : fallback;
}

export function CheckInForm({
  batch,
  batches,
  settings,
  existingCheckin,
  initialMix,
  initialMethod,
  linkedHitId,
  linkedHitLabel,
  onSave,
  onUpdate,
  onLogHitAndSave,
  onCancel,
  onFullReview,
  hideFooter = false,
  step,
  onStateChange,
  formRef,
}: CheckInFormProps) {
  const prefs = usePrefs();
  const poolBatches = useMemo(() => {
    const raw = batches?.length ? batches : batch ? [batch] : [];
    const seen = new Set<string>();
    const out: Batch[] = [];
    const priorityIds = new Set(
      [batch?.id, existingCheckin?.batch_id, existingCheckin?.partner_batch_id].filter(Boolean) as string[],
    );
    const ordered = [...raw].sort((a, b) => {
      const pa = priorityIds.has(a.id) ? 0 : a.status === "active" ? 1 : 2;
      const pb = priorityIds.has(b.id) ? 0 : b.status === "active" ? 1 : 2;
      return pa - pb || (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
    });
    for (const item of ordered) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }, [batches, batch, existingCheckin]);

  const flowerBatches = useMemo(
    () => poolBatches.filter((b) => b.category === "flower" && (b.status === "active" || b.id === batch?.id || b.id === existingCheckin?.batch_id)),
    [poolBatches, batch, existingCheckin],
  );
  const concBatches = useMemo(
    () =>
      poolBatches.filter(
        (b) =>
          // Logging a mix hit needs a concentrate jar; a cart only stays listed
          // when an existing sesh already names it as the partner.
          (b.category === "concentrate" || b.id === existingCheckin?.partner_batch_id) &&
          (b.status === "active" || b.id === existingCheckin?.partner_batch_id || b.id === initialMix?.concentrateBatchId),
      ),
    [poolBatches, existingCheckin, initialMix],
  );
  const canMix = poolBatches.length >= 2 && flowerBatches.length > 0 && concBatches.length > 0;

  const isEditing = Boolean(existingCheckin);
  const initIsMix = Boolean(
    canMix && (existingCheckin?.partner_batch_id || (initialMix && initialMix.flowerBatchId !== null)),
  );
  const [seshScope, setSeshScope] = useState<"single" | "mix">(initIsMix ? "mix" : "single");

  const defaultPrimaryId =
    existingCheckin?.batch_id ||
    initialMix?.flowerBatchId ||
    batch?.id ||
    poolBatches[0]?.id ||
    "";
  const [primaryId, setPrimaryId] = useState(defaultPrimaryId);
  const [partnerId, setPartnerId] = useState(() => {
    if (existingCheckin?.partner_batch_id) return existingCheckin.partner_batch_id;
    if (initialMix?.concentrateBatchId) return initialMix.concentrateBatchId;
    return concBatches.find((b) => b.id !== defaultPrimaryId)?.id ?? concBatches[0]?.id ?? "";
  });

  const primaryBatch = useMemo(
    () => poolBatches.find((b) => b.id === primaryId) ?? batch ?? poolBatches[0],
    [poolBatches, primaryId, batch],
  );
  const partnerBatch = useMemo(
    () => poolBatches.find((b) => b.id === partnerId && b.id !== primaryBatch?.id) ?? concBatches.find((b) => b.id !== primaryBatch?.id) ?? null,
    [poolBatches, partnerId, primaryBatch, concBatches],
  );

  const last = useMemo(
    () => (primaryBatch ? entriesOf(primaryBatch).find((e) => e.kind !== "nose") ?? entriesOf(primaryBatch)[0] ?? null : null),
    [primaryBatch],
  );
  const lastScore = last?.overall ?? null;

  const [overall, setOverall] = useState<number>(() => {
    if (existingCheckin) return existingCheckin.overall_rating;
    // The picker has whole steps only
    return lastScore != null ? Math.max(1, Math.round(lastScore)) : 8;
  });
  const [trend, setTrend] = useState<CheckInTrend>(() => {
    if (existingCheckin) return existingCheckin.trend;
    return lastScore != null ? "same" : "";
  });
  const [method, setMethod] = useState<string>(() => {
    if (existingCheckin?.method) return existingCheckin.method;
    if (initialMethod) return initialMethod;
    if (initialMix?.method) return initialMix.method;
    return primaryBatch ? defaultMethodForBatch(primaryBatch, settings) : "bong";
  });
  const [setupNote, setSetupNote] = useState(existingCheckin?.setup_note ?? "");
  const [aromas, setAromas] = useState<string[]>(existingCheckin?.aromas ?? last?.aromas ?? []);
  const [tastes, setTastes] = useState<string[]>(existingCheckin?.tastes ?? last?.tastes ?? []);
  const [effects, setEffects] = useState<string[]>(existingCheckin?.effects ?? []);
  const [negatives, setNegatives] = useState<string[]>(existingCheckin?.negatives ?? []);
  const moments: SeshMoment[] = existingCheckin?.moments ?? [];
  const [note, setNote] = useState(existingCheckin?.note ?? "");

  // Optional hit deduction (only on new seshes without a pre-linked hit)
  const effectiveLinkedHitId = existingCheckin?.hit_id ?? linkedHitId ?? null;
  const [deductHit, setDeductHit] = useState(false);
  const methodUnit = unitForMethod(method, settings);
  // A piece-based edible is dosed by the piece (a 25 mg gummy), not the generic default
  const pieceDose =
    primaryBatch?.category === "edible" && primaryBatch.pieces_total && primaryBatch.pieces_total > 0
      ? primaryBatch.initial_amount / primaryBatch.pieces_total
      : null;
  const defaultDose =
    pieceDose ?? settings?.default_doses?.[method] ?? (methodUnit === "mg" ? 10 : methodUnit === "mL" ? 0.02 : 0.15);
  const [hitAmount, setHitAmount] = useState<number>(() => initialMix?.flowerAmount ?? defaultDose);
  // Until the amount is typed, a single-jar hit follows the jar's own default dose
  const [amountTouched, setAmountTouched] = useState(false);
  const isMixScope = seshScope === "mix";
  const shownHitAmount = isMixScope || amountTouched ? hitAmount : defaultDose;
  const [concHitAmount, setConcHitAmount] = useState<number>(() => initialMix?.concentrateAmount ?? 0.04);
  const [hitCount, setHitCount] = useState<number>(1);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stepped = step !== undefined;
  const on = (s: SeshStep) => !stepped || step === s;
  // In steps the jar, method and stash line fold into one summary until asked for
  const [setupOpen, setSetupOpen] = useState(false);
  const showSetup = !stepped || setupOpen;
  const rootRef = useRef<HTMLDivElement>(null);

  const initialSnap = useRef(
    JSON.stringify([
      defaultPrimaryId,
      initIsMix ? "mix" : "single",
      existingCheckin?.partner_batch_id ?? "",
      existingCheckin?.overall_rating ?? (lastScore != null ? Math.round(lastScore * 2) / 2 : 8),
      existingCheckin?.trend ?? (lastScore != null ? "same" : ""),
      existingCheckin?.method ?? initialMethod ?? initialMix?.method ?? (primaryBatch ? defaultMethodForBatch(primaryBatch, settings) : "bong"),
      existingCheckin?.setup_note ?? "",
      existingCheckin?.aromas ?? last?.aromas ?? [],
      existingCheckin?.tastes ?? last?.tastes ?? [],
      existingCheckin?.effects ?? [],
      existingCheckin?.negatives ?? [],
      existingCheckin?.note ?? "",
    ]),
  );

  const dirty =
    JSON.stringify([
      primaryBatch?.id ?? "",
      seshScope,
      seshScope === "mix" ? partnerBatch?.id ?? "" : "",
      overall,
      trend,
      method,
      setupNote,
      aromas,
      tastes,
      effects,
      negatives,
      note,
    ]) !== initialSnap.current || deductHit;

  useEffect(() => {
    onStateChange?.({ busy, error, dirty, isEditing });
  }, [busy, error, dirty, isEditing, onStateChange]);

  useEffect(() => {
    if (hideFooter) return;
    const first = rootRef.current?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled])");
    first?.focus({ preventScroll: true });
  }, [hideFooter]);

  // A cart's type already says how it is hit, so there is nothing to ask
  const askMethod = !(primaryBatch?.category === "cart" && primaryBatch.cart_type);
  const methodOptions = useMemo(() => {
    if (!primaryBatch) return ["bong", "joint", "dry_herb_vape"];
    const base = methodsForCategory(primaryBatch.category, settings);
    return method && !base.includes(method) ? [method, ...base] : base;
  }, [primaryBatch, settings, method]);

  function handleSelectPrimaryBatch(nextId: string) {
    setPrimaryId(nextId);
    const nextBatch = poolBatches.find((b) => b.id === nextId);
    if (!nextBatch) return;
    if (!isEditing) {
      const nextMethod = defaultMethodForBatch(nextBatch, settings);
      setMethod(nextMethod);
      const u = unitForMethod(nextMethod, settings);
      setHitAmount(settings?.default_doses?.[nextMethod] ?? (u === "mg" ? 10 : u === "mL" ? 0.02 : 0.15));
      const nextLast = entriesOf(nextBatch)[0] ?? null;
      if (nextLast && aromas.length === 0 && tastes.length === 0 && !note) {
        setAromas(nextLast.aromas ?? []);
        setTastes(nextLast.tastes ?? []);
      }
    }
  }

  async function save() {
    if (busy || !primaryBatch) return;
    setBusy(true);
    setError(null);
    const partner = seshScope === "mix" && partnerBatch ? partnerBatch : null;
    const mixSummary = partner
      ? initialMix?.summary || `${batchTitle(primaryBatch)} + ${batchTitle(partner)}`
      : "";

    const buildPayload = (resolvedHitId?: string | null): AddCheckInInput => ({
      batch_id: primaryBatch.id,
      entry_kind: "sesh",
      overall_rating: overall,
      trend,
      aromas,
      tastes,
      effects,
      negatives,
      method,
      setup_note: setupNote.trim(),
      partner_batch_id: partner ? partner.id : null,
      mix_summary: mixSummary,
      hit_id: resolvedHitId ?? effectiveLinkedHitId ?? null,
      moments,
      note: note.trim(),
    });

    try {
      if (isEditing && existingCheckin && onUpdate) {
        await onUpdate(existingCheckin.id, buildPayload(existingCheckin.hit_id));
      } else if (!isEditing && deductHit && onLogHitAndSave) {
        const safeCount = Math.max(1, Math.round(hitCount) || 1);
        const hitInput: LogHitInput = partner
          ? {
              mix: {
                flower_batch_id: primaryBatch.id,
                flower_amount: Math.max(0.01, Number(hitAmount) || 0.15),
                concentrate_batch_id: partner.id,
                concentrate_kind: partner.concentrate_kind || undefined,
                concentrate_amount: Math.max(0.01, Number(concHitAmount) || 0.04),
                method,
                count: safeCount,
                note: note.trim() || undefined,
              },
            }
          : {
              batch_id: primaryBatch.id,
              category: primaryBatch.category,
              concentrate_kind: primaryBatch.concentrate_kind || undefined,
              ingestible_kind: primaryBatch.ingestible_kind || undefined,
              method,
              // Amount is per hit, like the mix fields; the backend takes the total.
              // Left untouched, the backend works out the dose itself (per piece, per method).
              amount: amountTouched ? Math.max(0.01, Number(hitAmount) || defaultDose) * safeCount : null,
              count: safeCount,
              note: note.trim() || undefined,
            };
        await onLogHitAndSave(hitInput, buildPayload);
      } else {
        await onSave(buildPayload());
      }
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save live sesh review."));
      setBusy(false);
    }
  }

  useImperativeHandle(formRef, () => ({ submit: save }));

  if (!primaryBatch) return null;

  const days = daysSince(primaryBatch.purchase_date);
  const context = [
    primaryBatch.grower,
    t("bought {date}", { date: shortDate(primaryBatch.purchase_date) }),
    days != null ? t("day {n}", { n: days }) : "",
    last ? t("last entry {date}", { date: shortDate(last.date) }) : t("first sesh"),
  ]
    .filter(Boolean)
    .join(" · ");

  // The first impression logged with the buy: a new jar's first sesh starts from it
  const firstNose = entriesOf(primaryBatch)
    .filter((e) => e.kind === "nose" && e.aromas.length > 0)
    .at(-1);
  const startedFromNose = !isEditing && last?.kind === "nose" && last.aromas.length > 0;
  const setupSummary = [
    seshScope === "mix" && partnerBatch
      ? `${batchTitle(primaryBatch)} + ${batchTitle(partnerBatch)}`
      : batchTitle(primaryBatch),
    t(formatMethodLabel(method)),
    setupNote.trim(),
    effectiveLinkedHitId
      ? t("linked to your logged hit")
      : deductHit
        ? t("logs a hit when saved")
        : "",
  ]
    .filter(Boolean)
    .join(" · ");

  function toggleTag(list: string[], setList: (next: string[]) => void, tag: string) {
    setList(list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag]);
  }

  return (
    <div
      ref={rootRef}
      className="ci"
      onKeyDown={
        hideFooter
          ? undefined
          : (e) => {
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
            }
      }
    >
      {stepped ? (
        <div className="rv-setup-bar">
          <span>{setupSummary}</span>
          <button type="button" className="linkish" aria-expanded={setupOpen} onClick={() => setSetupOpen((v) => !v)}>
            {setupOpen ? t("Hide setup") : t("Change")}
          </button>
        </div>
      ) : (
        <div className="sesh-top-bar">
          <p className="ci-context">
            <b>{isEditing ? t("Edit live sesh") : t("Live sesh")}</b> · {context}
          </p>
        </div>
      )}

      {showSetup && linkedHitLabel && effectiveLinkedHitId && (
        <div className="sesh-linked-pill">
          {tx("Linked to logged hit: {hit} (won't double-deduct stash)", { hit: <b>{linkedHitLabel}</b> })}
        </div>
      )}

      {showSetup && (poolBatches.length > 1 || canMix) && (
        <div className="ci-row sesh-jar-row">
          <span className="ci-label">{t("What's in the sesh")}</span>
          <div className="sesh-jar-controls">
            {canMix && (
              <div className="segmented" role="radiogroup" aria-label={t("Session jar count")}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={seshScope === "single"}
                  className={`segmented-btn ${seshScope === "single" ? "active" : ""}`}
                  onClick={() => setSeshScope("single")}
                >
                  {t("Single jar")}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={seshScope === "mix"}
                  className={`segmented-btn ${seshScope === "mix" ? "active" : ""}`}
                  onClick={() => {
                    setSeshScope("mix");
                    if (primaryBatch.category !== "flower" && flowerBatches[0]) {
                      setPrimaryId(flowerBatches[0].id);
                    }
                    if (!partnerBatch && concBatches[0]) {
                      setPartnerId(concBatches[0].id);
                    }
                  }}
                >
                  {t("Herb + Concentrate Mix")}
                </button>
              </div>
            )}
            <div className="sesh-pickers">
              <select
                className="input"
                aria-label={seshScope === "mix" ? t("Flower jar") : t("Jar")}
                value={primaryBatch.id}
                onChange={(e) => handleSelectPrimaryBatch(e.target.value)}
              >
                {(seshScope === "mix" && flowerBatches.length > 0 ? flowerBatches : poolBatches).map((b) => (
                  <option key={b.id} value={b.id}>
                    {batchTitle(b)}
                    {b.grower ? ` · ${b.grower}` : ""}
                    {b.status !== "active" ? ` (${t(b.status)})` : ""}
                  </option>
                ))}
              </select>
              {seshScope === "mix" && concBatches.length > 0 && (
                <select
                  className="input"
                  aria-label={t("Concentrate jar")}
                  value={partnerBatch?.id ?? ""}
                  onChange={(e) => setPartnerId(e.target.value)}
                >
                  {concBatches
                    .filter((b) => b.id !== primaryBatch.id)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        + {batchTitle(b)}
                        {b.grower ? ` · ${b.grower}` : ""}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>
        </div>
      )}

      {showSetup && (
      <div className="ci-row">
        <span className="ci-label">{askMethod ? t("Method & setup") : t("Setup")}</span>
        <div className="sesh-method-col">
          {askMethod && (
          <div className="chips">
            {methodOptions.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                className={`chip ${method === m ? "selected" : ""}`}
                onClick={() => {
                  setMethod(m);
                  if (!isEditing) {
                    const u = unitForMethod(m, settings);
                    setHitAmount(settings?.default_doses?.[m] ?? (u === "mg" ? 10 : u === "mL" ? 0.02 : 0.15));
                  }
                }}
              >
                {t(formatMethodLabel(m))}
              </button>
            ))}
          </div>
          )}
          <input
            type="text"
            className="input"
            maxLength={120}
            placeholder={t("Temp / setup note (optional, e.g. 505°F quartz, 190°C Venty)…")}
            value={setupNote}
            onChange={(e) => setSetupNote(e.target.value)}
          />
        </div>
      </div>
      )}

      {showSetup && !isEditing && !effectiveLinkedHitId && onLogHitAndSave && (
        <div className="ci-row">
          <span className="ci-label">{t("Stash deduction")}</span>
          <div className="sesh-deduct">
            <label className="sesh-deduct-toggle">
              <input
                type="checkbox"
                checked={deductHit}
                onChange={(e) => setDeductHit(e.target.checked)}
              />
              <span>{t("Also log a hit & deduct from stash when saving")}</span>
            </label>
            {deductHit && (
              <div className="sesh-deduct-fields">
                <label>
                  <span>{seshScope === "mix" ? t("Flower (g) per hit") : t("Amount ({unit}) per hit", { unit: methodUnit })}</span>
                  <input
                    type="number"
                    className="input num"
                    step={methodUnit === "mg" ? 1 : 0.01}
                    min={0.01}
                    value={shownHitAmount}
                    onChange={(e) => {
                      setAmountTouched(true);
                      setHitAmount(parseFloat(e.target.value) || 0);
                    }}
                  />
                </label>
                {seshScope === "mix" && partnerBatch && (
                  <label>
                    <span>{t("Concentrate (g)")}</span>
                    <input
                      type="number"
                      className="input num"
                      step={0.01}
                      min={0.01}
                      value={concHitAmount}
                      onChange={(e) => setConcHitAmount(parseFloat(e.target.value) || 0)}
                    />
                  </label>
                )}
                <label>
                  <span>{t("Count")}</span>
                  <input
                    type="number"
                    className="input num"
                    step={1}
                    min={1}
                    max={50}
                    value={hitCount}
                    onChange={(e) => setHitCount(parseInt(e.target.value, 10) || 1)}
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {on("score") && (
      <div className="ci-row">
        <span className="ci-label">{t("Sesh rating")}</span>
        <div className="steps steps-sesh" role="radiogroup" aria-label={t("Sesh rating")}>
          <button
            type="button"
            role="radio"
            aria-checked={overall === 0}
            className={`step step-unrated ${overall === 0 ? "on" : ""}`}
            onClick={() => setOverall(0)}
          >
            {t("Unrated")}
          </button>
          {SCORE_STEPS.map((s) => {
            const on = overall > 0 && Math.abs(overall - s) < 0.01;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={on}
                className={`step num ${on ? "on" : ""} ${overall > 0 && s <= overall ? "lit" : ""}`}
                onClick={() => setOverall(on ? 0 : s)}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>
      )}

      {on("score") && lastScore != null && (
        <div className="ci-row">
          <span className="ci-label">{t("Since last time")}</span>
          <div className="segmented" role="radiogroup" aria-label={t("Since last time")}>
            {TRENDS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={trend === value}
                className={`segmented-btn ${trend === value ? "active" : ""}`}
                onClick={() => setTrend(trend === value ? "" : value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {on("palate") && firstNose && (
        <p className="fld-hint rv-nose-ref">
          {startedFromNose
            ? t("Started from your first impression on {date}. Update it if the jar evolved.", {
                date: shortDate(firstNose.date),
              })
            : t("First impression on {date}: {tags}", {
                date: shortDate(firstNose.date),
                tags: firstNose.aromas.map((tag) => t(tag)).join(", "),
              })}
        </p>
      )}
      {on("palate") && (
      <>
      <div className="ci-row">
        <span className="ci-label">{t("Aroma")}</span>
        <FlavorDrawer
          selected={aromas}
          onChange={setAromas}
          terpenes={primaryBatch.terpenes}
          smartFoldInitial={prefs.checkinSmartFold}
          emptyHint=""
        />
      </div>
      <div className="ci-row">
        <span className="ci-label">
          {t("Taste")}
          {aromas.length > 0 && (
            <button
              type="button"
              className="linkish ci-copy"
              onClick={() => setTastes([...aromas])}
            >
              {t("same as aroma")}
            </button>
          )}
        </span>
        <FlavorDrawer
          selected={tastes}
          onChange={setTastes}
          terpenes={primaryBatch.terpenes}
          smartFoldInitial={prefs.checkinSmartFold}
          emptyHint=""
        />
      </div>
      </>
      )}

      {on("effects") && (
      <>
      <div className="ci-row">
        <span className="ci-label">{t("Effects")}</span>
        <div className="chips">
          {EFFECT_TAGS.map((tag) => {
            const on = effects.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected" : ""}`}
                onClick={() => toggleTag(effects, setEffects, tag)}
              >
                {t(tag)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ci-row">
        <span className="ci-label">{t("Downsides")}</span>
        <div className="chips">
          {NEGATIVE_TAGS.map((tag) => {
            const on = negatives.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "selected-danger" : ""}`}
                onClick={() => toggleTag(negatives, setNegatives, tag)}
              >
                {t(tag)}
              </button>
            );
          })}
        </div>
      </div>
      </>
      )}

      {on("note") && (
      <div className="ci-row">
        <label className="ci-label" htmlFor={`ci-note-${primaryBatch.id}`}>
          {t("Sesh note")}
        </label>
        <textarea
          id={`ci-note-${primaryBatch.id}`}
          className="textarea"
          rows={2}
          maxLength={1000}
          placeholder={t("Orange peel still louder than last week, smooth low-temp finish…")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      )}

      {!hideFooter && (
        <div className="ci-foot">
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="lib-fine">
              {isEditing
                ? t("Updating existing sesh entry.")
                : last
                  ? t("Started from recent nose/taste tags.")
                  : t("Ctrl+Enter saves.")}
            </span>
          )}
          {onFullReview && (
            <button type="button" className="btn btn-sm" onClick={onFullReview}>
              {t("Batch review…")}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            {t("Cancel")}
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
            {busy ? t("Saving…") : isEditing ? t("Save sesh") : t("Save live sesh")}
          </button>
        </div>
      )}
    </div>
  );
}

