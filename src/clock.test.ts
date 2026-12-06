import test from "node:test";
import assert from "node:assert/strict";
import type { Batch, StrainSummary, TerpeneEntry } from "./types/domain";
import {
  NAMED_LEN,
  RIM_PCT,
  clockSimilarity,
  combineClocks,
  jarClock,
  libraryClock,
  strainClock,
} from "./clock";
import { profileOf, terpeneStats } from "./tasting";

function makeBatch(id: string, terpenes: TerpeneEntry[], strainId = "s1", strainName = "Test"): Batch {
  return {
    id,
    strain_id: strainId,
    product_name: "",
    strain_name: strainName,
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
    review: null,
    checkins: [],
    notes_log: [],
  };
}

function makeStrain(id: string, name: string, batches: Batch[], batchAvgRating: number | null = null): StrainSummary {
  return {
    strain: { id, name, strain_type: "hybrid", sativa_pct: 50, lineage: "", notes: "", created_at: "2026-12-01T00:00:00Z", review: null },
    batch_count: batches.length,
    avg_rating: batchAvgRating,
    rating_source: batchAvgRating != null ? "batches" : null,
    batch_avg_rating: batchAvgRating,
    rebuy: false,
    avg_flavor: null,
    avg_potency: null,
    total_spent: 0,
    total_hits: 0,
    buy_again_count: 0,
    last_purchased_at: null,
    top_terpenes: [],
    batches,
    notes_log: [],
  };
}

test("jarClock handles full lab label, clamping at RIM_PCT and sorting core", () => {
  const m = jarClock([
    { name: "Myrcene", pct: 1.5 },
    { name: "Caryophyllene", pct: 0.41 },
    { name: "Limonene", pct: 0.28 },
    { name: "Humulene", pct: 0.12 },
  ]);
  assert.equal(m.spokes.length, 12);
  assert.equal(m.off.length, 0);
  assert.equal(m.total, undefined);
  const myr = m.spokes.find((s) => s.name === "Myrcene")!;
  assert.equal(myr.kind, "measured");
  assert.equal(myr.pct, 1.5);
  assert.equal(myr.len, 1);
  assert.deepEqual(
    m.core.map((c) => c.name),
    ["Myrcene", "Caryophyllene", "Limonene"],
  );
});

test("jarClock handles names-only label with equal NAMED_LEN spokes and equal core slices", () => {
  const m = jarClock([
    { name: "Myrcene", pct: 0 },
    { name: "Caryophyllene", pct: 0 },
    { name: "Limonene", pct: 0 },
  ]);
  const lit = m.spokes.filter((s) => s.kind !== "none");
  assert.equal(lit.length, 3);
  for (const s of lit) {
    assert.equal(s.kind, "named");
    assert.equal(s.len, NAMED_LEN);
    assert.equal(s.pct, undefined);
  }
  assert.deepEqual(
    m.core.map((c) => c.name),
    ["Limonene", "Myrcene", "Caryophyllene"],
  );
  assert.deepEqual(
    m.core.map((c) => c.w),
    [1, 1, 1],
  );
});

test("jarClock keeps measured spokes ahead of unmeasured named spokes in core on a mixed label", () => {
  const m = jarClock([
    { name: "Terpinolene", pct: 0.71 },
    { name: "Ocimene", pct: 0 },
    { name: "Pinene", pct: 0 },
    { name: "Caryophyllene", pct: 0.22 },
  ]);
  assert.deepEqual(
    m.core.map((c) => c.name),
    ["Terpinolene", "Caryophyllene", "Ocimene"],
  );
  assert.ok(m.core[1].w > m.core[2].w);
});

test("jarClock folds aliases and sums duplicates before scaling", () => {
  const m = jarClock([
    { name: "beta-Pinene", pct: 0.25 },
    { name: "alpha-pinene", pct: 0.30 },
    { name: "1,8-cineole", pct: 0.14 },
  ]);
  const pinene = m.spokes.find((s) => s.name === "Pinene")!;
  assert.equal(pinene.kind, "measured");
  assert.ok(Math.abs((pinene.pct ?? 0) - 0.55) < 1e-9);
  assert.ok(Math.abs(pinene.len - 0.55 / RIM_PCT) < 1e-9);
  assert.equal(m.off.length, 1);
  assert.equal(m.off[0].name, "Eucalyptol");
  assert.equal(m.off[0].pct, 0.14);
});

test("strainClock preserves off-clock terpenes and does not halve measured values with names-only buys", () => {
  const lab = makeBatch("b1", [
    { name: "Myrcene", pct: 0.62 },
    { name: "Caryophyllene", pct: 0.41 },
    { name: "Limonene", pct: 0.28 },
    { name: "Guaiol", pct: 0.11 },
  ]);
  const top3 = makeBatch("b2", [
    { name: "Myrcene", pct: 0 },
    { name: "Caryophyllene", pct: 0 },
    { name: "Limonene", pct: 0 },
  ]);
  const unlabelled = makeBatch("b3", []);
  const m = strainClock([lab, top3, unlabelled]);

  assert.equal(m.total, 2);
  const myr = m.spokes.find((s) => s.name === "Myrcene")!;
  assert.equal(myr.kind, "measured");
  assert.ok(Math.abs((myr.pct ?? 0) - 0.62) < 1e-9);
  assert.equal(myr.over, 2);
  assert.equal(myr.measuredIn, 1);

  assert.equal(m.off.length, 1);
  assert.equal(m.off[0].name, "Guaiol");
  assert.equal(m.off[0].pct, 0.11);
  assert.equal(m.off[0].over, 1);

  // Single terpene-labelled buy returns jarClock without total
  const single = strainClock([lab, unlabelled]);
  assert.equal(single.total, undefined);
});

test("combineClocks averages raw percentages above RIM_PCT before clamping", () => {
  const m1 = jarClock([{ name: "Myrcene", pct: 1.8 }]);
  const m2 = jarClock([{ name: "Myrcene", pct: 0.6 }]);
  const avg = combineClocks([m1, m2]);
  const myr = avg.spokes.find((s) => s.name === "Myrcene")!;
  assert.equal(myr.kind, "measured");
  assert.ok(Math.abs((myr.pct ?? 0) - 1.2) < 1e-9);
  assert.equal(myr.len, 1);
});

test("libraryClock rolls up one vote per strain", () => {
  const pk = makeStrain("pk", "Pink Kush", [
    makeBatch("pk1", [{ name: "Myrcene", pct: 0.6 }, { name: "Limonene", pct: 0.2 }]),
    makeBatch("pk2", [{ name: "Myrcene", pct: 0.4 }, { name: "Limonene", pct: 0.2 }]),
  ]);
  const bd = makeStrain("bd", "Blue Dream", [
    makeBatch("bd1", [{ name: "Myrcene", pct: 0 }, { name: "Pinene", pct: 0 }]),
  ]);
  const empty = makeStrain("em", "Unlabelled", [makeBatch("em1", [])]);

  const lib = libraryClock([pk, bd, empty]);
  assert.equal(lib.total, 2);
  const myr = lib.spokes.find((s) => s.name === "Myrcene")!;
  assert.equal(myr.kind, "measured");
  assert.ok(Math.abs((myr.pct ?? 0) - 0.5) < 1e-9);
  assert.equal(myr.over, 2);
  assert.equal(myr.measuredIn, 1);
  const pin = lib.spokes.find((s) => s.name === "Pinene")!;
  assert.equal(pin.kind, "named");
  assert.equal(pin.len, NAMED_LEN);
  assert.equal(pin.over, 1);
});

test("clockSimilarity matches a lab label against the same strain top-3 label above 0.8", () => {
  const lab = jarClock([
    { name: "Myrcene", pct: 0.62 },
    { name: "Caryophyllene", pct: 0.41 },
    { name: "Limonene", pct: 0.28 },
    { name: "Humulene", pct: 0.12 },
    { name: "Nerolidol", pct: 0.09 },
  ]);
  const top3 = jarClock([
    { name: "Myrcene", pct: 0 },
    { name: "Caryophyllene", pct: 0 },
    { name: "Limonene", pct: 0 },
  ]);
  const sim = clockSimilarity(lab, top3);
  assert.ok(sim > 0.8, `expected similarity > 0.8, got ${sim}`);
  assert.equal(clockSimilarity(jarClock([]), top3), 0);
});

test("profileOf and terpeneStats exclude names-only buys from percentage averages", () => {
  const lab = makeBatch("b1", [{ name: "Myrcene", pct: 0.62 }, { name: "Limonene", pct: 0.28 }], "pk", "Pink Kush");
  const top3 = makeBatch("b2", [{ name: "Myrcene", pct: 0 }, { name: "Limonene", pct: 0 }, { name: "Caryophyllene", pct: 0 }], "pk", "Pink Kush");
  const prof = profileOf([lab, top3]);
  assert.ok(Math.abs((prof.find((t) => t.name === "Myrcene")?.pct ?? 0) - 0.62) < 1e-9);
  assert.equal(prof.find((t) => t.name === "Caryophyllene")?.pct, 0);

  const pk = makeStrain("pk", "Pink Kush", [lab, top3], 4.5);
  const bd = makeStrain("bd", "Blue Dream", [
    makeBatch("b3", [{ name: "Myrcene", pct: 0 }, { name: "Pinene", pct: 0 }], "bd", "Blue Dream"),
  ]);
  const stats = terpeneStats([pk, bd]);
  const myr = stats.get("Myrcene")!;
  assert.equal(myr.measuredIn, 1);
  assert.ok(Math.abs((myr.avgPct ?? 0) - 0.62) < 1e-9);
  assert.ok(Math.abs((myr.avgRating ?? 0) - 4.5) < 1e-9);
  assert.deepEqual(
    myr.strains.map((s) => [s.summary.strain.name, s.measured]),
    [["Pink Kush", true], ["Blue Dream", false]],
  );
  const pin = stats.get("Pinene")!;
  assert.equal(pin.measuredIn, 0);
  assert.equal(pin.avgPct, null);
});

test("applyTerpeneEdits lays families, tags and clock swaps over the defaults", async () => {
  const d = await import("./types/domain");
  try {
    // A spoke's family is its arc: moving Limonene to Woody moves its spoke, and old family ids still read
    d.applyTerpeneEdits([
      { name: "Limonene", family: "woody", aroma: "", taste: "", also_in: "", notes: "", custom: false },
      { name: "Sabinene", family: "spicy", aroma: "", taste: "", also_in: "", notes: "", aroma_tags: ["Spicy"], custom: true },
    ]);
    assert.equal(d.CLOCK_TERPENES.length, 12);
    assert.equal(d.CLOCK_TERPENES[0], "Ocimene");
    assert.equal(d.CLOCK_TERPENES.indexOf("Limonene"), 7);
    assert.deepEqual(d.CLOCK_FAMILIES.map((f) => [f.id, f.from, f.to]), [
      ["citrus", 0, 1],
      ["floral", 2, 4],
      ["fresh", 5, 6],
      ["woody", 7, 9],
      ["earthy", 10, 11],
    ]);
    assert.equal(d.TERPENE_INFO.Sabinene.family, "earthy");
    assert.deepEqual(d.TERPENE_INFO.Sabinene.aromaTags, ["Spicy"]);
    assert.deepEqual(d.TERPENE_INFO.Limonene.aromaTags, d.BUILTIN_TERPENE_INFO.Limonene.aromaTags);

    // A saved layout: families reordered and recoloured, Valencene takes Farnesene's spoke
    const clock = d.BUILTIN_CLOCK_TERPENES.map((n) => (n === "Farnesene" ? "Valencene" : n));
    const families = [...d.BUILTIN_TERPENE_FAMILIES].reverse().map((f) => ({ ...f, color: f.id === "woody" ? "#123456" : null }));
    d.applyTerpeneEdits([], { families, clock });
    assert.equal(d.CLOCK_TERPENES[0], "Myrcene");
    assert.ok(d.CLOCK_TERPENES.includes("Valencene") && !d.CLOCK_TERPENES.includes("Farnesene"));
    assert.equal(d.familyColor("woody"), "#123456");
    assert.equal(d.familyColor("citrus"), "var(--terp-limonene)");
    assert.equal(d.isDefaultLayout(d.currentLayout()), false);
    // The model follows the live clock: Valencene is a spoke, Farnesene is off it
    const m = jarClock([{ name: "Valencene", pct: 0.2 }, { name: "Farnesene", pct: 0.1 }]);
    assert.equal(m.spokes.find((s) => s.name === "Valencene")?.kind, "measured");
    assert.deepEqual(m.off.map((s) => s.name), ["Farnesene"]);

    // A clock naming a terpene the app no longer knows falls back to the built-in spokes
    d.applyTerpeneEdits([], { families: [...d.BUILTIN_TERPENE_FAMILIES], clock: clock.map((n) => (n === "Valencene" ? "Gone" : n)) });
    assert.deepEqual(d.CLOCK_TERPENES, [...d.BUILTIN_CLOCK_TERPENES]);
  } finally {
    d.applyTerpeneEdits([]);
  }
  assert.equal(d.isDefaultLayout(d.currentLayout()), true);
});

test("multi-prefix COA aliases, intra-family spoke swaps, >3 named core cap, and custom spoke case deduplication", async () => {
  const d = await import("./types/domain");
  try {
    assert.equal(d.canonicalTerpeneName("trans-beta-Ocimene"), "Ocimene");
    assert.equal(d.canonicalTerpeneName("cis-beta-Ocimene"), "Ocimene");
    assert.equal(d.canonicalTerpeneName("(-)-alpha-Bisabolol"), "Bisabolol");
    assert.equal(d.canonicalTerpeneName("(+)-Limonene"), "Limonene");

    const fiveNamed = jarClock([
      { name: "Myrcene", pct: 0 },
      { name: "Caryophyllene", pct: 0 },
      { name: "Limonene", pct: 0 },
      { name: "Linalool", pct: 0 },
      { name: "Humulene", pct: 0 },
    ]);
    assert.equal(fiveNamed.core.length, 3);

    const swappedClock = [...d.BUILTIN_CLOCK_TERPENES];
    swappedClock[0] = "Farnesene";
    swappedClock[2] = "Limonene";
    assert.equal(
      d.isDefaultLayout({ families: [...d.BUILTIN_TERPENE_FAMILIES], clock: swappedClock }),
      false,
    );

    const sabClock = d.BUILTIN_CLOCK_TERPENES.map((n) => (n === "Farnesene" ? "Sabinene" : n));
    d.applyTerpeneEdits(
      [{ name: "Sabinene", family: "citrus", aroma: "", taste: "", also_in: "", notes: "", custom: true }],
      { families: [...d.BUILTIN_TERPENE_FAMILIES], clock: sabClock },
    );
    const customClockJar = jarClock([{ name: "sabinene", pct: 0.4 }]);
    assert.equal(customClockJar.spokes.find((s) => s.name === "Sabinene")?.kind, "measured");
    assert.equal(customClockJar.off.length, 0);
  } finally {
    d.applyTerpeneEdits([]);
  }
});

test("batchTitle, batchSubtitle, and formatStrainTypeLabel handle strainless and strain-linked ingestibles", async () => {
  const { batchSubtitle, batchTitle, formatStrainTypeLabel } = await import("./types/domain");
  assert.equal(formatStrainTypeLabel(null), "");
  assert.equal(formatStrainTypeLabel("hybrid", 65), "Hybrid 65S/35I");

  // Strainless edible with ingestible_kind
  assert.equal(batchTitle({ product_name: "Sour Cherry Gummies", strain_name: "" }), "Sour Cherry Gummies");
  assert.equal(
    batchSubtitle({
      product_name: "Sour Cherry Gummies",
      strain_name: "",
      lineage: "",
      category: "edible",
      ingestible_kind: "gummies",
    }),
    "Gummies",
  );

  // Strainless oil
  assert.equal(
    batchSubtitle({
      product_name: "Reign Drops 30:0",
      strain_name: "",
      lineage: "",
      category: "edible",
      ingestible_kind: "oil",
    }),
    "Oil / Drops",
  );

  // Strain-linked full-spectrum edible
  assert.equal(
    batchTitle({ product_name: "Live Rosin Chews", strain_name: "Pink Kush" }),
    "Live Rosin Chews",
  );
  assert.equal(
    batchSubtitle({
      product_name: "Live Rosin Chews",
      strain_name: "Pink Kush",
      lineage: "OG Kush pheno",
      category: "edible",
      ingestible_kind: "gummies",
    }),
    "Pink Kush · Gummies",
  );

  // Flower jar with lineage
  assert.equal(batchTitle({ product_name: "", strain_name: "Pink Kush" }), "Pink Kush");
  assert.equal(
    batchSubtitle({
      product_name: "",
      strain_name: "Pink Kush",
      lineage: "OG Kush pheno",
      category: "flower",
      ingestible_kind: "",
      concentrate_kind: "",
    }),
    "OG Kush pheno",
  );

  // Concentrate jar with sub-type and custom taxonomy settings
  const { applyTaxonomySettings, formatMethodLabel, methodsForCategory } = await import("./types/domain");
  assert.equal(
    batchSubtitle({
      product_name: "",
      strain_name: "Papaya",
      lineage: "Citral #13 × Ice #2",
      category: "concentrate",
      concentrate_kind: "live_rosin",
    }),
    "Live Rosin · Citral #13 × Ice #2",
  );
  try {
    applyTaxonomySettings({
      custom_methods: [{ id: "ball_vape", label: "Ball Vape", unit: "g", default_dose: 0.14 }],
      concentrate_kinds: [{ id: "cold_cure", label: "Cold Cure Rosin" }],
    });
    assert.equal(formatMethodLabel("ball_vape"), "Ball Vape");
    assert.equal(
      batchSubtitle({
        product_name: "Aged Temple Ball",
        strain_name: "",
        lineage: "",
        category: "concentrate",
        concentrate_kind: "cold_cure",
      }),
      "Cold Cure Rosin",
    );
    assert.deepEqual(
      methodsForCategory("flower", {
        custom_methods: [{ id: "ball_vape", label: "Ball Vape", unit: "g", default_dose: 0.14, category: "flower" }],
        methods_by_category: {
          flower: ["ball_vape", "bong", "dab", "capsules"],
          concentrate: ["dab"],
          cart: ["cart"],
          edible: ["edible"],
        },
      }),
      ["ball_vape", "bong"],
    );

    const { allowedMethodsForCategory } = await import("./types/domain");
    const customScoped = {
      custom_methods: [{ id: "ball_vape", label: "Ball Vape", unit: "g", default_dose: 0.14, category: "flower" as const }],
    };
    assert.deepEqual(allowedMethodsForCategory("flower", customScoped), [
      "bong",
      "joint",
      "blunt",
      "pipe",
      "dry_herb_vape",
      "ball_vape",
    ]);
    assert.deepEqual(allowedMethodsForCategory("concentrate", customScoped), [
      "dab",
      "dab_pen",
      "hash",
      "conc_vape",
    ]);
    assert.deepEqual(allowedMethodsForCategory("cart", customScoped), [
      "cart",
      "disposable",
      "cart_bubbler",
    ]);
    assert.deepEqual(allowedMethodsForCategory("edible", customScoped), [
      "edible",
      "drink",
      "capsules",
      "tincture",
      "rso",
    ]);
  } finally {
    applyTaxonomySettings(null);
  }

  const {
    CATEGORY_LABELS,
    DEFAULT_INGESTIBLE_KINDS,
    DEFAULT_MIX_PRESETS,
    normalizeIngestibleKind,
  } = await import("./types/domain");
  assert.equal(CATEGORY_LABELS.edible, "Ingestible");
  assert.deepEqual(
    DEFAULT_INGESTIBLE_KINDS.map((k) => k.id),
    ["edible", "capsule", "tincture", "rso"],
  );
  assert.equal(normalizeIngestibleKind("gummies"), "edible");
  assert.equal(normalizeIngestibleKind("capsules"), "capsule");
  assert.equal(normalizeIngestibleKind("oil"), "tincture");
  assert.equal(normalizeIngestibleKind("rso"), "rso");
  assert.ok(DEFAULT_MIX_PRESETS.length >= 3);
});
