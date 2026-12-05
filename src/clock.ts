import type { Batch, StrainSummary, TerpeneEntry } from "./types/domain";
import { CLOCK_TERPENES, canonicalTerpeneName } from "./types/domain";

/** A measured spoke at or above this percentage reaches the dial rim. */
export const RIM_PCT = 1.1;
/** Where a named-without-% spoke stops, as a fraction of the spoke track. */
export const NAMED_LEN = 0.5;

export type SpokeKind = "measured" | "named" | "none";

export interface Spoke {
  name: string;
  kind: SpokeKind;
  len: number;
  pct?: number;
  over?: number;
  measuredIn?: number;
}

export interface ClockModel {
  /** Always 12 entries, in CLOCK_TERPENES order. */
  spokes: Spoke[];
  /** Terpenes on the label that are not among the twelve clock positions. */
  off: Spoke[];
  /** Centre slices, largest first. */
  core: { name: string; w: number }[];
  /** Roll-ups only: how many members had at least one terpene. */
  total?: number;
}


function finish(spokes: Spoke[], off: Spoke[], isRollup: boolean, total?: number): ClockModel {
  const candidates = [...spokes, ...off].filter((s) => s.kind !== "none");
  const measured = candidates.filter((s) => s.kind === "measured");
  const named = candidates.filter((s) => s.kind === "named");

  let core: { name: string; w: number }[];
  if (!isRollup && measured.length === 0) {
    core = named.slice(0, 3).map((s) => ({ name: s.name, w: 1 }));
  } else if (!isRollup) {
    const minMeasuredLen = Math.min(...measured.map((s) => s.len));
    const namedW = Math.min(NAMED_LEN, minMeasuredLen * 0.5);
    const ordered = [
      ...[...measured]
        .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0) || b.len - a.len)
        .map((s) => ({ name: s.name, w: s.len })),
      ...named.map((s) => ({ name: s.name, w: namedW })),
    ];
    core = ordered.slice(0, 3);
  } else if (measured.length > 0) {
    const minMeasuredLen = Math.min(...measured.map((s) => s.len));
    const namedW = Math.min(NAMED_LEN, minMeasuredLen * 0.5);
    core = candidates
      .map((s) => ({
        name: s.name,
        w: (s.kind === "measured" ? s.len : namedW) * (s.over ?? 1),
        pct: s.pct ?? 0,
      }))
      .sort((a, b) => b.w - a.w || b.pct - a.pct)
      .slice(0, 3)
      .map(({ name, w }) => ({ name, w }));
  } else {
    core = candidates
      .map((s) => ({ name: s.name, w: s.len * (s.over ?? 1) }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 3);
  }

  return total === undefined ? { spokes, off, core } : { spokes, off, core, total };
}

/** One jar's label -> twelve spokes, off-clock spokes, and centre slices. */
export function jarClock(terpenes: TerpeneEntry[]): ClockModel {
  const byKey = new Map<string, { name: string; pct: number }>();
  for (const t of terpenes) {
    const folded = canonicalTerpeneName(t.name);
    if (!folded) continue;
    const key = folded.toLowerCase();
    const rawPct = Number(t.pct);
    const pct = Number.isFinite(rawPct) && rawPct > 0 ? rawPct : 0;
    const prev = byKey.get(key);
    if (prev) {
      prev.pct += pct;
    } else {
      byKey.set(key, { name: folded, pct });
    }
  }

  const spokes: Spoke[] = CLOCK_TERPENES.map((name) => {
    const entry = byKey.get(name.toLowerCase());
    if (!entry) return { name, kind: "none", len: 0 };
    if (entry.pct > 0) {
      return { name, kind: "measured", len: Math.min(1, entry.pct / RIM_PCT), pct: entry.pct };
    }
    return { name, kind: "named", len: NAMED_LEN };
  });

  const clockKeys = new Set(CLOCK_TERPENES.map((n) => n.toLowerCase()));
  const off: Spoke[] = [];
  for (const entry of byKey.values()) {
    if (clockKeys.has(entry.name.toLowerCase())) continue;
    if (entry.pct > 0) {
      off.push({ name: entry.name, kind: "measured", len: Math.min(1, entry.pct / RIM_PCT), pct: entry.pct });
    } else {
      off.push({ name: entry.name, kind: "named", len: NAMED_LEN });
    }
  }

  return finish(spokes, off, false);
}

function hasAnySpoke(m: ClockModel): boolean {
  return m.spokes.some((s) => s.kind !== "none") || m.off.some((s) => s.kind !== "none");
}

function rollUpSpoke(name: string, all: Spoke[]): Spoke {
  if (all.length === 0) return { name, kind: "none", len: 0, over: 0 };
  const measured = all.filter((s) => s.kind === "measured" && (s.pct ?? 0) > 0);
  if (measured.length > 0) {
    const pct = measured.reduce((sum, s) => sum + (s.pct ?? 0), 0) / measured.length;
    return {
      name,
      kind: "measured",
      len: Math.min(1, pct / RIM_PCT),
      pct,
      over: all.length,
      measuredIn: measured.length,
    };
  }
  return {
    name,
    kind: "named",
    len: NAMED_LEN,
    over: all.length,
    measuredIn: 0,
  };
}

/** Combines several clock models into one roll-up. Empty members are ignored. */
export function combineClocks(models: ClockModel[]): ClockModel {
  const active = models.filter(hasAnySpoke);
  if (active.length === 0) {
    return {
      spokes: CLOCK_TERPENES.map((name) => ({ name, kind: "none", len: 0, over: 0 })),
      off: [],
      core: [],
      total: 0,
    };
  }

  const spokes: Spoke[] = CLOCK_TERPENES.map((name, i) => {
    const all = active.map((m) => m.spokes[i]).filter((s) => s && s.kind !== "none");
    return rollUpSpoke(name, all);
  });

  const offOrder: { key: string; name: string }[] = [];
  const seenOff = new Set<string>();
  for (const m of active) {
    for (const s of m.off) {
      if (s.kind === "none") continue;
      const key = s.name.toLowerCase();
      if (!seenOff.has(key)) {
        seenOff.add(key);
        offOrder.push({ key, name: s.name });
      }
    }
  }
  const off: Spoke[] = offOrder.map(({ key, name }) => {
    const all = active
      .flatMap((m) => m.off)
      .filter((s) => s.kind !== "none" && s.name.toLowerCase() === key);
    return rollUpSpoke(name, all);
  });

  return finish(spokes, off, true, active.length);
}

/** Strain roll-up from its batches. A single terpene-labelled buy keeps its jarClock unchanged. */
export function strainClock(batches: Batch[]): ClockModel {
  const clocks = batches
    .filter((b) => b.terpenes.length > 0)
    .map((b) => jarClock(b.terpenes))
    .filter(hasAnySpoke);
  if (clocks.length === 0) return jarClock([]);
  if (clocks.length === 1) return clocks[0];
  return combineClocks(clocks);
}

/** Whole-library roll-up across strains, one member vote per strain. */
export function libraryClock(strains: StrainSummary[]): ClockModel {
  return combineClocks(strains.map((s) => strainClock(s.batches)));
}

function modelVector(m: ClockModel): Map<string, number> {
  const v = new Map<string, number>();
  for (const s of [...m.spokes, ...m.off]) {
    if (s.kind === "none") continue;
    v.set(s.name.toLowerCase(), s.len);
  }
  return v;
}

/** Cosine similarity over the union of clock + off-clock terpenes using spoke lengths. */
export function clockSimilarity(a: ClockModel, b: ClockModel): number {
  const va = modelVector(a);
  const vb = modelVector(b);
  if (va.size === 0 || vb.size === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, val] of va) {
    na += val * val;
    dot += val * (vb.get(k) ?? 0);
  }
  for (const val of vb.values()) nb += val * val;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
