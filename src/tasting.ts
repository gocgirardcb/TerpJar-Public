import type {
  Batch,
  CheckInTrend,
  NoteEntry,
  SeshMoment,
  StrainSummary,
  TerpeneEntry,
  TrichomeCheck,
} from "./types/domain";
import { parseTagSelection } from "./types/domain";
import { strainClock } from "./clock";

/** Average terpene profile across every buy that lists terpenes (measured-only percentages). */
export function profileOf(batches: Batch[]): TerpeneEntry[] {
  const model = strainClock(batches);
  return [...model.spokes, ...model.off]
    .filter((s) => s.kind !== "none")
    .map((s) => ({ name: s.name, pct: s.kind === "measured" ? (s.pct ?? 0) : 0 }));
}

export type TastingKind = "review" | "sesh" | "nose";

/** One dated tasting entry on a jar: a batch review, live sesh review, or first impression. */
export interface TastingEntry {
  id: string;
  /** "nose" is the first impression from opening the jar: aroma, condition, and a note, no score. */
  kind: TastingKind;
  batchId: string;
  date: string;
  label?: string;
  /** Null on a first-impression entry, which carries no numeric score. */
  overall: number | null;
  scores?: {
    flavor: number;
    potency: number;
    smoothness: number;
    burn: number;
    bag_appeal: number;
    value: number;
  };
  aromas: string[];
  tastes: string[];
  effects: string[];
  negatives: string[];
  wouldBuyAgain?: boolean;
  trichomes?: TrichomeCheck | null;
  budFlaws?: string[];
  method?: string;
  setupNote?: string;
  partnerBatchId?: string | null;
  mixSummary?: string;
  hitId?: string | null;
  moments?: SeshMoment[];
  note: string;
  trend: CheckInTrend;
  /** True when synthesized from batch.bud_flaws because no nose check-in row exists yet. */
  synthetic?: boolean;
}

export type JournalKind = TastingKind | "strain_note" | "jar_note";

export interface JournalEntry {
  id: string;
  kind: JournalKind;
  date: string;
  batch: Batch | null;
  strainId: string;
  tasting?: TastingEntry;
  note?: NoteEntry;
}

/** Every dated tasting entry on one jar, newest first. */
export function entriesOf(batch: Batch): TastingEntry[] {
  const out: TastingEntry[] = batch.checkins.map((c) => {
    const isNose = c.entry_kind ? c.entry_kind === "nose" : c.overall_rating <= 0;
    const kind: TastingKind = isNose ? "nose" : "sesh";
    return {
      id: c.id,
      kind,
      batchId: c.batch_id || batch.id,
      date: c.created_at,
      overall: !isNose && c.overall_rating > 0 ? c.overall_rating : null,
      aromas: c.aromas,
      tastes: c.tastes,
      effects: c.effects ?? [],
      negatives: c.negatives ?? [],
      method: c.method || "",
      setupNote: c.setup_note || "",
      partnerBatchId: c.partner_batch_id || null,
      mixSummary: c.mix_summary || "",
      hitId: c.hit_id || null,
      moments: c.moments ?? [],
      note: c.note,
      trend: c.trend,
    };
  });

  const noseRows = out.filter((e) => e.kind === "nose");
  if (noseRows.length > 0) {
    if (batch.bud_flaws.length > 0) {
      noseRows[0].budFlaws = [...batch.bud_flaws];
    }
  } else if (batch.bud_flaws.length > 0) {
    out.push({
      id: `nose:${batch.id}`,
      kind: "nose",
      batchId: batch.id,
      date: batch.created_at,
      overall: null,
      aromas: [],
      tastes: [],
      effects: [],
      negatives: [],
      budFlaws: [...batch.bud_flaws],
      note: "",
      trend: "",
      synthetic: true,
    });
  }

  const reviews = batch.reviews?.length ? batch.reviews : batch.review ? [batch.review] : [];
  for (const r of reviews) {
    out.push({
      id: r.id,
      kind: "review",
      batchId: batch.id,
      date: r.created_at || r.updated_at,
      label: r.label || "",
      overall: r.overall_rating,
      scores: {
        flavor: r.flavor_score,
        potency: r.potency_score,
        smoothness: r.smoothness_score,
        burn: r.burn_score ?? 0,
        bag_appeal: r.bag_appeal_score,
        value: r.value_score,
      },
      aromas: r.aromas ?? [],
      tastes: r.flavors,
      effects: r.effects,
      negatives: r.negatives,
      wouldBuyAgain: r.would_buy_again,
      trichomes: r.trichomes ?? null,
      note: r.notes,
      trend: "",
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Unified chronological journal for a strain (optionally scoped to one batch), newest first. */
export function journalOfStrain(
  summary: StrainSummary,
  scopedBatchId?: string | null,
): JournalEntry[] {
  const out: JournalEntry[] = [];
  const batchesById = new Map(summary.batches.map((b) => [b.id, b]));
  const batches = scopedBatchId
    ? summary.batches.filter((b) => b.id === scopedBatchId)
    : summary.batches;

  if (!scopedBatchId) {
    for (const n of summary.notes_log) {
      out.push({
        id: n.id,
        kind: "strain_note",
        date: n.created_at,
        batch: null,
        strainId: summary.strain.id,
        note: n,
      });
    }
  }

  const seenKeys = new Set<string>();
  for (const b of batches) {
    for (const n of b.notes_log) {
      const key = `jar_note:${n.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push({
        id: n.id,
        kind: "jar_note",
        date: n.created_at,
        batch: b,
        strainId: summary.strain.id,
        note: n,
      });
    }
    for (const t of entriesOf(b)) {
      const key = `${t.kind}:${t.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const displayBatch = (t.kind === "sesh" && batchesById.get(t.batchId)) || b;
      out.push({
        id: t.id,
        kind: t.kind,
        date: t.date,
        batch: displayBatch,
        strainId: summary.strain.id,
        tasting: t,
      });
    }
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
