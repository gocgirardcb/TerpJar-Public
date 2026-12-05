import type { Batch, CheckInTrend, StrainSummary, TerpeneEntry } from "./types/domain";
import { parseTagSelection } from "./types/domain";
import { strainClock } from "./clock";

/** Average terpene profile across every buy that lists terpenes (measured-only percentages). */
export function profileOf(batches: Batch[]): TerpeneEntry[] {
  const model = strainClock(batches);
  return [...model.spokes, ...model.off]
    .filter((s) => s.kind !== "none")
    .map((s) => ({ name: s.name, pct: s.kind === "measured" ? (s.pct ?? 0) : 0 }));
}

/** One dated tasting entry on a jar: its full review, or a quick check-in. */
export interface TastingEntry {
  id: string;
  /** "nose" is the first-nose entry from opening the bag: aroma and a note, no score. */
  kind: "review" | "checkin" | "nose";
  batchId: string;
  date: string;
  /** Null on a first-nose entry, which is logged before smoking and carries no score. */
  overall: number | null;
  aromas: string[];
  tastes: string[];
  effects: string[];
  negatives: string[];
  note: string;
  trend: CheckInTrend;
}

/** Every dated entry on one jar, newest first. */
export function entriesOf(batch: Batch): TastingEntry[] {
  const out: TastingEntry[] = batch.checkins.map((c) => ({
    id: c.id,
    kind: c.overall_rating > 0 ? "checkin" : "nose",
    batchId: batch.id,
    date: c.created_at,
    overall: c.overall_rating > 0 ? c.overall_rating : null,
    aromas: c.aromas,
    tastes: c.tastes,
    effects: [],
    negatives: [],
    note: c.note,
    trend: c.trend,
  }));
  const r = batch.review;
  if (r) {
    out.push({
      id: r.id,
      kind: "review",
      batchId: batch.id,
      date: r.created_at || r.updated_at,
      overall: r.overall_rating,
      aromas: r.aromas ?? [],
      tastes: r.flavors,
      effects: r.effects,
      negatives: r.negatives,
      note: r.notes,
      trend: "",
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Parent family tags with how many of the given lists mention them, most-mentioned first. */
export function tallyTags(lists: string[][]): { tag: string; count: number; subs: string[] }[] {
  const counts = new Map<string, number>();
  const subCounts = new Map<string, Map<string, number>>();
  for (const list of lists) {
    const sel = parseTagSelection(list);
    for (const [fam, subs] of Object.entries(sel)) {
      counts.set(fam, (counts.get(fam) ?? 0) + 1);
      let sm = subCounts.get(fam);
      if (!sm) {
        sm = new Map<string, number>();
        subCounts.set(fam, sm);
      }
      for (const s of subs) sm.set(s, (sm.get(s) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([tag, count]) => {
      const sm = subCounts.get(tag);
      const subs = sm
        ? [...sm.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 3)
            .map(([s]) => s)
        : [];
      return { tag, count, subs };
    })
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Every aroma and taste tag you have given a strain, across all its entries. */
export function strainNoteTags(summary: StrainSummary): { aromas: string[]; tastes: string[] } {
  const aromas = new Set<string>();
  const tastes = new Set<string>();
  for (const b of summary.batches) {
    for (const e of entriesOf(b)) {
      e.aromas.forEach((t) => aromas.add(t));
      e.tastes.forEach((t) => tastes.add(t));
    }
  }
  return { aromas: [...aromas], tastes: [...tastes] };
}

/** A terpene counts as "heavy" in a strain above this share, when named, or when top-three measured. */
const HEAVY_PCT = 0.15;

export interface TerpeneStat {
  name: string;
  /** Strains whose labels list it, measured strongest first then named A–Z. */
  strains: { summary: StrainSummary; pct: number; measured: boolean }[];
  /** Average across strains that measured it (null when none did). */
  avgPct: number | null;
  /** How many strains measured it (pct > 0). */
  measuredIn: number;
  /** Your average rating of the strains where it is heavy. */
  avgRating: number | null;
}

/** Per terpene: which of your strains carry it and how you rate heavy strains. */
export function terpeneStats(strains: StrainSummary[]): Map<string, TerpeneStat> {
  const stats = new Map<string, TerpeneStat>();
  const displayByLower = new Map<string, string>();
  const heavyRatings = new Map<string, number[]>();

  for (const summary of strains) {
    const model = strainClock(summary.batches);
    const lit = [...model.spokes, ...model.off].filter((s) => s.kind !== "none");
    if (lit.length === 0) continue;

    const top3Measured = new Set(
      lit
        .filter((s) => s.kind === "measured")
        .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0) || a.name.localeCompare(b.name))
        .slice(0, 3)
        .map((s) => s.name.toLowerCase()),
    );

    for (const s of lit) {
      const lower = s.name.toLowerCase();
      const canonical = displayByLower.get(lower) ?? s.name;
      if (!displayByLower.has(lower)) displayByLower.set(lower, canonical);
      let st = stats.get(canonical);
      if (!st) {
        st = { name: canonical, strains: [], avgPct: null, measuredIn: 0, avgRating: null };
        stats.set(canonical, st);
      }
      const measured = s.kind === "measured";
      const pct = measured ? (s.pct ?? 0) : 0;
      st.strains.push({ summary, pct, measured });
      if (!measured || pct >= HEAVY_PCT || top3Measured.has(lower)) {
        // What was in the jars: batch scores, not your verdict on the strain
        if (summary.batch_avg_rating != null) {
          heavyRatings.set(canonical, [...(heavyRatings.get(canonical) ?? []), summary.batch_avg_rating]);
        }
      }
    }
  }

  for (const st of stats.values()) {
    st.strains.sort(
      (a, b) =>
        Number(b.measured) - Number(a.measured) ||
        (a.measured ? b.pct - a.pct : 0) ||
        a.summary.strain.name.localeCompare(b.summary.strain.name),
    );
    const measuredOnly = st.strains.filter((x) => x.measured);
    st.measuredIn = measuredOnly.length;
    st.avgPct = measuredOnly.length > 0 ? measuredOnly.reduce((s, x) => s + x.pct, 0) / measuredOnly.length : null;
    const ratings = heavyRatings.get(st.name) ?? [];
    st.avgRating = ratings.length ? ratings.reduce((s, v) => s + v, 0) / ratings.length : null;
  }
  return stats;
}
