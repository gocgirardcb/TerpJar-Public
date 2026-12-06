import test from "node:test";
import assert from "node:assert/strict";
import type { Batch, NoteEntry, StrainSummary } from "./types/domain";
import { entriesOf, journalOfStrain } from "./tasting";

function makeBatch(partial: Partial<Batch> & { id: string }): Batch {
  return {
    strain_id: "s1",
    product_name: "",
    strain_name: "Blue Dream",
    strain_type: "hybrid",
    sativa_pct: 60,
    lineage: "",
    category: "flower",
    ingestible_kind: "",
    concentrate_kind: "",
    grower: "Field Grown",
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
    price: 40,
    thc_pct: 24,
    cbd_pct: null,
    cbg_pct: null,
    total_terps_pct: 2.1,
    terpenes: [{ name: "Pinene", pct: 0.9 }],
    status: "active",
    is_pinned: false,
    photos: [],
    bud_flaws: [],
    created_at: "2026-12-01T10:00:00Z",
    hit_count: 0,
    review: null,
    checkins: [],
    notes_log: [],
    ...partial,
  };
}

test("entriesOf handles multiple dated reviews, sesh vs nose, and synthetic First impression from bud_flaws", () => {
  const b = makeBatch({
    id: "b1",
    bud_flaws: ["Too Dry", "Popcorn Nugs"],
    reviews: [
      {
        id: "r2",
        batch_id: "b1",
        label: "2 weeks cured",
        overall_rating: 9,
        flavor_score: 9,
        potency_score: 0,
        smoothness_score: 8,
        burn_score: 8.5,
        bag_appeal_score: 0,
        value_score: 0,
        effects: ["Relaxed"],
        aromas: ["Pine"],
        flavors: ["Herbal"],
        negatives: [],
        would_buy_again: true,
        notes: "Smooth after curing",
        created_at: "2026-12-05T18:00:00Z",
        updated_at: "2026-12-05T18:00:00Z",
      },
      {
        id: "r1",
        batch_id: "b1",
        label: "Fresh crack",
        overall_rating: 7,
        flavor_score: 7,
        potency_score: 0,
        smoothness_score: 0,
        burn_score: 6.5,
        bag_appeal_score: 0,
        value_score: 0,
        effects: [],
        aromas: ["Pine"],
        flavors: [],
        negatives: ["Too Dry"],
        would_buy_again: false,
        notes: "Dry at first",
        created_at: "2026-12-02T12:00:00Z",
        updated_at: "2026-12-02T12:00:00Z",
      },
    ],
    checkins: [
      {
        id: "c-sesh",
        batch_id: "b1",
        entry_kind: "sesh",
        overall_rating: 0,
        trend: "better",
        method: "dry_herb_vape",
        setup_note: "190C",
        aromas: ["Pine"],
        tastes: ["Sweet"],
        effects: ["Focused"],
        negatives: [],
        moments: [{ time: "01:15", text: "Bright pine vapor" }],
        note: "Unrated mid-day bowl",
        created_at: "2026-12-04T15:00:00Z",
      },
    ],
  });
  b.review = b.reviews![0];

  const entries = entriesOf(b);
  assert.equal(entries.length, 4);
  assert.deepEqual(
    entries.map((e) => [e.id, e.kind, e.synthetic ?? false]),
    [
      ["r2", "review", false],
      ["c-sesh", "sesh", false],
      ["r1", "review", false],
      ["nose:b1", "nose", true],
    ],
  );
  assert.equal(entries[0].scores?.burn, 8.5);
  assert.equal(entries[1].overall, null);
  assert.equal(entries[1].method, "dry_herb_vape");
  assert.equal(entries[1].moments?.length, 1);
  assert.equal(entries[2].scores?.burn, 6.5);
  assert.deepEqual(entries[3].budFlaws, ["Too Dry", "Popcorn Nugs"]);
});

test("journalOfStrain merges all entry types newest-first, supports scoping, and deduplicates Mix seshes", () => {
  const sharedMixSesh = {
    id: "mix-sesh-1",
    batch_id: "b1",
    partner_batch_id: "b2",
    mix_summary: "Blue Dream Flower + Blue Dream Rosin",
    entry_kind: "sesh" as const,
    overall_rating: 10,
    trend: "better" as const,
    aromas: ["Berry"],
    tastes: ["Berry"],
    effects: ["Euphoric"],
    negatives: [],
    note: "Topped bowl",
    created_at: "2026-12-05T20:00:00Z",
  };

  const b1 = makeBatch({
    id: "b1",
    category: "flower",
    bud_flaws: ["Seedy"],
    checkins: [
      {
        id: "nose-1",
        batch_id: "b1",
        entry_kind: "nose",
        overall_rating: 0,
        trend: "",
        aromas: ["Berry"],
        tastes: [],
        note: "Sweet jar smell",
        created_at: "2026-12-01T11:00:00Z",
      },
      sharedMixSesh,
    ],
    notes_log: [
      {
        id: "jn-1",
        strain_id: null,
        batch_id: "b1",
        body: "Use humidity pack",
        created_at: "2026-12-03T09:00:00Z",
        updated_at: "2026-12-03T09:00:00Z",
      },
    ],
  });

  const b2 = makeBatch({
    id: "b2",
    category: "concentrate",
    created_at: "2026-12-02T10:00:00Z",
    checkins: [sharedMixSesh],
    notes_log: [],
  });

  const strainNote: NoteEntry = {
    id: "sn-1",
    strain_id: "s1",
    batch_id: null,
    body: "Great afternoon hybrid",
    created_at: "2026-12-06T08:00:00Z",
    updated_at: "2026-12-06T08:00:00Z",
  };

  const summary: StrainSummary = {
    strain: {
      id: "s1",
      name: "Blue Dream",
      strain_type: "hybrid",
      sativa_pct: 60,
      lineage: "",
      notes: "",
      created_at: "2026-12-01T10:00:00Z",
      review: null,
    },
    batch_count: 2,
    avg_rating: 10,
    rating_source: "batches",
    batch_avg_rating: 10,
    rebuy: false,
    avg_flavor: null,
    avg_potency: null,
    total_spent: 80,
    total_hits: 0,
    buy_again_count: 0,
    last_purchased_at: "2026-12-02",
    top_terpenes: ["Pinene"],
    batches: [b1, b2],
    notes_log: [strainNote],
  };

  const allEntries = journalOfStrain(summary, null);
  assert.deepEqual(
    allEntries.map((e) => [e.id, e.kind]),
    [
      ["sn-1", "strain_note"],
      ["mix-sesh-1", "sesh"],
      ["jn-1", "jar_note"],
      ["nose-1", "nose"],
    ],
  );
  // Existing nose entry inherits batch bud_flaws instead of duplicating a synthetic entry
  assert.deepEqual(allEntries[3].tasting?.budFlaws, ["Seedy"]);

  // Scoping to partner concentrate batch b2 omits strain notes & b1 jar notes, keeps shared Mix sesh
  const scopedB2 = journalOfStrain(summary, "b2");
  assert.deepEqual(
    scopedB2.map((e) => [e.id, e.kind]),
    [["mix-sesh-1", "sesh"]],
  );
});
