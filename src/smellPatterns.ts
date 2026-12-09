import type { Batch, TerpeneEntry } from "./types/domain";
import { canonicalTerpeneName, familyOfTag } from "./types/domain";
import { MIN_JARS, aromaWordsOf } from "./nose";

/** How many terpenes per jar drive smell patterns. */
export const DOMINANT_COUNT = 3;
/** Share of jars (0 to 1) by which a pattern must beat your other jars. */
export const MIN_LIFT = 0.25;
/** A terpene dominant on at least this share of all jars is one of "your usual". */
export const USUAL_SHARE = 0.5;

/**
 * A jar's terpenes from most to least prominent: the measured ones by
 * percentage, then the ones listed without a percentage in the order entered.
 */
export function rankTerpenes(terpenes: TerpeneEntry[]): string[] {
  const byKey = new Map<string, { name: string; pct: number; at: number }>();
  terpenes.forEach((t, at) => {
    const name = canonicalTerpeneName(t.name);
    if (!name) return;
    const raw = Number(t.pct);
    const pct = Number.isFinite(raw) && raw > 0 ? raw : 0;
    const prev = byKey.get(name.toLowerCase());
    if (prev) prev.pct += pct;
    else byKey.set(name.toLowerCase(), { name, pct, at });
  });
  const all = [...byKey.values()];
  const measured = all.filter((e) => e.pct > 0).sort((a, b) => b.pct - a.pct || a.at - b.at);
  const named = all.filter((e) => e.pct === 0);
  return [...measured, ...named].map((e) => e.name);
}

/** The (up to) three terpenes that count toward smell patterns. */
export function dominantTerpenes(terpenes: TerpeneEntry[]): string[] {
  return rankTerpenes(terpenes).slice(0, DOMINANT_COUNT);
}

/** `a` of the `n` jars with the smell against `b` of the `m` others. */
export interface PatternStat {
  key: string;
  a: number;
  n: number;
  b: number;
  m: number;
  lift: number;
}

export interface ComboStat extends PatternStat {
  /** The dominant terpenes found together, alphabetical. */
  terpenes: string[];
  /** Telling secondary terpenes carried by every jar in the combination. */
  plus: string[];
}

export interface SecondaryStat {
  terpene: string;
  /** Fuller labels with this smell that list it 4th or lower. */
  count: number;
  of: number;
  /** The same among your other fuller labels. */
  others: number;
  otherOf: number;
  /** Passes the strict test among fuller labels. */
  telling: boolean;
}

export interface SubNotePattern {
  sub: string;
  jars: number;
  /** Null while the sub-note is on fewer than MIN_JARS jars. */
  main: PatternStat[] | null;
}

/** One jar behind a smell's pattern. */
export interface PatternJar {
  batch: Batch;
  dominant: string[];
  secondary: string[];
  /** Every aroma tag noted on the jar, sub-notes included, first noted first. */
  aromas: string[];
}

export interface SmellPattern {
  word: string;
  jars: number;
  /** Every dominant terpene on these jars, whether or not it passes. */
  all: PatternStat[];
  main: PatternStat[];
  first: PatternStat[];
  without: PatternStat[];
  combos: ComboStat[];
  secondary: SecondaryStat[];
  subs: SubNotePattern[];
  members: PatternJar[];
}

export interface SmellPatternAnalysis {
  /** Jars with both terpenes and aroma notes. */
  total: number;
  usual: { terpene: string; jars: number }[];
  patterns: SmellPattern[];
  underMin: { word: string; jars: number }[];
}

interface Jar {
  batch: Batch;
  aromas: string[];
  dominant: string[];
  secondary: string[];
  /** The label lists more than the dominant three. */
  full: boolean;
  words: Set<string>;
  /** "family|sub" keys. */
  subs: Set<string>;
  combos: string[];
}

const SEP = "\u001f";

function combosOf(dominant: string[]): string[] {
  const d = [...dominant].sort();
  const out: string[] = [];
  for (let i = 0; i < d.length; i++) for (let k = i + 1; k < d.length; k++) out.push(d[i] + SEP + d[k]);
  if (d.length === DOMINANT_COUNT) out.push(d.join(SEP));
  return out;
}

function aromaTagsOf(batch: Batch): string[] {
  const reviews = batch.reviews?.length ? batch.reviews : batch.review ? [batch.review] : [];
  const lists = [...reviews.map((r) => r.aromas ?? []), ...batch.checkins.map((c) => c.aromas)];
  return [...new Set(lists.flat().map((raw) => raw.trim()).filter(Boolean))];
}

function subNotesOf(tags: string[]): Set<string> {
  const out = new Set<string>();
  for (const tag of tags) {
    const i = tag.indexOf(": ");
    const sub = i >= 0 ? tag.slice(i + 2).trim() : tag === "Diesel" ? "Diesel" : "";
    if (sub) out.add(`${familyOfTag(tag)}|${sub}`);
  }
  return out;
}

function eligibleJars(batches: Batch[]): Jar[] {
  const out: Jar[] = [];
  for (const b of batches) {
    const words = aromaWordsOf(b);
    if (words.length === 0) continue;
    const ranked = rankTerpenes(b.terpenes);
    if (ranked.length === 0) continue;
    const dominant = ranked.slice(0, DOMINANT_COUNT);
    const aromas = aromaTagsOf(b);
    out.push({
      batch: b,
      aromas,
      dominant,
      secondary: ranked.slice(DOMINANT_COUNT),
      full: ranked.length > DOMINANT_COUNT,
      words: new Set(words),
      subs: subNotesOf(aromas),
      combos: combosOf(dominant),
    });
  }
  return out;
}

const passes = (s: PatternStat) => s.a >= 2 && s.m > 0 && s.lift + 1e-9 >= MIN_LIFT;

/** Every key the `inside` jars carry, counted against the `outside` jars, strongest first. */
function stats(inside: Jar[], outside: Jar[], keysOf: (j: Jar) => string[]): PatternStat[] {
  const n = inside.length;
  const m = outside.length;
  const count = (jars: Jar[]) => {
    const c = new Map<string, number>();
    for (const j of jars) for (const k of new Set(keysOf(j))) c.set(k, (c.get(k) ?? 0) + 1);
    return c;
  };
  const ins = count(inside);
  const outs = count(outside);
  return [...ins.entries()]
    .map(([key, a]) => {
      const b = outs.get(key) ?? 0;
      return { key, a, n, b, m, lift: a / n - (m ? b / m : 0) };
    })
    .sort((x, y) => {
      const dl = y.lift - x.lift;
      return Math.abs(dl) > 1e-12 ? dl : y.a - x.a || x.key.localeCompare(y.key);
    });
}

function secondaryStats(inside: Jar[], outside: Jar[]): SecondaryStat[] {
  const fullIn = inside.filter((j) => j.full);
  const fullOut = outside.filter((j) => j.full);
  return stats(fullIn, fullOut, (j) => j.secondary)
    .filter((s) => s.a >= 2)
    .map((s) => ({ terpene: s.key, count: s.a, of: s.n, others: s.b, otherOf: s.m, telling: passes(s) }))
    .sort((x, y) => Number(y.telling) - Number(x.telling) || y.count - x.count || x.terpene.localeCompare(y.terpene));
}

function combosFor(inside: Jar[], outside: Jar[], secondary: SecondaryStat[]): ComboStat[] {
  const passing = stats(inside, outside, (j) => j.combos).filter(passes);
  const parts = (s: PatternStat) => s.key.split(SEP);
  // A pair that only ever shows up inside a passing trio adds nothing: keep the trio
  const within = (x: PatternStat, y: PatternStat) => x.key !== y.key && parts(x).every((t) => parts(y).includes(t));
  const telling = secondary.filter((s) => s.telling).map((s) => s.terpene);
  return passing
    .filter((x) => !passing.some((y) => within(x, y) && y.a === x.a))
    .slice(0, 3)
    .map((x) => {
      const jars = inside.filter((j) => j.combos.includes(x.key));
      const plus = telling.filter((t) => jars.every((j) => j.full && j.secondary.includes(t)));
      return { ...x, terpenes: parts(x), plus };
    });
}

/**
 * Smell → terpenes, counting only each jar's three dominant terpenes (equally).
 * A smell needs MIN_JARS jars; a pattern must be on at least 2 of them and
 * beat your other jars by MIN_LIFT. Does not replace analyzeNose().
 */
export function analyzeSmellPatterns(batches: Batch[]): SmellPatternAnalysis {
  const jars = eligibleJars(batches);
  const total = jars.length;

  const domCount = new Map<string, number>();
  for (const j of jars) for (const t of j.dominant) domCount.set(t, (domCount.get(t) ?? 0) + 1);
  const usual = [...domCount.entries()]
    .filter(([, c]) => total >= MIN_JARS && c / total >= USUAL_SHARE)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([terpene, c]) => ({ terpene, jars: c }));
  const usualNames = usual.map((u) => u.terpene);

  const byWord = new Map<string, Jar[]>();
  for (const j of jars) {
    for (const w of j.words) {
      const list = byWord.get(w);
      if (list) list.push(j);
      else byWord.set(w, [j]);
    }
  }

  const patterns: SmellPattern[] = [];
  const underMin: { word: string; jars: number }[] = [];
  for (const [word, inside] of byWord) {
    if (inside.length < MIN_JARS) {
      underMin.push({ word, jars: inside.length });
      continue;
    }
    const outside = jars.filter((j) => !j.words.has(word));
    const all = stats(inside, outside, (j) => j.dominant);
    const secondary = secondaryStats(inside, outside);

    const subJars = new Map<string, Jar[]>();
    for (const j of inside) {
      for (const key of j.subs) {
        const bar = key.indexOf("|");
        const fam = key.slice(0, bar);
        const sub = key.slice(bar + 1);
        if (fam !== word) continue;
        const list = subJars.get(sub);
        if (list) list.push(j);
        else subJars.set(sub, [j]);
      }
    }
    const subs: SubNotePattern[] = [...subJars.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([sub, sj]) => ({
        sub,
        jars: sj.length,
        main:
          sj.length < MIN_JARS
            ? null
            : stats(
                sj,
                jars.filter((j) => !sj.includes(j)),
                (j) => j.dominant,
              ).filter(passes),
      }));

    patterns.push({
      word,
      jars: inside.length,
      all,
      main: all.filter(passes),
      first: stats(inside, outside, (j) => j.dominant.slice(0, 1)).filter(passes),
      without: stats(inside, outside, (j) => usualNames.filter((t) => !j.dominant.includes(t))).filter(passes),
      combos: combosFor(inside, outside, secondary),
      secondary,
      subs,
      members: inside.map((j) => ({ batch: j.batch, dominant: j.dominant, secondary: j.secondary, aromas: j.aromas })),
    });
  }

  patterns.sort((a, b) => b.jars - a.jars || a.word.localeCompare(b.word));
  underMin.sort((a, b) => a.jars - b.jars || a.word.localeCompare(b.word));
  return { total, usual, patterns, underMin };
}
