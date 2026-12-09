import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type {
  AppSettings,
  Batch,
  CheckIn,
  CheckInTrend,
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
} from "../types/domain";
import { t } from "../i18n";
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

export interface CheckInFormHandle {
  submit: () => Promise<void>;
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
  existingCheckin: CheckIn;
  onUpdate?: (checkinId: string, input: UpdateCheckInInput) => Promise<void>;
  onCancel: () => void;
  /** When hosted inside Dialog, let Dialog control the sticky footer & dirty check. */
  hideFooter?: boolean;
  /** Shows one step of the review at a time; the host draws the step bar and Back / Next. */
  step?: SeshStep;
  onStateChange?: (state: CheckInFormStateSummary) => void;
  formRef?: Ref<CheckInFormHandle>;
}

/** The method a session on this jar defaults to: a cart's type decides it, otherwise the format's default. */
function defaultMethodForBatch(b: Batch, settings?: AppSettings | null): string {
  const fallback = defaultMethodForCategory(b.category, settings);
  return b.category === "cart" ? methodForCartType(b.cart_type, methodsForCategory("cart", settings), fallback) : fallback;
}

/**
 * Editor for a previously logged Live Sesh entry: supports Single Jar or
 * Herb+Concentrate Mix, method/setup notes, effects/downsides, and aroma & taste drawers.
 */
export function CheckInForm({
  batch,
  batches,
  settings,
  existingCheckin,
  onUpdate,
  onCancel,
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
      [batch?.id, existingCheckin.batch_id, existingCheckin.partner_batch_id].filter(Boolean) as string[],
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
    () => poolBatches.filter((b) => b.category === "flower" && (b.status === "active" || b.id === batch?.id || b.id === existingCheckin.batch_id)),
    [poolBatches, batch, existingCheckin],
  );
  const concBatches = useMemo(
    () =>
      poolBatches.filter(
        (b) =>
          (b.category === "concentrate" || b.id === existingCheckin.partner_batch_id) &&
          (b.status === "active" || b.id === existingCheckin.partner_batch_id),
      ),
    [poolBatches, existingCheckin],
  );
  const canMix = poolBatches.length >= 2 && flowerBatches.length > 0 && concBatches.length > 0;

  const initIsMix = Boolean(canMix && existingCheckin.partner_batch_id);
  const [seshScope, setSeshScope] = useState<"single" | "mix">(initIsMix ? "mix" : "single");

  const defaultPrimaryId = existingCheckin.batch_id || batch?.id || poolBatches[0]?.id || "";
  const [primaryId, setPrimaryId] = useState(defaultPrimaryId);
  const [partnerId, setPartnerId] = useState(() => {
    if (existingCheckin.partner_batch_id) return existingCheckin.partner_batch_id;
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

  const [overall, setOverall] = useState<number>(() => existingCheckin.overall_rating);
  const [trend, setTrend] = useState<CheckInTrend>(() => existingCheckin.trend);
  const [method, setMethod] = useState<string>(() => {
    if (existingCheckin.method) return existingCheckin.method;
    return primaryBatch ? defaultMethodForBatch(primaryBatch, settings) : "bong";
  });
  const [setupNote, setSetupNote] = useState(existingCheckin.setup_note ?? "");
  const [aromas, setAromas] = useState<string[]>(existingCheckin.aromas ?? []);
  const [tastes, setTastes] = useState<string[]>(existingCheckin.tastes ?? []);
  const [effects, setEffects] = useState<string[]>(existingCheckin.effects ?? []);
  const [negatives, setNegatives] = useState<string[]>(existingCheckin.negatives ?? []);
  const moments: SeshMoment[] = existingCheckin.moments ?? [];
  const [note, setNote] = useState(existingCheckin.note ?? "");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stepped = step !== undefined;
  const on = (s: SeshStep) => !stepped || step === s;
  // In steps the jar, method and setup fold into one summary until asked for
  const [setupOpen, setSetupOpen] = useState(false);
  const showSetup = !stepped || setupOpen;
  const rootRef = useRef<HTMLDivElement>(null);

  const currentTuple = [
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
  ];
  const initialSnap = useRef(JSON.stringify(currentTuple));
  const dirty = JSON.stringify(currentTuple) !== initialSnap.current;

  useEffect(() => {
    onStateChange?.({ busy, error, dirty, isEditing: true });
  }, [busy, error, dirty, onStateChange]);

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

  async function save() {
    if (busy || !primaryBatch || !onUpdate) return;
    setBusy(true);
    setError(null);
    const partner = seshScope === "mix" && partnerBatch ? partnerBatch : null;
    const mixSummary = partner ? `${batchTitle(primaryBatch)} + ${batchTitle(partner)}` : "";

    try {
      await onUpdate(existingCheckin.id, {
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
        hit_id: existingCheckin.hit_id ?? null,
        moments,
        note: note.trim(),
      });
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save live sesh review."));
      setBusy(false);
    }
  }

  useImperativeHandle(formRef, () => ({ submit: save }));

  if (!primaryBatch) return null;

  const firstNose = entriesOf(primaryBatch)
    .filter((e) => e.kind === "nose" && e.aromas.length > 0)
    .at(-1);
  const setupSummary = [
    seshScope === "mix" && partnerBatch
      ? `${batchTitle(primaryBatch)} + ${batchTitle(partnerBatch)}`
      : batchTitle(primaryBatch),
    t(formatMethodLabel(method)),
    setupNote.trim(),
    existingCheckin.hit_id ? t("linked to your logged hit") : "",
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
      {stepped && (
        <div className="rv-setup-bar">
          <span>{setupSummary}</span>
          <button type="button" className="linkish" aria-expanded={setupOpen} onClick={() => setSetupOpen((v) => !v)}>
            {setupOpen ? t("Hide setup") : t("Change")}
          </button>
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
                onChange={(e) => setPrimaryId(e.target.value)}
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
                    onClick={() => setMethod(m)}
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
              const onStep = overall > 0 && Math.abs(overall - s) < 0.01;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={onStep}
                  className={`step num ${onStep ? "on" : ""} ${overall > 0 && s <= overall ? "lit" : ""}`}
                  onClick={() => setOverall(onStep ? 0 : s)}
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
          {t("First impression on {date}: {tags}", {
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
                const active = effects.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    className={`chip ${active ? "selected" : ""}`}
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
                const active = negatives.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    className={`chip ${active ? "selected-danger" : ""}`}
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
            <span className="lib-fine">{t("Updating existing sesh entry.")}</span>
          )}
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            {t("Cancel")}
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={save}>
            {busy ? t("Saving…") : t("Save sesh")}
          </button>
        </div>
      )}
    </div>
  );
}
