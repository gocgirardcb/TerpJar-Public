import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Undo2 } from "../components/Icons";
import type {
  AnalyticsSnapshot,
  AppSettings,
  Batch,
  BatchCategory,
  ConcentrateKind,
  Hit,
  HitMethod,
  LogHitInput,
  MixPreset,
  PooledCategory,
  StashPools,
  TerpeneEntry,
} from "../types/domain";
import {
  CATEGORY_LABELS,
  DEFAULT_CONCENTRATE_KINDS,
  DEFAULT_MIX_PRESETS,
  batchSubtitle,
  batchTitle,
  defaultMethodForCategory,
  formatAmount,
  formatConcentrateKind,
  formatMethodLabel,
  formatMoney,
  isPooledCategory,
  slugifyTaxonomyId,
} from "../types/domain";
import { TerpFingerprint } from "../components/TerpFingerprint";
import { PotencyLine, TopTerps, useAccessionNumbers } from "../components/JarParts";
import type { SeshMixDraft } from "../components/CheckInForm";
import { clockTime, usePrefs } from "../prefs";
import { t, tn, tx, getLocale } from "../i18n";

interface DashboardViewProps {
  batches: Batch[];
  pools: StashPools;
  recentHits: Hit[];
  analytics: AnalyticsSnapshot;
  settings: AppSettings;
  isDesktop: boolean;
  quickHitBusy?: boolean;
  onQuickHit: (input?: string | LogHitInput) => Promise<void>;
  onSetPoolTotal: (category: PooledCategory, remainingAmount: number) => Promise<void>;
  onOpenCustomLog: (batchId?: string, category?: BatchCategory) => void;
  onOpenNewBatch: () => void;
  onOpenReview: (batch: Batch) => void;
  onOpenSeshReview: (opts?: {
    batchId?: string | null;
    method?: HitMethod;
    hitId?: string | null;
    hitLabel?: string;
    mix?: SeshMixDraft | null;
  }) => void;
  onUndoHit: (hitId: string) => Promise<void>;
  onSaveSettings?: (next: AppSettings) => Promise<void>;
}

type TodayStashMode = PooledCategory | "mix";

interface MixDraft {
  presetId: string | null;
  flowerBatchId: string | null;
  flowerAmount: number;
  concentrateBatchId: string | null;
  concentrateKind: ConcentrateKind;
  concentrateAmount: number;
  method: HitMethod;
  workbenchOpen: boolean;
}

const MIX_DRAFT_KEY = "terpjar.mixDraft";
const FLOWER_QUICK_DOSES = [0.1, 0.14, 0.2, 0.35, 0.5, 1, 2];
const CONC_QUICK_DOSES = [0.02, 0.04, 0.07, 0.1, 0.15];
const BUILTIN_MIX_METHODS: HitMethod[] = ["dry_herb_vape", "bong", "pipe", "joint"];
const EMPTY_TERPS: TerpeneEntry[] = [];

const DAY_FMT = new Intl.DateTimeFormat(getLocale(), { weekday: "long", day: "numeric", month: "long" });
const WEEKDAY_FMT = new Intl.DateTimeFormat(getLocale(), { weekday: "short" });
const SHORT_DATE_FMT = new Intl.DateTimeFormat(getLocale(), { month: "short", day: "numeric" });

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "21:42" for today, "Tue" for older sessions this week, "Nov 26" beyond that. */
function sessionStamp(iso: string): { main: string; title: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { main: "", title: "" };
  const now = new Date();
  const time = clockTime(d);
  if (sameDay(d, now)) return { main: time, title: time };
  const ageDays = (now.getTime() - d.getTime()) / 86_400_000;
  const day = ageDays < 6 ? WEEKDAY_FMT.format(d) : SHORT_DATE_FMT.format(d);
  return { main: day, title: `${day} ${time}` };
}

/** Bolds the figure inside an already-translated sentence, wherever the language put it. */
function boldFigure(text: string, figure: string): ReactNode {
  const at = text.indexOf(figure);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <b className="num">{figure}</b>
      {text.slice(at + figure.length)}
    </>
  );
}

function clamp2(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val * 100) / 100));
}

function loadMixDraft(presets: readonly MixPreset[]): MixDraft {
  const first = presets[0] ?? DEFAULT_MIX_PRESETS[0];
  const fallback: MixDraft = {
    presetId: first.id,
    flowerBatchId: first.flower_batch_id,
    flowerAmount: clamp2(first.flower_amount, 0.02, 2.0),
    concentrateBatchId: first.concentrate_batch_id,
    concentrateKind: first.concentrate_kind || "live_rosin",
    concentrateAmount: clamp2(first.concentrate_amount, 0.01, 0.5),
    method: first.method || "dry_herb_vape",
    workbenchOpen: true,
  };
  try {
    const raw = JSON.parse(window.localStorage.getItem(MIX_DRAFT_KEY) || "null");
    if (!raw || typeof raw !== "object") return fallback;
    return {
      presetId: typeof raw.presetId === "string" ? raw.presetId : null,
      flowerBatchId: typeof raw.flowerBatchId === "string" && raw.flowerBatchId ? raw.flowerBatchId : null,
      flowerAmount: clamp2(Number(raw.flowerAmount ?? fallback.flowerAmount), 0.02, 2.0),
      concentrateBatchId:
        typeof raw.concentrateBatchId === "string" && raw.concentrateBatchId ? raw.concentrateBatchId : null,
      concentrateKind: typeof raw.concentrateKind === "string" ? raw.concentrateKind : fallback.concentrateKind,
      concentrateAmount: clamp2(Number(raw.concentrateAmount ?? fallback.concentrateAmount), 0.01, 0.5),
      method: typeof raw.method === "string" && raw.method ? raw.method : fallback.method,
      workbenchOpen: typeof raw.workbenchOpen === "boolean" ? raw.workbenchOpen : true,
    };
  } catch {
    return fallback;
  }
}

function saveMixDraft(draft: MixDraft) {
  try {
    window.localStorage.setItem(MIX_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage errors
  }
}

interface TimelineEntry {
  id: string;
  logged_at: string;
  method: HitMethod;
  count: number;
  amount: number;
  unit: string;
  cost_estimate: number;
  note: string;
  dotKind: "flower" | "conc" | "mix";
  /** Shown on screen, in the app language. */
  label: string;
  /** Same text with the built-in words left in English: this one gets stored with a sesh review. */
  storedLabel: string;
  batch_id?: string | null;
  partner_batch_id?: string | null;
}

type Wording = (english: "Concentrate" | "Flower mix" | "Mix") => string;
const shown: Wording = (english) => t(english);
const stored: Wording = (english) => english;

function mixPartLabel(h: Hit, word: Wording): string {
  return h.batch_id != null
    ? h.strain_name
    : h.concentrate_kind
      ? formatConcentrateKind(h.concentrate_kind)
      : h.category === "concentrate"
        ? word("Concentrate")
        : word("Flower mix");
}

function mixFirstLabel(h: Hit, word: Wording): string {
  return h.batch_id != null
    ? h.strain_name
    : h.category === "flower"
      ? word("Flower mix")
      : h.concentrate_kind
        ? formatConcentrateKind(h.concentrate_kind)
        : word("Concentrate");
}

function singleHitLabel(h: Hit, word: Wording): string {
  if (h.batch_id != null) return h.strain_name;
  if (h.category === "concentrate" && h.concentrate_kind) {
    const kind = formatConcentrateKind(h.concentrate_kind);
    return word === shown ? t("{kind} (stash)", { kind }) : `${kind} (stash)`;
  }
  if (h.category === "cart" || (h.category === "edible" && h.ingestible_kind)) return h.strain_name;
  return word("Mix");
}

function groupTimelineHits(hits: Hit[]): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  const byMixGroup = new Map<string, TimelineEntry>();

  for (const h of hits) {
    if (h.mix_group_id) {
      const existing = byMixGroup.get(h.mix_group_id);
      if (existing) {
        const partLabel = mixPartLabel(h, shown);
        const partStored = mixPartLabel(h, stored);
        existing.amount = Math.round((existing.amount + h.amount) * 10000) / 10000;
        existing.cost_estimate += h.cost_estimate;
        if (!existing.note && h.note) existing.note = h.note;
        if (h.category === "concentrate") {
          existing.label = `${existing.label} + ${partLabel}`;
          existing.storedLabel = `${existing.storedLabel} + ${partStored}`;
          if (h.batch_id) existing.partner_batch_id = h.batch_id;
        } else {
          existing.label = `${partLabel} + ${existing.label}`;
          existing.storedLabel = `${partStored} + ${existing.storedLabel}`;
          if (h.batch_id) existing.batch_id = h.batch_id;
        }
        continue;
      }
      const entry: TimelineEntry = {
        id: h.id,
        logged_at: h.logged_at,
        method: h.method,
        count: h.count,
        amount: h.amount,
        unit: h.unit,
        cost_estimate: h.cost_estimate,
        note: h.note,
        dotKind: "mix",
        label: mixFirstLabel(h, shown),
        storedLabel: mixFirstLabel(h, stored),
        batch_id: h.category === "flower" ? h.batch_id : null,
        partner_batch_id: h.category === "concentrate" ? h.batch_id : null,
      };
      byMixGroup.set(h.mix_group_id, entry);
      out.push(entry);
      continue;
    }

    const isConc =
      h.category === "concentrate" ||
      h.method === "dab" ||
      h.method === "hash" ||
      h.method === "capsules" ||
      h.method === "tincture" ||
      h.method === "rso";
    out.push({
      id: h.id,
      logged_at: h.logged_at,
      method: h.method,
      count: h.count,
      amount: h.amount,
      unit: h.unit,
      cost_estimate: h.cost_estimate,
      note: h.note,
      dotKind: isConc ? "conc" : "flower",
      label: singleHitLabel(h, shown),
      storedLabel: singleHitLabel(h, stored),
      batch_id: h.batch_id,
    });
  }

  return out;
}

function weightedAverageThc(jars: Batch[], fallback: number): number {
  let sum = 0;
  let weight = 0;
  for (const b of jars) {
    if (b.thc_pct != null && b.thc_pct > 0 && b.initial_amount > 0) {
      sum += b.thc_pct * b.initial_amount;
      weight += b.initial_amount;
    }
  }
  return weight > 0 ? sum / weight : fallback;
}

function blendTerpenes(
  herbTerps: TerpeneEntry[],
  herbWeight: number,
  concTerps: TerpeneEntry[],
  concWeight: number,
): TerpeneEntry[] {
  const total = herbWeight + concWeight;
  if (total <= 0) return [];
  const map = new Map<string, { name: string; pct: number; hasMeasured: boolean }>();
  const add = (entries: TerpeneEntry[], share: number) => {
    for (const t of entries) {
      const key = t.name.toLowerCase();
      const prev = map.get(key) ?? { name: t.name, pct: 0, hasMeasured: false };
      if (t.pct > 0) {
        prev.pct += t.pct * share;
        prev.hasMeasured = true;
      }
      map.set(key, prev);
    }
  };
  add(herbTerps, herbWeight / total);
  add(concTerps, concWeight / total);
  return [...map.values()]
    .map((x) => ({ name: x.name, pct: x.hasMeasured ? Math.round(x.pct * 100) / 100 : 0 }))
    .sort((a, b) => b.pct - a.pct);
}

export function DashboardView({
  batches,
  pools,
  recentHits,
  analytics,
  settings,
  isDesktop,
  quickHitBusy = false,
  onQuickHit,
  onSetPoolTotal,
  onOpenCustomLog,
  onOpenNewBatch,
  onOpenReview,
  onOpenSeshReview,
  onUndoHit,
  onSaveSettings,
}: DashboardViewProps) {
  const prefs = usePrefs();
  const activeBatches = useMemo(() => batches.filter((b) => b.status === "active"), [batches]);
  const flowerJars = useMemo(() => activeBatches.filter((b) => b.category === "flower"), [activeBatches]);
  const concJars = useMemo(() => activeBatches.filter((b) => b.category === "concentrate"), [activeBatches]);

  const hasFlower = pools.flower.remaining_amount > 0 || pools.flower.active_batch_count > 0;
  const hasConcentrate =
    pools.concentrate.remaining_amount > 0 || pools.concentrate.active_batch_count > 0;

  const mixPresets = useMemo(
    () => (settings.mix_presets?.length ? settings.mix_presets : [...DEFAULT_MIX_PRESETS]),
    [settings.mix_presets],
  );
  const concentrateKinds = useMemo(
    () => (settings.concentrate_kinds?.length ? settings.concentrate_kinds : [...DEFAULT_CONCENTRATE_KINDS]),
    [settings.concentrate_kinds],
  );

  const [stashMode, setStashMode] = useState<TodayStashMode>(() =>
    prefs.todayStartPool !== "auto"
      ? prefs.todayStartPool
      : !hasFlower && hasConcentrate
        ? "concentrate"
        : "flower",
  );

  // Single-pool state (Flower or Dab tabs)
  const [taggedBatchId, setTaggedBatchId] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [adjustDraft, setAdjustDraft] = useState("");
  const [savingPool, setSavingPool] = useState(false);

  // Rip feedback state
  const [ripState, setRipState] = useState<"idle" | "logging" | "logged">("idle");
  const ripTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (ripTimerRef.current !== null) window.clearTimeout(ripTimerRef.current);
    };
  }, []);

  async function triggerPrimaryRip(input: LogHitInput) {
    if (quickHitBusy || ripState === "logging") return;
    if (ripTimerRef.current !== null) {
      window.clearTimeout(ripTimerRef.current);
      ripTimerRef.current = null;
    }
    setRipState("logging");
    try {
      await onQuickHit(input);
      setRipState("logged");
      ripTimerRef.current = window.setTimeout(() => {
        setRipState("idle");
        ripTimerRef.current = null;
      }, 900);
    } catch {
      setRipState("idle");
    }
  }

  // Interactive 14-day bar chart state
  const [chartHoverIdx, setChartHoverIdx] = useState<number | null>(null);
  const [chartFocusIdx, setChartFocusIdx] = useState<number | null>(null);
  const [chartTapIdx, setChartTapIdx] = useState<number | null>(null);
  const chartBarsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chartTapIdx === null) return;
    function onPointerDown(e: PointerEvent) {
      if (chartBarsRef.current?.contains(e.target as Node)) return;
      setChartTapIdx(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [chartTapIdx]);

  // Tweakable Mix tab state
  const [mixDraft, setMixDraft] = useState<MixDraft>(() => loadMixDraft(mixPresets));
  const [herbDoseText, setHerbDoseText] = useState(() => mixDraft.flowerAmount.toFixed(2));
  const [concDoseText, setConcDoseText] = useState(() => mixDraft.concentrateAmount.toFixed(2));
  const [savingPresetOpen, setSavingPresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  useEffect(() => {
    const id = window.setTimeout(() => {
      saveMixDraft(mixDraft);
    }, 150);
    return () => window.clearTimeout(id);
  }, [mixDraft]);

  const isMixMode = stashMode === "mix";
  const activePoolCat: PooledCategory = stashMode === "concentrate" ? "concentrate" : "flower";

  const accession = useAccessionNumbers(batches);
  const pool = pools[activePoolCat];
  const poolJars = activePoolCat === "flower" ? flowerJars : concJars;
  const taggedBatch = taggedBatchId ? poolJars.find((b) => b.id === taggedBatchId) ?? null : null;

  useEffect(() => {
    if (taggedBatchId && !poolJars.some((b) => b.id === taggedBatchId)) {
      setTaggedBatchId(null);
    }
  }, [taggedBatchId, poolJars]);

  // Clear stale jar ids on Mix draft if a jar is marked empty or deleted
  const mixHerbBatch = mixDraft.flowerBatchId
    ? flowerJars.find((b) => b.id === mixDraft.flowerBatchId) ?? null
    : null;
  const mixConcBatch = mixDraft.concentrateBatchId
    ? concJars.find((b) => b.id === mixDraft.concentrateBatchId) ?? null
    : null;

  const { burn_rate: br } = analytics;
  const cur = settings.currency_symbol;

  // Single-pool hero metrics
  const heroMethod = defaultMethodForCategory(activePoolCat, settings);
  const heroMethodLabel = t(formatMethodLabel(heroMethod));
  const heroDose = settings.default_doses[heroMethod] ?? (activePoolCat === "concentrate" ? 0.05 : 0.2);

  const poolBase = Math.max(pool.cycle_bought_amount, pool.active_initial_total, pool.remaining_amount);
  const poolPct =
    poolBase > 0 ? Math.max(0, Math.min(100, (pool.remaining_amount / poolBase) * 100)) : 0;
  const estRipsLeft =
    heroDose > 0 && pool.remaining_amount > 0 ? Math.floor(pool.remaining_amount / heroDose) : 0;

  // Mix hero & workbench calculations
  const mixMethods = useMemo(() => {
    const customGram = (settings.custom_methods ?? [])
      .filter((cm) => cm.unit === "g" && !BUILTIN_MIX_METHODS.includes(cm.id))
      .map((cm) => cm.id);
    return [...BUILTIN_MIX_METHODS, ...customGram];
  }, [settings.custom_methods]);

  const effectiveMixMethod: HitMethod = mixMethods.includes(mixDraft.method)
    ? mixDraft.method
    : "dry_herb_vape";
  const effectiveConcKind = mixConcBatch?.concentrate_kind || mixDraft.concentrateKind || "";

  const avgFlowerThc = useMemo(() => weightedAverageThc(flowerJars, 24), [flowerJars]);
  const concFallbackThc = effectiveConcKind === "hash" ? 48 : 74;
  const avgConcThc = useMemo(
    () => weightedAverageThc(concJars, concFallbackThc),
    [concJars, concFallbackThc],
  );
  const herbThcPct = mixHerbBatch?.thc_pct ?? avgFlowerThc;
  const concThcPct = mixConcBatch?.thc_pct ?? avgConcThc;

  const herbPricePerG =
    mixHerbBatch && mixHerbBatch.initial_amount > 0 && mixHerbBatch.price > 0
      ? mixHerbBatch.price / mixHerbBatch.initial_amount
      : pools.flower.avg_price_per_unit;
  const concPricePerG =
    mixConcBatch && mixConcBatch.initial_amount > 0 && mixConcBatch.price > 0
      ? mixConcBatch.price / mixConcBatch.initial_amount
      : pools.concentrate.avg_price_per_unit;

  const totalMixGrams = Math.round((mixDraft.flowerAmount + mixDraft.concentrateAmount) * 100) / 100;
  const herbSharePct =
    totalMixGrams > 0 ? Math.round((mixDraft.flowerAmount / totalMixGrams) * 100) : 50;
  const concSharePct = 100 - herbSharePct;

  const herbThcMg = mixDraft.flowerAmount * 10 * herbThcPct;
  const concThcMg = mixDraft.concentrateAmount * 10 * concThcPct;
  const totalMixThcMg = herbThcMg + concThcMg;

  const herbCost = mixDraft.flowerAmount * herbPricePerG;
  const concCost = mixDraft.concentrateAmount * concPricePerG;
  const totalMixCost = herbCost + concCost;

  const flowerMixesCovered =
    mixDraft.flowerAmount > 0 ? Math.floor(pools.flower.remaining_amount / mixDraft.flowerAmount) : 0;
  const concMixesCovered =
    mixDraft.concentrateAmount > 0
      ? Math.floor(pools.concentrate.remaining_amount / mixDraft.concentrateAmount)
      : 0;
  const mixesLeft = Math.max(0, Math.min(flowerMixesCovered, concMixesCovered));
  const limitingPool: PooledCategory =
    concMixesCovered <= flowerMixesCovered ? "concentrate" : "flower";

  const flPoolBase = Math.max(
    pools.flower.cycle_bought_amount,
    pools.flower.active_initial_total,
    pools.flower.remaining_amount,
  );
  const flPoolPct =
    flPoolBase > 0 ? Math.max(0, Math.min(100, (pools.flower.remaining_amount / flPoolBase) * 100)) : 0;
  const coPoolBase = Math.max(
    pools.concentrate.cycle_bought_amount,
    pools.concentrate.active_initial_total,
    pools.concentrate.remaining_amount,
  );
  const coPoolPct =
    coPoolBase > 0
      ? Math.max(0, Math.min(100, (pools.concentrate.remaining_amount / coPoolBase) * 100))
      : 0;

  const hTerps = mixHerbBatch?.terpenes ?? flowerJars[0]?.terpenes ?? EMPTY_TERPS;
  const cTerps = mixConcBatch?.terpenes ?? concJars[0]?.terpenes ?? EMPTY_TERPS;
  const blendedTerpenes = useMemo(
    () => blendTerpenes(hTerps, mixDraft.flowerAmount, cTerps, mixDraft.concentrateAmount),
    [hTerps, cTerps, mixDraft.flowerAmount, mixDraft.concentrateAmount],
  );

  const activePreset = mixDraft.presetId
    ? mixPresets.find((p) => p.id === mixDraft.presetId) ?? null
    : null;
  const isPresetModified = Boolean(
    activePreset &&
      (activePreset.flower_batch_id !== (mixHerbBatch?.id ?? null) ||
        Math.abs(activePreset.flower_amount - mixDraft.flowerAmount) >= 0.005 ||
        activePreset.concentrate_batch_id !== (mixConcBatch?.id ?? null) ||
        activePreset.concentrate_kind !== effectiveConcKind ||
        Math.abs(activePreset.concentrate_amount - mixDraft.concentrateAmount) >= 0.005 ||
        activePreset.method !== effectiveMixMethod),
  );

  function setHerbAmount(val: number) {
    const clean = clamp2(val, 0.02, 2.0);
    setMixDraft((prev) => ({ ...prev, flowerAmount: clean }));
    setHerbDoseText(clean.toFixed(2));
  }

  function setConcAmount(val: number) {
    const clean = clamp2(val, 0.01, 0.5);
    setMixDraft((prev) => ({ ...prev, concentrateAmount: clean }));
    setConcDoseText(clean.toFixed(2));
  }

  function applyPreset(p: MixPreset) {
    const cleanHerb = clamp2(p.flower_amount, 0.02, 2.0);
    const cleanConc = clamp2(p.concentrate_amount, 0.01, 0.5);
    setMixDraft((prev) => ({
      ...prev,
      presetId: p.id,
      flowerBatchId: p.flower_batch_id,
      flowerAmount: cleanHerb,
      concentrateBatchId: p.concentrate_batch_id,
      concentrateKind: p.concentrate_kind,
      concentrateAmount: cleanConc,
      method: p.method,
    }));
    setHerbDoseText(cleanHerb.toFixed(2));
    setConcDoseText(cleanConc.toFixed(2));
  }

  function suggestedMixName(): string {
    const concPart = mixConcBatch
      ? batchTitle(mixConcBatch)
      : effectiveConcKind
        ? formatConcentrateKind(effectiveConcKind)
        : t("Concentrate");
    const herbPart = mixHerbBatch ? batchTitle(mixHerbBatch) : t("Dry Herb");
    return `${concPart} + ${herbPart}`.slice(0, 44);
  }

  async function handleSaveNewPreset() {
    if (!onSaveSettings) return;
    const label = (newPresetName.trim() || suggestedMixName()).slice(0, 48);
    const baseId = slugifyTaxonomyId(label) || `mix_${Date.now().toString(36)}`;
    let id = baseId;
    let n = 2;
    while (mixPresets.some((p) => p.id === id)) {
      id = `${baseId.slice(0, 30)}_${n++}`;
    }
    const created: MixPreset = {
      id,
      label,
      flower_batch_id: mixHerbBatch?.id ?? null,
      flower_amount: mixDraft.flowerAmount,
      concentrate_batch_id: mixConcBatch?.id ?? null,
      concentrate_kind: effectiveConcKind,
      concentrate_amount: mixDraft.concentrateAmount,
      method: effectiveMixMethod,
    };
    await onSaveSettings({ ...settings, mix_presets: [...mixPresets, created] });
    setMixDraft((prev) => ({ ...prev, presetId: id }));
    setSavingPresetOpen(false);
    setNewPresetName("");
  }

  async function handleUpdateActivePreset() {
    if (!onSaveSettings || !activePreset) return;
    const nextList = mixPresets.map((p) =>
      p.id === activePreset.id
        ? {
            ...p,
            flower_batch_id: mixHerbBatch?.id ?? null,
            flower_amount: mixDraft.flowerAmount,
            concentrate_batch_id: mixConcBatch?.id ?? null,
            concentrate_kind: effectiveConcKind,
            concentrate_amount: mixDraft.concentrateAmount,
            method: effectiveMixMethod,
          }
        : p,
    );
    await onSaveSettings({ ...settings, mix_presets: nextList });
  }

  async function handleRemovePreset(id: string) {
    if (!onSaveSettings || mixPresets.length <= 1) return;
    const nextList = mixPresets.filter((p) => p.id !== id);
    await onSaveSettings({ ...settings, mix_presets: nextList });
    if (mixDraft.presetId === id) {
      setMixDraft((prev) => ({ ...prev, presetId: nextList[0]?.id ?? null }));
    }
  }

  function openAdjust() {
    setAdjustDraft(pool.remaining_amount.toFixed(2));
    setAdjusting(true);
  }

  async function saveAdjust(overrideVal?: number) {
    const val = overrideVal !== undefined ? overrideVal : parseFloat(adjustDraft);
    if (Number.isNaN(val) || val < 0) return;
    setSavingPool(true);
    try {
      await onSetPoolTotal(activePoolCat, val);
      setAdjusting(false);
    } finally {
      setSavingPool(false);
    }
  }

  const parsedDraft = parseFloat(adjustDraft);
  const impliedDose =
    adjusting &&
    !Number.isNaN(parsedDraft) &&
    parsedDraft >= 0 &&
    pool.cycle_hits > 0 &&
    pool.cycle_bought_amount > parsedDraft
      ? (pool.cycle_bought_amount - parsedDraft) / pool.cycle_hits
      : null;

  const groupedTimeline = useMemo(() => groupTimelineHits(recentHits), [recentHits]);

  const trend = analytics.daily_trend_14d;
  const trendMax = Math.max(1, ...trend.map((d) => d.hits));
  const trendHits = trend.reduce((s, d) => s + d.hits, 0);
  const trendGrams = trend.reduce((s, d) => s + d.grams, 0);

  const dry = br.days_until_dry_flower;
  const dryDate =
    dry != null ? SHORT_DATE_FMT.format(new Date(Date.now() + dry * 86_400_000)) : null;

  const concLegendLabel = mixConcBatch
    ? batchTitle(mixConcBatch)
    : effectiveConcKind
      ? formatConcentrateKind(effectiveConcKind)
      : t("Concentrate");
  const mixTitle = `${mixHerbBatch ? batchTitle(mixHerbBatch) : t("Flower mix")} + ${concLegendLabel}`;
  // Saved with the sesh review, so the built-in words stay English here.
  const mixStoredSummary = `${mixHerbBatch ? batchTitle(mixHerbBatch) : "Flower mix"} + ${
    mixConcBatch
      ? batchTitle(mixConcBatch)
      : effectiveConcKind
        ? formatConcentrateKind(effectiveConcKind)
        : "Concentrate"
  }`;

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">{t("Today")}</h1>
          <p className="page-subtitle">
            {tn(br.today_hits, "{date} · {n} session so far", "{date} · {n} sessions so far", {
              date: DAY_FMT.format(new Date()),
            })}
            {isDesktop && settings.hotkey ? (
              <>
                {" · "}
                {tx("hotkey {key}", { key: <span className="num">{settings.hotkey}</span> })}
              </>
            ) : null}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn"
            onClick={() =>
              onOpenCustomLog(
                isMixMode ? mixHerbBatch?.id : taggedBatch?.id,
                isMixMode ? "flower" : activePoolCat,
              )
            }
          >
            {t("Custom sesh")}
          </button>
          <button type="button" className="btn btn-primary" onClick={onOpenNewBatch}>
            {t("New buy")}
          </button>
        </div>
      </header>

      <div className="today-grid">
        {/* ---- Stash on hand / Tweakable Mix + the rip control ---- */}
        <section className="card card-pad" aria-label={t("Stash on hand")}>
          <div className="card-h">
            <span className="lbl">
              {isMixMode
                ? t("Tweakable mix · Herb + Concentrate")
                : activePoolCat === "flower"
                  ? t("Flower on hand")
                  : t("Concentrate on hand")}
            </span>
            <div className="segmented" role="group" aria-label={t("Stash mode")}>
              {(["flower", "concentrate", "mix"] as TodayStashMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`segmented-btn ${stashMode === mode ? "active" : ""}`}
                  onClick={() => {
                    setStashMode(mode);
                    setTaggedBatchId(null);
                    setAdjusting(false);
                  }}
                >
                  {mode === "flower" ? t("Flower") : mode === "concentrate" ? t("Dab") : t("Mix")}
                </button>
              ))}
            </div>
          </div>

          {!isMixMode ? (
            <>
              <div className="stash-hero">
                <div className="stash-figures">
                  <div className="weight">
                    {pool.remaining_amount.toFixed(2)}
                    <small>g</small>
                  </div>
                  <div className="hero-meta">
                    {estRipsLeft > 0 && (
                      <span>
                        {boldFigure(tn(estRipsLeft, "~{n} rip left", "~{n} rips left"), `~${estRipsLeft}`)}
                      </span>
                    )}
                    <span>
                      {boldFigure(
                        tn(pool.active_batch_count, "{n} jar", "{n} jars"),
                        String(pool.active_batch_count),
                      )}
                    </span>
                    {pool.avg_price_per_unit > 0 && (
                      <span>
                        {tx("{price}/g avg", {
                          price: <b className="num">{formatMoney(pool.avg_price_per_unit, cur)}</b>,
                        })}
                      </span>
                    )}
                    {!adjusting && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          border: 0,
                          padding: "0 2px",
                          textDecoration: "underline",
                          textUnderlineOffset: 3,
                        }}
                        onClick={openAdjust}
                      >
                        {t("Re-weigh")}
                      </button>
                    )}
                  </div>

                  {poolBase > 0 && (
                    <div style={{ marginTop: 14, maxWidth: 460 }}>
                      <div className="meter-track">
                        <div
                          className={`meter-fill ${activePoolCat === "concentrate" ? "conc" : ""} ${poolPct < 20 ? "low" : ""}`}
                          style={{ width: `${poolPct}%` }}
                        />
                      </div>
                      <div
                        className="num"
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginTop: 5,
                          fontSize: 11.5,
                          color: "var(--muted)",
                        }}
                      >
                        <span>
                          {tn(pool.cycle_hits, "{n} hit this cycle", "{n} hits this cycle")}
                        </span>
                        <span>{t("{pct}% left", { pct: Math.round(poolPct) })}</span>
                      </div>
                    </div>
                  )}

                  {adjusting && (
                    <div className="adjust">
                      <div className="adjust-row">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="input num"
                          value={adjustDraft}
                          onChange={(e) => setAdjustDraft(e.target.value)}
                          aria-label={t("Grams on hand")}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              saveAdjust();
                            } else if (e.key === "Escape") {
                              setAdjusting(false);
                            }
                          }}
                        />
                        <span style={{ fontSize: 12.5, color: "var(--ink-2)" }}>{t("g on hand")}</span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={savingPool}
                          onClick={() => saveAdjust()}
                        >
                          {t("Save")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={savingPool}
                          onClick={() => saveAdjust(0)}
                        >
                          {t("Set 0 g")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ border: 0 }}
                          onClick={() => setAdjusting(false)}
                        >
                          {t("Cancel")}
                        </button>
                      </div>
                      {impliedDose != null && (
                        <div className="num" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {tn(
                            pool.cycle_hits,
                            "Implied pace ~{dose} g/hit across {n} logged hit",
                            "Implied pace ~{dose} g/hit across {n} logged hits",
                            { dose: impliedDose.toFixed(3) },
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="rip-col">
                  <button
                    type="button"
                    className={`rip ${ripState === "logging" ? "is-logging" : ""} ${ripState === "logged" ? "just-logged" : ""}`}
                    disabled={quickHitBusy || ripState === "logging"}
                    onClick={() =>
                      void triggerPrimaryRip({
                        batch_id: taggedBatch?.id ?? null,
                        category: activePoolCat,
                        method: heroMethod,
                        count: 1,
                      })
                    }
                  >
                    <b>{ripState === "logged" ? t("Rip ✓") : t("Rip")}</b>
                    <span className="rip-sub">
                      {ripState === "logging" ? (
                        <span className="num">{t("Logging…")}</span>
                      ) : ripState === "logged" ? (
                        <span className="num">{t("Logged")}</span>
                      ) : (
                        <>
                          {taggedBatch && <span className="rip-strain">{batchTitle(taggedBatch)}</span>}
                          <span className="num">
                            {heroDose} g · {heroMethodLabel}
                          </span>
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onOpenSeshReview({
                        batchId: taggedBatch?.id ?? poolJars[0]?.id ?? null,
                        method: heroMethod,
                      })
                    }
                  >
                    {t("Live sesh")}
                  </button>
                  {taggedBatch ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenReview(taggedBatch)}
                    >
                      {taggedBatch.review
                        ? t("Rated {rating}/10", { rating: taggedBatch.review.overall_rating.toFixed(1) })
                        : t("Rate jar")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenCustomLog(undefined, activePoolCat)}
                    >
                      {t("Multi-hit log")}
                    </button>
                  )}
                </div>
              </div>

              {/* Next-rip tag: the whole pool (Mix) or one jar */}
              <div className="tagged-row">
                <span className="lbl" style={{ marginRight: 2 }}>
                  {t("Next rip")}
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button
                    type="button"
                    className={`chip ${taggedBatchId === null ? "selected" : ""}`}
                    onClick={() => setTaggedBatchId(null)}
                  >
                    {t("Mix")}
                  </button>
                  {poolJars.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`chip ${taggedBatchId === b.id ? "selected" : ""}`}
                      onClick={() => setTaggedBatchId(taggedBatchId === b.id ? null : b.id)}
                    >
                      {batchTitle(b)}
                    </button>
                  ))}
                </div>
              </div>

              {taggedBatch && (
                <article className="chosen-jar-card" aria-label={t("Active chosen jar")}>
                  <div className="chosen-jar-top">
                    <div className="chosen-jar-main">
                      <div className="chosen-jar-kicker">
                        <span className="lbl">{t("Active next rip")}</span>
                      </div>
                      <h3 className="chosen-jar-title">{batchTitle(taggedBatch)}</h3>
                      <div className="chosen-jar-sub">
                        {accession.get(taggedBatch.id)}
                        {taggedBatch.grower ? ` · ${taggedBatch.grower}` : ""}
                        {batchSubtitle(taggedBatch) ? ` · ${batchSubtitle(taggedBatch)}` : ""}
                      </div>
                      <PotencyLine batch={taggedBatch} />
                    </div>
                    {taggedBatch.terpenes.length > 0 && (
                      <TerpFingerprint
                        terpenes={taggedBatch.terpenes}
                        size={84}
                        detail={{
                          title: batchTitle(taggedBatch),
                          subtitle: [
                            accession.get(taggedBatch.id),
                            taggedBatch.product_name && taggedBatch.strain_name ? taggedBatch.strain_name : "",
                            taggedBatch.grower,
                            t(CATEGORY_LABELS[taggedBatch.category]),
                          ]
                            .filter(Boolean)
                            .join(" · "),
                          totalTerpsPct: taggedBatch.total_terps_pct,
                          strainId: taggedBatch.strain_id ?? undefined,
                          batchId: taggedBatch.id,
                        }}
                      />
                    )}
                  </div>

                  <TopTerps terpenes={taggedBatch.terpenes} limit={prefs.jarTerpCount} />

                  <div className="chosen-jar-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onOpenSeshReview({
                          batchId: taggedBatch.id,
                          method: heroMethod,
                        })
                      }
                    >
                      {t("Live sesh")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onOpenReview(taggedBatch)}
                    >
                      {taggedBatch.review
                        ? t("Rated {rating}/10", { rating: taggedBatch.review.overall_rating.toFixed(1) })
                        : t("Rate jar")}
                    </button>
                    <button
                      type="button"
                      className="linkish"
                      style={{ marginLeft: "auto", fontSize: 12 }}
                      onClick={() => setTaggedBatchId(null)}
                    >
                      {t("Clear")}
                    </button>
                  </div>
                </article>
              )}
            </>
          ) : (
            /* ---- MIX TAB: Presets + Dual-Pool Hero + 2-Lane Tweakable Workbench ---- */
            <>
              <div className="preset-bar">
                <span className="lbl">{t("Presets")}</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {mixPresets.map((p) => {
                    const active = mixDraft.presetId === p.id;
                    return (
                      <span className="preset-pill-wrap" key={p.id}>
                        <button
                          type="button"
                          className={`chip ${active ? "selected" : ""}`}
                          onClick={() => applyPreset(p)}
                        >
                          <span>{t(p.label)}</span>
                          <span className="preset-sub">
                            {p.flower_amount.toFixed(2)}+{p.concentrate_amount.toFixed(2)}g
                          </span>
                        </button>
                        {onSaveSettings && mixPresets.length > 1 && active && (
                          <button
                            type="button"
                            className="preset-pill-x"
                            title={t("Remove {name}", { name: t(p.label) })}
                            aria-label={t("Remove preset {name}", { name: t(p.label) })}
                            onClick={() => handleRemovePreset(p.id)}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
                {onSaveSettings && (
                  <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
                    {isPresetModified && activePreset && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={handleUpdateActivePreset}
                      >
                        {t("Update {name}", { name: t(activePreset.label) })}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ border: 0, padding: "2px 4px", textDecoration: "underline", textUnderlineOffset: 3 }}
                      onClick={() => {
                        setNewPresetName(suggestedMixName());
                        setSavingPresetOpen((v) => !v);
                      }}
                    >
                      {t("+ Save mix")}
                    </button>
                  </div>
                )}
                {savingPresetOpen && onSaveSettings && (
                  <div className="preset-save-row">
                    <input
                      className="input"
                      placeholder={t("Mix preset name…")}
                      aria-label={t("Mix preset name")}
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSaveNewPreset();
                        } else if (e.key === "Escape") {
                          setSavingPresetOpen(false);
                        }
                      }}
                    />
                    <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveNewPreset}>
                      {t("Save preset")}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setSavingPresetOpen(false)}>
                      {t("Cancel")}
                    </button>
                  </div>
                )}
              </div>

              <div className="stash-hero">
                <div className="stash-figures">
                  <div className="weight">
                    {totalMixGrams.toFixed(2)}
                    <small>{t("g / mix")}</small>
                  </div>
                  <div className="hero-meta">
                    <span>
                      {boldFigure(tn(mixesLeft, "~{n} mix left", "~{n} mixes left"), `~${mixesLeft}`)}
                    </span>
                    {totalMixThcMg > 0 && (
                      <span>
                        <b className="num">~{Math.round(totalMixThcMg)} mg</b> THC
                      </span>
                    )}
                    {totalMixCost > 0 && (
                      <span>
                        {tx("{cost} / mix", { cost: <b className="num">{formatMoney(totalMixCost, cur)}</b> })}
                      </span>
                    )}
                  </div>

                  <div className="mix-meters">
                    <div>
                      <div className="ratio-bar" title={t("Dry herb vs concentrate weight ratio")}>
                        <div className="ratio-herb" style={{ width: `${herbSharePct}%` }} />
                        <div className="ratio-conc" style={{ width: `${concSharePct}%` }} />
                      </div>
                      <div className="ratio-legend num">
                        <span>
                          <i className="mix-swatch herb" aria-hidden="true" />
                          <b>{mixDraft.flowerAmount.toFixed(2)} g</b>{" "}
                          {mixHerbBatch ? batchTitle(mixHerbBatch) : t("Dry Herb")} ({herbSharePct}%)
                        </span>
                        <span>
                          <i className="mix-swatch conc" aria-hidden="true" />
                          <b>{mixDraft.concentrateAmount.toFixed(2)} g</b> {concLegendLabel} ({concSharePct}%)
                        </span>
                      </div>
                    </div>

                    <div className="dual-pools">
                      <div className="mini-pool">
                        <div className="mini-pool-top num">
                          <span className="muted">{t("Flower pool")}</span>
                          <b>{pools.flower.remaining_amount.toFixed(2)} g</b>
                        </div>
                        <div className="meter-track">
                          <div
                            className={`meter-fill ${flPoolPct < 20 ? "low" : ""}`}
                            style={{ width: `${flPoolPct}%` }}
                          />
                        </div>
                        <div className="num muted" style={{ fontSize: 11 }}>
                          {tn(flowerMixesCovered, "~{n} mix", "~{n} mixes")}
                          {limitingPool === "flower" ? ` · ${t("limiting")}` : ""}
                        </div>
                      </div>

                      <div className="mini-pool">
                        <div className="mini-pool-top num">
                          <span className="muted">{t("Concentrate pool")}</span>
                          <b>{pools.concentrate.remaining_amount.toFixed(2)} g</b>
                        </div>
                        <div className="meter-track">
                          <div
                            className={`meter-fill conc ${coPoolPct < 20 ? "low" : ""}`}
                            style={{ width: `${coPoolPct}%` }}
                          />
                        </div>
                        <div className="num muted" style={{ fontSize: 11 }}>
                          {tn(concMixesCovered, "~{n} mix", "~{n} mixes")}
                          {limitingPool === "concentrate" ? ` · ${t("limiting")}` : ""}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rip-col">
                  <button
                    type="button"
                    className={`rip rip-mix ${ripState === "logging" ? "is-logging" : ""} ${ripState === "logged" ? "just-logged" : ""}`}
                    disabled={quickHitBusy || ripState === "logging"}
                    onClick={() =>
                      void triggerPrimaryRip({
                        mix: {
                          flower_batch_id: mixHerbBatch?.id ?? null,
                          flower_amount: mixDraft.flowerAmount,
                          concentrate_batch_id: mixConcBatch?.id ?? null,
                          concentrate_kind: effectiveConcKind || null,
                          concentrate_amount: mixDraft.concentrateAmount,
                          method: effectiveMixMethod,
                          count: 1,
                        },
                      })
                    }
                  >
                    <b>{ripState === "logged" ? t("Rip ✓") : t("Rip")}</b>
                    <span className="rip-sub num">
                      {ripState === "logging" ? (
                        <span>{t("Logging…")}</span>
                      ) : ripState === "logged" ? (
                        <span>{t("Logged")}</span>
                      ) : (
                        <>
                          <span>
                            {mixDraft.flowerAmount.toFixed(2)}g + {mixDraft.concentrateAmount.toFixed(2)}g
                          </span>
                          <span>{t(formatMethodLabel(effectiveMixMethod))}</span>
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onOpenSeshReview({
                        batchId: mixHerbBatch?.id ?? mixConcBatch?.id ?? null,
                        method: effectiveMixMethod,
                        mix: {
                          flowerBatchId: mixHerbBatch?.id ?? null,
                          flowerAmount: mixDraft.flowerAmount,
                          concentrateBatchId: mixConcBatch?.id ?? null,
                          concentrateKind: effectiveConcKind || null,
                          concentrateAmount: mixDraft.concentrateAmount,
                          method: effectiveMixMethod,
                          summary: mixStoredSummary,
                        },
                      })
                    }
                  >
                    {t("Live sesh")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setMixDraft((prev) => ({ ...prev, workbenchOpen: !prev.workbenchOpen }))
                    }
                  >
                    {mixDraft.workbenchOpen ? t("Hide tweaks") : t("Tweak mix")}
                  </button>
                </div>
              </div>

              {mixDraft.workbenchOpen && (
                <div className="mix-workbench">
                  <div className="mix-lanes">
                    {/* Lane 01: Dry Herb Base (slider max 2.00g, presets up to 1g & 2g) */}
                    <div className="mix-lane lane-herb">
                      <div className="lane-head">
                        <span className="lane-title">{t("01 · Dry Herb Base")}</span>
                        {herbThcPct > 0 && (
                          <span className="num" style={{ fontSize: 12, fontWeight: 700 }}>
                            {herbThcPct.toFixed(1)}% THC
                          </span>
                        )}
                      </div>

                      <div className="lane-dose-row">
                        <div className="mix-stepper">
                          <button
                            type="button"
                            aria-label={t("Less dry herb")}
                            onClick={() => setHerbAmount(mixDraft.flowerAmount - 0.01)}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            step="0.01"
                            min="0.02"
                            max="2.00"
                            inputMode="decimal"
                            className="num"
                            aria-label={t("Dry herb grams")}
                            value={herbDoseText}
                            onChange={(e) => {
                              setHerbDoseText(e.target.value);
                              const v = parseFloat(e.target.value);
                              if (!Number.isNaN(v) && v >= 0.02) {
                                setMixDraft((prev) => ({
                                  ...prev,
                                  flowerAmount: clamp2(v, 0.02, 2.0),
                                }));
                              }
                            }}
                            onBlur={() => setHerbDoseText(mixDraft.flowerAmount.toFixed(2))}
                          />
                          <button
                            type="button"
                            aria-label={t("More dry herb")}
                            onClick={() => setHerbAmount(mixDraft.flowerAmount + 0.01)}
                          >
                            +
                          </button>
                        </div>
                        <span className="num muted" style={{ fontSize: 12 }}>
                          g
                        </span>
                        <input
                          type="range"
                          min="0.02"
                          max="2.00"
                          step="0.01"
                          value={mixDraft.flowerAmount}
                          onChange={(e) => setHerbAmount(parseFloat(e.target.value))}
                          className="mix-dose-slider"
                          aria-label={t("Dry herb amount slider")}
                        />
                      </div>

                      <div className="quick-doses num">
                        {FLOWER_QUICK_DOSES.map((d) => {
                          const on = Math.abs(mixDraft.flowerAmount - d) < 0.005;
                          const lbl = Number.isInteger(d) ? `${d}g` : `${d.toFixed(2)}g`;
                          return (
                            <button
                              key={d}
                              type="button"
                              className={`qdose ${on ? "on" : ""}`}
                              onClick={() => setHerbAmount(d)}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>

                      <div className="lane-sources">
                        <span className="lane-sub-lbl">{t("Source jar or pool")}</span>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          <button
                            type="button"
                            className={`chip chip-xs ${!mixHerbBatch ? "selected-herb" : ""}`}
                            onClick={() => setMixDraft((prev) => ({ ...prev, flowerBatchId: null }))}
                          >
                            {t("Flower mix (pool)")}
                          </button>
                          {flowerJars.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              className={`chip chip-xs ${mixHerbBatch?.id === b.id ? "selected-herb" : ""}`}
                              onClick={() =>
                                setMixDraft((prev) => ({
                                  ...prev,
                                  flowerBatchId: prev.flowerBatchId === b.id ? null : b.id,
                                }))
                              }
                            >
                              {batchTitle(b)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="lane-foot num">
                        <span>{herbThcMg > 0 ? `~${herbThcMg.toFixed(1)} mg THC` : "—"}</span>
                        <span>{herbCost > 0 ? formatMoney(herbCost, cur) : ""}</span>
                      </div>
                    </div>

                    {/* Lane 02: Concentrate Infuser (slider max 0.50g, presets kept as is) */}
                    <div className="mix-lane lane-conc">
                      <div className="lane-head">
                        <span className="lane-title">{t("02 · Concentrate Infuser")}</span>
                        {concThcPct > 0 && (
                          <span className="num" style={{ fontSize: 12, fontWeight: 700 }}>
                            {concThcPct.toFixed(1)}% THC
                          </span>
                        )}
                      </div>

                      <div className="lane-dose-row">
                        <div className="mix-stepper">
                          <button
                            type="button"
                            aria-label={t("Less concentrate")}
                            onClick={() => setConcAmount(mixDraft.concentrateAmount - 0.01)}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max="0.50"
                            inputMode="decimal"
                            className="num"
                            aria-label={t("Concentrate grams")}
                            value={concDoseText}
                            onChange={(e) => {
                              setConcDoseText(e.target.value);
                              const v = parseFloat(e.target.value);
                              if (!Number.isNaN(v) && v >= 0.01) {
                                setMixDraft((prev) => ({
                                  ...prev,
                                  concentrateAmount: clamp2(v, 0.01, 0.5),
                                }));
                              }
                            }}
                            onBlur={() => setConcDoseText(mixDraft.concentrateAmount.toFixed(2))}
                          />
                          <button
                            type="button"
                            aria-label={t("More concentrate")}
                            onClick={() => setConcAmount(mixDraft.concentrateAmount + 0.01)}
                          >
                            +
                          </button>
                        </div>
                        <span className="num muted" style={{ fontSize: 12 }}>
                          g
                        </span>
                        <input
                          type="range"
                          min="0.01"
                          max="0.50"
                          step="0.01"
                          value={mixDraft.concentrateAmount}
                          onChange={(e) => setConcAmount(parseFloat(e.target.value))}
                          className="mix-dose-slider"
                          aria-label={t("Concentrate amount slider")}
                        />
                      </div>

                      <div className="quick-doses num">
                        {CONC_QUICK_DOSES.map((d) => {
                          const on = Math.abs(mixDraft.concentrateAmount - d) < 0.005;
                          return (
                            <button
                              key={d}
                              type="button"
                              className={`qdose ${on ? "on" : ""}`}
                              onClick={() => setConcAmount(d)}
                            >
                              {d.toFixed(2)}g
                            </button>
                          );
                        })}
                      </div>

                      <div className="lane-sources">
                        <span className="lane-sub-lbl">{t("Concentrate type (pool)")}</span>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          {concentrateKinds.map((k) => {
                            const sel = !mixConcBatch && effectiveConcKind === k.id;
                            return (
                              <button
                                key={k.id}
                                type="button"
                                className={`chip chip-xs ${sel ? "selected-conc" : ""}`}
                                onClick={() =>
                                  setMixDraft((prev) => ({
                                    ...prev,
                                    concentrateBatchId: null,
                                    concentrateKind: k.id,
                                  }))
                                }
                              >
                                {t(k.label)}
                              </button>
                            );
                          })}
                        </div>

                        {concJars.length > 0 && (
                          <>
                            <span className="lane-sub-lbl" style={{ marginTop: 4 }}>
                              {t("Or tag active concentrate jar")}
                            </span>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                              {concJars.map((b) => {
                                const sel = mixConcBatch?.id === b.id;
                                return (
                                  <button
                                    key={b.id}
                                    type="button"
                                    className={`chip chip-xs ${sel ? "selected-conc" : ""}`}
                                    onClick={() =>
                                      setMixDraft((prev) => ({
                                        ...prev,
                                        concentrateBatchId: sel ? null : b.id,
                                        concentrateKind: b.concentrate_kind || prev.concentrateKind,
                                      }))
                                    }
                                  >
                                    {batchTitle(b)}
                                    {b.concentrate_kind ? ` · ${formatConcentrateKind(b.concentrate_kind)}` : ""}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>

                      <div className="lane-foot num">
                        <span>{concThcMg > 0 ? `~${concThcMg.toFixed(1)} mg THC` : "—"}</span>
                        <span>{concCost > 0 ? formatMoney(concCost, cur) : ""}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mix-bottom">
                    <div className="mix-method-pick">
                      <span className="lbl">{t("Method")}</span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {mixMethods.map((m) => (
                          <button
                            key={m}
                            type="button"
                            className={`chip chip-xs ${effectiveMixMethod === m ? "selected" : ""}`}
                            onClick={() => setMixDraft((prev) => ({ ...prev, method: m }))}
                          >
                            {t(formatMethodLabel(m))}
                          </button>
                        ))}
                      </div>
                    </div>

                    {blendedTerpenes.length > 0 && (
                      <div className="mix-blend-preview">
                        <TerpFingerprint
                          terpenes={blendedTerpenes}
                          size={40}
                          detail={{
                            title: mixTitle,
                            subtitle: t("{herb} g dry herb · {conc} g concentrate", {
                              herb: mixDraft.flowerAmount.toFixed(2),
                              conc: mixDraft.concentrateAmount.toFixed(2),
                            }),
                          }}
                        />
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span className="lbl" style={{ fontSize: 10.5 }}>
                            {t("Blended nose")}
                          </span>
                          <TopTerps terpenes={blendedTerpenes} limit={3} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* ---- Session timeline ---- */}
        <section className="card card-pad" aria-label={t("Recent sessions")}>
          <div className="card-h">
            <span className="lbl">{t("Recent sessions")}</span>
            <span className="lbl num">
              {t("{grams} g · {cost} today", {
                grams: br.today_grams.toFixed(2),
                cost: formatMoney(br.today_cost, cur),
              })}
            </span>
          </div>
          {groupedTimeline.length === 0 ? (
            <p className="empty">
              {isDesktop && settings.hotkey
                ? t("Nothing logged yet. Hit Rip or press {key} to start.", { key: settings.hotkey })
                : t("Nothing logged yet. Hit Rip to start.")}
            </p>
          ) : (
            <ul className="timeline">
              {groupedTimeline.slice(0, prefs.timelineCount).map((entry) => {
                const stamp = sessionStamp(entry.logged_at);
                const details = [
                  entry.label,
                  entry.cost_estimate > 0 ? formatMoney(entry.cost_estimate, cur) : null,
                  entry.note ? t("“{note}”", { note: entry.note }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={entry.id}>
                    <span className="t" title={stamp.title}>
                      {stamp.main}
                    </span>
                    <i
                      className={`dot ${entry.dotKind === "mix" ? "mix" : entry.dotKind === "conc" ? "conc" : ""}`}
                      aria-hidden="true"
                    />
                    <span className="what" title={details}>
                      <b>
                        {entry.count > 1 ? `${entry.count}× ` : ""}
                        {t(formatMethodLabel(entry.method))}
                      </b>{" "}
                      <span>· {details}</span>
                    </span>
                    <span className="timeline-right">
                      <span className="amt">{formatAmount(entry.amount, entry.unit)}</span>
                      <button
                        type="button"
                        className="btn btn-sm timeline-review"
                        title={t("Log a live sesh review for this session")}
                        onClick={() =>
                          onOpenSeshReview({
                            batchId: entry.batch_id ?? entry.partner_batch_id ?? null,
                            method: entry.method as HitMethod,
                            hitId: entry.id,
                            hitLabel: `${t(formatMethodLabel(entry.method))} · ${entry.label}`,
                            mix:
                              entry.dotKind === "mix"
                                ? {
                                    flowerBatchId: entry.batch_id ?? null,
                                    concentrateBatchId: entry.partner_batch_id ?? null,
                                    method: entry.method as HitMethod,
                                    hitId: entry.id,
                                    summary: entry.storedLabel,
                                  }
                                : null,
                          })
                        }
                      >
                        {t("Review##verb")}
                      </button>
                      <button
                        type="button"
                        className="undo"
                        style={{ marginLeft: 4, minWidth: 28, minHeight: 28 }}
                        title={t("Undo and restore stash")}
                        aria-label={t("Undo {method} at {time}", {
                          method: t(formatMethodLabel(entry.method)),
                          time: stamp.title,
                        })}
                        onClick={() => onUndoHit(entry.id)}
                      >
                        <Undo2 size={13} />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* ---- Pace strip ---- */}
      {prefs.todayStats && (
        <section className="stats" aria-label={t("Pace")}>
          <div className="stat">
            <div className="lbl">{t("Today")}</div>
            <div className="v">{br.today_hits}</div>
            <div className="s num">{br.today_grams.toFixed(2)} g</div>
          </div>
          <div className="stat">
            <div className="lbl">{t("7-day pace")}</div>
            <div className="v">
              {br.avg_hits_per_day_7d.toFixed(1)}
              <small>{t("/day")}</small>
            </div>
            <div className="s num">{t("{grams} g/day", { grams: br.avg_grams_per_day_7d.toFixed(2) })}</div>
          </div>
          <div className="stat">
            <div className="lbl">{t("Weekly burn")}</div>
            <div className="v">{formatMoney(br.cost_per_week_30d, cur).replace(/\.\d+$/, "")}</div>
            <div className="s num">{t("{cost} per hit", { cost: formatMoney(br.avg_cost_per_rip, cur) })}</div>
          </div>
          <div className={`stat ${dry != null && dry < 4 ? "warn" : ""}`}>
            <div className="lbl">{t("Days until dry")}</div>
            <div className="v">{dry != null ? dry.toFixed(dry < 10 ? 1 : 0) : "—"}</div>
            <div className="s num">
              {dryDate
                ? t("around {date}", { date: dryDate })
                : t("{grams} g flower", { grams: br.active_flower_grams.toFixed(2) })}
            </div>
          </div>
        </section>
      )}

      {/* ---- Active rotation as jar labels ---- */}
      {prefs.todayJars && (
        <section aria-label={t("Active rotation")} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="card-h" style={{ marginBottom: 0 }}>
            <span className="lbl">
              {t("Active rotation")} · {activeBatches.length}
            </span>
            <span className="lbl" style={{ color: "var(--muted)" }}>
              {isMixMode
                ? t("Click a Flower jar for Base, or a Concentrate jar for Infuser")
                : t("Click a jar to tag or inspect")}
            </span>
          </div>

          {activeBatches.length === 0 ? (
            <div className="empty" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              {t("No active jars. You can still log hits to the mix above.")}
              <button type="button" className="btn btn-sm btn-primary" onClick={onOpenNewBatch}>
                {t("Log a buy")}
              </button>
            </div>
          ) : (
            <div className="jars">
              {activeBatches.map((b) => {
                const pooled = isPooledCategory(b.category);
                const isMixHerbTagged = isMixMode && b.category === "flower" && mixHerbBatch?.id === b.id;
                const isMixConcTagged =
                  isMixMode && b.category === "concentrate" && mixConcBatch?.id === b.id;
                const isSingleTagged = !isMixMode && pooled && taggedBatchId === b.id;
                const isAnyTagged = isMixHerbTagged || isMixConcTagged || isSingleTagged;

                const pct =
                  b.initial_amount > 0
                    ? Math.max(0, Math.min(100, (b.remaining_amount / b.initial_amount) * 100))
                    : 0;

                const onCardActivate = () => {
                  if (!pooled) {
                    onOpenReview(b);
                    return;
                  }
                  if (isMixMode) {
                    if (b.category === "flower") {
                      setMixDraft((prev) => ({
                        ...prev,
                        flowerBatchId: prev.flowerBatchId === b.id ? null : b.id,
                      }));
                    } else if (b.category === "concentrate") {
                      setMixDraft((prev) => ({
                        ...prev,
                        concentrateBatchId: prev.concentrateBatchId === b.id ? null : b.id,
                        concentrateKind: b.concentrate_kind || prev.concentrateKind,
                      }));
                    }
                  } else {
                    setStashMode(b.category as PooledCategory);
                    setTaggedBatchId(isSingleTagged ? null : b.id);
                  }
                };

                return (
                  <article
                    key={b.id}
                    className={`jar ${isMixConcTagged ? "tagged-conc" : isAnyTagged ? "tagged" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={pooled ? isAnyTagged : undefined}
                    aria-label={pooled ? undefined : t("Open {name}", { name: batchTitle(b) })}
                    style={{ cursor: "pointer" }}
                    onClick={onCardActivate}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onCardActivate();
                      }
                    }}
                  >
                    <div className="row1">
                      <div style={{ minWidth: 0 }}>
                        <h3>{batchTitle(b)}</h3>
                        <div className="lin">{batchSubtitle(b)}</div>
                      </div>
                      {b.terpenes.length > 0 && (
                        <TerpFingerprint
                          terpenes={b.terpenes}
                          detail={{
                            title: batchTitle(b),
                            subtitle: [
                              accession.get(b.id),
                              b.product_name && b.strain_name ? b.strain_name : "",
                              b.grower,
                              t(CATEGORY_LABELS[b.category]),
                            ]
                              .filter(Boolean)
                              .join(" · "),
                            totalTerpsPct: b.total_terps_pct,
                            strainId: b.strain_id ?? undefined,
                            batchId: b.id,
                          }}
                        />
                      )}
                    </div>

                    <PotencyLine batch={b} />
                    <TopTerps terpenes={b.terpenes} limit={prefs.jarTerpCount} />

                    {!pooled && (
                      <div className="meter-track">
                        <div className={`meter-fill ${pct < 20 ? "low" : ""}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}

                    <div className="foot">
                      <span
                        style={{
                          minWidth: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span className="acc">{accession.get(b.id)}</span>
                        {b.grower ? ` · ${b.grower}` : ""}
                      </span>
                      {pooled ? (
                        <span>
                          {isMixHerbTagged ? (
                            <b style={{ color: "var(--accent)" }}>{t("Mix · Dry Herb")}</b>
                          ) : isMixConcTagged ? (
                            <b style={{ color: "var(--warn)" }}>{t("Mix · Infuser")}</b>
                          ) : isSingleTagged ? (
                            <b style={{ color: "var(--accent)" }}>{t("Tagged")}</b>
                          ) : (
                            tx("{amount} jar", { amount: <b>{formatAmount(b.initial_amount, b.unit)}</b> })
                          )}
                        </span>
                      ) : (
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <b>{formatAmount(b.remaining_amount, b.unit, b.pieces_remaining)}</b>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            style={{ padding: "2px 9px" }}
                            disabled={quickHitBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickHit(b.id);
                            }}
                          >
                            +1
                          </button>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---- 14-day rhythm ---- */}
      {prefs.todayChart && trend.length > 0 && (
        <section className="card card-pad" aria-label={t("Last 14 days")}>
          <div className="card-h">
            <span className="lbl">{t("Last 14 days")}</span>
            <span className="lbl num">
              {(() => {
                const idx = chartHoverIdx ?? chartFocusIdx ?? chartTapIdx;
                const d = idx != null ? trend[idx] : undefined;
                return d
                  ? tn(d.hits, "{date} · {n} session · {grams} g", "{date} · {n} sessions · {grams} g", {
                      date: SHORT_DATE_FMT.format(new Date(d.date + "T12:00:00")),
                      grams: d.grams.toFixed(2),
                    })
                  : tn(trendHits, "{n} session · {grams} g", "{n} sessions · {grams} g", {
                      grams: trendGrams.toFixed(1),
                    });
              })()}
            </span>
          </div>
          <div
            ref={chartBarsRef}
            className="bars"
            role="group"
            aria-label={t("Daily sessions, last 14 days, total {n}", { n: trendHits })}
            onMouseLeave={() => setChartHoverIdx(null)}
          >
            {trend.map((d, i) => {
              const activeIdx = chartHoverIdx ?? chartFocusIdx ?? chartTapIdx;
              const isActive = activeIdx === i;
              const dayLabel = SHORT_DATE_FMT.format(new Date(d.date + "T12:00:00"));
              const summary = tn(d.hits, "{date}: {n} session · {grams} g", "{date}: {n} sessions · {grams} g", {
                date: dayLabel,
                grams: d.grams.toFixed(2),
              });
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-label={summary}
                  aria-pressed={chartTapIdx === i}
                  title={summary}
                  onMouseEnter={() => setChartHoverIdx(i)}
                  onFocus={() => setChartFocusIdx(i)}
                  onBlur={() => setChartFocusIdx((prev) => (prev === i ? null : prev))}
                  onClick={() => setChartTapIdx((prev) => (prev === i ? null : i))}
                  style={{
                    flex: 1,
                    height: "100%",
                    display: "flex",
                    alignItems: "flex-end",
                    padding: 0,
                    border: 0,
                    background: "transparent",
                    cursor: "pointer",
                    opacity: activeIdx !== null && !isActive ? 0.45 : 1,
                  }}
                >
                  <i
                    className={i === trend.length - 1 ? "now" : ""}
                    style={{
                      width: "100%",
                      height: `${(d.hits / trendMax) * 100}%`,
                      ...(isActive ? { opacity: 1, background: "var(--accent)" } : null),
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="bars-x">
            <span>{SHORT_DATE_FMT.format(new Date(trend[0].date + "T12:00:00"))}</span>
            <span>{t("Today")}</span>
          </div>
        </section>
      )}
    </>
  );
}
