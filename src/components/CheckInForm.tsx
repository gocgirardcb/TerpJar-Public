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
  methodsForCategory,
  unitForMethod,
} from "../types/domain";
import { usePrefs } from "../prefs";
import { entriesOf } from "../tasting";
import { FlavorDrawer } from "./FlavorDrawer";
import { shortDate } from "./JarParts";

export const SCORE_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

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

const QUICK_MOMENTS = ["First pull", "Peak onset", "Terps fade", "Exhale / finish"];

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

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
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
  initialMode?: "fast" | "staged";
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
  onStateChange?: (state: CheckInFormStateSummary) => void;
  formRef?: Ref<CheckInFormHandle>;
}

/**
 * Live Sesh Review composer: supports Fast Sesh Card (Option A) and Staged Live
 * Tracker (Option B) with Single Jar or Herb+Concentrate Mix, method/setup notes,
 * optional stash hit deduction, effects/downsides, aroma & taste drawers, and edit mode.
 */
export function CheckInForm({
  batch,
  batches,
  settings,
  existingCheckin,
  initialMode,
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
          (b.category === "concentrate" || b.category === "cart") &&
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

  const [seshMode, setSeshMode] = useState<"fast" | "staged">(
    initialMode ?? (existingCheckin?.moments?.length ? "staged" : "fast"),
  );
  const [overall, setOverall] = useState<number>(() => {
    if (existingCheckin) return existingCheckin.overall_rating;
    return lastScore != null ? Math.round(lastScore * 2) / 2 : 4;
  });
  const [trend, setTrend] = useState<CheckInTrend>(() => {
    if (existingCheckin) return existingCheckin.trend;
    return lastScore != null ? "same" : "";
  });
  const [method, setMethod] = useState<string>(() => {
    if (existingCheckin?.method) return existingCheckin.method;
    if (initialMethod) return initialMethod;
    if (initialMix?.method) return initialMix.method;
    return primaryBatch ? defaultMethodForCategory(primaryBatch.category, settings) : "bong";
  });
  const [setupNote, setSetupNote] = useState(existingCheckin?.setup_note ?? "");
  const [aromas, setAromas] = useState<string[]>(existingCheckin?.aromas ?? last?.aromas ?? []);
  const [tastes, setTastes] = useState<string[]>(existingCheckin?.tastes ?? last?.tastes ?? []);
  const [effects, setEffects] = useState<string[]>(existingCheckin?.effects ?? []);
  const [negatives, setNegatives] = useState<string[]>(existingCheckin?.negatives ?? []);
  const [moments, setMoments] = useState<SeshMoment[]>(existingCheckin?.moments ?? []);
  const [momentDraft, setMomentDraft] = useState("");
  const [note, setNote] = useState(existingCheckin?.note ?? "");

  // Staged live timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Optional hit deduction (only on new seshes without a pre-linked hit)
  const effectiveLinkedHitId = existingCheckin?.hit_id ?? linkedHitId ?? null;
  const [deductHit, setDeductHit] = useState(false);
  const methodUnit = unitForMethod(method, settings);
  const defaultDose = settings?.default_doses?.[method] ?? (methodUnit === "mg" ? 10 : methodUnit === "mL" ? 0.02 : 0.15);
  const [hitAmount, setHitAmount] = useState<number>(() => initialMix?.flowerAmount ?? defaultDose);
  const [concHitAmount, setConcHitAmount] = useState<number>(() => initialMix?.concentrateAmount ?? 0.04);
  const [hitCount, setHitCount] = useState<number>(1);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const initialSnap = useRef(
    JSON.stringify([
      defaultPrimaryId,
      initIsMix ? "mix" : "single",
      existingCheckin?.partner_batch_id ?? "",
      existingCheckin?.overall_rating ?? (lastScore != null ? Math.round(lastScore * 2) / 2 : 4),
      existingCheckin?.trend ?? (lastScore != null ? "same" : ""),
      existingCheckin?.method ?? initialMethod ?? initialMix?.method ?? (primaryBatch ? defaultMethodForCategory(primaryBatch.category, settings) : "bong"),
      existingCheckin?.setup_note ?? "",
      existingCheckin?.aromas ?? last?.aromas ?? [],
      existingCheckin?.tastes ?? last?.tastes ?? [],
      existingCheckin?.effects ?? [],
      existingCheckin?.negatives ?? [],
      existingCheckin?.moments ?? [],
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
      moments,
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
      const nextMethod = defaultMethodForCategory(nextBatch.category, settings);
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

  function stampMoment(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setMoments((prev) => [...prev, { time: fmtClock(elapsedSec), text: clean }]);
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
              amount: Math.max(0.01, Number(hitAmount) || defaultDose),
              count: safeCount,
              note: note.trim() || undefined,
            };
        await onLogHitAndSave(hitInput, buildPayload);
      } else {
        await onSave(buildPayload());
      }
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save live sesh review.");
      setBusy(false);
    }
  }

  useImperativeHandle(formRef, () => ({ submit: save }));

  if (!primaryBatch) return null;

  const days = daysSince(primaryBatch.purchase_date);
  const context = [
    primaryBatch.grower,
    `bought ${shortDate(primaryBatch.purchase_date)}`,
    days != null ? `day ${days}` : "",
    last ? `last entry ${shortDate(last.date)}` : "first sesh",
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
      <div className="sesh-top-bar">
        <p className="ci-context">
          <b>{isEditing ? "Edit live sesh" : "Live sesh"}</b> · {context}
        </p>
        <div className="segmented sesh-style-toggle" role="tablist" aria-label="Live sesh layout">
          <button
            type="button"
            role="tab"
            aria-selected={seshMode === "fast"}
            className={`segmented-btn ${seshMode === "fast" ? "active" : ""}`}
            onClick={() => setSeshMode("fast")}
          >
            Fast card
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={seshMode === "staged"}
            className={`segmented-btn ${seshMode === "staged" ? "active" : ""}`}
            onClick={() => setSeshMode("staged")}
          >
            Staged tracker
          </button>
        </div>
      </div>

      {linkedHitLabel && effectiveLinkedHitId && (
        <div className="sesh-linked-pill">
          Linked to logged hit: <b>{linkedHitLabel}</b> (won&apos;t double-deduct stash)
        </div>
      )}

      {(poolBatches.length > 1 || canMix) && (
        <div className="ci-row sesh-jar-row">
          <span className="ci-label">What&apos;s in the sesh</span>
          <div className="sesh-jar-controls">
            {canMix && (
              <div className="segmented" role="radiogroup" aria-label="Session jar count">
                <button
                  type="button"
                  role="radio"
                  aria-checked={seshScope === "single"}
                  className={`segmented-btn ${seshScope === "single" ? "active" : ""}`}
                  onClick={() => setSeshScope("single")}
                >
                  Single jar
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
                  Herb + Concentrate Mix
                </button>
              </div>
            )}
            <div className="sesh-pickers">
              <select
                className="input"
                aria-label={seshScope === "mix" ? "Flower jar" : "Jar"}
                value={primaryBatch.id}
                onChange={(e) => handleSelectPrimaryBatch(e.target.value)}
              >
                {(seshScope === "mix" && flowerBatches.length > 0 ? flowerBatches : poolBatches).map((b) => (
                  <option key={b.id} value={b.id}>
                    {batchTitle(b)}
                    {b.grower ? ` · ${b.grower}` : ""}
                    {b.status !== "active" ? ` (${b.status})` : ""}
                  </option>
                ))}
              </select>
              {seshScope === "mix" && concBatches.length > 0 && (
                <select
                  className="input"
                  aria-label="Concentrate jar"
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

      {seshMode === "staged" && (
        <div className="sesh-timer">
          <div className="sesh-timer-head">
            <div className="sesh-clock num">{fmtClock(elapsedSec)}</div>
            <div className="sesh-timer-btns">
              <button
                type="button"
                className={`btn btn-sm ${timerRunning ? "" : "btn-primary"}`}
                onClick={() => setTimerRunning((r) => !r)}
              >
                {timerRunning ? "Pause" : elapsedSec > 0 ? "Resume" : "Start sesh timer"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={elapsedSec === 0 && !timerRunning}
                onClick={() => {
                  setTimerRunning(false);
                  setElapsedSec(0);
                }}
              >
                Reset
              </button>
            </div>
          </div>
          <div className="sesh-quick-stamps">
            {QUICK_MOMENTS.map((label) => (
              <button
                key={label}
                type="button"
                className="chip"
                onClick={() => stampMoment(label)}
              >
                + {label}
              </button>
            ))}
          </div>
          <div className="sesh-moment-add">
            <input
              type="text"
              className="input"
              maxLength={300}
              placeholder="Stamp what you taste or feel right now…"
              value={momentDraft}
              onChange={(e) => setMomentDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  stampMoment(momentDraft);
                  setMomentDraft("");
                }
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              disabled={!momentDraft.trim()}
              onClick={() => {
                stampMoment(momentDraft);
                setMomentDraft("");
              }}
            >
              Stamp @ {fmtClock(elapsedSec)}
            </button>
          </div>
          {moments.length > 0 && (
            <ul className="sesh-moments">
              {moments.map((m, idx) => (
                <li key={`${m.time}-${idx}`}>
                  <span className="sesh-moment-time num">{m.time || "00:00"}</span>
                  <span className="sesh-moment-text">{m.text}</span>
                  <button
                    type="button"
                    className="linkish sesh-moment-del"
                    aria-label="Remove moment"
                    onClick={() => setMoments((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="ci-row">
        <span className="ci-label">Method &amp; setup</span>
        <div className="sesh-method-col">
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
                {formatMethodLabel(m)}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="input"
            maxLength={120}
            placeholder="Temp / setup note (optional, e.g. 505°F quartz, 190°C Venty)…"
            value={setupNote}
            onChange={(e) => setSetupNote(e.target.value)}
          />
        </div>
      </div>

      {!isEditing && !effectiveLinkedHitId && onLogHitAndSave && (
        <div className="ci-row">
          <span className="ci-label">Stash deduction</span>
          <div className="sesh-deduct">
            <label className="sesh-deduct-toggle">
              <input
                type="checkbox"
                checked={deductHit}
                onChange={(e) => setDeductHit(e.target.checked)}
              />
              <span>Also log a hit &amp; deduct from stash when saving</span>
            </label>
            {deductHit && (
              <div className="sesh-deduct-fields">
                <label>
                  <span>{seshScope === "mix" ? "Flower (g)" : `Amount (${methodUnit})`}</span>
                  <input
                    type="number"
                    className="input num"
                    step={methodUnit === "mg" ? 1 : 0.01}
                    min={0.01}
                    value={hitAmount}
                    onChange={(e) => setHitAmount(parseFloat(e.target.value) || 0)}
                  />
                </label>
                {seshScope === "mix" && partnerBatch && (
                  <label>
                    <span>Concentrate (g)</span>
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
                  <span>Count</span>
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

      <div className="ci-row">
        <span className="ci-label">Sesh rating</span>
        <div className="steps" role="radiogroup" aria-label="Sesh rating">
          <button
            type="button"
            role="radio"
            aria-checked={overall === 0}
            className={`step step-unrated ${overall === 0 ? "on" : ""}`}
            onClick={() => setOverall(0)}
          >
            Unrated
          </button>
          {SCORE_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={overall === s}
              className={`step num ${overall === s ? "on" : ""} ${overall > 0 && s <= overall ? "lit" : ""}`}
              onClick={() => setOverall(overall === s ? 0 : s)}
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
                onClick={() => setTrend(trend === value ? "" : value)}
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
          terpenes={primaryBatch.terpenes}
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
          terpenes={primaryBatch.terpenes}
          smartFoldInitial={prefs.checkinSmartFold}
          emptyHint=""
        />
      </div>

      <div className="ci-row">
        <span className="ci-label">Effects</span>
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
                {tag}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ci-row">
        <span className="ci-label">Downsides</span>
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
                {tag}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ci-row">
        <label className="ci-label" htmlFor={`ci-note-${primaryBatch.id}`}>
          Sesh note
        </label>
        <textarea
          id={`ci-note-${primaryBatch.id}`}
          className="textarea"
          rows={2}
          maxLength={1000}
          placeholder="Orange peel still louder than last week, smooth low-temp finish…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {!hideFooter && (
        <div className="ci-foot">
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="lib-fine">
              {isEditing ? "Updating existing sesh entry." : last ? "Started from recent nose/taste tags." : "Ctrl+Enter saves."}
            </span>
          )}
          {onFullReview && (
            <button type="button" className="btn btn-sm" onClick={onFullReview}>
              Batch review…
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
            {busy ? "Saving…" : isEditing ? "Save sesh" : "Save live sesh"}
          </button>
        </div>
      )}
    </div>
  );
}

