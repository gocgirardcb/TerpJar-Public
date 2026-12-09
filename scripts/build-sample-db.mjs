// Builds the sample stash: about six months of one made-up person's buys, sessions,
// reviews, check-ins and notes, so every view has something believable to show.
//
//   node scripts/build-sample-db.mjs            -> sample-data/terpjar-sample.json
//   node scripts/build-sample-db.mjs <folder>   -> <folder>/terpjar-sample.json
//
// Growers and shops are invented. Strain names are common cultivar names.
//
// How it hangs together: the jars on the shelf today are fixed, then the sessions are
// worked out backwards from today, day by day. Each session takes its dose out of a jar
// that was open then, and a jar's purchase date is the day its weight is fully accounted
// for. So every finished jar was smoked to the gram, the pools match the open jars, and
// spend, pace and THC numbers all come from the same sessions. The result is then
// replayed forwards through the real database code.
//
// The history is seeded, so a rebuild on the same weekday gives the same one with later
// dates. Built on another weekday it comes out a little different, because the weekends
// fall on other days.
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

// ------------------------------------------------------------------ helpers

/** Small seeded generator, so a rebuild gives the same history. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(23);
const chance = (p) => rnd() < p;
const pick = (list) => list[Math.floor(rnd() * list.length)];
function pickWeighted(list, weightOf) {
  const weights = list.map(weightOf);
  let r = rnd() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) {
    r -= weights[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}
const round3 = (n) => Math.round(n * 1000) / 1000;

const NOW = new Date();
/** A local time `d` days ago. */
const at = (d, hour, minute = 0) =>
  new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - d, hour, minute, 0, 0);
const ymdOf = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const daysAgoOf = (date) => Math.round((at(0, 12).getTime() - new Date(date).setHours(12, 0, 0, 0)) / 86_400_000);
const terps = (o) => Object.entries(o).map(([name, pct]) => ({ name, pct }));

// ------------------------------------------------------------------ catalog

const SHOP_A = "Maple & Main Cannabis";
const SHOP_B = "The Dry Dock";

const base = {
  strain_type: "hybrid", sativa_pct: 50, lineage: "", category: "flower", grower: "", dispensary: SHOP_A,
  date_kind: "packaged", batch_code: "", initial_amount: 3.5, unit: "g", pieces_total: null,
  price: 0, thc_pct: null, cbd_pct: null, cbg_pct: null, total_terps_pct: null, terpenes: [],
  photos: [], pin_active: false,
};

const ITEMS = [];
/**
 * One buy and everything written about it. `def` is the label; `packed` is how many
 * days before the purchase it was packed. Journal entries are placed `after` so many
 * days from the purchase.
 */
function item(key, def, journal = {}) {
  const it = { key, def: { initial_amount: base.initial_amount, ...def }, packed: 30, ...journal, buyAt: null, emptyAt: null, batch: null };
  ITEMS.push(it);
  return it;
}
const lean = (it) => (it.def.sativa_pct >= 65 ? "day" : it.def.sativa_pct <= 30 ? "night" : "any");

const frosty = (clear, amber, heads = "intact", head_size = "medium") => ({
  ratio: { clear, amber }, heads, coverage: "frosty", head_size,
});

// ---- Flower, oldest buy first. The last four are the open jars; the two after that are still sealed.

const pk1 = item("pk1", {
  strain_name: "Pink Kush", lineage: "OG Kush pheno", strain_type: "indica", sativa_pct: 10,
  grower: "Saltbox Gardens", dispensary: SHOP_A, initial_amount: 7, price: 49.99, batch_code: "SG-0412",
  thc_pct: 25.4, cbg_pct: 0.6, terpenes: { Myrcene: 0.82, Caryophyllene: 0.47, Limonene: 0.31, Linalool: 0.18, Humulene: 0.14, Pinene: 0.07 },
}, {
  packed: 27,
  nose: { aromas: ["Gassy", "Earthy: Musky", "Sweet"], note: "Heavy kush gas with something sweet under it." },
  review: { after: 3, overall: 8.5, flavor: 8, potency: 9, smooth: 8, burn: 9, bag: 8, value: 9,
    aromas: ["Gassy", "Earthy: Musky", "Sweet"], tastes: ["Earthy", "Gassy", "Spicy: Black Pepper"],
    effects: ["Relaxed", "Sleepy", "Hungry"], downsides: ["Dry Mouth"],
    trichomes: { ratio: { clear: 5, amber: 20 }, heads: "intact", coverage: "average", head_size: "medium" },
    notes: "Put the lid back on and you can still smell it. Dense, sticky, burns to white ash." },
  checkins: [{ after: 12, overall: 8.5, trend: "same", method: "bong", aromas: ["Gassy", "Earthy"], tastes: ["Earthy", "Gassy"],
    effects: ["Relaxed", "Sleepy"], note: "Holding up fine with a humidity pack." }],
});

const jh = item("jh", {
  strain_name: "Jack Herer", lineage: "Haze × Northern Lights #5 × Shiva Skunk", strain_type: "sativa", sativa_pct: 80,
  grower: "Marrow Lake", dispensary: SHOP_A, price: 32.99, batch_code: "ML-JH-031",
  thc_pct: 21.6, cbg_pct: 0.9, terpenes: { Terpinolene: 0.71, Caryophyllene: 0.24, Ocimene: 0.22, Pinene: 0.19, Myrcene: 0.15, Humulene: 0.08 },
}, {
  packed: 38,
  review: { after: 2, overall: 7.5, flavor: 8, potency: 6, smooth: 8.5, burn: 8, bag: 7, value: 8,
    aromas: ["Pine: Pine Needle", "Herbal: Sage", "Citrus"], tastes: ["Pine", "Herbal", "Spicy"],
    effects: ["Focused", "Clear-Headed", "Talkative"], downsides: ["Short-Lived"], again: true,
    trichomes: { ratio: { clear: 15, amber: 5 }, heads: "intact", coverage: "average", head_size: "small" },
    notes: "Clean daytime smoke, all pine and sage. Wears off inside an hour." },
});

const gmo1 = item("gmo1", {
  strain_name: "GMO Cookies", lineage: "Chemdawg × GSC", strain_type: "indica", sativa_pct: 10,
  grower: "Tamarack Hollow", dispensary: SHOP_B, price: 46.99, date_kind: "harvest", batch_code: "TH-GMO-07",
  thc_pct: 30.1, cbg_pct: 1.1, terpenes: { Caryophyllene: 1.02, Limonene: 0.61, Myrcene: 0.44, Humulene: 0.33, Linalool: 0.12, Bisabolol: 0.09 },
}, {
  packed: 52,
  nose: { aromas: ["Garlic / Funk: Garlic / GMO", "Gassy: Diesel"], note: "Garlic bread and diesel. The whole room knows." },
  review: { after: 3, overall: 9.5, flavor: 9.5, potency: 10, smooth: 8.5, burn: 9, bag: 9.5, value: 8,
    aromas: ["Garlic / Funk: Garlic / GMO", "Gassy: Diesel", "Earthy: Coffee / Roasted"], tastes: ["Garlic / Funk", "Gassy", "Spicy: Black Pepper"],
    effects: ["Relaxed", "Sleepy", "Hungry", "Euphoric"], downsides: ["Dry Mouth"],
    trichomes: frosty(5, 15, "intact", "large"),
    notes: "The best jar this year. Savoury all the way through the bowl, peppery on the exhale. One bong bowl is plenty." },
  checkins: [{ after: 10, overall: 9.5, trend: "same", method: "bong", setup: "Small bowl, fresh water",
    aromas: ["Garlic / Funk", "Gassy"], tastes: ["Garlic / Funk", "Spicy"], effects: ["Relaxed", "Couch-Lock"],
    moments: [["5 min", "Behind the eyes already."], ["25 min", "Ordered food."], ["1 h", "Asleep on the couch."]],
    note: "Still as loud as day one." }],
  notes: [{ after: 4, body: "Harvested seven weeks before I bought it. This is what fresh GMO is supposed to be." }],
});

const tc1 = item("tc1", {
  strain_name: "Tropicana Cookies", lineage: "GSC × Tangie", sativa_pct: 70,
  grower: "Lowtide Craft", dispensary: SHOP_A, price: 36.99, batch_code: "LT-2291",
  thc_pct: 24.1, terpenes: { Limonene: 0.52, Caryophyllene: 0.43, Myrcene: 0.26, Linalool: 0.14, Humulene: 0.12 },
}, {
  packed: 64, flaws: ["Too Dry"],
  nose: { aromas: ["Citrus: Orange", "Earthy"], note: "Orange, but faint. Buds crumble a bit." },
  review: { after: 3, overall: 7, flavor: 6.5, potency: 7.5, smooth: 7, burn: 7.5, bag: 6.5, value: 6.5,
    aromas: ["Citrus: Orange", "Earthy", "Spicy"], tastes: ["Spicy", "Earthy", "Citrus"],
    effects: ["Uplifted", "Relaxed"], downsides: ["Muted Terps", "Harsh Smoke"], again: false,
    trichomes: { ratio: { clear: 10, amber: 15 }, heads: "some_lost", coverage: "average", head_size: "small" },
    notes: "Smells better than it tastes. Packed two months before I got it and it shows." },
});

const wc = item("wc", {
  strain_name: "Wedding Cake", lineage: "Triangle Kush × Animal Mints", sativa_pct: 40,
  grower: "Cinder & Fern", dispensary: SHOP_B, price: 42.99, batch_code: "CF-WC-118",
  thc_pct: 28.5, total_terps_pct: 2.4, terpenes: { Limonene: 0, Caryophyllene: 0, Linalool: 0 },
}, {
  packed: 24,
  review: { after: 2, overall: 8.5, flavor: 8.5, potency: 9, smooth: 8, burn: 8.5, bag: 9, value: 7.5,
    aromas: ["Creamy: Vanilla", "Sweet: Cake / Batter", "Gassy"], tastes: ["Creamy: Vanilla", "Sweet", "Spicy: Black Pepper"],
    effects: ["Relaxed", "Euphoric", "Giggly"], downsides: ["Dry Eyes"],
    trichomes: frosty(5, 10, "intact", "medium"),
    notes: "Vanilla frosting on the nose, pepper on the way out. Top three listed on the bag, no percentages." },
});

const bd1 = item("bd1", {
  strain_name: "Blue Dream", lineage: "Blueberry × Haze", strain_type: "sativa", sativa_pct: 60,
  grower: "Saltbox Gardens", dispensary: SHOP_A, initial_amount: 14, price: 79.99, batch_code: "SG-0588",
  thc_pct: 22.8, cbg_pct: 0.5, terpenes: { Myrcene: 0.64, Pinene: 0.31, Caryophyllene: 0.22, Humulene: 0.09, Linalool: 0.06 },
}, {
  packed: 21,
  nose: { aromas: ["Berry: Blueberry", "Pine", "Sweet"], note: "Blueberry muffin and a bit of pine." },
  review: { after: 4, overall: 8, flavor: 8, potency: 7, smooth: 8.5, burn: 8.5, bag: 7.5, value: 10,
    aromas: ["Berry: Blueberry", "Pine", "Sweet", "Earthy"], tastes: ["Berry: Blueberry", "Sweet", "Herbal"],
    effects: ["Uplifted", "Creative", "Relaxed"], downsides: [],
    trichomes: { ratio: { clear: 10, amber: 10 }, heads: "intact", coverage: "average", head_size: "medium" },
    notes: "Half ounce for the price of two eighths. Nothing fancy, never a bad bowl. The everyday jar." },
  checkins: [{ after: 20, overall: 7.5, trend: "faded", method: "dry_herb_vape", aromas: ["Berry", "Earthy"], tastes: ["Berry", "Herbal"],
    effects: ["Uplifted"], note: "Big jar, opened a lot. The blueberry is quieter now." }],
});

const tc2 = item("tc2", {
  strain_name: "Tropicana Cookies", lineage: "GSC × Tangie", sativa_pct: 70,
  grower: "Petit Lot", dispensary: SHOP_B, price: 39.99, date_kind: "harvest", batch_code: "PL-TC-14",
  thc_pct: 26.3, cbg_pct: 0.8, terpenes: { Limonene: 0.88, Caryophyllene: 0.51, Myrcene: 0.22, Linalool: 0.19, Humulene: 0.13, Pinene: 0.07 },
}, {
  packed: 48,
  nose: { aromas: ["Citrus: Tangerine", "Sweet: Candy"], note: "Now that is orange. Completely different from the Lowtide jar." },
  review: { after: 2, overall: 8.5, flavor: 9, potency: 8, smooth: 8.5, burn: 8.5, bag: 9, value: 8,
    aromas: ["Citrus: Tangerine", "Citrus: Zest / Peel", "Sweet: Candy", "Gassy"], tastes: ["Citrus: Orange", "Sweet", "Spicy"],
    effects: ["Uplifted", "Focused", "Creative"], downsides: ["Dry Mouth"],
    trichomes: frosty(10, 5, "intact", "medium"),
    notes: "Purple buds, loud tangerine, peppery finish. Same strain as the Lowtide jar and nothing like it." },
  checkins: [{ after: 13, overall: 7.5, trend: "faded", method: "dry_herb_vape", aromas: ["Citrus"], tastes: ["Spicy", "Earthy"],
    effects: ["Uplifted"], note: "Nose is going. Should have put a humidity pack in on day one." }],
});

const gth = item("gth", {
  strain_name: "Ghost Train Haze", lineage: "Ghost OG × Neville's Wreck", strain_type: "sativa", sativa_pct: 80,
  grower: "Marrow Lake", dispensary: SHOP_A, price: 36.99, batch_code: "ML-GTH-009",
  thc_pct: 25.4, cbg_pct: 1.2, terpenes: { Terpinolene: 0.92, Limonene: 0.33, Myrcene: 0.29, Pinene: 0.21, Ocimene: 0.18, Caryophyllene: 0.14 },
}, {
  packed: 33,
  review: { after: 2, overall: 8.5, flavor: 8.5, potency: 9, smooth: 7.5, burn: 8, bag: 8, value: 8,
    aromas: ["Pine: Sap / Resin", "Citrus: Lemon", "Herbal", "Floral"], tastes: ["Pine", "Citrus: Lemon", "Herbal"],
    effects: ["Uplifted", "Creative", "Focused", "Talkative"], downsides: ["Anxious"],
    trichomes: frosty(15, 5, "intact", "small"),
    notes: "Racy. Great before a walk or cleaning the house, a mistake before bed." },
  checkins: [{ after: 9, overall: 8.5, trend: "same", method: "dry_herb_vape", setup: "Dry herb vape, 180°C",
    aromas: ["Pine", "Citrus"], tastes: ["Pine", "Citrus"], effects: ["Focused", "Uplifted"],
    moments: [["3 min", "Lemon and pine sap on the first draw."], ["15 min", "Reorganised the whole bookshelf."]],
    note: "Half a chamber is the right dose." }],
});

const gb = item("gb", {
  strain_name: "Garlic Breath", lineage: "GMO × Mendo Breath", strain_type: "indica", sativa_pct: 20,
  grower: "Saltbox Gardens", dispensary: SHOP_A, initial_amount: 7, price: 54.99, batch_code: "SG-0731",
  thc_pct: 26.9, cbg_pct: 0.7, terpenes: { Caryophyllene: 0.78, Limonene: 0.49, Myrcene: 0.41, Humulene: 0.24, Linalool: 0.08 },
}, {
  packed: 26,
  nose: { aromas: ["Garlic / Funk", "Gassy", "Spicy"], note: "Close to the GMO. A bit less garlic, more pepper." },
  review: { after: 3, overall: 9, flavor: 8.5, potency: 9, smooth: 8.5, burn: 8.5, bag: 8, value: 9.5,
    aromas: ["Garlic / Funk: Garlic / GMO", "Gassy", "Spicy: Black Pepper"], tastes: ["Gassy", "Spicy: Black Pepper", "Earthy"],
    effects: ["Relaxed", "Euphoric", "Sleepy"], downsides: ["Dry Mouth"],
    trichomes: frosty(5, 15, "intact", "medium"),
    notes: "Nine-tenths of the Tamarack GMO at a little over half the price per gram." },
  checkins: [{ after: 14, overall: 9, trend: "same", method: "bong", aromas: ["Gassy", "Spicy"], tastes: ["Gassy", "Spicy"],
    effects: ["Relaxed", "Sleepy"], note: "No drop-off two weeks in." }],
});

const tangie = item("tangie", {
  strain_name: "Tangie", lineage: "California Orange × Skunk #1", strain_type: "sativa", sativa_pct: 80,
  grower: "Marrow Lake", dispensary: SHOP_B, price: 33.99, batch_code: "ML-TG-022",
  thc_pct: 23.6, terpenes: { Limonene: 0, Myrcene: 0, Ocimene: 0 },
}, {
  packed: 29,
  review: { after: 2, overall: 8, flavor: 8.5, potency: 7, smooth: 8, burn: 8, bag: 7.5, value: 8,
    aromas: ["Citrus: Tangerine", "Citrus: Zest / Peel", "Sweet", "Tropical"], tastes: ["Citrus: Tangerine", "Sweet"],
    effects: ["Uplifted", "Focused"], downsides: ["Short-Lived"],
    trichomes: { ratio: { clear: 15, amber: 5 }, heads: "intact", coverage: "average", head_size: "small" },
    notes: "Orange zest the second the seal cracks. Light, a good first bowl of the day." },
});

const gmo2 = item("gmo2", {
  strain_name: "GMO Cookies", lineage: "Chemdawg × GSC", strain_type: "indica", sativa_pct: 10,
  grower: "Tamarack Hollow", dispensary: SHOP_A, price: 46.99, date_kind: "harvest", batch_code: "TH-GMO-07",
  thc_pct: 27.4, cbg_pct: 0.9, terpenes: { Caryophyllene: 0.58, Myrcene: 0.37, Limonene: 0.31, Humulene: 0.17, Linalool: 0.06 },
}, {
  packed: 131, flaws: ["Too Dry", "Old / Stale"],
  nose: { aromas: ["Earthy", "Gassy"], note: "Same lot number as the great jar, four months later. Barely any garlic left." },
  review: { after: 3, overall: 6.5, flavor: 5.5, potency: 8, smooth: 6, burn: 6.5, bag: 6, value: 4.5,
    aromas: ["Earthy: Musky", "Gassy", "Garlic / Funk"], tastes: ["Earthy", "Spicy"],
    effects: ["Relaxed", "Sleepy"], downsides: ["Muted Terps", "Harsh Smoke"], again: false,
    trichomes: { ratio: { clear: 0, amber: 35 }, heads: "some_lost", coverage: "average", head_size: "medium" },
    notes: "Still strong, but the funk is mostly gone and it snaps instead of bending. Old stock, not a bad grow." },
  checkins: [{ after: 8, overall: 6, trend: "faded", method: "joint", aromas: ["Earthy"], tastes: ["Earthy", "Spicy"],
    effects: ["Sleepy"], note: "Finishing it in joints." }],
  notes: [{ after: 3, body: "Check the harvest date on the jar before paying, not after." }],
});

const lav = item("lav", {
  strain_name: "Lavender Jones", lineage: "Purple Urkle × Casey Jones", sativa_pct: 40,
  grower: "Petit Lot", dispensary: SHOP_B, price: 38.99, date_kind: "harvest", batch_code: "PL-LJ-03",
  thc_pct: 23.2, cbg_pct: 0.4, terpenes: { Linalool: 0.68, Myrcene: 0.47, Caryophyllene: 0.29, Terpineol: 0.11, Nerolidol: 0.08, Bisabolol: 0.06 },
}, {
  packed: 44,
  nose: { aromas: ["Floral: Lavender", "Berry: Grape / Purple"], note: "Actually smells like lavender." },
  review: { after: 2, overall: 8.5, flavor: 9, potency: 7, smooth: 9.5, burn: 8.5, bag: 8.5, value: 7.5,
    aromas: ["Floral: Lavender", "Berry: Grape / Purple", "Sweet"], tastes: ["Floral: Lavender", "Berry", "Herbal"],
    effects: ["Relaxed", "Sleepy", "Pain Relief"], downsides: [],
    trichomes: frosty(5, 20, "intact", "medium"),
    notes: "The smoothest jar on the shelf. Not strong, and it doesn't need to be." },
  checkins: [{ after: 8, overall: 8.5, trend: "better", method: "dry_herb_vape", setup: "Dry herb vape, 175°C",
    aromas: ["Floral: Lavender", "Berry"], tastes: ["Floral", "Berry"], effects: ["Relaxed", "Sleepy"],
    note: "A week with a humidity pack opened it up." }],
});

const sd = item("sd", {
  strain_name: "Sour Diesel", lineage: "Chemdawg 91 × Super Skunk", strain_type: "sativa", sativa_pct: 75,
  grower: "Marrow Lake", dispensary: SHOP_A, price: 34.99, batch_code: "ML-SD-017",
  thc_pct: 24.8, cbg_pct: 1.0, terpenes: { Caryophyllene: 0.52, Limonene: 0.47, Myrcene: 0.38, Humulene: 0.15, Pinene: 0.12 },
}, {
  packed: 31,
  review: { after: 2, overall: 8.5, flavor: 8.5, potency: 8.5, smooth: 7, burn: 8, bag: 7.5, value: 8.5,
    aromas: ["Gassy: Diesel", "Sour: Sour Citrus", "Skunky"], tastes: ["Gassy: Diesel", "Sour", "Herbal"],
    effects: ["Uplifted", "Talkative", "Creative"], downsides: ["Dry Mouth"],
    trichomes: { ratio: { clear: 10, amber: 10 }, heads: "intact", coverage: "average", head_size: "medium" },
    notes: "Proper fuel. A bit sharp in the bong, much better in the vape." },
});

const cuban = item("cuban", {
  strain_name: "Cuban Linx", lineage: "TK Skunk × Trigerian", strain_type: "sativa", sativa_pct: 85,
  grower: "Marrow Lake", dispensary: SHOP_A, price: 37.99, batch_code: "ML-CL-005",
  thc_pct: 26.1, cbg_pct: 1.3, terpenes: { Terpinolene: 0.84, Ocimene: 0.31, Pinene: 0.24, Limonene: 0.2, Caryophyllene: 0.16 },
}, {
  packed: 28,
  nose: { aromas: ["Citrus: Lemon", "Pine", "Floral"], note: "Lemon cleaner and pine, in a good way." },
  review: { after: 2, overall: 9, flavor: 9, potency: 8.5, smooth: 8.5, burn: 9, bag: 8.5, value: 8.5,
    aromas: ["Citrus: Lemon", "Pine: Pine Needle", "Floral: Perfumed", "Herbal"], tastes: ["Citrus: Lemon", "Pine", "Sweet"],
    effects: ["Focused", "Euphoric", "Clear-Headed"], downsides: [],
    trichomes: frosty(10, 5, "intact", "medium"),
    notes: "The best haze-type I've had from Marrow Lake. Clear head, no jitters." },
  notes: [{ after: 5, body: "They do this one as a rosin cart too. Worth trying." }],
});

// The four open jars
const pk2 = item("pk2", {
  strain_name: "Pink Kush", lineage: "OG Kush pheno", strain_type: "indica", sativa_pct: 10,
  grower: "Lowtide Craft", dispensary: SHOP_A, initial_amount: 7, price: 44.99, batch_code: "LT-2507",
  thc_pct: 24.7, total_terps_pct: 2.1, terpenes: { Myrcene: 0, Caryophyllene: 0, Limonene: 0 },
}, {
  bought: 24, keep: 0.9, packed: 41, flaws: ["Poor Trim"],
  nose: { aromas: ["Earthy", "Gassy"], note: "Leafy. Smells right, looks rushed." },
  review: { after: 3, overall: 7.5, flavor: 7.5, potency: 8.5, smooth: 7.5, burn: 8, bag: 5.5, value: 8,
    aromas: ["Earthy: Musky", "Gassy", "Skunky"], tastes: ["Earthy", "Spicy"],
    effects: ["Relaxed", "Couch-Lock", "Sleepy"], downsides: ["Dry Mouth"],
    trichomes: { ratio: { clear: 5, amber: 25 }, heads: "some_lost", coverage: "average", head_size: "small" },
    notes: "Same three terpenes as the Saltbox jar, listed without percentages. Smokes fine, trimmed by machine." },
  notes: [{ after: 3, body: "Bedtime jar only. Two bong hits and the evening is over." }],
});

const bd2 = item("bd2", {
  strain_name: "Blue Dream", lineage: "Blueberry × Haze", strain_type: "sativa", sativa_pct: 60,
  grower: "Saltbox Gardens", dispensary: SHOP_A, initial_amount: 14, price: 79.99, batch_code: "SG-0946",
  thc_pct: 23.5, cbg_pct: 0.6, terpenes: { Myrcene: 0.71, Pinene: 0.28, Caryophyllene: 0.25, Humulene: 0.1, Linalool: 0.05 },
}, {
  bought: 30, keep: 4.2, packed: 19,
  nose: { aromas: ["Berry: Blueberry", "Sweet", "Pine"], note: "Fresher than the last half ounce." },
  review: { after: 3, overall: 8.5, flavor: 8.5, potency: 7.5, smooth: 8.5, burn: 8.5, bag: 8, value: 10,
    aromas: ["Berry: Blueberry", "Sweet", "Pine", "Earthy"], tastes: ["Berry: Blueberry", "Sweet", "Pine"],
    effects: ["Uplifted", "Creative", "Relaxed"], downsides: [],
    trichomes: { ratio: { clear: 10, amber: 10 }, heads: "intact", coverage: "average", head_size: "medium" },
    notes: "Second half ounce. Packed under three weeks ago and it shows, more blueberry than the first one." },
  checkins: [{ after: 21, overall: 8, trend: "same", method: "dry_herb_vape", setup: "Dry herb vape, 185°C",
    aromas: ["Berry", "Pine"], tastes: ["Berry", "Sweet"], effects: ["Uplifted", "Creative"],
    note: "Split into two small jars this time. Still fresh three weeks in." }],
});

const tc3 = item("tc3", {
  strain_name: "Tropicana Cookies", lineage: "GSC × Tangie", sativa_pct: 70,
  grower: "Petit Lot", dispensary: SHOP_B, price: 39.99, date_kind: "harvest", batch_code: "PL-TC-19",
  thc_pct: 27.8, cbg_pct: 0.9,
  terpenes: { Limonene: 1.04, Caryophyllene: 0.56, Linalool: 0.22, Myrcene: 0.21, Humulene: 0.15, Farnesene: 0.11, Pinene: 0.06 },
}, {
  bought: 12, keep: 1.3, packed: 36,
  nose: { aromas: ["Citrus: Tangerine", "Sweet: Candy"], note: "Orange soda." },
  review: { after: 2, overall: 9.5, flavor: 10, potency: 8.5, smooth: 9, burn: 9, bag: 9.5, value: 8.5,
    aromas: ["Citrus: Tangerine", "Citrus: Zest / Peel", "Sweet: Candy", "Gassy"], tastes: ["Citrus: Orange", "Sweet: Candy", "Creamy"],
    effects: ["Uplifted", "Creative", "Euphoric"], downsides: ["Dry Mouth"],
    trichomes: frosty(10, 5, "intact", "large"),
    notes: "Loud tangerine the second the lid comes off, and it tastes the way it smells. Over 1% limonene on the label." },
  checkins: [
    { after: 6, overall: 9.5, trend: "same", method: "dry_herb_vape", setup: "Dry herb vape, 185°C",
      aromas: ["Citrus: Tangerine", "Sweet"], tastes: ["Citrus: Orange", "Sweet"], effects: ["Uplifted", "Creative"],
      moments: [["2 min", "First draw is pure orange peel."], ["10 min", "Head up, good mood."], ["40 min", "Still tastes of citrus on the last draw."]],
      note: "Still loud a week in." },
    { after: 11, overall: 9, trend: "same", method: "bong", aromas: ["Citrus", "Gassy"], tastes: ["Citrus", "Spicy"],
      effects: ["Uplifted", "Relaxed"], note: "The bong flattens the citrus a little. Keep this one for the vape." },
  ],
  notes: [{ after: 3, body: "Best in the dry herb vape at 185°C. Third buy of this strain, second from Petit Lot." }],
});

const pm = item("pm", {
  strain_name: "Permanent Marker", lineage: "Biscotti × Jealousy × Sherb Bx", sativa_pct: 45,
  grower: "Cinder & Fern", dispensary: SHOP_B, price: 44.99, batch_code: "CF-PM-204",
  thc_pct: 29.3, cbg_pct: 1.0, terpenes: { Caryophyllene: 0.81, Limonene: 0.72, Linalool: 0.41, Humulene: 0.22, Myrcene: 0.2 },
}, {
  bought: 6, keep: 2.1, packed: 22,
  nose: { aromas: ["Gassy: Sharp / Pungent", "Floral: Perfumed", "Sweet: Candy"], note: "Soap, gas and candy. Strange and very strong." },
  review: { after: 2, overall: 9, flavor: 9, potency: 9.5, smooth: 8, burn: 8.5, bag: 10, value: 7.5,
    aromas: ["Gassy: Sharp / Pungent", "Floral: Perfumed", "Sweet: Candy", "Spicy"], tastes: ["Gassy", "Floral", "Creamy: Gelato / Custard"],
    effects: ["Euphoric", "Relaxed", "Giggly"], downsides: ["Dry Eyes"],
    trichomes: frosty(5, 10, "intact", "large"),
    notes: "Nearly black buds covered in heads. Hits harder than the number on the label." },
});

// Bought yesterday, both still sealed
const lcg = item("lcg", {
  strain_name: "Lemon Cherry Gelato", lineage: "Sunset Sherbet × GSC", sativa_pct: 50,
  grower: "Cinder & Fern", dispensary: SHOP_B, price: 42.99, batch_code: "CF-LCG-077",
  thc_pct: 28.4, total_terps_pct: 2.6, terpenes: { Limonene: 0, Caryophyllene: 0, Linalool: 0 },
}, {
  bought: 1, sealed: true, packed: 20,
  nose: { aromas: ["Citrus: Lemon", "Berry: Cherry", "Creamy"], note: "Cracked the seal for a sniff: lemon candy and cherry." },
});

const af = item("af", {
  strain_name: "Animal Face", lineage: "Face Off OG × Animal Mints", sativa_pct: 70,
  grower: "Tamarack Hollow", dispensary: SHOP_B, price: 47.99, date_kind: "harvest", batch_code: "TH-AF-02",
  thc_pct: 29.6, cbg_pct: 1.2, terpenes: { Limonene: 0.74, Myrcene: 0.52, Caryophyllene: 0.47, Linalool: 0.18, Pinene: 0.09 },
}, { bought: 1, sealed: true, packed: 45 });

/** Finished jars, in the order they were bought. The history is as long as it takes to smoke them. */
const FLOWER_HISTORY = [pk1, jh, gmo1, tc1, wc, bd1, tc2, gth, gb, tangie, gmo2, lav, sd, cuban];
const FLOWER_OPEN = [pk2, bd2, tc3, pm];

// ---- Concentrates

const badder = item("badder", {
  strain_name: "GMO Cookies", lineage: "Chemdawg × GSC", strain_type: "indica", sativa_pct: 10,
  category: "concentrate", concentrate_kind: "badder", grower: "Double Boiler", dispensary: SHOP_A,
  initial_amount: 1, price: 34.99, batch_code: "DB-5512",
  thc_pct: 73.2, terpenes: { Caryophyllene: 1.5, Limonene: 0.9, Myrcene: 0.8, Humulene: 0.4 },
}, {
  packed: 96, flaws: ["Runny", "Muted Terps"],
  nose: { aromas: ["Earthy", "Gassy"], note: "Soupy when I opened it. Stored warm somewhere." },
  review: { after: 3, overall: 6, flavor: 5, potency: 8, smooth: 6.5, burn: 6, bag: 4.5, value: 6,
    aromas: ["Earthy", "Gassy"], tastes: ["Earthy", "Spicy"], effects: ["Relaxed", "Sleepy"],
    downsides: ["Muted Terps", "Harsh Smoke"], again: false,
    notes: "Does the job, tastes of very little. None of the garlic the flower has." },
});

const papaya = item("papaya", {
  strain_name: "Papaya", lineage: "Citral #13 × Ice #2", strain_type: "indica", sativa_pct: 20,
  category: "concentrate", concentrate_kind: "live_rosin", grower: "Greywacke Hashworks", dispensary: SHOP_B,
  initial_amount: 1, price: 59.99, batch_code: "GW-R-0318",
  thc_pct: 76.4, cbg_pct: 2.1, terpenes: { Myrcene: 2.4, Limonene: 1.6, Caryophyllene: 1.1, Ocimene: 0.6, Linalool: 0.4 },
}, {
  packed: 23,
  nose: { aromas: ["Tropical: Papaya", "Tropical: Mango", "Sweet"], note: "Ripe mango. Kept cold at the shop, which helps." },
  review: { after: 2, overall: 9.5, flavor: 10, potency: 9, smooth: 9.5, burn: 9.5, bag: 9, value: 8,
    aromas: ["Tropical: Papaya", "Tropical: Mango", "Sweet", "Skunky"], tastes: ["Tropical: Mango", "Sweet", "Creamy"],
    effects: ["Euphoric", "Relaxed", "Giggly"], downsides: [],
    notes: "Ripe mango and papaya, a little funk at the end. Low-temperature dabs only, it melts to nothing." },
  checkins: [{ after: 9, overall: 9.5, trend: "same", method: "dab", setup: "E-rig, 250°C",
    aromas: ["Tropical", "Sweet"], tastes: ["Tropical: Mango", "Creamy"], effects: ["Euphoric", "Relaxed"],
    moments: [["1 min", "Mango first, then cream."], ["10 min", "Grinning at nothing."]],
    note: "Stays in the fridge between sessions." }],
});

const hash = item("hash", {
  strain_name: "Kush Mints", lineage: "Animal Mints × Bubba Kush", sativa_pct: 40,
  category: "concentrate", concentrate_kind: "hash", grower: "Greywacke Hashworks", dispensary: SHOP_B,
  initial_amount: 2, price: 31.99, batch_code: "GW-H-0907",
  thc_pct: 46.8, terpenes: { Caryophyllene: 0, Myrcene: 0, Humulene: 0 },
}, {
  bought: 27, keep: 0.7, packed: 60,
  nose: { aromas: ["Skunky: Hashy", "Spicy", "Mint"], note: "Old-school pressed hash smell with a cool edge." },
  review: { after: 3, overall: 8, flavor: 8, potency: 7.5, smooth: 8.5, burn: 9, bag: 8, value: 9,
    aromas: ["Skunky: Hashy", "Spicy: Clove", "Mint: Cooling", "Woody: Incense"], tastes: ["Skunky: Hashy", "Spicy", "Mint"],
    effects: ["Relaxed", "Clear-Headed"], downsides: [],
    notes: "Soft, bubbles on the bowl, incense and mint. Crumbled over flower it's the best value on the shelf." },
});

const guava = item("guava", {
  strain_name: "Strawberry Guava", lineage: "Strawberry Banana × Papaya", sativa_pct: 50,
  category: "concentrate", concentrate_kind: "live_rosin", grower: "Greywacke Hashworks", dispensary: SHOP_B,
  initial_amount: 1, price: 64.99, batch_code: "GW-R-0911",
  thc_pct: 78.9, cbg_pct: 1.8, terpenes: { Limonene: 2.1, Caryophyllene: 1.4, Myrcene: 1.2, Linalool: 0.7, Farnesene: 0.5 },
}, {
  bought: 9, keep: 0.5, packed: 17,
  nose: { aromas: ["Berry: Strawberry", "Tropical: Guava", "Sweet: Candy"], note: "Strawberry jam and something tropical." },
  review: { after: 2, overall: 9, flavor: 9.5, potency: 9, smooth: 9, burn: 9, bag: 9.5, value: 7.5,
    aromas: ["Berry: Strawberry", "Tropical: Guava", "Sweet: Candy", "Citrus"], tastes: ["Berry: Strawberry", "Tropical", "Creamy: Sweet Cream"],
    effects: ["Euphoric", "Uplifted", "Giggly"], downsides: [],
    notes: "Pale and wet. Not quite the Papaya, but close, and brighter." },
});

const CONC_HISTORY = [badder, papaya];
const CONC_OPEN = [hash, guava];

// ---- Carts (each one has its own amount left)

const cartSlh = item("cartSlh", {
  strain_name: "Super Lemon Haze", lineage: "Lemon Skunk × Super Silver Haze", strain_type: "sativa", sativa_pct: 80,
  category: "cart", cart_type: "510", concentrate_kind: "distillate", grower: "Hi-Line", dispensary: SHOP_A,
  initial_amount: 1, unit: "mL", price: 34.99, batch_code: "HL-D-4410",
  thc_pct: 84, terpenes: { Limonene: 3.2, Terpinolene: 1.6, Caryophyllene: 0.8, Pinene: 0.4 },
}, {
  bought: 116, until: 37, packed: 70, flaws: ["Air Bubbles", "Too Thick"],
  review: { after: 4, overall: 6.5, flavor: 6, potency: 8, smooth: 6, burn: 5.5, bag: 6, value: 7,
    aromas: ["Citrus: Lemon", "Sweet: Candy"], tastes: ["Citrus: Lemon", "Sweet: Candy"], effects: ["Uplifted", "Focused"],
    downsides: ["Short-Lived", "Harsh Smoke"], again: false,
    notes: "Lemon candy, clearly added terpenes. Needs a pre-heat to move the oil, and it clogged near the end." },
});

const cartLinx = item("cartLinx", {
  strain_name: "Cuban Linx", lineage: "TK Skunk × Trigerian", strain_type: "sativa", sativa_pct: 85,
  category: "cart", cart_type: "aio", concentrate_kind: "live_rosin", grower: "Marrow Lake", dispensary: SHOP_A,
  initial_amount: 0.5, unit: "mL", price: 44.99, batch_code: "ML-RC-011",
  thc_pct: 78.5, terpenes: { Terpinolene: 3.8, Ocimene: 1.4, Pinene: 1.1, Limonene: 0.9 },
}, {
  bought: 33, packed: 18,
  review: { after: 3, overall: 9, flavor: 9.5, potency: 8.5, smooth: 9, burn: 9, bag: 9, value: 7.5,
    aromas: ["Citrus: Lemon", "Pine", "Floral"], tastes: ["Citrus: Lemon", "Pine", "Sweet"],
    effects: ["Focused", "Euphoric", "Clear-Headed"], downsides: [],
    notes: "Tastes like the flower. Ceramic coil, clean pull on the low setting, no clogs so far." },
});

// ---- Ingestibles

const gummies1 = item("gummies1", {
  product_name: "Sour Cherry Gummies", strain_name: "", strain_type: null, category: "edible", ingestible_kind: "edible",
  grower: "Dimanche", dispensary: SHOP_A, initial_amount: 10, unit: "mg", pieces_total: 2, price: 5.99, batch_code: "DM-1107",
}, {
  bought: 58, packed: 80, flaws: ["Melted / Stuck"], doses: [[57, 21, 1], [50, 20, 1]],
  review: { after: 2, overall: 7, flavor: 8, potency: 7, smooth: 8, burn: 0, bag: 5, value: 7.5,
    aromas: [], tastes: ["Berry: Cherry", "Sour: Tart"], effects: ["Relaxed", "Giggly"], downsides: [], again: true,
    notes: "Good tart cherry, about 50 minutes to come on. The two pieces had fused into one in the pouch." },
});

const gummies2 = item("gummies2", {
  product_name: "Sour Cherry Gummies", strain_name: "", strain_type: null, category: "edible", ingestible_kind: "edible",
  grower: "Dimanche", dispensary: SHOP_A, initial_amount: 10, unit: "mg", pieces_total: 2, price: 5.99, batch_code: "DM-1264",
}, { bought: 30, packed: 25, doses: [[29, 20, 1], [22, 21, 1]] });

const chews = item("chews", {
  product_name: "Raspberry Rosin Chews", strain_name: "Pink Kush", strain_type: "indica", category: "edible", ingestible_kind: "edible",
  grower: "Greywacke Hashworks", dispensary: SHOP_B, initial_amount: 10, unit: "mg", pieces_total: 2, price: 8.99, batch_code: "GW-E-0220",
  terpenes: { Myrcene: 0, Caryophyllene: 0 },
}, {
  bought: 10, packed: 30, doses: [[8, 21, 1]],
  review: { after: 3, overall: 9, flavor: 9, potency: 9, smooth: 9, burn: 0, bag: 9, value: 7.5,
    aromas: ["Berry: Raspberry"], tastes: ["Berry: Raspberry", "Earthy"], effects: ["Relaxed", "Sleepy", "Couch-Lock"], downsides: [],
    notes: "Real raspberry with a bit of hash behind it. Feels heavier than a 5 mg distillate gummy." },
});

const drops = item("drops", {
  product_name: "Nightcap Drops", strain_name: "", strain_type: "indica", category: "edible", ingestible_kind: "tincture",
  grower: "Dimanche", dispensary: SHOP_A, initial_amount: 30, unit: "mL", pieces_total: null, price: 32.99, batch_code: "DM-T-0088",
  cbd_pct: null,
}, {
  bought: 44, packed: 50,
  notes: [{ after: 6, body: "1 mL under the tongue half an hour before bed. Subtle, but I sleep through." }],
});

// ------------------------------------------------------- sessions, worked backwards

const DOSE = { dry_herb_vape: 0.12, bong: 0.2, joint: 0.5, dab: 0.05, hash: 0.1 };
const MIX = { flower: 0.14, rosin: 0.04 };

/** Friday night and the weekend are the heavy days, by the real calendar on the day the pack is built. */
const dayKind = (d) => ["sun", "week", "week", "week", "week", "fri", "sat"][at(d, 12).getDay()];
const SESSIONS_PER_DAY = { week: [2, 3, 3, 3, 4, 4], fri: [4, 4, 5, 5, 6], sat: [5, 6, 6, 7], sun: [3, 4, 4, 5] };
const HOURS = {
  week: { 7: 0.3, 12: 0.6, 13: 0.3, 17: 1, 18: 2, 19: 3, 20: 4, 21: 4.5, 22: 3.5, 23: 2 },
  fri: { 12: 0.5, 17: 1.5, 18: 2, 19: 3, 20: 4, 21: 4.5, 22: 4.5, 23: 4 },
  sat: { 10: 0.6, 11: 1, 12: 1, 13: 1.2, 14: 1.5, 15: 1.5, 16: 1.5, 17: 1.5, 18: 2, 19: 2.5, 20: 3.5, 21: 4, 22: 4, 23: 3.5 },
  sun: { 10: 0.8, 11: 1.2, 12: 1, 13: 1.2, 14: 1.5, 15: 1.5, 16: 1.5, 17: 1.5, 18: 2, 19: 2.5, 20: 3.5, 21: 3.5, 22: 2.5, 23: 1 },
};
/** Away for five days: nothing logged. */
const isAway = (d) => d >= 88 && d <= 92;

function sessionTimes(d) {
  if (isAway(d)) return [];
  const kind = dayKind(d);
  const n = chance(0.04) ? 1 : pick(SESSIONS_PER_DAY[kind]);
  const hours = Object.entries(HOURS[kind]);
  const out = [];
  for (let guard = 0; out.length < n && guard < 200; guard++) {
    const hour = Number(pickWeighted(hours, ([, w]) => w)[0]);
    const minute = Math.floor(rnd() * 60);
    const mins = hour * 60 + minute;
    if (out.some((m) => Math.abs(m - mins) < 35)) continue;
    out.push(mins);
  }
  return out.sort((a, b) => b - a); // latest first: the history is built backwards
}

const events = [];
/** A pooled jar being worked back to full. `left` is what its sessions still have to account for. */
const openJar = (it, left) => ({ it, left, fixed: it.bought != null });

const flowerQueue = [...FLOWER_HISTORY];
const concQueue = [...CONC_HISTORY];
let flowerRot = FLOWER_OPEN.map((it) => openJar(it, it.def.initial_amount - it.keep));
let concRot = CONC_OPEN.map((it) => openJar(it, it.def.initial_amount - it.keep));
const cartUsed = new Map();

function refill(rot, queue, target) {
  while (rot.length < target && queue.length > 0) {
    const it = queue.pop();
    rot.push(openJar(it, it.def.initial_amount));
  }
}

/** Takes one dose out of a jar. Returns the amount, or 0 when the jar can't cover it. */
function take(jar, dose, when) {
  let amount = dose;
  if (jar.fixed) {
    if (jar.left < dose) return 0;
  } else if (jar.left - dose < dose * 0.45) {
    amount = jar.left; // the last of the jar goes in one bowl
  }
  amount = round3(amount);
  jar.left = round3(jar.left - amount);
  if (!jar.it.emptyAt && !jar.fixed) jar.it.emptyAt = new Date(when.getTime() + 60_000);
  return amount;
}

/** A finished jar that is back to full was bought just before this session. */
function settle(rot, when, d) {
  for (const jar of rot) {
    if (jar.fixed || jar.left > 0.0005) continue;
    jar.done = true;
    jar.it.buyAt = when.getHours() >= 12 ? new Date(when.getTime() - (70 + Math.floor(rnd() * 80)) * 60_000) : at(d + 1, 18, 10 + Math.floor(rnd() * 40));
  }
  return rot.filter((j) => !j.done);
}

function available(rot, d, hour) {
  // A jar with a set purchase day is only around from that evening on
  return rot.filter((j) => !j.fixed || d < j.it.bought || (d === j.it.bought && hour >= 18));
}

function flowerMethod(hour, kind) {
  if (hour < 17) return kind === "week" ? "dry_herb_vape" : chance(0.1) ? "joint" : "dry_herb_vape";
  if ((kind === "sat" || kind === "fri") && chance(0.08)) return "joint";
  return chance(0.36) ? "bong" : "dry_herb_vape";
}

function pickFlower(d, hour, dose) {
  const pool = available(flowerRot, d, hour).filter((j) => !j.fixed || j.left >= dose);
  if (pool.length === 0) return null;
  const want = hour < 17 ? "day" : hour >= 21 ? "night" : "any";
  return pickWeighted(pool, (j) => {
    const fits = lean(j.it) === want ? 2.6 : lean(j.it) === "any" ? 1.3 : 1;
    // A jar gets reached for more in its first ten days
    const isNew = j.fixed && j.it.bought - d <= 10 ? 2 : 1;
    return Math.sqrt(j.it.def.initial_amount) * fits * isNew;
  });
}

const MIX_NOTES = ["Rosin on top of a half chamber", "Sandwich chamber, 195°C", "Fruit bomb vape bowl", ""];
let historyStart = null;

for (let d = 0; d < 400 && !historyStart; d++) {
  // Jars with a set purchase day drop out once the walk back passes that day
  for (const rot of [flowerRot, concRot]) {
    for (const jar of rot) {
      if (jar.fixed && d > jar.it.bought) jar.done = true;
    }
  }
  flowerRot = flowerRot.filter((j) => !j.done);
  concRot = concRot.filter((j) => !j.done);

  const kind = dayKind(d);
  for (const mins of sessionTimes(d)) {
    refill(flowerRot, flowerQueue, 3);
    refill(concRot, concQueue, 2);
    if (flowerRot.length === 0) {
      historyStart = at(d, Math.floor(mins / 60), mins % 60);
      break;
    }
    const hour = Math.floor(mins / 60);
    const when = at(d, hour, mins % 60);

    // The cart goes out during the day; at home it's flower or a dab
    const cart = [cartLinx, cartSlh].find((c) => d <= c.bought && d >= (c.until ?? 0) && !(d === c.bought && hour < 18));
    if (cart && chance(hour < 17 ? (kind === "week" ? 0.6 : 0.18) : 0.05)) {
      const count = pick([1, 2, 2, 3]);
      const amount = round3(count * 0.005);
      const used = cartUsed.get(cart) ?? 0;
      if (used + amount <= cart.def.initial_amount - 0.06) {
        cartUsed.set(cart, used + amount);
        events.push({ t: when, kind: "hit", it: cart, method: "cart", count });
        continue;
      }
    }

    const concs = available(concRot, d, hour);
    if (hour >= 19 && concs.length > 0 && chance(0.05)) {
      const rosin = concs.find((j) => j.it.def.concentrate_kind === "live_rosin" && j.left - MIX.rosin >= 0.03);
      const jar = pickFlower(d, hour, MIX.flower);
      if (rosin && jar && jar.left - MIX.flower >= 0.07) {
        take(jar, MIX.flower, when);
        take(rosin, MIX.rosin, when);
        events.push({ t: when, kind: "mix", flower: jar.it, conc: rosin.it, note: pick(MIX_NOTES) });
        flowerRot = settle(flowerRot, when, d);
        concRot = settle(concRot, when, d);
        continue;
      }
    }
    if (concs.length > 0 && chance(hour >= 19 ? 0.2 : kind !== "week" && hour >= 15 ? 0.08 : 0)) {
      const jar = pickWeighted(concs, (j) => (j.it.def.concentrate_kind === "hash" ? 1.5 : 2));
      const method = jar.it.def.concentrate_kind === "hash" ? "hash" : "dab";
      const amount = take(jar, DOSE[method], when);
      if (amount > 0) {
        events.push({ t: when, kind: "hit", it: jar.it, method, amount });
        concRot = settle(concRot, when, d);
        continue;
      }
    }

    const method = flowerMethod(hour, kind);
    const jar = pickFlower(d, hour, DOSE[method]);
    if (!jar) continue;
    const amount = take(jar, DOSE[method], when);
    events.push({ t: when, kind: "hit", it: jar.it, method, amount });
    flowerRot = settle(flowerRot, when, d);
  }
}
if (!historyStart) throw new Error("The flower history never ran out. Check the jar list.");
const historyDays = daysAgoOf(historyStart);

// A concentrate that was not worked back to full by the start of the history was simply bought then
for (const jar of concRot) {
  if (!jar.fixed && !jar.it.buyAt) {
    console.warn(`  note: ${jar.it.key} still had ${jar.left} g unaccounted for at the start of the history`);
    jar.it.buyAt = new Date(historyStart.getTime() + 3_600_000);
  }
}
for (const it of concQueue) console.warn(`  note: ${it.key} never came up and is left out`);

// Buys with a set day
for (const it of ITEMS) {
  if (it.bought != null) it.buyAt = at(it.bought, 16, 15 + Math.floor(rnd() * 40));
  if (it.until != null) it.emptyAt = at(it.until - 1, 18, 30);
}
// Edible pieces, and a dropper of tincture some nights before bed
for (const it of [gummies1, gummies2, chews]) {
  for (const [d, hour, count] of it.doses) events.push({ t: at(d, hour, 10 + Math.floor(rnd() * 40)), kind: "hit", it, method: "edible", count });
  const last = it.doses[it.doses.length - 1];
  if (it.doses.reduce((s, x) => s + x[2], 0) >= it.def.pieces_total) it.emptyAt = at(last[0], last[1] + 1, 0);
}
for (let d = drops.bought - 1; d >= 0; d--) {
  if (!isAway(d) && chance(0.24)) events.push({ t: at(d, 23, 20 + Math.floor(rnd() * 35)), kind: "hit", it: drops, method: "tincture" });
}

for (const it of ITEMS) {
  if (!it.buyAt || concQueue.includes(it)) continue;
  events.push({ t: it.buyAt, kind: "buy", it });
  if (it.emptyAt) events.push({ t: it.emptyAt, kind: "empty", it });
}

// ------------------------------------------------- replay through the database

const ORDER = { buy: 0, hit: 1, mix: 1, empty: 2 };
events.sort((a, b) => a.t - b.t || ORDER[a.kind] - ORDER[b.kind]);

const stampHit = sql.prepare("UPDATE hits SET logged_at = ? WHERE id = ?");
const stampMix = sql.prepare("UPDATE hits SET logged_at = ? WHERE mix_group_id = ?");
const stampBatch = sql.prepare("UPDATE batches SET created_at = ? WHERE id = ?");

for (const ev of events) {
  const iso = ev.t.toISOString();
  if (ev.kind === "buy") {
    const { it } = ev;
    const def = it.def;
    const listed = def.terpenes && !Array.isArray(def.terpenes) ? def.terpenes : null;
    const sum = listed ? Object.values(listed).reduce((a, b) => a + b, 0) : 0;
    const packedOn = new Date(ev.t.getTime() - it.packed * 86_400_000);
    it.batch = db.createBatch({
      ...base,
      ...def,
      purchase_date: ymdOf(ev.t),
      harvest_date: ymdOf(packedOn),
      terpenes: listed ? terps(listed) : [],
      // Labels print a total a little above the sum of the terpenes they name
      total_terps_pct: def.total_terps_pct ?? (sum > 0 ? Math.round(sum * 1.07 * 100) / 100 : null),
      bud_flaws: it.flaws ?? [],
    });
    stampBatch.run(iso, it.batch.id);
  } else if (ev.kind === "hit") {
    const input = { batch_id: ev.it.batch.id, method: ev.method };
    if (ev.amount != null) input.amount = ev.amount;
    if (ev.count != null) input.count = ev.count;
    stampHit.run(iso, db.logHit(input).hit.id);
  } else if (ev.kind === "mix") {
    const res = db.logHit({
      mix: {
        flower_batch_id: ev.flower.batch.id, flower_amount: MIX.flower,
        concentrate_batch_id: ev.conc.batch.id, concentrate_kind: "live_rosin", concentrate_amount: MIX.rosin,
        method: "dry_herb_vape", note: ev.note,
      },
    });
    stampMix.run(iso, res.hit.mix_group_id);
  } else {
    db.markBatchEmpty(ev.it.batch.id);
  }
}
db.pinBatch(tc3.batch.id);

// ------------------------------------------------------------------ journal

const stampReview = sql.prepare("UPDATE reviews SET created_at = ?, updated_at = ? WHERE id = ?");
const stampCheckin = sql.prepare("UPDATE checkins SET created_at = ? WHERE id = ?");
const stampNote = sql.prepare("UPDATE notes SET created_at = ?, updated_at = ? WHERE id = ?");
const latest = new Date(NOW.getTime() - 20 * 60_000);

/** A time `after` days from the purchase, never later than a little before now. */
function journalTime(it, after, hour, label) {
  const b = it.buyAt;
  let t = new Date(b.getFullYear(), b.getMonth(), b.getDate() + after, hour, 5 + Math.floor(rnd() * 50));
  if (t <= b) t = new Date(b.getTime() + 45 * 60_000);
  if (t > latest) {
    console.warn(`  note: ${it.key} ${label} would land in the future; moved to just now`);
    t = latest;
  }
  if (it.emptyAt && t.getTime() > it.emptyAt.getTime() + 2 * 86_400_000) {
    console.warn(`  note: ${it.key} ${label} is dated ${Math.round((t - it.emptyAt) / 86_400_000)} days after the jar was finished`);
  }
  return t.toISOString();
}

function writeReview(it, r, label = "") {
  const saved = db.upsertReview({
    batch_id: it.batch.id, create_new: true, label,
    overall_rating: r.overall, flavor_score: r.flavor, potency_score: r.potency, smoothness_score: r.smooth,
    burn_score: r.burn, bag_appeal_score: r.bag, value_score: r.value,
    effects: r.effects, aromas: r.aromas, flavors: r.tastes, negatives: r.downsides ?? [],
    trichomes: r.trichomes ?? null,
    would_buy_again: r.again ?? r.overall >= 8, notes: r.notes,
  });
  const iso = journalTime(it, r.after, r.hour ?? 21, "review");
  stampReview.run(iso, iso, saved.id);
}

for (const it of ITEMS) {
  if (!it.batch) continue;
  if (it.nose) {
    const c = db.addCheckin({ batch_id: it.batch.id, entry_kind: "nose", overall_rating: 0, aromas: it.nose.aromas, tastes: [], note: it.nose.note });
    stampCheckin.run(journalTime(it, 0, 0, "first nose"), c.id);
  }
  if (it.review) writeReview(it, it.review);
  for (const c of it.checkins ?? []) {
    const saved = db.addCheckin({
      batch_id: it.batch.id, entry_kind: "sesh", overall_rating: c.overall, trend: c.trend, method: c.method ?? "",
      setup_note: c.setup ?? "", aromas: c.aromas, tastes: c.tastes, effects: c.effects ?? [], negatives: c.downsides ?? [],
      moments: (c.moments ?? []).map(([time, text]) => ({ time, text })), note: c.note ?? "",
    });
    stampCheckin.run(journalTime(it, c.after, c.hour ?? 20, "check-in"), saved.id);
  }
  for (const n of it.notes ?? []) {
    const saved = db.addNote({ batch_id: it.batch.id, body: n.body });
    const iso = journalTime(it, n.after, 22, "note");
    stampNote.run(iso, iso, saved.id);
  }
}

// What I think of the strain, apart from any one jar
function strainVerdict(it, after, v, noteBody) {
  db.saveStrainReview(it.batch.strain_id, v);
  const iso = journalTime(it, after, 22, "strain verdict");
  sql.prepare("UPDATE strain_reviews SET updated_at = ? WHERE strain_id = ?").run(iso, it.batch.strain_id);
  if (noteBody) {
    const saved = db.addNote({ strain_id: it.batch.strain_id, body: noteBody });
    stampNote.run(iso, iso, saved.id);
  }
}

strainVerdict(tc3, 4, {
  overall_rating: 9.5, rebuy_tier: "staple", would_buy_again: true, time_of_day: ["Daytime", "Afternoon"],
  aromas: ["Citrus: Tangerine", "Sweet: Candy"], flavors: ["Citrus: Orange", "Sweet"],
  effects: ["Uplifted", "Creative"], negatives: ["Dry Mouth"],
  notes: "When it's fresh it's the best daytime jar I know. Fades fast once the jar has been open a while.",
}, "Petit Lot's cut is the one to buy. The Lowtide batch was a different, earthier plant.");
strainVerdict(gmo2, 5, {
  overall_rating: 9.5, rebuy_tier: "rebuy", would_buy_again: true, time_of_day: ["Evening", "Nightcap"],
  aromas: ["Garlic / Funk: Garlic / GMO", "Gassy: Diesel"], flavors: ["Garlic / Funk", "Spicy: Black Pepper"],
  effects: ["Relaxed", "Sleepy", "Hungry"], negatives: ["Dry Mouth"],
  notes: "Don't judge it by the old dry jar. Fresh, it's a ten for flavour and stronger than anything else here.",
});
strainVerdict(bd2, 5, {
  overall_rating: 8, rebuy_tier: "staple", would_buy_again: true, time_of_day: ["Daytime", "Afternoon", "Evening"],
  aromas: ["Berry: Blueberry", "Pine"], flavors: ["Berry: Blueberry", "Sweet"],
  effects: ["Uplifted", "Creative", "Relaxed"], negatives: [],
  notes: "Never the best jar on the shelf, always a good one. Buy the half ounce and split it into small jars.",
});
strainVerdict(pk2, 4, {
  overall_rating: 8.5, rebuy_tier: "grower", would_buy_again: true, time_of_day: ["Nightcap"],
  aromas: ["Gassy", "Earthy: Musky"], flavors: ["Earthy", "Gassy"],
  effects: ["Relaxed", "Sleepy", "Couch-Lock"], negatives: ["Dry Mouth"],
  notes: "The bedtime strain. Saltbox grows it better than Lowtide.",
});
strainVerdict(gb, 6, {
  overall_rating: 9, rebuy_tier: "rebuy", would_buy_again: true, time_of_day: ["Evening", "Nightcap"],
  aromas: ["Garlic / Funk", "Gassy"], flavors: ["Gassy", "Spicy: Black Pepper"],
  effects: ["Relaxed", "Euphoric"], negatives: ["Dry Mouth"],
  notes: "The sensible way to get GMO flavour. Buy it whenever the pack date is recent.",
});
strainVerdict(cuban, 6, {
  overall_rating: 9, rebuy_tier: "rebuy", would_buy_again: true, time_of_day: ["Morning", "Daytime"],
  aromas: ["Citrus: Lemon", "Pine"], flavors: ["Citrus: Lemon", "Pine"],
  effects: ["Focused", "Clear-Headed", "Euphoric"], negatives: [],
  notes: "Lemon and pine, clear head. Good as flower and as the rosin cart.",
});
strainVerdict(gth, 5, {
  overall_rating: 8, rebuy_tier: "rebuy", would_buy_again: true, time_of_day: ["Morning", "Daytime"],
  aromas: ["Pine: Sap / Resin", "Citrus: Lemon"], flavors: ["Pine", "Citrus"],
  effects: ["Uplifted", "Focused"], negatives: ["Anxious"],
  notes: "Small doses only. Too much and my heart races.",
});
strainVerdict(jh, 6, {
  overall_rating: 7, rebuy_tier: "pass", would_buy_again: false, time_of_day: ["Daytime"],
  aromas: ["Pine", "Herbal: Sage"], flavors: ["Pine", "Herbal"],
  effects: ["Focused", "Clear-Headed"], negatives: ["Short-Lived"],
  notes: "Pleasant and gone in an hour. Cuban Linx does the same job better.",
});
strainVerdict(papaya, 5, {
  overall_rating: 9.5, rebuy_tier: "staple", would_buy_again: true, time_of_day: ["Evening"],
  aromas: ["Tropical: Papaya", "Tropical: Mango"], flavors: ["Tropical: Mango", "Creamy"],
  effects: ["Euphoric", "Relaxed"], negatives: [],
  notes: "The rosin to measure the others against.",
});

// ------------------------------------------------------------------ done

fs.writeFileSync(path.join(outRoot, "terpjar-sample.json"), db.exportJson());

const count = (t) => sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
const sessions = sql.prepare("SELECT COUNT(*) AS n FROM (SELECT 1 FROM hits GROUP BY COALESCE(mix_group_id, id))").get().n;
const pools = db.getPools();
const a = db.computeAnalytics();
const spent = sql.prepare("SELECT SUM(price) AS s FROM batches").get().s;
console.log(`Sample pack: ${path.join(outRoot, "terpjar-sample.json")}`);
console.log(
  `  ${historyDays} days of history · ${count("strains")} strains, ${count("batches")} buys, ${count("reviews")} reviews, ` +
    `${count("checkins")} check-ins, ${count("notes")} notes, ${sessions} sessions (${count("hits")} hit rows)`,
);
console.log(
  `  on hand: ${pools.flower.remaining_amount} g flower in ${pools.flower.active_batch_count} jars, ` +
    `${pools.concentrate.remaining_amount} g concentrate in ${pools.concentrate.active_batch_count}`,
);
console.log(
  `  pace: ${a.burn_rate.avg_hits_per_day_7d.toFixed(1)}/day over 7 days, ${a.burn_rate.avg_hits_per_day_30d.toFixed(1)}/day over 30 · ` +
    `${a.burn_rate.avg_grams_per_day_30d.toFixed(2)} g/day · ${Math.round(a.potency.thc_mg_per_day_30d)} mg THC/day · ` +
    `$${a.burn_rate.avg_cost_per_rip.toFixed(2)}/hit · $${spent.toFixed(0)} spent, $${a.burn_rate.total_spent_30d.toFixed(0)} in the last 30 days`,
);
db.close();
