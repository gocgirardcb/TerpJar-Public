import test from "node:test";
import assert from "node:assert/strict";
import type { Batch, CheckIn, Review, TerpeneEntry } from "./types/domain";
import { FLAVOR_TAGS, applySmellWords, smellAngle, smellWordState } from "./types/domain";
import { jarClock } from "./clock";
import {
  MIN_JARS,
  analyzeNose,
  aromaSubsOf,
  aromaWordsOf,
  forecastJar,
  hintFamilies,
  associations,
  lineUp,
  noseMarks,
  smellClocks,
  terpeneJarCounts,
  terpeneSmells,
  underMinSmellWords,
} from "./nose";

function makeBatch(
  id: string,
  terpenes: TerpeneEntry[],
  opts?: {
    reviewAromas?: string[];
    reviewTastes?: string[];
    checkins?: { aromas: string[]; tastes: string[] }[];
  },
): Batch {
  const review: Review | null =
    opts?.reviewAromas || opts?.reviewTastes
      ? {
          id: `${id}-r`,
          batch_id: id,
          overall_rating: 4,
          flavor_score: 4,
          potency_score: 4,
          smoothness_score: 4,
          bag_appeal_score: 4,
          value_score: 4,
          effects: [],
          aromas: opts.reviewAromas ?? [],
          flavors: opts.reviewTastes ?? [],
          negatives: [],
          would_buy_again: true,
          notes: "",
          created_at: "2026-12-01T12:00:00Z",
          updated_at: "2026-12-01T12:00:00Z",
        }
      : null;

  const checkins: CheckIn[] = (opts?.checkins ?? []).map((c, idx) => ({
    id: `${id}-c${idx}`,
    batch_id: id,
    overall_rating: 4,
    trend: "same",
    aromas: c.aromas,
    tastes: c.tastes,
    note: "",
    created_at: `2026-12-0${idx + 2}T12:00:00Z`,
  }));

  return {
    id,
    strain_id: `s-${id}`,
    product_name: "",
    strain_name: `Strain ${id}`,
    strain_type: "hybrid",
    sativa_pct: 50,
    lineage: "",
    category: "flower",
    ingestible_kind: "",
    concentrate_kind: "",
    grower: "",
    dispensary: "",
    purchase_date: "2026-12-01",
    harvest_date: "",
    date_kind: "packaged",
    batch_code: "",
    initial_amount: 3.5,
    remaining_amount: 3.5,
    unit: "g",
    pieces_total: null,
    pieces_remaining: null,
    price: 30,
    thc_pct: 24,
    cbd_pct: null,
    cbg_pct: null,
    total_terps_pct: null,
    terpenes,
    status: "active",
    is_pinned: false,
    photos: [],
    bud_flaws: [],
    created_at: "2026-12-01T12:00:00Z",
    hit_count: 0,
    review,
    checkins,
    notes_log: [],
  };
}

test("aromaWordsOf excludes taste tags and unions review + check-in aromas", () => {
  const b = makeBatch("b1", [{ name: "Limonene", pct: 0.5 }], {
    reviewAromas: ["Citrus", "Sweet"],
    reviewTastes: ["Spicy", "Mint"],
    checkins: [{ aromas: ["Sweet", "Gassy"], tastes: ["Berry"] }],
  });
  assert.deepEqual(aromaWordsOf(b), ["Citrus", "Sweet", "Gassy"]);
});

test("ubiquitous aroma word noted on every jar yields zero lift in both directions", () => {
  const jars = [
    makeBatch("1", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Limonene", pct: 0.6 }], { reviewAromas: ["Sweet", "Citrus"] }),
    makeBatch("2", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Limonene", pct: 0.5 }], { reviewAromas: ["Sweet", "Citrus"] }),
    makeBatch("3", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Limonene", pct: 0 }], { reviewAromas: ["Sweet", "Citrus"] }),
    makeBatch("4", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Pinene", pct: 0.4 }], { reviewAromas: ["Sweet", "Pine"] }),
    makeBatch("5", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Pinene", pct: 0 }], { reviewAromas: ["Sweet", "Pine"] }),
    makeBatch("6", [{ name: "Caryophyllene", pct: 0.2 }, { name: "Myrcene", pct: 0.5 }], { reviewAromas: ["Sweet", "Earthy"] }),
  ];

  const assocs = associations(jars);
  assert.equal(assocs.some((a) => a.word === "Sweet"), false);
  const sweetClock = smellClocks(jars).find((c) => c.word === "Sweet");
  assert.ok(sweetClock);
  assert.equal(sweetClock.best, null);
  const citrusAssoc = assocs.find((a) => a.word === "Citrus" && a.terpene === "Limonene");
  assert.ok(citrusAssoc);
  assert.equal(citrusAssoc.a, 3);
  assert.equal(citrusAssoc.n, 3);
  assert.equal(citrusAssoc.b, 0);
  assert.equal(citrusAssoc.m, 3);
  assert.equal(citrusAssoc.lift, 1);

  const byTerp = terpeneSmells(jars);
  assert.equal(byTerp.get("Limonene")?.some((s) => s.word === "Sweet"), false);
  assert.equal(byTerp.get("Caryophyllene"), undefined);
  const limCitrus = byTerp.get("Limonene")?.find((s) => s.word === "Citrus");
  assert.ok(limCitrus);
  assert.equal(limCitrus.lift, 1);
});

test("fewer than MIN_JARS jars yields no smell clock and lands in underMinSmellWords", () => {
  const jars = [
    makeBatch("1", [{ name: "Pinene", pct: 0.4 }], { reviewAromas: ["Pine"] }),
    makeBatch("2", [{ name: "Pinene", pct: 0.3 }], { reviewAromas: ["Pine", "Mint"] }),
    makeBatch("3", [{ name: "Linalool", pct: 0.3 }], { reviewAromas: ["Pine"] }),
    // Has aromas but no terpenes: ignored by smellClocks & underMinSmellWords
    makeBatch("4", [], { reviewAromas: ["Berry", "Berry"] }),
  ];

  const clocks = smellClocks(jars);
  assert.equal(MIN_JARS, 3);
  assert.deepEqual(
    clocks.map((c) => [c.word, c.jars]),
    [["Pine", 3]],
  );
  assert.deepEqual(underMinSmellWords(jars), [{ word: "Mint", jars: 1 }]);
  assert.equal(terpeneJarCounts(jars).get("Pinene"), 2);
});

test("lineUp matches GMO Cookies, flags Wedding Cake Creamy as not-on-label, and wraps 345° to 0°", () => {
  const gmo = makeBatch(
    "gmo",
    [
      { name: "Caryophyllene", pct: 0.78 },
      { name: "Limonene", pct: 0.44 },
      { name: "Myrcene", pct: 0.35 },
      { name: "Humulene", pct: 0.21 },
    ],
    { reviewAromas: ["Gassy", "Garlic / Funk", "Spicy", "Earthy"] },
  );
  const gmoModel = jarClock(gmo.terpenes);
  const gmoMarks = noseMarks([gmo]);
  const gmoMap = new Map(gmoMarks.map((m) => [m.word, lineUp(m, gmoModel)]));
  assert.equal(gmoMap.get("Spicy"), "match");
  assert.equal(gmoMap.get("Earthy"), "match");
  assert.equal(gmoMap.get("Gassy"), "off-clock");
  assert.equal(gmoMap.get("Garlic / Funk"), "off-clock");

  // Wedding Cake lists Linalool (90°), Limonene (0°), Caryophyllene (330°); Creamy (120°) is not on label!
  const wc = makeBatch(
    "wc",
    [
      { name: "Limonene", pct: 0 },
      { name: "Caryophyllene", pct: 0 },
      { name: "Linalool", pct: 0 },
    ],
    { reviewAromas: ["Sweet", "Creamy", "Gassy"] },
  );
  const wcModel = jarClock(wc.terpenes);
  const wcMarks = noseMarks([wc]);
  const wcMap = new Map(wcMarks.map((m) => [m.word, lineUp(m, wcModel)]));
  assert.equal(wcMap.get("Creamy"), "not-on-label");
  assert.equal(wcMap.get("Sweet"), "not-on-label");
  assert.equal(wcMap.get("Gassy"), "off-clock");

  // Circular wraparound: word at 345° matches Limonene (0°) within 15°, plus unknown removed word
  const limModel = jarClock([{ name: "Limonene", pct: 0.5 }]);
  assert.equal(lineUp({ word: "Zesty", angle: 345, count: 1, of: 1 }, limModel), "match");
  assert.equal(lineUp({ word: "DeletedWord", angle: undefined, count: 1, of: 1 }, limModel), "unknown");
});

test("applySmellWords updates SMELL_ANGLES, FLAVOR_TAGS in place, and smellWordState", () => {
  try {
    applySmellWords([
      { name: "Creamy", angle: 90, custom: false },
      { name: "Peppercorn", angle: 345, custom: true },
    ]);
    assert.equal(smellAngle("Creamy"), 90);
    assert.equal(smellWordState("Creamy"), "moved");
    assert.equal(smellWordState("Citrus"), "builtin");
    assert.equal(smellAngle("Peppercorn"), 345);
    assert.equal(smellWordState("Peppercorn"), "custom");
    assert.equal(smellWordState("MissingWord"), "unknown");
    assert.ok(FLAVOR_TAGS.includes("Peppercorn"));
  } finally {
    applySmellWords([]);
  }
});

test("sub-notes roll up to their family and sit at its angle; custom sub-note rows stay off the family list", () => {
  const jar = makeBatch("sub", [{ name: "Limonene", pct: 0 }], {
    reviewAromas: ["Sweet: Pastry", "Sweet: Candy", "Diesel"],
    reviewTastes: ["Pine"],
    checkins: [{ aromas: ["Sweet: Pastry", "Citrus"], tastes: [] }],
  });
  assert.deepEqual(aromaWordsOf(jar), ["Sweet", "Gassy", "Citrus"]);
  assert.deepEqual(aromaSubsOf([jar]).get("Sweet"), ["Candy", "Pastry"]);
  assert.deepEqual(aromaSubsOf([jar]).get("Gassy"), ["Diesel"]);
  assert.equal(smellAngle("Sweet: Pastry"), smellAngle("Sweet"));
  try {
    applySmellWords([
      { name: "Sweet", angle: 75, custom: false },
      { name: "Sweet: Churro", angle: null, custom: true },
    ]);
    assert.equal(smellAngle("Sweet: Churro"), 75);
    assert.ok(!FLAVOR_TAGS.includes("Sweet: Churro"));
  } finally {
    applySmellWords([]);
  }
});

test("hintFamilies and forecastJar use your associations, and the textbook until there are enough jars", () => {
  const lim: TerpeneEntry[] = [{ name: "Limonene", pct: 0 }];
  // Nothing noted yet: textbook aroma for Limonene
  assert.deepEqual([...hintFamilies(terpeneSmells([]), lim)], ["Citrus", "Sweet"]);
  const cold = forecastJar([], lim);
  assert.equal(cold.personal, false);
  assert.equal(cold.groups[0].family, "Citrus");

  // Three Limonene jars all smell Gassy (two as Diesel); three Myrcene jars never do
  const jars = [
    makeBatch("l1", lim, { reviewAromas: ["Gassy: Diesel"] }),
    makeBatch("l2", lim, { reviewAromas: ["Gassy: Diesel"] }),
    makeBatch("l3", lim, { checkins: [{ aromas: ["Gassy"], tastes: [] }] }),
    makeBatch("m1", [{ name: "Myrcene", pct: 0 }], { reviewAromas: ["Earthy"] }),
    makeBatch("m2", [{ name: "Myrcene", pct: 0 }], { reviewAromas: ["Earthy"] }),
    makeBatch("m3", [{ name: "Myrcene", pct: 0 }], { reviewAromas: ["Earthy"] }),
  ];
  assert.deepEqual([...hintFamilies(terpeneSmells(jars), lim)], ["Gassy"]);
  const warm = forecastJar(jars, lim);
  assert.equal(warm.personal, true);
  assert.deepEqual(warm.groups[0], { family: "Gassy", subs: ["Diesel"] });
});

test("parseTagSelection normalizes family casing and deduplicates sub-notes", async () => {
  const d = await import("./types/domain");
  try {
    d.applySmellWords([{ name: "Savory", angle: 315, custom: true }]);
    const sel = d.parseTagSelection(["sweet: Honey", "Sweet: honey", "savory: Broth", "diesel"]);
    assert.deepEqual(sel.Sweet, ["Honey"]);
    assert.deepEqual(sel.Savory, ["Broth"]);
    assert.deepEqual(sel.Gassy, ["Diesel"]);
  } finally {
    d.applySmellWords([]);
  }
});

test("analyzeNose single-pass matches individual nose helpers", () => {
  const jars = [
    makeBatch("a1", [{ name: "Limonene", pct: 0.7 }, { name: "Caryophyllene", pct: 0.3 }], {
      reviewAromas: ["Citrus: Tangerine", "Gassy"],
    }),
    makeBatch("a2", [{ name: "Limonene", pct: 0.6 }], { reviewAromas: ["Citrus", "Sweet"] }),
    makeBatch("a3", [{ name: "Limonene", pct: 0.5 }], { checkins: [{ aromas: ["Citrus"], tastes: [] }] }),
    makeBatch("a4", [{ name: "Myrcene", pct: 0.8 }], { reviewAromas: ["Earthy", "Rare"] }),
    makeBatch("a5", [{ name: "Myrcene", pct: 0.5 }], { reviewAromas: ["Earthy"] }),
    makeBatch("a6", [{ name: "Myrcene", pct: 0.4 }], { reviewAromas: ["Earthy"] }),
  ];
  const single = analyzeNose(jars);
  assert.deepEqual(single.clocks, smellClocks(jars));
  assert.deepEqual(single.underMin, underMinSmellWords(jars));
  assert.deepEqual(single.smells, terpeneSmells(jars));
  assert.deepEqual(single.counts, terpeneJarCounts(jars));
});
