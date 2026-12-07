import type { Batch, TerpeneEntry } from "./types/domain";
import { TERPENE_INFO, canonicalTerpeneName, familyOfTag, smellAngle } from "./types/domain";
import { combineClocks, jarClock, type ClockModel } from "./clock";

export const MIN_JARS = 3;

export interface NoseMark {
  word: string;
  angle: number | null | undefined;
  count: number;
  of: number;
}

export interface Association {
  word: string;
  terpene: string;
  a: number;
  n: number;
  b: number;
  m: number;
  lift: number;
}

export interface TerpeneSmell {
  terpene: string;
  word: string;
  a: number;
  n: number;
  b: number;
  m: number;
  lift: number;
}

export type TerpeneSmellHint = TerpeneSmell;

export interface SmellClock {
  word: string;
  jars: number;
  model: ClockModel;
  best: Association | null;
}

export interface NoseAnalysis {
  clocks: SmellClock[];
  underMin: { word: string; jars: number }[];
  smells: Map<string, TerpeneSmellHint[]>;
  counts: Map<string, number>;
}

/**
 * Aroma families on one jar: the union across its review, check-ins and first
 * nose. A sub-note counts toward its family ("Sweet: Pastry" is Sweet). Taste
 * is excluded.
 */
export function aromaWordsOf(batch: Batch): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (list: string[] | undefined) => {
    if (!list) return;
    for (const raw of list) {
      if (!raw.trim()) continue;
      const w = familyOfTag(raw);
      const key = w.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w);
    }
  };
  const reviews = batch.reviews?.length ? batch.reviews : batch.review ? [batch.review] : [];
  for (const r of reviews) add(r.aromas);
  for (const c of batch.checkins) add(c.aromas);
  return out;
}

/** Sub-notes picked under each aroma family across the given jars, most-picked first. */
export function aromaSubsOf(batches: Batch[]): Map<string, string[]> {
  const counts = new Map<string, Map<string, number>>();
  for (const b of batches) {
    const seen = new Set<string>();
    const reviews = b.reviews?.length ? b.reviews : b.review ? [b.review] : [];
    const lists = [...reviews.map((r) => r.aromas ?? []), ...b.checkins.map((c) => c.aromas)];
    for (const raw of lists.flat()) {
      const t = raw.trim();
      const i = t.indexOf(": ");
      const sub = i >= 0 ? t.slice(i + 2).trim() : t === "Diesel" ? "Diesel" : "";
      if (!sub) continue;
      const fam = familyOfTag(t);
      const key = `${fam}|${sub}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const m = counts.get(fam) ?? new Map<string, number>();
      m.set(sub, (m.get(sub) ?? 0) + 1);
      counts.set(fam, m);
    }
  }
  const out = new Map<string, string[]>();
  for (const [fam, m] of counts) {
    out.set(
      fam,
      [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([sub]) => sub),
    );
  }
  return out;
}

/** Marks for one jar, or for several buys of a strain (count = buys that noted the word). */
export function noseMarks(batches: Batch[]): NoseMark[] {
  const perBuy = batches.map(aromaWordsOf).filter((words) => words.length > 0);
  const of = perBuy.length;
  if (of === 0) return [];

  const counts = new Map<string, number>();
  for (const words of perBuy) {
    for (const w of words) {
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word, count]) => ({
      word,
      angle: smellAngle(word),
      count,
      of,
    }));
}

/** Whether a word lines up with the label: a lit spoke within 15° (circular) of the word's angle. */
export function lineUp(mark: NoseMark, model: ClockModel): "match" | "not-on-label" | "off-clock" | "unknown" {
  if (mark.angle === undefined) return "unknown";
  if (mark.angle === null) return "off-clock";
  for (let i = 0; i < model.spokes.length; i++) {
    if (model.spokes[i].kind === "none") continue;
    const diff = Math.abs(mark.angle - i * 30);
    const dist = Math.min(diff, 360 - diff);
    if (dist <= 15) return "match";
  }
  return "not-on-label";
}

interface EligibleJar {
  clock: ClockModel;
  terpenes: Set<string>;
  words: Set<string>;
}

function eligibleJars(batches: Batch[]): EligibleJar[] {
  const out: EligibleJar[] = [];
  for (const b of batches) {
    const words = aromaWordsOf(b);
    if (words.length === 0) continue;
    const clock = jarClock(b.terpenes);
    const terps = [...clock.spokes, ...clock.off]
      .filter((s) => s.kind !== "none")
      .map((s) => s.name);
    if (terps.length === 0) continue;
    out.push({
      clock,
      terpenes: new Set(terps),
      words: new Set(words),
    });
  }
  return out;
}

function computePairStats(jars: EligibleJar[]) {
  const total = jars.length;
  const jarsByWord = new Map<string, EligibleJar[]>();
  const counts = new Map<string, number>();
  const pairCounts = new Map<string, Map<string, number>>();

  for (const j of jars) {
    for (const t of j.terpenes) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    for (const w of j.words) {
      let list = jarsByWord.get(w);
      if (!list) {
        list = [];
        jarsByWord.set(w, list);
      }
      list.push(j);

      let terpMap = pairCounts.get(w);
      if (!terpMap) {
        terpMap = new Map<string, number>();
        pairCounts.set(w, terpMap);
      }
      for (const t of j.terpenes) {
        terpMap.set(t, (terpMap.get(t) ?? 0) + 1);
      }
    }
  }

  return { total, jarsByWord, counts, pairCounts };
}

function associationsFromStats(
  total: number,
  jarsByWord: Map<string, EligibleJar[]>,
  counts: Map<string, number>,
  pairCounts: Map<string, Map<string, number>>,
): Association[] {
  const out: Association[] = [];
  for (const [word, withW] of jarsByWord) {
    const n = withW.length;
    if (n < MIN_JARS) continue;
    const m = total - n;
    if (m === 0) continue;
    const terpMap = pairCounts.get(word);
    if (!terpMap) continue;
    for (const [terpene, a] of terpMap) {
      if (a < 2) continue;
      const b = (counts.get(terpene) ?? 0) - a;
      const lift = a / n - b / m;
      if (lift + 1e-9 < 0.25) continue;
      out.push({ word, terpene, a, n, b, m, lift });
    }
  }

  return out.sort((x, y) => {
    const dl = y.lift - x.lift;
    if (Math.abs(dl) > 1e-12) return dl;
    return y.a - x.a || x.word.localeCompare(y.word) || x.terpene.localeCompare(y.terpene);
  });
}

function terpeneSmellsFromStats(
  total: number,
  jarsByWord: Map<string, EligibleJar[]>,
  counts: Map<string, number>,
  pairCounts: Map<string, Map<string, number>>,
): Map<string, TerpeneSmell[]> {
  const out = new Map<string, TerpeneSmell[]>();
  for (const [word, terpMap] of pairCounts) {
    const nW = jarsByWord.get(word)?.length ?? 0;
    for (const [terpene, a] of terpMap) {
      if (a < 2) continue;
      const n = counts.get(terpene) ?? 0;
      if (n < MIN_JARS) continue;
      const m = total - n;
      if (m === 0) continue;
      const b = nW - a;
      const lift = a / n - b / m;
      if (lift + 1e-9 < 0.25) continue;
      let list = out.get(terpene);
      if (!list) {
        list = [];
        out.set(terpene, list);
      }
      list.push({ terpene, word, a, n, b, m, lift });
    }
  }
  for (const list of out.values()) {
    list.sort((x, y) => {
      const dl = y.lift - x.lift;
      if (Math.abs(dl) > 1e-12) return dl;
      return y.a - x.a || x.word.localeCompare(y.word);
    });
  }
  return out;
}

function clocksFromStats(jarsByWord: Map<string, EligibleJar[]>, assocs: Association[]): SmellClock[] {
  const bestByWord = new Map<string, Association>();
  for (const a of assocs) {
    if (!bestByWord.has(a.word)) bestByWord.set(a.word, a);
  }
  return [...jarsByWord.entries()]
    .filter(([, list]) => list.length >= MIN_JARS)
    .map(([word, list]) => ({
      word,
      jars: list.length,
      model: combineClocks(list.map((j) => j.clock)),
      best: bestByWord.get(word) ?? null,
    }))
    .sort((a, b) => b.jars - a.jars || a.word.localeCompare(b.word));
}

function underMinFromStats(jarsByWord: Map<string, EligibleJar[]>): { word: string; jars: number }[] {
  return [...jarsByWord.entries()]
    .filter(([, list]) => list.length < MIN_JARS)
    .map(([word, list]) => ({ word, jars: list.length }))
    .sort((a, b) => a.jars - b.jars || a.word.localeCompare(b.word));
}

/** Single-pass nose analysis for a batch list, avoiding repeated eligibleJars scans. */
export function analyzeNose(batches: Batch[]): NoseAnalysis {
  const jars = eligibleJars(batches);
  const { total, jarsByWord, counts, pairCounts } = computePairStats(jars);
  const assocs = associationsFromStats(total, jarsByWord, counts, pairCounts);
  const clocks = clocksFromStats(jarsByWord, assocs);
  const underMin = underMinFromStats(jarsByWord);
  const smells = terpeneSmellsFromStats(total, jarsByWord, counts, pairCounts);
  return { clocks, underMin, smells, counts };
}

/** Eligible jar count (jars with both terpenes and aroma notes) per terpene for card fallbacks. */
export function terpeneJarCounts(batches: Batch[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const j of eligibleJars(batches)) {
    for (const t of j.terpenes) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return counts;
}

/** Every word and terpene pairing across jars with both terpenes and aroma notes, filtered to lifted associations. */
export function associations(batches: Batch[]): Association[] {
  const jars = eligibleJars(batches);
  const { total, jarsByWord, counts, pairCounts } = computePairStats(jars);
  return associationsFromStats(total, jarsByWord, counts, pairCounts);
}

/** Reverse direction for terpene cards: aroma words lifted when a terpene is listed vs absent. */
export function terpeneSmells(batches: Batch[]): Map<string, TerpeneSmell[]> {
  const jars = eligibleJars(batches);
  const { total, jarsByWord, counts, pairCounts } = computePairStats(jars);
  return terpeneSmellsFromStats(total, jarsByWord, counts, pairCounts);
}

/** One roll-up clock per aroma word noted on at least MIN_JARS eligible jars, most jars first. */
export function smellClocks(batches: Batch[]): SmellClock[] {
  const jars = eligibleJars(batches);
  const { total, jarsByWord, counts, pairCounts } = computePairStats(jars);
  const assocs = associationsFromStats(total, jarsByWord, counts, pairCounts);
  return clocksFromStats(jarsByWord, assocs);
}

/** Eligible-jar aroma words below MIN_JARS, fewest jars then alphabetical. */
export function underMinSmellWords(batches: Batch[]): { word: string; jars: number }[] {
  const jars = eligibleJars(batches);
  const { jarsByWord } = computePairStats(jars);
  return underMinFromStats(jarsByWord);
}

function listedTerpenes(terpenes: TerpeneEntry[]): string[] {
  return [...new Set(terpenes.map((t) => canonicalTerpeneName(t.name)).filter(Boolean))];
}

function textbookFamilies(terpene: string): string[] {
  const info = TERPENE_INFO[terpene];
  return info ? [...new Set(info.aromaTags.map(familyOfTag))] : [];
}

/**
 * Aroma families to hint at for a jar's listed terpenes: the ones your own
 * notes tie to each terpene, or its textbook aroma until you have enough jars.
 */
export function hintFamilies(smells: Map<string, TerpeneSmell[]>, terpenes: TerpeneEntry[]): Set<string> {
  const hints = new Set<string>();
  for (const key of listedTerpenes(terpenes)) {
    const mine = smells.get(key);
    if (mine && mine.length > 0) mine.slice(0, 2).forEach((m) => hints.add(m.word));
    else textbookFamilies(key).forEach((f) => hints.add(f));
  }
  return hints;
}

export interface JarForecast {
  /** Up to three aroma families, strongest first, each with the sub-notes you most often pick under it. */
  groups: { family: string; subs: string[] }[];
  /** True when at least one family comes from your own notes rather than the textbook. */
  personal: boolean;
}

/** What a jar with these listed terpenes is likely to smell like to you. Every listed terpene weighs the same. */
export function forecastJar(batches: Batch[], terpenes: TerpeneEntry[]): JarForecast {
  const listed = listedTerpenes(terpenes);
  if (listed.length === 0) return { groups: [], personal: false };
  const smells = terpeneSmells(batches);
  const scores = new Map<string, number>();
  let personal = false;
  for (const key of listed) {
    const mine = smells.get(key);
    if (mine && mine.length > 0) {
      personal = true;
      // A personal association always outranks a textbook guess (lift is 0.25 to 1)
      for (const m of mine) scores.set(m.word, (scores.get(m.word) ?? 0) + 1 + m.lift);
    } else {
      textbookFamilies(key).forEach((f, i) => scores.set(f, (scores.get(f) ?? 0) + (i === 0 ? 0.5 : 0.25)));
    }
  }
  const listedSet = new Set(listed);
  const sharing = batches.filter((b) => b.terpenes.some((t) => listedSet.has(canonicalTerpeneName(t.name))));
  const subs = aromaSubsOf(sharing);
  const groups = [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([family]) => ({ family, subs: (subs.get(family) ?? []).slice(0, 2) }));
  return { groups, personal };
}

/** The strongest personal smell association among a jar's listed terpenes, for the "your nose learned" toast. */
export function strongestSmell(batches: Batch[], terpenes: TerpeneEntry[]): TerpeneSmell | null {
  const smells = terpeneSmells(batches);
  let best: TerpeneSmell | null = null;
  for (const key of listedTerpenes(terpenes)) {
    const top = smells.get(key)?.[0];
    if (top && (!best || top.lift > best.lift)) best = top;
  }
  return best;
}
