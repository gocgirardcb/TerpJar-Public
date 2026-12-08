// Builds a throwaway TerpJar database full of made-up buys, reviews, check-ins,
// notes and sessions, so the app can be tried without touching real data.
//
//   node scripts/build-sample-db.mjs            -> sample-data/TerpJar/terpjar.db
//   node scripts/build-sample-db.mjs <folder>   -> <folder>/TerpJar/terpjar.db
//
// Dates are counted back from today, so the sample always looks recent.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TerpDatabase } from "../electron/db.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outRoot = path.resolve(process.argv[2] || path.join(root, "sample-data"));
const dataDir = path.join(outRoot, "TerpJar");

fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });
const db = new TerpDatabase(path.join(dataDir, "terpjar.db"));
const sql = db.db;

const DAY = 86_400_000;
const daysAgo = (n, hour = 20) => {
  const d = new Date(Date.now() - n * DAY);
  d.setHours(hour, 15, 0, 0);
  return d;
};
const ymd = (n) => {
  const d = daysAgo(n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const terps = (o) => Object.entries(o).map(([name, pct]) => ({ name, pct }));

const base = {
  strain_type: "hybrid", sativa_pct: 50, lineage: "", category: "flower", grower: "", dispensary: "SQDC",
  date_kind: "packaged", batch_code: "", initial_amount: 3.5, unit: "g", pieces_total: null,
  price: 34.99, thc_pct: 25, cbd_pct: null, cbg_pct: null, total_terps_pct: null, terpenes: [],
  photos: [], pin_active: false,
};

/** One buy. `bought` is days ago; the pack date defaults to five weeks before that. */
function buy(o) {
  const { bought, packed = bought + 35, ...rest } = o;
  const total = rest.terpenes ? Object.values(rest.terpenes).reduce((a, b) => a + b, 0) : null;
  return db.createBatch({
    ...base,
    ...rest,
    purchase_date: ymd(bought),
    harvest_date: ymd(packed),
    terpenes: rest.terpenes ? terps(rest.terpenes) : [],
    total_terps_pct: rest.total_terps_pct ?? (total ? Math.round((total + 0.12) * 100) / 100 : null),
  });
}

function review(batch, days, r) {
  db.upsertReview({
    batch_id: batch.id,
    overall_rating: r.overall,
    flavor_score: r.flavor ?? r.overall,
    potency_score: r.potency ?? 8,
    smoothness_score: r.smooth ?? 8,
    burn_score: r.burn ?? 8,
    bag_appeal_score: r.bag ?? 8,
    value_score: r.value ?? 7,
    effects: r.effects ?? [],
    aromas: r.aromas ?? [],
    flavors: r.tastes ?? [],
    negatives: r.downsides ?? [],
    would_buy_again: r.again ?? r.overall >= 8,
    notes: r.notes ?? "",
  });
  const at = daysAgo(days).toISOString();
  sql.prepare("UPDATE reviews SET created_at = ?, updated_at = ? WHERE batch_id = ?").run(at, at, batch.id);
}

function checkin(batch, days, overall, trend, aromas, tastes, note = "") {
  const c = db.addCheckin({ batch_id: batch.id, overall_rating: overall, trend, aromas, tastes, note });
  sql.prepare("UPDATE checkins SET created_at = ? WHERE id = ?").run(daysAgo(days).toISOString(), c.id);
}

function note(target, days, body) {
  const n = db.addNote({ ...target, body });
  const at = daysAgo(days).toISOString();
  sql.prepare("UPDATE notes SET created_at = ?, updated_at = ? WHERE id = ?").run(at, at, n.id);
}

/** Sessions on a jar, one per entry in `days` (days ago). */
function sessions(batch, method, days) {
  for (const [i, d] of days.entries()) {
    const before = new Set(sql.prepare("SELECT id FROM hits").all().map((h) => h.id));
    db.logHit({ batch_id: batch.id, method });
    const at = daysAgo(d, 17 + (i % 6)).toISOString();
    for (const h of sql.prepare("SELECT id FROM hits").all()) {
      if (!before.has(h.id)) sql.prepare("UPDATE hits SET logged_at = ? WHERE id = ?").run(at, h.id);
    }
  }
}

// ---------------------------------------------------------------- flower

// Bought three times: the terpenes and the notes drift from buy to buy.
const tc1 = buy({ strain_name: "Tropicana Cookies", lineage: "GSC × Tangie", sativa_pct: 70, grower: "Simply Bare",
  bought: 228, thc_pct: 24.1, price: 39.99,
  terpenes: { Limonene: 0.4, Caryophyllene: 0.43, Myrcene: 0.23, Linalool: 0.14, Humulene: 0.12, Pinene: 0.06 } });
const tc2 = buy({ strain_name: "Tropicana Cookies", sativa_pct: 70, grower: "Carmel", bought: 123, thc_pct: 26.3,
  terpenes: { Limonene: 0.55, Caryophyllene: 0.41, Myrcene: 0.22, Linalool: 0.12, Humulene: 0.11, Pinene: 0.07 } });
const tc3 = buy({ strain_name: "Tropicana Cookies", sativa_pct: 70, grower: "Carmel", bought: 19, packed: 40, thc_pct: 27.8,
  pin_active: true,
  terpenes: { Limonene: 0.61, Caryophyllene: 0.48, Myrcene: 0.18, Linalool: 0.16, Humulene: 0.13, Farnesene: 0.08, Pinene: 0.05 } });
review(tc1, 224, { overall: 8, flavor: 7, burn: 8, aromas: ["Earthy", "Citrus"], tastes: ["Spicy", "Earthy"],
  effects: ["Relaxed", "Uplifted"], downsides: ["Muted Terps"], notes: "Smooth, but smells better than it tastes." });
review(tc2, 120, { overall: 8, burn: 8, aromas: ["Citrus", "Gassy"], tastes: ["Citrus", "Spicy"],
  effects: ["Uplifted", "Focused"], downsides: ["Dry Mouth"], notes: "Good orange nose, peppery finish." });
checkin(tc2, 96, 7, "faded", ["Citrus"], ["Spicy", "Earthy"], "Nose is going, should have used a humidity pack.");
review(tc3, 17, { overall: 9, flavor: 9, burn: 9, bag: 9, aromas: ["Citrus: Tangerine", "Citrus: Zest / Peel", "Sweet", "Gassy"], tastes: ["Citrus: Orange", "Sweet", "Creamy"],
  effects: ["Uplifted", "Creative"], downsides: ["Dry Mouth"], notes: "Loud tangerine the second the lid comes off." });
checkin(tc3, 9, 9, "same", ["Citrus", "Sweet"], ["Citrus", "Sweet"], "Still loud a week in.");
checkin(tc3, 2, 8, "faded", ["Citrus", "Gassy"], ["Citrus", "Sweet"], "Orange peel still there, a bit harsher on the exhale.");
note({ batch_id: tc3.id }, 12, "Best in the dry herb vape at 185°C. The bong flattens the citrus.");
note({ strain_id: tc3.strain_id }, 118, "Carmel's cut is the one to buy. The Simply Bare batch was much earthier.");
sessions(tc1, "bong", [226, 222, 219, 215, 211, 206]);
sessions(tc2, "dry_herb_vape", [121, 118, 115, 110, 104, 99]);
sessions(tc3, "dry_herb_vape", [18, 16, 13, 11, 9, 6, 4, 2, 1]);
db.markBatchEmpty(tc1.id);
db.markBatchEmpty(tc2.id);

// Bought twice, the second buy was a let-down.
const gmo1 = buy({ strain_name: "GMO Cookies", lineage: "Chemdawg × GSC", strain_type: "indica", sativa_pct: 10,
  grower: "BLKMKT", bought: 164, thc_pct: 29.2, price: 44.99,
  terpenes: { Caryophyllene: 0.52, Limonene: 0.31, Myrcene: 0.24, Humulene: 0.15, Bisabolol: 0.09, Linalool: 0.07 } });
const gmo2 = buy({ strain_name: "GMO Cookies", strain_type: "indica", sativa_pct: 10, grower: "BLKMKT", bought: 33,
  packed: 121, thc_pct: 27.4, price: 44.99, bud_flaws: ["Too Dry", "Old / Stale"],
  terpenes: { Caryophyllene: 0.39, Limonene: 0.22, Myrcene: 0.27, Humulene: 0.11, Linalool: 0.05 } });
review(gmo1, 160, { overall: 9, potency: 10, burn: 9, aromas: ["Garlic / Funk: Garlic / GMO", "Gassy: Diesel", "Earthy"], tastes: ["Gassy", "Spicy: Black Pepper"],
  effects: ["Relaxed", "Sleepy", "Hungry"], notes: "Garlic and diesel out of the jar, peppery on the exhale." });
review(gmo2, 30, { overall: 7, flavor: 6, burn: 6.5, value: 5, aromas: ["Earthy", "Gassy"], tastes: ["Earthy", "Spicy"],
  effects: ["Relaxed", "Sleepy"], downsides: ["Muted Terps", "Harsh Smoke"], again: false,
  notes: "Packed almost three months before I bought it. The funk is mostly gone." });
checkin(gmo2, 14, 6, "faded", ["Earthy"], ["Earthy", "Spicy"], "Dry. Finishing it in joints.");
note({ strain_id: gmo1.strain_id }, 29, "Check the pack date before buying this one again.");
sessions(gmo1, "bong", [162, 158, 155, 150, 146, 141, 137]);
sessions(gmo2, "joint", [31, 27, 22, 15, 8]);
db.markBatchEmpty(gmo1.id);

const gb = buy({ strain_name: "Garlic Breath", lineage: "GMO × Mendo Breath", strain_type: "indica", sativa_pct: 20,
  grower: "Pure Sunfarms", bought: 61, thc_pct: 26.9, price: 29.99,
  terpenes: { Caryophyllene: 0.47, Limonene: 0.35, Myrcene: 0.31, Humulene: 0.13 } });
review(gb, 58, { overall: 9, burn: 8.5, value: 9, aromas: ["Gassy", "Spicy", "Garlic / Funk"], tastes: ["Gassy", "Spicy", "Earthy"],
  effects: ["Relaxed", "Euphoric"], notes: "Close to the good GMO for fifteen dollars less." });
checkin(gb, 40, 9, "same", ["Gassy", "Spicy"], ["Gassy", "Spicy"]);
sessions(gb, "bong", [59, 55, 51, 46, 40, 34, 26]);

const wc = buy({ strain_name: "Wedding Cake", lineage: "Triangle Kush × Animal Mints", sativa_pct: 40,
  grower: "Carmel", bought: 82, thc_pct: 28.5, price: 39.99, total_terps_pct: 2.15,
  terpenes: { Limonene: 0, Caryophyllene: 0, Linalool: 0 } });
review(wc, 79, { overall: 8, burn: 8, aromas: ["Sweet", "Creamy", "Gassy"], tastes: ["Sweet", "Creamy", "Spicy"],
  effects: ["Relaxed", "Euphoric", "Giggly"], downsides: ["Dry Eyes"], notes: "Vanilla frosting nose with a peppery bite." });
sessions(wc, "joint", [80, 76, 71, 66, 60, 52]);

// Mixed label: some terpenes measured, some only named as dominant.
const jh = buy({ strain_name: "Jack Herer", lineage: "Haze × Northern Lights #5 × Shiva Skunk", strain_type: "sativa",
  sativa_pct: 80, grower: "Spinach", bought: 154, thc_pct: 21.6, price: 27.99, total_terps_pct: 1.4,
  terpenes: { Terpinolene: 0.38, Caryophyllene: 0.22, Ocimene: 0, Pinene: 0 } });
review(jh, 150, { overall: 7, potency: 6, burn: 7.5, value: 8, aromas: ["Pine", "Citrus", "Spicy"], tastes: ["Pine", "Citrus"],
  effects: ["Focused", "Clear-Headed", "Talkative"], downsides: ["Short-Lived"], again: false,
  notes: "Clean daytime smoke. Not much staying power." });
sessions(jh, "pipe", [152, 149, 144, 139, 133]);
db.markBatchEmpty(jh.id);

const ghost = buy({ strain_name: "Ghost Train Haze", lineage: "Ghost OG × Neville's Wreck", strain_type: "sativa",
  sativa_pct: 80, grower: "Tribal", bought: 47, thc_pct: 25.4, price: 36.99,
  terpenes: { Terpinolene: 0.44, Limonene: 0.21, Myrcene: 0.19, Pinene: 0.12, Ocimene: 0.09, Caryophyllene: 0.08 } });
review(ghost, 44, { overall: 8, burn: 8, aromas: ["Pine", "Citrus", "Floral"], tastes: ["Pine", "Citrus"],
  effects: ["Uplifted", "Creative", "Focused"], downsides: ["Anxious"], notes: "Racy. Great before a walk, not before bed." });
checkin(ghost, 20, 8, "same", ["Pine", "Citrus"], ["Pine", "Citrus"]);
sessions(ghost, "dry_herb_vape", [45, 41, 36, 29, 20, 11]);

const lav = buy({ strain_name: "Lavender Jones", lineage: "Purple Urkle × Casey Jones", sativa_pct: 40,
  grower: "Simply Bare", bought: 26, thc_pct: 23.2, price: 38.99,
  terpenes: { Linalool: 0.38, Myrcene: 0.33, Caryophyllene: 0.21, Terpineol: 0.07, Nerolidol: 0.05, Limonene: 0.12 } });
review(lav, 23, { overall: 8, smooth: 9, burn: 8.5, aromas: ["Floral: Lavender", "Sweet", "Berry"], tastes: ["Floral: Lavender", "Berry"],
  effects: ["Relaxed", "Sleepy"], notes: "Actually smells like lavender. Very easy on the throat." });
sessions(lav, "dry_herb_vape", [24, 19, 12, 5]);

// Same strain bought twice: a full lab label first, then a names-only label.
const pk1 = buy({ strain_name: "Pink Kush", lineage: "OG Kush pheno", strain_type: "indica", sativa_pct: 10,
  grower: "San Rafael '71", bought: 108, packed: 135, thc_pct: 25.4, price: 31.99,
  terpenes: { Myrcene: 0.58, Caryophyllene: 0.34, Limonene: 0.22, Humulene: 0.12, Linalool: 0.18, Pinene: 0.08 } });
review(pk1, 104, { overall: 9, smooth: 8, burn: 9, aromas: ["Gassy", "Earthy", "Sweet"], tastes: ["Earthy", "Gassy"],
  effects: ["Relaxed", "Sleepy"], notes: "Heavy gassy kush. Put the lid back on and you can still smell it." });
sessions(pk1, "bong", [106, 103, 99, 94, 88]);
db.markBatchEmpty(pk1.id);

const pk2 = buy({ strain_name: "Pink Kush", lineage: "OG Kush pheno", strain_type: "indica", sativa_pct: 10,
  grower: "Pure Sunfarms", bought: 7, packed: 31, thc_pct: 24.7, price: 29.99, initial_amount: 7,
  total_terps_pct: 2.1, terpenes: { Myrcene: 0, Caryophyllene: 0, Limonene: 0 } });
review(pk2, 4, { overall: 8, burn: 8, aromas: ["Earthy", "Gassy"], tastes: ["Earthy", "Spicy"],
  effects: ["Relaxed", "Couch-Lock"], notes: "Top-3 only on the bag, lines right up with the old lab buy." });
sessions(pk2, "bong", [6, 4, 2]);
note({ batch_id: pk2.id }, 4, "Same core three as the San Rafael jar, just listed without %.");

// Names-only labels (no %).
const bd = buy({ strain_name: "Blue Dream", lineage: "Blueberry × Haze", strain_type: "sativa", sativa_pct: 60,
  grower: "Pure Sunfarms", bought: 14, packed: 39, thc_pct: 22.8, price: 26.99,
  terpenes: { Myrcene: 0, Pinene: 0, Caryophyllene: 0 } });
review(bd, 11, { overall: 8, burn: 8, aromas: ["Berry", "Sweet", "Pine"], tastes: ["Berry", "Sweet"],
  effects: ["Uplifted", "Creative"], notes: "Classic blueberry pine daytime jar." });
sessions(bd, "dry_herb_vape", [12, 9, 5]);

const tangie = buy({ strain_name: "Tangie", lineage: "California Orange × Skunk #1", strain_type: "sativa", sativa_pct: 80,
  grower: "Tribal", bought: 38, packed: 62, thc_pct: 23.6, price: 32.99,
  terpenes: { Limonene: 0, Myrcene: 0, Ocimene: 0 } });
review(tangie, 35, { overall: 8, burn: 8, aromas: ["Citrus", "Sweet", "Tropical"], tastes: ["Citrus", "Sweet"],
  effects: ["Uplifted", "Focused"], notes: "Loud orange zest right when the seal cracks." });
sessions(tangie, "dry_herb_vape", [37, 34, 29, 24]);
db.markBatchEmpty(tangie.id);

const cuban = buy({ strain_name: "Cuban Linx", lineage: "TK Skunk × Trigerian", strain_type: "sativa", sativa_pct: 85,
  grower: "Tribal", bought: 21, packed: 49, thc_pct: 26.1, price: 34.99,
  terpenes: { Terpinolene: 0, Pinene: 0, Ocimene: 0 } });
review(cuban, 18, { overall: 9, flavor: 9, burn: 9, aromas: ["Citrus", "Pine", "Floral"], tastes: ["Citrus", "Pine"],
  effects: ["Focused", "Euphoric"], notes: "Sharp lemon-pine Haze nose, no % printed." });
sessions(cuban, "dry_herb_vape", [20, 17, 13, 8]);

// Bought yesterday, still sealed, no tasting notes yet.
buy({ strain_name: "Animal Face", lineage: "Face Off OG × Animal Mints", strain_type: "sativa", sativa_pct: 70,
  grower: "Carmel", bought: 1, packed: 22, thc_pct: 27.9, price: 42.99,
  terpenes: { Limonene: 0.54, Myrcene: 0.39, Caryophyllene: 0.31, Linalool: 0.14 } });

// ---------------------------------------------------- the other categories

const rosin = buy({ strain_name: "Papaya", lineage: "Citral #13 × Ice #2", strain_type: "indica", sativa_pct: 20,
  category: "concentrate", concentrate_kind: "live_rosin", grower: "Nugz", bought: 37, packed: 58, initial_amount: 1, thc_pct: 76.4, price: 49.99,
  terpenes: { Myrcene: 2.1, Limonene: 1.4, Caryophyllene: 0.9, Ocimene: 0.5, Linalool: 0.3 } });
review(rosin, 34, { overall: 9, flavor: 10, burn: 9, aromas: ["Tropical", "Sweet"], tastes: ["Tropical", "Sweet", "Creamy"],
  effects: ["Euphoric", "Relaxed"], notes: "Ripe mango and papaya. Low-temp dabs only." });
sessions(rosin, "dab", [35, 30, 24, 17, 10, 3]);

const badder = buy({ strain_name: "GMO Cookies", strain_type: "indica", sativa_pct: 10,
  category: "concentrate", concentrate_kind: "badder", grower: "Greybeard", bought: 68, packed: 145, initial_amount: 1,
  thc_pct: 73.2, price: 39.99, bud_flaws: ["Runny", "Muted Terps"],
  terpenes: { Caryophyllene: 1.5, Limonene: 0.9, Myrcene: 0.8, Humulene: 0.4 } });
review(badder, 64, { overall: 6, flavor: 5, smooth: 7, burn: 6, bag: 5, value: 6,
  aromas: ["Earthy", "Gassy"], tastes: ["Earthy", "Spicy"], effects: ["Relaxed", "Sleepy"],
  downsides: ["Runny", "Muted Terps", "Dry Mouth"], again: false,
  notes: "Warm-stored somewhere before pickup — soupy lid and quieter funk than expected." });
sessions(badder, "dab", [66, 61, 56, 49]);
db.markBatchEmpty(badder.id);

const cartDist = buy({ strain_name: "Super Lemon Haze", lineage: "Lemon Skunk × Super Silver Haze", strain_type: "sativa",
  sativa_pct: 80, category: "cart", cart_type: "510", concentrate_kind: "distillate", grower: "General Admission", bought: 54, initial_amount: 1, unit: "mL",
  thc_pct: 84, price: 34.99, bud_flaws: ["Air Bubbles", "Too Thick"],
  terpenes: { Limonene: 3.2, Terpinolene: 1.6, Caryophyllene: 0.8, Pinene: 0.4 } });
review(cartDist, 50, { overall: 7, smooth: 6, burn: 6, bag: 6, aromas: ["Citrus"], tastes: ["Citrus", "Sweet"], effects: ["Uplifted", "Focused"],
  downsides: ["Air Bubbles", "Too Thick", "Short-Lived"], again: false,
  notes: "Tastes like lemon candy, a bit artificial, and needs pre-heat to clear bubbles near the intake." });
sessions(cartDist, "cart", [52, 48, 43, 39, 33, 27, 21, 15, 7]);

const cartRosin = buy({ strain_name: "Cuban Linx", strain_type: "sativa", sativa_pct: 85,
  category: "cart", cart_type: "aio", concentrate_kind: "live_rosin", grower: "Tribal", bought: 16, packed: 34, initial_amount: 1, unit: "mL",
  thc_pct: 78.5, price: 46.99,
  terpenes: { Terpinolene: 3.8, Ocimene: 1.4, Pinene: 1.1, Limonene: 0.9 } });
review(cartRosin, 13, { overall: 9, flavor: 10, smooth: 9, burn: 9, bag: 9, value: 8,
  aromas: ["Citrus: Lemon", "Pine"], tastes: ["Citrus: Lemon", "Pine", "Sweet"],
  effects: ["Focused", "Euphoric", "Clear-Headed"],
  notes: "Ceramic hardware pulls clean at 2.2V, tastes just like the flower." });
sessions(cartRosin, "cart", [15, 12, 9, 5, 1]);

const gummies = buy({
  product_name: "Sour Cherry Gummies",
  strain_name: "",
  strain_type: null,
  category: "edible",
  ingestible_kind: "edible",
  grower: "Wana",
  bought: 15,
  initial_amount: 20,
  unit: "mg",
  pieces_total: 4,
  thc_pct: null,
  price: 9.99,
  bud_flaws: ["Melted / Stuck"],
});
review(gummies, 10, { overall: 7, flavor: 8, potency: 7, smooth: 8, burn: 0, bag: 6, value: 7,
  aromas: [], tastes: ["Berry: Cherry", "Sour: Tart"], effects: ["Relaxed", "Uplifted"],
  downsides: ["Melted / Stuck"], again: true,
  notes: "Good tart cherry taste and steady 45-minute onset, though two pieces fused together in the pouch." });
sessions(gummies, "edible", [13, 6]);

const rosinChews = buy({
  product_name: "Live Rosin Raspberry Chews",
  strain_name: "Pink Kush",
  strain_type: "indica",
  category: "edible",
  ingestible_kind: "edible",
  grower: "Simply Bare",
  bought: 8,
  initial_amount: 10,
  unit: "mg",
  pieces_total: 2,
  thc_pct: null,
  price: 8.99,
  terpenes: { Myrcene: 0, Caryophyllene: 0 },
});
review(rosinChews, 5, { overall: 9, flavor: 9, potency: 9, smooth: 9, burn: 0, bag: 9, value: 8,
  aromas: ["Berry: Raspberry"], tastes: ["Berry: Raspberry", "Earthy"],
  effects: ["Relaxed", "Sleepy", "Couch-Lock"],
  notes: "Clean solventless chew with real hash depth behind the raspberry." });
sessions(rosinChews, "edible", [6]);

const tincture = buy({
  product_name: "Reign Drops 30:0",
  strain_name: "",
  strain_type: "indica",
  category: "edible",
  ingestible_kind: "tincture",
  grower: "Redecan",
  bought: 25,
  initial_amount: 30,
  unit: "mL",
  pieces_total: null,
  thc_pct: null,
  price: 34.99,
});
sessions(tincture, "tincture", [23, 18, 11, 3]);

// Two flower + live rosin Mix sessions in the recent timeline
for (const [idx, d] of [7, 2].entries()) {
  const before = new Set(sql.prepare("SELECT id FROM hits").all().map((h) => h.id));
  db.logHit({
    mix: {
      flower_batch_id: tc3.id,
      flower_amount: 0.14,
      concentrate_batch_id: rosin.id,
      concentrate_kind: "live_rosin",
      concentrate_amount: 0.04,
      method: "dry_herb_vape",
      note: idx === 0 ? "Tropicana + Papaya sandwich chamber at 195°C" : "Fruit bomb vape bowl",
    },
  });
  const at = daysAgo(d, 21).toISOString();
  for (const h of sql.prepare("SELECT id FROM hits").all()) {
    if (!before.has(h.id)) sql.prepare("UPDATE hits SET logged_at = ? WHERE id = ?").run(at, h.id);
  }
}

// Opened yesterday and not smoked yet: only a first nose (aroma and a line, no score, no taste).
const lcg = buy({ strain_name: "Lemon Cherry Gelato", lineage: "Sunset Sherbet × GSC", sativa_pct: 50,
  grower: "Carmel", bought: 1, packed: 21, thc_pct: 28.4, price: 36.99,
  terpenes: { Limonene: 0, Caryophyllene: 0, Linalool: 0 } });
checkin(lcg, 1, 0, "", ["Citrus: Lemon", "Berry: Cherry", "Creamy"], [], "Lemon candy and cherry right off the seal.");
//The pinned jar also got a first nose the day it was opened
checkin(tc3, 19, 0, "", ["Citrus: Tangerine", "Sweet"], [], "Orange soda.");

// Strain-level reviews independent of individual batches
db.saveStrainReview(tc3.strain_id, {
  overall_rating: 9,
  would_buy_again: true,
  effects: ["Uplifted", "Creative"],
  negatives: ["Dry Mouth"],
  notes: "Reliable daytime citrus cut when fresh.",
});
db.saveStrainReview(gmo1.strain_id, {
  overall_rating: 9,
  would_buy_again: true,
  effects: ["Relaxed", "Sleepy"],
  negatives: ["Dry Mouth"],
  notes: "Don't judge the strain by an old dry jar — fresh BLKMKT cuts are 9+.",
});

// Reconcile pooled totals so finished historical jars don't leave unlogged remainders in the active pools
for (const cat of ["flower", "concentrate"]) {
  const activeInit = sql
    .prepare("SELECT COALESCE(SUM(initial_amount), 0) AS s FROM batches WHERE status = 'active' AND category = ?")
    .get(cat).s;
  const activeUsed = sql
    .prepare(
      `SELECT COALESCE(SUM(h.amount), 0) AS s
       FROM hits h JOIN batches b ON b.id = h.batch_id
       WHERE b.status = 'active' AND b.category = ?`,
    )
    .get(cat).s;
  db.setPoolTotal(cat, Math.max(0, Math.round((activeInit - activeUsed) * 1000) / 1000));
}

// ------------------------------------------------------------------ done

fs.writeFileSync(path.join(outRoot, "terpjar-sample.json"), db.exportJson());
const count = (t) => sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
console.log(`Sample database: ${path.join(dataDir, "terpjar.db")}`);
console.log(
  `  ${count("strains")} strains, ${count("batches")} buys, ${count("reviews")} reviews, ` +
    `${count("checkins")} check-ins, ${count("notes")} notes, ${count("hits")} sessions`,
);
db.close();
