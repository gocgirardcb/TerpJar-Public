import test from "node:test";
import assert from "node:assert/strict";
import type { Batch, Review, TerpeneEntry } from "./types/domain";
import { analyzeSmellPatterns, dominantTerpenes, rankTerpenes } from "./smellPatterns";

const named = (...names: string[]): TerpeneEntry[] => names.map((name) => ({ name, pct: 0 }));
const measured = (...pairs: [string, number][]): TerpeneEntry[] => pairs.map(([name, pct]) => ({ name, pct }));

function jar(id: string, terpenes: TerpeneEntry[], aromas: string[]): Batch {
  const review = {
    id: `${id}-r`,
    batch_id: id,
    overall_rating: 4,
    effects: [],
    aromas,
    flavors: [],
    negatives: [],
    notes: "",
  } as unknown as Review;
  return {
    id,
    strain_id: `s-${id}`,
    product_name: "",
    strain_name: `Strain ${id}`,
    category: "flower",
    terpenes,
    status: "active",
    review,
    checkins: [],
  } as unknown as Batch;
}

const M = "Myrcene";
const L = "Limonene";
const C = "Caryophyllene";
const T = "Terpinolene";
const O = "Ocimene";
const H = "Humulene";
const P = "Pinene";

test("rankTerpenes puts measured terpenes first by percentage, then the rest in the order entered", () => {
  assert.deepEqual(
    rankTerpenes([
      { name: O, pct: 0 },
      { name: H, pct: 0.15 },
      { name: P, pct: 0 },
      { name: C, pct: 0.52 },
    ]),
    [C, H, O, P],
  );
});

test("dominantTerpenes is the first three as entered when the label has no percentages", () => {
  assert.deepEqual(dominantTerpenes(named(M, P, C, L)), [M, P, C]);
});

test("dominantTerpenes is the three highest percentages whatever the entry order", () => {
  assert.deepEqual(dominantTerpenes(measured([H, 0.15], [C, 0.52], ["Linalool", 0.07], [L, 0.31], [M, 0.24])), [C, L, M]);
});

test("dominantTerpenes keeps every terpene when three or fewer are listed, and folds duplicates", () => {
  assert.deepEqual(dominantTerpenes(named(M, C)), [M, C]);
  assert.deepEqual(dominantTerpenes(measured([M, 0.2], [M, 0.3], [C, 0.4])), [M, C]);
});

/** Five Pine jars (three led by Terpinolene) and seven others on the usual trio. */
function library(): Batch[] {
  return [
    jar("p1", named(T, M, O), ["Pine"]),
    jar("p2", named(T, M, O), ["Pine"]),
    jar("p3", named(T, C, P), ["Pine"]),
    jar("p4", measured([M, 0.5], [L, 0.3], [C, 0.2], [P, 0.1]), ["Pine"]),
    jar("p5", measured([M, 0.5], [C, 0.3], [L, 0.2], [P, 0.1]), ["Pine"]),
    jar("g1", measured([C, 0.5], [L, 0.3], [M, 0.2], [H, 0.1]), ["Gassy: Diesel"]),
    jar("g2", measured([C, 0.5], [M, 0.3], [L, 0.2], [H, 0.1]), ["Gassy: Diesel"]),
    jar("g3", measured([C, 0.5], [M, 0.3], [L, 0.2], [H, 0.1]), ["Gassy", "Diesel"]),
    jar("s1", named(C, L, M), ["Sweet"]),
    jar("s2", named(M, L, C), ["Sweet"]),
    jar("s3", measured([M, 0.5], [L, 0.3], [C, 0.2], ["Linalool", 0.1]), ["Sweet"]),
    jar("x1", named(L, C, M), ["Mint"]),
  ];
}

const find = (batches: Batch[], word: string) => {
  const p = analyzeSmellPatterns(batches).patterns.find((x) => x.word === word);
  assert.ok(p, `no pattern for ${word}`);
  return p;
};

test("a smell lists every dominant terpene that passes, not just the strongest", () => {
  const pine = find(library(), "Pine");
  assert.equal(pine.jars, 5);
  assert.deepEqual(
    pine.main.map((s) => [s.key, s.a, s.n, s.b, s.m]),
    [
      [T, 3, 5, 0, 7],
      [O, 2, 5, 0, 7],
    ],
  );
});

test("a terpene ranked 4th or lower never drives a pattern", () => {
  const pine = find(library(), "Pine");
  // Pinene is on three Pine labels but dominant on only one
  assert.equal(pine.main.some((s) => s.key === P), false);
  assert.equal(pine.all.find((s) => s.key === P)?.a, 1);
});

test("your usual terpenes are the ones dominant on at least half of all jars", () => {
  const { usual, total } = analyzeSmellPatterns(library());
  assert.equal(total, 12);
  assert.deepEqual(
    usual.map((u) => [u.terpene, u.jars]),
    [
      [M, 11],
      [C, 10],
      [L, 9],
    ],
  );
});

test("listed first and often without are tested on their own", () => {
  const lib = library();
  const pine = find(lib, "Pine");
  assert.deepEqual(pine.first.map((s) => [s.key, s.a, s.b]), [[T, 3, 0]]);
  assert.deepEqual(pine.without.map((s) => [s.key, s.a, s.b]), [[L, 3, 0], [C, 2, 0]]);
  const gassy = find(lib, "Gassy");
  assert.deepEqual(gassy.first.map((s) => [s.key, s.a, s.n, s.b, s.m]), [[C, 3, 3, 1, 9]]);
  assert.deepEqual(gassy.without, []);
});

test("a combination keeps the trio over the pairs inside it", () => {
  const pine = find(library(), "Pine");
  assert.deepEqual(pine.combos.map((c) => [c.terpenes, c.a, c.b]), [[[M, O, T], 2, 0]]);
});

test("a telling secondary terpene joins a combination when every jar in it carries it", () => {
  const gassy = find(library(), "Gassy");
  assert.deepEqual(
    gassy.secondary.map((s) => [s.terpene, s.count, s.of, s.others, s.otherOf, s.telling]),
    [[H, 3, 3, 0, 3, true]],
  );
  assert.deepEqual(gassy.combos.map((c) => [c.terpenes, c.plus, c.a, c.b]), [[[C, L, M], [H], 3, 6]]);
  // Secondary terpenes that recur without passing are listed, not promoted
  const pine = find(library(), "Pine");
  assert.deepEqual(pine.secondary.map((s) => [s.terpene, s.count, s.of, s.telling]), [[P, 2, 2, true]]);
});

test("sub-notes roll up to their family and get their own pattern from three jars", () => {
  const gassy = find(library(), "Gassy");
  assert.equal(gassy.jars, 3);
  assert.deepEqual(gassy.subs.map((s) => [s.sub, s.jars, s.main !== null]), [["Diesel", 3, true]]);
});

test("smells on fewer than three jars are listed as under the minimum, and one jar is never a pattern", () => {
  const out = analyzeSmellPatterns(library());
  assert.deepEqual(out.underMin, [{ word: "Mint", jars: 1 }]);
  // Linalool is secondary on a single Sweet label: not enough to be listed
  assert.deepEqual(find(library(), "Sweet").secondary, []);
  assert.deepEqual(analyzeSmellPatterns([]), { total: 0, usual: [], patterns: [], underMin: [] });
});

test("jars without aroma notes or without terpenes are left out", () => {
  const out = analyzeSmellPatterns([jar("a", named(M), []), jar("b", [], ["Pine"]), jar("c", named(M), ["Pine"])]);
  assert.equal(out.total, 1);
});

test("each smell keeps its jars, with the aroma tags noted on them", () => {
  const gassy = find(library(), "Gassy");
  assert.deepEqual(
    gassy.members.map((j) => [j.batch.id, j.dominant, j.secondary, j.aromas]),
    [
      ["g1", [C, L, M], [H], ["Gassy: Diesel"]],
      ["g2", [C, M, L], [H], ["Gassy: Diesel"]],
      ["g3", [C, M, L], [H], ["Gassy", "Diesel"]],
    ],
  );
});

test("custom terpene names with '+' and sub-notes with '|' stay intact in combos and sub-notes", () => {
  const batches = [
    jar("a1", named("Alpha+Beta", T), ["Citrus: Blood | Orange"]),
    jar("a2", named("Alpha+Beta", T), ["Citrus: Blood | Orange"]),
    jar("a3", named("Alpha+Beta", T), ["Citrus: Blood | Orange"]),
    jar("b1", named(M, C), ["Earthy"]),
    jar("b2", named(M, C), ["Earthy"]),
    jar("b3", named(M, C), ["Earthy"]),
  ];
  const citrus = find(batches, "Citrus");
  assert.deepEqual(citrus.combos[0]?.terpenes, ["Alpha+Beta", T]);
  assert.equal(citrus.subs[0]?.sub, "Blood | Orange");
  assert.equal(citrus.subs[0]?.jars, 3);
});
