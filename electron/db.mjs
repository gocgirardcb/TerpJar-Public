import crypto from "node:crypto";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isValidPhotoFilename } from "./photos.mjs";

export function isValidPort(port) {
  return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

export class ValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "ValidationError";
    this.statusCode = statusCode;
  }
}

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = "NotFoundError";
    this.statusCode = 404;
  }
}

export const ALLOWED_STRAIN_TYPES = new Set(["indica", "sativa", "hybrid", "cbd"]);
export const ALLOWED_CATEGORIES = new Set(["flower", "concentrate", "cart", "edible"]);
export const KIND_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FORBIDDEN_IDS = new Set(["__proto__", "constructor", "prototype"]);

export function isSafeSlug(id) {
  return typeof id === "string" && KIND_ID_RE.test(id) && !FORBIDDEN_IDS.has(id);
}

function assertKindSlug(val, fieldName) {
  const s = val == null ? "" : String(val).trim();
  if (s === "") return "";
  if (!isSafeSlug(s)) {
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  return s;
}

export const DEFAULT_CONCENTRATE_KINDS = [
  { id: "live_rosin", label: "Live Rosin" },
  { id: "hash_rosin", label: "Hash Rosin" },
  { id: "live_resin", label: "Live Resin" },
  { id: "hash", label: "Hash" },
  { id: "badder", label: "Badder / Budder" },
  { id: "shatter", label: "Shatter / Wax" },
  { id: "diamonds", label: "Diamonds / Sauce" },
  { id: "distillate", label: "Distillate" },
];

export const DEFAULT_INGESTIBLE_KINDS = [
  { id: "edible", label: "Edible", non_piece: false },
  { id: "capsule", label: "Capsule", non_piece: false },
  { id: "tincture", label: "Tincture", non_piece: true },
  { id: "rso", label: "RSO", non_piece: true },
];

export const DEFAULT_CONDITION_TAGS_BY_CATEGORY = {
  flower: [
    "Too Dry",
    "Too Wet",
    "Hay Smell",
    "Mold",
    "Oxidized",
    "Old / Stale",
    "Seeds / Stems",
    "Poor Trim",
  ],
  concentrate: [
    "Sulfur Taste",
    "Runny",
    "Old / Stale",
    "Muted Terps",
    "Dry / Crumbly",
    "Dark / Oxidized",
    "Dirty Melt",
    "Solvent / Harsh",
  ],
  cart: [
    "Bad Tech",
    "Too Thick",
    "Air Bubbles",
    "Clogged",
    "Leaking",
    "Burnt Coil",
    "Old / Oxidized",
    "Muted Terps",
  ],
  edible: [
    "Stale / Hard",
    "Melted / Stuck",
    "Uneven Dosing",
    "Bad Texture",
    "Weedy Aftertaste",
    "Artificial Taste",
    "Separated / Cloudy",
    "Sticky / Leaky Pack",
  ],
};

export function hasConcentrateKind(category) {
  return category === "concentrate" || category === "cart";
}

const LEGACY_INGESTIBLE_LABELS = {
  gummies: "Gummies",
  chocolate: "Chocolate / Baked",
  capsules: "Capsules / Softgels",
  oil: "Oil / Drops",
  drink: "Drink",
};

export const DEFAULT_MIX_PRESETS = [
  {
    id: "live_rosin_herb",
    label: "Live Rosin + Dry Herb",
    flower_batch_id: null,
    flower_amount: 0.14,
    concentrate_batch_id: null,
    concentrate_kind: "live_rosin",
    concentrate_amount: 0.04,
    method: "dry_herb_vape",
  },
  {
    id: "hash_herb",
    label: "Hash + Dry Herb",
    flower_batch_id: null,
    flower_amount: 0.16,
    concentrate_batch_id: null,
    concentrate_kind: "hash",
    concentrate_amount: 0.07,
    method: "pipe",
  },
  {
    id: "hash_hole",
    label: "Hash Hole Joint",
    flower_batch_id: null,
    flower_amount: 0.5,
    concentrate_batch_id: null,
    concentrate_kind: "hash_rosin",
    concentrate_amount: 0.15,
    method: "joint",
  },
];

export const POOLED_CATEGORIES = new Set(["flower", "concentrate"]);
export const ALLOWED_UNITS = new Set(["g", "mL", "mg"]);
export const ALLOWED_STATUSES = new Set(["active", "empty", "archived"]);
export const ALLOWED_METHODS = new Set([
  "bong",
  "joint",
  "blunt",
  "pipe",
  "dry_herb_vape",
  "dab",
  "dab_pen",
  "hash",
  "conc_vape",
  "cart",
  "disposable",
  "cart_bubbler",
  "edible",
  "drink",
  "capsules",
  "tincture",
  "rso",
]);

export const CATEGORY_BUILTIN_METHODS = {
  flower: ["bong", "joint", "blunt", "pipe", "dry_herb_vape"],
  concentrate: ["dab", "dab_pen", "hash", "conc_vape"],
  cart: ["cart", "disposable", "cart_bubbler"],
  edible: ["edible", "drink", "capsules", "tincture", "rso"],
};

export const ALLOWED_THEMES = new Set(["system", "light", "dark"]);
export const ALLOWED_CURRENCIES = new Set(["$", "€", "£"]);

export const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MAX_IMPORT_ITEMS = 50_000;

export function defaultMethodsByCategory() {
  return {
    flower: ["bong", "joint", "blunt", "pipe", "dry_herb_vape"],
    concentrate: ["dab", "dab_pen", "hash", "conc_vape"],
    cart: ["cart", "disposable"],
    edible: ["edible", "drink", "capsules", "tincture", "rso"],
  };
}

export function defaultBuyDefaults() {
  return {
    default_category: "flower",
    strainless_categories: ["edible"],
    expand_full_spectrum: false,
    strainless_default_type: null,
    non_piece_edible_unit: "mL",
    show_flower_sections_on_edible: false,
    condition_categories: ["flower", "concentrate", "cart", "edible"],
  };
}

export function defaultConditionTagsByCategory() {
  return {
    flower: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.flower],
    concentrate: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.concentrate],
    cart: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.cart],
    edible: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.edible],
  };
}

export function defaultSettings() {
  return {
    theme: "dark",
    currency_symbol: "$",
    hotkey: "Ctrl+Shift+B",
    toast_on_hotkey: true,
    default_doses: {
      bong: 0.2,
      joint: 0.5,
      blunt: 0.75,
      pipe: 0.15,
      dry_herb_vape: 0.12,
      dab: 0.05,
      dab_pen: 0.03,
      hash: 0.1,
      conc_vape: 0.05,
      cart: 0.005,
      disposable: 0.005,
      cart_bubbler: 0.008,
      edible: 10.0,
      drink: 10.0,
      capsules: 10.0,
      tincture: 1.0,
      rso: 0.05,
    },
    custom_methods: [],
    methods_by_category: defaultMethodsByCategory(),
    concentrate_kinds: DEFAULT_CONCENTRATE_KINDS.map((k) => ({ ...k })),
    ingestible_kinds: DEFAULT_INGESTIBLE_KINDS.map((k) => ({ ...k })),
    condition_tags_by_category: defaultConditionTagsByCategory(),
    mix_presets: DEFAULT_MIX_PRESETS.map((p) => ({ ...p })),
    buy_defaults: defaultBuyDefaults(),
    tailscale_enabled: false,
    tailscale_port: 47830,
    tailscale_allowed_user: null,
  };
}

export function isPooledCategory(category) {
  return POOLED_CATEGORIES.has(category);
}

function kindLabelFrom(id, list, legacyMap = null) {
  if (!id) return "";
  const found = Array.isArray(list) ? list.find((k) => k.id === id) : null;
  if (found?.label) return found.label;
  if (legacyMap && legacyMap[id]) return legacyMap[id];
  return String(id)
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function poolLabelForCategory(
  category,
  concentrateKind = "",
  ingestibleKind = "",
  settings = null,
) {
  if (category === "concentrate") {
    if (concentrateKind) {
      const lbl = kindLabelFrom(
        concentrateKind,
        settings?.concentrate_kinds ?? DEFAULT_CONCENTRATE_KINDS,
      );
      return `${lbl} · Concentrate Stash`;
    }
    return "Mix / Concentrate Stash";
  }
  if (category === "flower") return "Mix / Flower Stash";
  if (category === "cart") {
    if (concentrateKind) {
      const lbl = kindLabelFrom(
        concentrateKind,
        settings?.concentrate_kinds ?? DEFAULT_CONCENTRATE_KINDS,
      );
      return `${lbl} · Vape Cart`;
    }
    return "Vape Cart";
  }
  if (category === "edible") {
    if (ingestibleKind) {
      return kindLabelFrom(
        ingestibleKind,
        settings?.ingestible_kinds ?? DEFAULT_INGESTIBLE_KINDS,
        LEGACY_INGESTIBLE_LABELS,
      );
    }
    return "Ingestible";
  }
  return "Stash";
}

export function batchDisplayLabel(batch) {
  if (!batch) return "";
  const prod = String(batch.product_name || "").trim();
  const strain = String(batch.strain_name || "").trim();
  if (prod && strain && prod.toLowerCase() !== strain.toLowerCase()) {
    return `${prod} (${strain})`;
  }
  return prod || strain;
}

function allowedMethodSet(settings) {
  const out = new Set(ALLOWED_METHODS);
  if (settings && Array.isArray(settings.custom_methods)) {
    for (const cm of settings.custom_methods) {
      if (cm && isSafeSlug(cm.id)) out.add(cm.id);
    }
  }
  return out;
}

function unitForMethod(method, settings) {
  if (
    method === "cart" ||
    method === "disposable" ||
    method === "cart_bubbler" ||
    method === "rso" ||
    method === "tincture"
  ) {
    return "mL";
  }
  if (method === "edible" || method === "drink" || method === "capsules") return "mg";
  if (ALLOWED_METHODS.has(method)) return "g";
  const cm = settings?.custom_methods?.find((x) => x.id === method);
  return cm && ALLOWED_UNITS.has(cm.unit) ? cm.unit : "g";
}

function categoryForMethod(method, settings = null) {
  switch (method) {
    case "dab":
    case "dab_pen":
    case "hash":
    case "conc_vape":
      return "concentrate";
    case "cart":
    case "disposable":
    case "cart_bubbler":
      return "cart";
    case "edible":
    case "drink":
    case "capsules":
    case "tincture":
    case "rso":
      return "edible";
    case "bong":
    case "joint":
    case "blunt":
    case "pipe":
    case "dry_herb_vape":
      return "flower";
    default: {
      const cm = settings?.custom_methods?.find((x) => x.id === method);
      if (cm && ["flower", "concentrate", "cart", "edible"].includes(cm.category)) {
        return cm.category;
      }
      if (settings?.methods_by_category) {
        for (const cat of ["flower", "concentrate", "cart", "edible"]) {
          const list = settings.methods_by_category[cat];
          if (Array.isArray(list) && list.includes(method)) return cat;
        }
      }
      const u = unitForMethod(method, settings);
      if (u === "mL") return "cart";
      if (u === "mg") return "edible";
      return "flower";
    }
  }
}

export function defaultMethodForCategory(category, settings = null) {
  const configured = settings?.methods_by_category?.[category];
  if (Array.isArray(configured) && configured.length > 0) {
    return configured[0];
  }
  switch (category) {
    case "concentrate":
      return "dab";
    case "cart":
      return "cart";
    case "edible":
      return "edible";
    default:
      return "bong";
  }
}

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function safeJsonParse(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function localDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cleanStr(val, maxLen, fallback = "") {
  if (val == null) return fallback;
  return String(val).trim().slice(0, maxLen);
}

function assertEnum(val, allowed, fallback, fieldName) {
  const s = val == null || String(val).trim() === "" ? fallback : String(val).trim();
  if (!allowed.has(s)) {
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  return s;
}

function assertFiniteNumber(val, min, max, fallback, fieldName) {
  if (val == null || val === "") {
    if (fallback !== undefined) return fallback;
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  return n;
}

function assertFiniteOptional(val, min, max, fieldName) {
  if (val == null || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  return n;
}

function assertOptionalInt(val, min, max, fieldName) {
  if (val == null || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`Invalid ${fieldName}.`);
  }
  return n;
}

function cleanStringArray(arr, maxItems = 50, maxLen = 60) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr.slice(0, maxItems)) {
    const s = cleanStr(item, maxLen);
    if (s) out.push(s);
  }
  return out;
}

// The terpenes cannabis labs report most often (Leafly's core eight first).
// Keep in step with COMMON_TERPENES in src/types/domain.ts.
const CANONICAL_TERPENES = [
  "Myrcene",
  "Caryophyllene",
  "Limonene",
  "Terpinolene",
  "Pinene",
  "Humulene",
  "Linalool",
  "Ocimene",
  "Bisabolol",
  "Nerolidol",
  "Valencene",
  "Farnesene",
  "Guaiol",
  "Camphene",
  "Geraniol",
  "Eucalyptol",
  "Terpineol",
  "Carene",
  "Cedrene",
  "Phellandrene",
];
const CANONICAL_BY_KEY = new Map(CANONICAL_TERPENES.map((n) => [n.toLowerCase(), n]));
const TERPENE_ALIASES = new Map([
  ["cineole", "Eucalyptol"],
  ["1,8-cineole", "Eucalyptol"],
]);

// The five built-in smell families, plus the three older ids they absorbed (fruit, pine, spicy)
const BUILTIN_TERPENE_FAMILIES = new Set(["citrus", "fruit", "floral", "fresh", "pine", "woody", "earthy", "spicy"]);
const FAMILY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const HEX_COLOUR_RE = /^#[0-9a-f]{6}$/i;

/** Tag words on a terpene ("Citrus", "Woody"): a short list of short strings, or null for "not set". */
function cleanTagList(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const v of value) {
    const tag = cleanStr(v, 40);
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length >= 16) break;
  }
  return out;
}

/** The user's smell families and the twelve clock spokes. Throws on a malformed layout. */
function sanitizeTerpeneLayout(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Invalid clock layout.");
  }
  if (!Array.isArray(input.families) || input.families.length < 1 || input.families.length > 12) {
    throw new ValidationError("The clock needs between one and twelve smell families.");
  }
  const families = [];
  for (const f of input.families) {
    const id = f && typeof f === "object" ? String(f.id ?? "") : "";
    const label = f && typeof f === "object" ? cleanStr(f.label, 40) : "";
    if (!FAMILY_ID_RE.test(id)) throw new ValidationError("Invalid smell family.");
    if (!label) throw new ValidationError("A smell family needs a name.");
    if (families.some((x) => x.id === id)) throw new ValidationError("Smell families must be unique.");
    if (families.some((x) => x.label.toLowerCase() === label.toLowerCase())) {
      throw new ValidationError(`There is already a smell family called ${label}.`);
    }
    const color = f.color == null || f.color === "" ? null : String(f.color);
    if (color !== null && !HEX_COLOUR_RE.test(color)) throw new ValidationError("Invalid family colour.");
    families.push({ id, label, color: color ? color.toLowerCase() : null });
  }
  if (!Array.isArray(input.clock) || input.clock.length !== 12) {
    throw new ValidationError("The clock needs exactly twelve terpenes.");
  }
  const clock = [];
  for (const raw of input.clock) {
    const typed = cleanStr(raw, 40);
    const name = CANONICAL_BY_KEY.get(typed.toLowerCase()) ?? typed;
    if (!name) throw new ValidationError("Every clock spoke needs a terpene.");
    if (clock.some((n) => n.toLowerCase() === name.toLowerCase())) {
      throw new ValidationError(`${name} is on the clock twice.`);
    }
    clock.push(name);
  }
  return { families, clock };
}

const BUILTIN_SMELL_ANGLES = new Map([
  ["Citrus", 0],
  ["Sour", 15],
  ["Tropical", 30],
  ["Sweet", 45],
  ["Berry", 60],
  ["Floral", 90],
  ["Creamy", 120],
  ["Mint", 150],
  ["Herbal", 180],
  ["Pine", 195],
  ["Woody", 225],
  ["Earthy", 255],
  ["Skunky", 300],
  ["Spicy", 330],
  ["Gassy", null],
  ["Garlic / Funk", null],
]);
const BUILTIN_SMELL_BY_KEY = new Map(
  [...BUILTIN_SMELL_ANGLES.entries()].map(([name, angle]) => [name.toLowerCase(), { name, angle }]),
);

function parseSmellAngle(val) {
  if (val === null || val === undefined) return null;
  if (typeof val !== "number" || !Number.isInteger(val) || val < 0 || val > 345 || val % 15 !== 0) {
    throw new ValidationError("Smell word angle must be null or a multiple of 15 from 0 to 345.");
  }
  return val;
}

const CANON_TERPENE_CACHE_MAX = 2048;
const _canonTerpeneCache = new Map();
const _strippedTerpeneCache = new Map();

function clearCanonicalTerpeneCache() {
  _canonTerpeneCache.clear();
  _strippedTerpeneCache.clear();
}

function cacheBoundedSet(map, key, val) {
  if (map.size >= CANON_TERPENE_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
  return val;
}

/**
 * Folds lab-label spellings onto one name: "β-Pinene" and "alpha-pinene" both
 * become "Pinene", "d-Limonene" becomes "Limonene". Unknown names pass through.
 */
export function canonicalTerpeneName(raw, extraNames = null) {
  const name = String(raw || "").trim();
  if (!name) return "";
  let hasExtra = false;
  if (extraNames != null) {
    if (Array.isArray(extraNames)) hasExtra = extraNames.length > 0;
    else if (typeof extraNames.size === "number") hasExtra = extraNames.size > 0;
    else hasExtra = true;
  }
  if (!hasExtra && _canonTerpeneCache.has(name)) {
    return _canonTerpeneCache.get(name);
  }
  const lower = name.toLowerCase();
  const findExtra = (key) => {
    if (!hasExtra) return null;
    for (const n of extraNames) {
      if (n.toLowerCase() === key) return n;
    }
    return null;
  };
  let resolved;
  if (CANONICAL_BY_KEY.has(lower)) resolved = CANONICAL_BY_KEY.get(lower);
  else if (TERPENE_ALIASES.has(lower)) resolved = TERPENE_ALIASES.get(lower);
  else {
    const directExtra = findExtra(lower);
    if (directExtra) resolved = directExtra;
    else {
      let stripped = _strippedTerpeneCache.get(lower);
      if (stripped === undefined) {
        stripped = lower
          .replace(/^(?:(?:\([+-rsze]+\)|alpha|beta|gamma|delta|trans|cis|[αβγδΔabdl])[\s-]+)+/iu, "")
          .replace(/^(delta[\s-]*|δ|Δ)?3[\s-]+/iu, "");
        cacheBoundedSet(_strippedTerpeneCache, lower, stripped);
      }
      if (CANONICAL_BY_KEY.has(stripped)) resolved = CANONICAL_BY_KEY.get(stripped);
      else if (TERPENE_ALIASES.has(stripped)) resolved = TERPENE_ALIASES.get(stripped);
      else {
        const strippedExtra = findExtra(stripped);
        resolved = strippedExtra || name;
      }
    }
  }
  if (!hasExtra) {
    cacheBoundedSet(_canonTerpeneCache, name, resolved);
  }
  return resolved;
}

/** Canonical names, with variants of one terpene summed into a single entry. */
function mergeTerpenes(list, extraNames = null) {
  const out = [];
  const byName = new Map();
  for (const t of list) {
    const name = canonicalTerpeneName(t.name, extraNames);
    if (!name) continue;
    const existing = byName.get(name.toLowerCase());
    if (existing) {
      existing.pct = Math.min(100, Math.round((existing.pct + t.pct) * 10000) / 10000);
    } else {
      const entry = { name, pct: t.pct };
      byName.set(name.toLowerCase(), entry);
      out.push(entry);
    }
  }
  return out;
}

function cleanTerpenes(arr, extraNames = null) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const t of arr.slice(0, 50)) {
    if (!t || typeof t !== "object") continue;
    const name = cleanStr(t.name, 60);
    if (!name) continue;
    const pctRaw = Number(t.pct);
    const pct = Number.isFinite(pctRaw) ? Math.max(0, Math.min(100, pctRaw)) : 0;
    out.push({ name, pct });
  }
  return mergeTerpenes(out, extraNames);
}

/** Stored rows were validated on the way in; this only drops malformed entries. */
function cleanTerpenesLoose(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((t) => t && typeof t === "object" && String(t.name || "").trim())
    .map((t) => ({ name: String(t.name).trim(), pct: Number.isFinite(Number(t.pct)) ? Number(t.pct) : 0 }));
}

const ALLOWED_DATE_KINDS = new Set(["packaged", "harvest"]);
const ALLOWED_TRENDS = new Set(["better", "same", "faded"]);
const ALLOWED_REBUY_TIERS = new Set(["", "staple", "rebuy", "grower", "pass"]);
const ALLOWED_ENTRY_KINDS = new Set(["sesh", "nose"]);

function cleanMoments(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr.slice(0, 30)) {
    if (!item || typeof item !== "object") continue;
    const text = cleanStr(item.text, 300);
    if (!text) continue;
    out.push({ time: cleanStr(item.time, 16), text });
  }
  return out;
}

/**
 * True when a backup's ratings are on the old 1-5 scale. Version 4+ is always 1-10.
 * v0.1.5 already wrote 1-10 ratings but still called itself version 3, so those
 * backups are recognised by fields only that release (and later) writes.
 */
function bundleUsesFivePointScale(bundle) {
  if (Number(bundle?.version) >= 4) return false;
  const has = (obj, key) => Boolean(obj) && typeof obj === "object" && key in obj;
  for (const st of Array.isArray(bundle?.strains) ? bundle.strains : []) {
    if (has(st?.review, "rebuy_tier")) return false;
  }
  for (const b of Array.isArray(bundle?.batches) ? bundle.batches : []) {
    if (!b || typeof b !== "object") continue;
    if (has(b.review, "burn_score")) return false;
    for (const r of Array.isArray(b.reviews) ? b.reviews : []) {
      if (has(r, "burn_score")) return false;
    }
    for (const c of Array.isArray(b.checkins) ? b.checkins : []) {
      if (has(c, "hit_id")) return false;
    }
  }
  return true;
}

function cleanPhotos(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr.slice(0, 20)) {
    if (typeof item !== "string") continue;
    const fn = item.trim();
    if (!isValidPhotoFilename(fn) || seen.has(fn)) continue;
    seen.add(fn);
    out.push(fn);
  }
  return out;
}

function sanitizeSettingsObject(settings, fallback = defaultSettings()) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new ValidationError("Invalid settings payload.");
  }
  const defs = defaultSettings();

  const theme = ALLOWED_THEMES.has(settings.theme) ? settings.theme : fallback.theme;
  const currency = ALLOWED_CURRENCIES.has(settings.currency_symbol)
    ? settings.currency_symbol
    : fallback.currency_symbol;
  const hotkey = cleanStr(settings.hotkey ?? fallback.hotkey, 64);
  const toastOnHotkey =
    typeof settings.toast_on_hotkey === "boolean"
      ? settings.toast_on_hotkey
      : fallback.toast_on_hotkey;

  // Custom methods (user-defined methods beyond built-in ALLOWED_METHODS)
  const customMethods = [];
  const rawCustomMethods = Array.isArray(settings.custom_methods)
    ? settings.custom_methods
    : Array.isArray(fallback.custom_methods)
      ? fallback.custom_methods
      : [];
  const seenMethodIds = new Set(ALLOWED_METHODS);
  const seenMethodLabels = new Set();
  for (const item of rawCustomMethods.slice(0, 30)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const id = String(item.id ?? "").trim();
    const label = cleanStr(item.label, 40);
    if (!isSafeSlug(id) || seenMethodIds.has(id) || !label) continue;
    if (seenMethodLabels.has(label.toLowerCase())) continue;
    const unit = ALLOWED_UNITS.has(item.unit) ? item.unit : "g";
    const rawDose = Number(item.default_dose);
    const defaultDose =
      Number.isFinite(rawDose) && rawDose >= 0 && rawDose <= 10_000
        ? rawDose
        : unit === "mg"
          ? 10
          : unit === "mL"
            ? 0.01
            : 0.1;
    seenMethodIds.add(id);
    seenMethodLabels.add(label.toLowerCase());
    const cmCat = ["flower", "concentrate", "cart", "edible"].includes(item.category)
      ? item.category
      : undefined;
    customMethods.push({
      id,
      label,
      unit,
      default_dose: defaultDose,
      ...(cmCat ? { category: cmCat } : {}),
    });
  }

  const validMethods = new Set(ALLOWED_METHODS);
  const customById = new Map();
  const customDoseById = new Map();
  for (const cm of customMethods) {
    validMethods.add(cm.id);
    customById.set(cm.id, cm);
    customDoseById.set(cm.id, cm.default_dose);
  }

  const doses = Object.create(null);
  const incomingDoses =
    settings.default_doses && typeof settings.default_doses === "object" && !Array.isArray(settings.default_doses)
      ? settings.default_doses
      : {};
  for (const method of validMethods) {
    const fbDose =
      fallback.default_doses && Object.prototype.hasOwnProperty.call(fallback.default_doses, method)
        ? fallback.default_doses[method]
        : Object.prototype.hasOwnProperty.call(defs.default_doses, method)
          ? defs.default_doses[method]
          : customDoseById.get(method) ?? 0.1;
    const raw = Object.prototype.hasOwnProperty.call(incomingDoses, method)
      ? Number(incomingDoses[method])
      : fbDose;
    const cleanDose = Number.isFinite(raw) && raw >= 0 && raw <= 10_000 ? raw : fbDose;
    doses[method] = cleanDose;
    if (customDoseById.has(method)) {
      const targetCm = customMethods.find((cm) => cm.id === method);
      if (targetCm) targetCm.default_dose = cleanDose;
    }
  }

  // Methods shown per category in Custom Sesh (always at least 1 format-valid method per category)
  const defMbc = defaultMethodsByCategory();
  const incomingMbc =
    settings.methods_by_category &&
    typeof settings.methods_by_category === "object" &&
    !Array.isArray(settings.methods_by_category)
      ? settings.methods_by_category
      : null;
  const fbMbc = fallback.methods_by_category ?? defMbc;
  const methodsByCategory = {
    flower: [],
    concentrate: [],
    cart: [],
    edible: [],
  };
  for (const cat of ["flower", "concentrate", "cart", "edible"]) {
    const allowedBuiltins = new Set(CATEGORY_BUILTIN_METHODS[cat] || []);
    const src =
      incomingMbc && Array.isArray(incomingMbc[cat])
        ? incomingMbc[cat]
        : Array.isArray(fbMbc[cat])
          ? fbMbc[cat]
          : defMbc[cat];
    const seen = new Set();
    const list = [];
    for (const m of src.slice(0, 30)) {
      const id = String(m ?? "").trim();
      if (!validMethods.has(id) || seen.has(id)) continue;
      if (ALLOWED_METHODS.has(id) && !allowedBuiltins.has(id)) continue;
      const cm = customById.get(id);
      if (cm && cm.category && cm.category !== cat) continue;
      seen.add(id);
      list.push(id);
    }
    methodsByCategory[cat] = list.length > 0 ? list : [defMbc[cat][0]];
  }

  // Concentrate sub-types
  const rawConcentrateKinds = Array.isArray(settings.concentrate_kinds)
    ? settings.concentrate_kinds
    : Array.isArray(fallback.concentrate_kinds)
      ? fallback.concentrate_kinds
      : DEFAULT_CONCENTRATE_KINDS;
  const concentrateKinds = [];
  const seenConcIds = new Set();
  const seenConcLabels = new Set();
  for (const k of rawConcentrateKinds.slice(0, 40)) {
    if (!k || typeof k !== "object" || Array.isArray(k)) continue;
    const id = String(k.id ?? "").trim();
    const label = cleanStr(k.label, 40);
    if (!isSafeSlug(id) || !label || seenConcIds.has(id) || seenConcLabels.has(label.toLowerCase())) continue;
    seenConcIds.add(id);
    seenConcLabels.add(label.toLowerCase());
    concentrateKinds.push({ id, label });
  }

  // Edible / ingestible forms
  const rawIngestibleKinds = Array.isArray(settings.ingestible_kinds)
    ? settings.ingestible_kinds
    : Array.isArray(fallback.ingestible_kinds)
      ? fallback.ingestible_kinds
      : DEFAULT_INGESTIBLE_KINDS;
  const ingestibleKinds = [];
  const seenIngIds = new Set();
  const seenIngLabels = new Set();
  for (const k of rawIngestibleKinds.slice(0, 40)) {
    if (!k || typeof k !== "object" || Array.isArray(k)) continue;
    const id = String(k.id ?? "").trim();
    const label = cleanStr(k.label, 40);
    if (!isSafeSlug(id) || !label || seenIngIds.has(id) || seenIngLabels.has(label.toLowerCase())) continue;
    seenIngIds.add(id);
    seenIngLabels.add(label.toLowerCase());
    ingestibleKinds.push({ id, label, non_piece: Boolean(k.non_piece) });
  }

  // Condition / flaw tags per category
  const fbCondTags = fallback.condition_tags_by_category ?? defaultConditionTagsByCategory();
  const inCondTags =
    settings.condition_tags_by_category &&
    typeof settings.condition_tags_by_category === "object" &&
    !Array.isArray(settings.condition_tags_by_category)
      ? settings.condition_tags_by_category
      : null;
  const conditionTagsByCategory = {};
  for (const cat of ALLOWED_CATEGORIES) {
    const rawList = Array.isArray(inCondTags?.[cat])
      ? inCondTags[cat]
      : Array.isArray(fbCondTags?.[cat])
        ? fbCondTags[cat]
        : DEFAULT_CONDITION_TAGS_BY_CATEGORY[cat];
    const seenLower = new Set();
    const cleaned = [];
    for (const item of rawList.slice(0, 30)) {
      const s = cleanStr(item, 40);
      if (!s || seenLower.has(s.toLowerCase())) continue;
      seenLower.add(s.toLowerCase());
      cleaned.push(s);
    }
    conditionTagsByCategory[cat] = cleaned;
  }

  // Mix presets (tweakable Flower + Concentrate recipes on Today)
  const rawMixPresets = Array.isArray(settings.mix_presets)
    ? settings.mix_presets
    : Array.isArray(fallback.mix_presets)
      ? fallback.mix_presets
      : DEFAULT_MIX_PRESETS;
  const mixPresets = [];
  const seenMixIds = new Set();
  for (const mp of rawMixPresets.slice(0, 24)) {
    if (!mp || typeof mp !== "object" || Array.isArray(mp)) continue;
    const id = String(mp.id ?? "").trim();
    const label = cleanStr(mp.label, 48);
    if (!isSafeSlug(id) || !label || seenMixIds.has(id)) continue;
    const flAmtRaw = Number(mp.flower_amount);
    const coAmtRaw = Number(mp.concentrate_amount);
    const flowerAmount =
      Number.isFinite(flAmtRaw) && flAmtRaw > 0 && flAmtRaw <= 10
        ? Math.round(flAmtRaw * 100) / 100
        : 0.14;
    const concentrateAmount =
      Number.isFinite(coAmtRaw) && coAmtRaw > 0 && coAmtRaw <= 5
        ? Math.round(coAmtRaw * 100) / 100
        : 0.04;
    const flowerBatchId = mp.flower_batch_id ? cleanStr(mp.flower_batch_id, 64) || null : null;
    const concentrateBatchId = mp.concentrate_batch_id
      ? cleanStr(mp.concentrate_batch_id, 64) || null
      : null;
    const concKind = isSafeSlug(String(mp.concentrate_kind ?? "").trim())
      ? String(mp.concentrate_kind).trim()
      : "";
    const mixMethod = validMethods.has(mp.method) ? mp.method : "dry_herb_vape";
    seenMixIds.add(id);
    mixPresets.push({
      id,
      label,
      flower_batch_id: flowerBatchId,
      flower_amount: flowerAmount,
      concentrate_batch_id: concentrateBatchId,
      concentrate_kind: concKind,
      concentrate_amount: concentrateAmount,
      method: mixMethod,
    });
  }

  // New-buy defaults & strain/edible behavior tweaks
  const fbBuy = fallback.buy_defaults ?? defaultBuyDefaults();
  const inBuy =
    settings.buy_defaults && typeof settings.buy_defaults === "object" && !Array.isArray(settings.buy_defaults)
      ? settings.buy_defaults
      : {};
  const defaultCategory = ALLOWED_CATEGORIES.has(inBuy.default_category)
    ? inBuy.default_category
    : fbBuy.default_category;
  const strainlessCategories = Array.isArray(inBuy.strainless_categories)
    ? [...new Set(inBuy.strainless_categories.filter((c) => ALLOWED_CATEGORIES.has(c)))]
    : [...fbBuy.strainless_categories];
  const expandFullSpectrum =
    typeof inBuy.expand_full_spectrum === "boolean"
      ? inBuy.expand_full_spectrum
      : Boolean(fbBuy.expand_full_spectrum);
  const strainlessDefaultType =
    inBuy.strainless_default_type === null
      ? null
      : ALLOWED_STRAIN_TYPES.has(inBuy.strainless_default_type)
        ? inBuy.strainless_default_type
        : fbBuy.strainless_default_type;
  const nonPieceEdibleUnit =
    inBuy.non_piece_edible_unit === "mg" || inBuy.non_piece_edible_unit === "mL"
      ? inBuy.non_piece_edible_unit
      : fbBuy.non_piece_edible_unit;
  const showFlowerSectionsOnEdible =
    typeof inBuy.show_flower_sections_on_edible === "boolean"
      ? inBuy.show_flower_sections_on_edible
      : Boolean(fbBuy.show_flower_sections_on_edible);
  const conditionCategories = Array.isArray(inBuy.condition_categories)
    ? [...new Set(inBuy.condition_categories.filter((c) => ALLOWED_CATEGORIES.has(c)))]
    : Array.isArray(fbBuy.condition_categories)
      ? [...fbBuy.condition_categories]
      : ["flower", "concentrate", "cart", "edible"];

  const tailscaleEnabled =
    typeof settings.tailscale_enabled === "boolean"
      ? settings.tailscale_enabled
      : fallback.tailscale_enabled;
  const rawPort = Number(settings.tailscale_port);
  const tailscalePort = isValidPort(rawPort) ? rawPort : fallback.tailscale_port;
  const allowedUser =
    settings.tailscale_allowed_user == null || String(settings.tailscale_allowed_user).trim() === ""
      ? null
      : cleanStr(settings.tailscale_allowed_user, 160);

  return {
    theme,
    currency_symbol: currency,
    hotkey,
    toast_on_hotkey: toastOnHotkey,
    default_doses: { ...doses },
    custom_methods: customMethods,
    methods_by_category: methodsByCategory,
    concentrate_kinds: concentrateKinds,
    ingestible_kinds: ingestibleKinds,
    condition_tags_by_category: conditionTagsByCategory,
    mix_presets: mixPresets,
    buy_defaults: {
      default_category: defaultCategory,
      strainless_categories: strainlessCategories,
      expand_full_spectrum: expandFullSpectrum,
      strainless_default_type: strainlessDefaultType,
      non_piece_edible_unit: nonPieceEdibleUnit,
      show_flower_sections_on_edible: showFlowerSectionsOnEdible,
      condition_categories: conditionCategories,
    },
    tailscale_enabled: tailscaleEnabled,
    tailscale_port: tailscalePort,
    tailscale_allowed_user: allowedUser,
  };
}

export function pickRemoteSafeSettings(incoming, current) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw new ValidationError("Invalid settings payload.");
  }
  return {
    ...current,
    ...(incoming.theme !== undefined ? { theme: incoming.theme } : {}),
    ...(incoming.currency_symbol !== undefined ? { currency_symbol: incoming.currency_symbol } : {}),
    ...(incoming.default_doses !== undefined ? { default_doses: incoming.default_doses } : {}),
    ...(incoming.custom_methods !== undefined ? { custom_methods: incoming.custom_methods } : {}),
    ...(incoming.methods_by_category !== undefined
      ? { methods_by_category: incoming.methods_by_category }
      : {}),
    ...(incoming.concentrate_kinds !== undefined
      ? { concentrate_kinds: incoming.concentrate_kinds }
      : {}),
    ...(incoming.ingestible_kinds !== undefined
      ? { ingestible_kinds: incoming.ingestible_kinds }
      : {}),
    ...(incoming.condition_tags_by_category !== undefined
      ? { condition_tags_by_category: incoming.condition_tags_by_category }
      : {}),
    ...(incoming.mix_presets !== undefined ? { mix_presets: incoming.mix_presets } : {}),
    ...(incoming.buy_defaults !== undefined ? { buy_defaults: incoming.buy_defaults } : {}),
  };
}

export function deleteOrphanPhotos(db, photoStore, candidates) {
  if (!db || !photoStore) return;
  for (const orphan of db.getUnreferencedPhotos(candidates)) {
    photoStore.delete(orphan);
  }
}

const SCHEMA_USER_VERSION = 7;

export class TerpDatabase {
  constructor(dbPath) {
    this.dbPath = dbPath;
    this.db = new DatabaseSync(dbPath);
    if (process.platform !== "win32" && dbPath !== ":memory:") {
      try {
        fs.chmodSync(dbPath, 0o600);
      } catch {
        // best-effort restrictive mode on Unix/macOS
      }
    }
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA cache_size = -32000;
      PRAGMA mmap_size = 268435456;
    `);
    this._stmts = new Map();
    this._settingsCache = null;
    this._analyticsCache = null;
    this._analyticsHitsCache = null;
    this._customTerpenesCache = null;
    this._dataRev = 0;
    this.migrate();
    this._initRuntimeHitWatchers();
  }

  _initRuntimeHitWatchers() {
    this.db.exec(`
      CREATE TEMP TABLE IF NOT EXISTS _tj_rt (hits_ver INTEGER NOT NULL DEFAULT 0);
      DELETE FROM _tj_rt;
      INSERT INTO _tj_rt VALUES (0);
      CREATE TEMP TRIGGER IF NOT EXISTS _tj_hits_ai AFTER INSERT ON main.hits BEGIN UPDATE _tj_rt SET hits_ver = hits_ver + 1; END;
      CREATE TEMP TRIGGER IF NOT EXISTS _tj_hits_au AFTER UPDATE ON main.hits BEGIN UPDATE _tj_rt SET hits_ver = hits_ver + 1; END;
      CREATE TEMP TRIGGER IF NOT EXISTS _tj_hits_ad AFTER DELETE ON main.hits BEGIN UPDATE _tj_rt SET hits_ver = hits_ver + 1; END;
    `);
  }

  _rtState() {
    return this._stmt("SELECT hits_ver, total_changes() AS tc FROM _tj_rt").get();
  }

  _parseAnalyticsHitRow(r) {
    const dt = new Date(r.logged_at);
    const ts = dt.getTime();
    const valid = !Number.isNaN(ts);
    return {
      batch_id: r.batch_id || null,
      category: r.category,
      mix_group_id: r.mix_group_id || null,
      method: r.method,
      amount: Number(r.amount),
      unit: r.unit,
      count: Number(r.count),
      cost_estimate: Number(r.cost_estimate),
      ts: valid ? ts : null,
      dow: valid ? (dt.getDay() + 6) % 7 : 0,
      hr: valid ? dt.getHours() : 0,
      dKey: valid ? localDateKey(dt) : "",
    };
  }

  _appendAnalyticsHitCache(newRows, expectedVerDelta) {
    const cache = this._analyticsHitsCache;
    if (!cache) return;
    if (cache.tzOffset !== new Date().getTimezoneOffset()) {
      this._analyticsHitsCache = null;
      return;
    }
    const { hits_ver } = this._rtState();
    if (hits_ver !== cache.hitsVer + expectedVerDelta) {
      this._analyticsHitsCache = null;
      return;
    }
    const parsed = newRows.map((r) => this._parseAnalyticsHitRow(r));
    const headTs = cache.rows[0]?.ts;
    for (const p of parsed) {
      if (cache.rows.length > 0 && (p.ts === null || headTs === null || p.ts < headTs)) {
        this._analyticsHitsCache = null;
        return;
      }
    }
    cache.rows.unshift(...parsed);
    if (cache.rows.length > 10000) {
      cache.rows.length = 10000;
    }
    for (const p of parsed) {
      if (p.ts !== null && (cache.minHitTs === null || p.ts < cache.minHitTs)) {
        cache.minHitTs = p.ts;
      }
    }
    cache.hitsVer = hits_ver;
  }

  _stmt(sql) {
    let stmt = this._stmts.get(sql);
    if (stmt) {
      this._stmts.delete(sql);
      this._stmts.set(sql, stmt);
      return stmt;
    }
    stmt = this.db.prepare(sql);
    if (sql.length <= 400 || !sql.includes(" IN (")) {
      if (this._stmts.size >= 512) {
        const oldest = this._stmts.keys().next().value;
        if (oldest !== undefined) this._stmts.delete(oldest);
      }
      this._stmts.set(sql, stmt);
    }
    return stmt;
  }

  _clearStmts() {
    this._stmts.clear();
  }

  _bumpRev() {
    this._dataRev += 1;
    this._analyticsCache = null;
  }

  close() {
    try {
      this.db.exec("PRAGMA optimize;");
    } catch {
      // ignore if already closed
    }
    this._clearStmts();
    this.db.close();
  }

  migrate() {
    if (this.dbPath !== ":memory:") {
      const uv = this.db.prepare("PRAGMA user_version").get()?.user_version;
      const hasBatches = this.db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'batches'")
        .get();
      if (uv === SCHEMA_USER_VERSION && hasBatches) {
        this.migrateLegacyStrainNotes();
        return;
      }
    }
    this._clearStmts();
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS strains (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        strain_type TEXT NOT NULL DEFAULT 'hybrid',
        sativa_pct INTEGER,
        lineage TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY,
        strain_id TEXT REFERENCES strains(id) ON DELETE RESTRICT,
        product_name TEXT NOT NULL DEFAULT '',
        batch_strain_type TEXT,
        batch_sativa_pct INTEGER,
        ingestible_kind TEXT NOT NULL DEFAULT '',
        concentrate_kind TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'flower',
        grower TEXT NOT NULL DEFAULT '',
        dispensary TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL,
        harvest_date TEXT NOT NULL DEFAULT '',
        date_kind TEXT NOT NULL DEFAULT 'packaged',
        batch_code TEXT NOT NULL DEFAULT '',
        initial_amount REAL NOT NULL,
        remaining_amount REAL NOT NULL,
        unit TEXT NOT NULL DEFAULT 'g',
        pieces_total INTEGER,
        pieces_remaining INTEGER,
        price REAL NOT NULL DEFAULT 0,
        thc_pct REAL,
        cbd_pct REAL,
        cbg_pct REAL,
        total_terps_pct REAL,
        terpenes_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'active',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        photos_json TEXT NOT NULL DEFAULT '[]',
        bud_flaws_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
        label TEXT NOT NULL DEFAULT '',
        overall_rating REAL NOT NULL DEFAULT 0,
        flavor_score REAL NOT NULL DEFAULT 0,
        potency_score REAL NOT NULL DEFAULT 0,
        smoothness_score REAL NOT NULL DEFAULT 0,
        burn_score REAL NOT NULL DEFAULT 0,
        bag_appeal_score REAL NOT NULL DEFAULT 0,
        value_score REAL NOT NULL DEFAULT 0,
        effects_json TEXT NOT NULL DEFAULT '[]',
        aromas_json TEXT NOT NULL DEFAULT '[]',
        flavors_json TEXT NOT NULL DEFAULT '[]',
        negatives_json TEXT NOT NULL DEFAULT '[]',
        would_buy_again INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hits (
        id TEXT PRIMARY KEY,
        batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
        category TEXT NOT NULL DEFAULT 'flower',
        method TEXT NOT NULL DEFAULT 'bong',
        amount REAL NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'g',
        count INTEGER NOT NULL DEFAULT 1,
        cost_estimate REAL NOT NULL DEFAULT 0,
        logged_at TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS stash_pools (
        category TEXT PRIMARY KEY,
        remaining_amount REAL NOT NULL DEFAULT 0,
        cycle_bought_amount REAL NOT NULL DEFAULT 0,
        cycle_hits INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS paired_devices (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        user_agent TEXT NOT NULL DEFAULT '',
        tailscale_user TEXT,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT
      );

      CREATE TABLE IF NOT EXISTS pairing_codes (
        code_hash TEXT PRIMARY KEY,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pairing_failures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_batches_strain ON batches(strain_id);
      CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status);
      CREATE INDEX IF NOT EXISTS idx_reviews_batch ON reviews(batch_id);
      CREATE INDEX IF NOT EXISTS idx_hits_batch ON hits(batch_id);
      CREATE INDEX IF NOT EXISTS idx_hits_logged_at ON hits(logged_at);
      CREATE INDEX IF NOT EXISTS idx_pair_failures_ts ON pairing_failures(ts);
    `);

    // Idempotent schema upgrades for pre-existing databases
    const strainCols = this.db.prepare("PRAGMA table_info(strains)").all();
    if (!strainCols.some((c) => c.name === "sativa_pct")) {
      this.db.exec("ALTER TABLE strains ADD COLUMN sativa_pct INTEGER");
    }

    const batchCols = this.db.prepare("PRAGMA table_info(batches)").all();
    // What was wrong with the bud on opening it: dry, hay smell, mould…
    if (!batchCols.some((c) => c.name === "bud_flaws_json")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN bud_flaws_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!batchCols.some((c) => c.name === "cbg_pct")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN cbg_pct REAL");
    }
    // What the date in harvest_date is: most labels carry a packaged date, some a harvest date
    if (!batchCols.some((c) => c.name === "date_kind")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN date_kind TEXT NOT NULL DEFAULT 'packaged'");
    }
    // Edibles and ingestibles carry a product name and optional strain/type/form of their own
    if (!batchCols.some((c) => c.name === "product_name")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN product_name TEXT NOT NULL DEFAULT ''");
    }
    if (!batchCols.some((c) => c.name === "batch_strain_type")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN batch_strain_type TEXT");
    }
    if (!batchCols.some((c) => c.name === "batch_sativa_pct")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN batch_sativa_pct INTEGER");
    }
    if (!batchCols.some((c) => c.name === "ingestible_kind")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN ingestible_kind TEXT NOT NULL DEFAULT ''");
    }
    if (!batchCols.some((c) => c.name === "concentrate_kind")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN concentrate_kind TEXT NOT NULL DEFAULT ''");
    }

    // Relax legacy NOT NULL on batches.strain_id so strainless edibles/ingestibles stay out of strains.
    // Disable foreign_keys outside the transaction so dropping the old table never cascades into
    // reviews, checkins, notes, or hits.
    const batchColsAfter = this.db.prepare("PRAGMA table_info(batches)").all();
    const batchStrainCol = batchColsAfter.find((c) => c.name === "strain_id");
    if (batchStrainCol && Number(batchStrainCol.notnull) === 1) {
      this.db.exec("PRAGMA foreign_keys = OFF");
      try {
        this.db.exec("BEGIN IMMEDIATE");
        try {
          this.db.exec(`
            CREATE TABLE batches_migrated (
              id TEXT PRIMARY KEY,
              strain_id TEXT REFERENCES strains(id) ON DELETE RESTRICT,
              product_name TEXT NOT NULL DEFAULT '',
              batch_strain_type TEXT,
              batch_sativa_pct INTEGER,
              ingestible_kind TEXT NOT NULL DEFAULT '',
              concentrate_kind TEXT NOT NULL DEFAULT '',
              category TEXT NOT NULL DEFAULT 'flower',
              grower TEXT NOT NULL DEFAULT '',
              dispensary TEXT NOT NULL DEFAULT '',
              purchase_date TEXT NOT NULL,
              harvest_date TEXT NOT NULL DEFAULT '',
              date_kind TEXT NOT NULL DEFAULT 'packaged',
              batch_code TEXT NOT NULL DEFAULT '',
              initial_amount REAL NOT NULL,
              remaining_amount REAL NOT NULL,
              unit TEXT NOT NULL DEFAULT 'g',
              pieces_total INTEGER,
              pieces_remaining INTEGER,
              price REAL NOT NULL DEFAULT 0,
              thc_pct REAL,
              cbd_pct REAL,
              cbg_pct REAL,
              total_terps_pct REAL,
              terpenes_json TEXT NOT NULL DEFAULT '[]',
              status TEXT NOT NULL DEFAULT 'active',
              is_pinned INTEGER NOT NULL DEFAULT 0,
              photos_json TEXT NOT NULL DEFAULT '[]',
              bud_flaws_json TEXT NOT NULL DEFAULT '[]',
              created_at TEXT NOT NULL
            );
            INSERT INTO batches_migrated (
              id, strain_id, product_name, batch_strain_type, batch_sativa_pct, ingestible_kind, concentrate_kind,
              category, grower, dispensary, purchase_date, harvest_date, date_kind, batch_code,
              initial_amount, remaining_amount, unit, pieces_total, pieces_remaining, price,
              thc_pct, cbd_pct, cbg_pct, total_terps_pct, terpenes_json, status, is_pinned,
              photos_json, bud_flaws_json, created_at
            )
            SELECT
              id, strain_id, product_name, batch_strain_type, batch_sativa_pct, ingestible_kind, concentrate_kind,
              category, grower, dispensary, purchase_date, harvest_date, date_kind, batch_code,
              initial_amount, remaining_amount, unit, pieces_total, pieces_remaining, price,
              thc_pct, cbd_pct, cbg_pct, total_terps_pct, terpenes_json, status, is_pinned,
              photos_json, bud_flaws_json, created_at
            FROM batches;
            DROP TABLE batches;
            ALTER TABLE batches_migrated RENAME TO batches;
            CREATE INDEX IF NOT EXISTS idx_batches_strain ON batches(strain_id);
            CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status);
          `);
          this.db.exec("COMMIT");
        } catch (err) {
          this.db.exec("ROLLBACK");
          throw err;
        }
      } finally {
        this.db.exec("PRAGMA foreign_keys = ON");
      }
    }

    // Dated note entries, each belonging to a strain or to one jar (batch)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        strain_id TEXT REFERENCES strains(id) ON DELETE CASCADE,
        batch_id TEXT REFERENCES batches(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((strain_id IS NULL) <> (batch_id IS NULL))
      );
      CREATE INDEX IF NOT EXISTS idx_notes_strain ON notes(strain_id);
      CREATE INDEX IF NOT EXISTS idx_notes_batch ON notes(batch_id);
    `);
    if (!strainCols.some((c) => c.name === "notes_migrated")) {
      this.db.exec("ALTER TABLE strains ADD COLUMN notes_migrated INTEGER NOT NULL DEFAULT 0");
    }
    this.migrateLegacyStrainNotes();

    // Reviews keep aroma (the nose) apart from taste, and remember when they were first written.
    // Older reviews had one "flavour & aroma" list: it is copied into both so nothing is lost.
    const reviewCols = this.db.prepare("PRAGMA table_info(reviews)").all();
    if (!reviewCols.some((c) => c.name === "aromas_json")) {
      this.db.exec("ALTER TABLE reviews ADD COLUMN aromas_json TEXT");
      this.db.exec("UPDATE reviews SET aromas_json = flavors_json");
    }
    if (!reviewCols.some((c) => c.name === "created_at")) {
      this.db.exec("ALTER TABLE reviews ADD COLUMN created_at TEXT");
      this.db.exec("UPDATE reviews SET created_at = updated_at");
    }
    if (!reviewCols.some((c) => c.name === "label")) {
      this.db.exec("ALTER TABLE reviews ADD COLUMN label TEXT NOT NULL DEFAULT ''");
    }
    const addedBurnScore = !reviewCols.some((c) => c.name === "burn_score");
    if (addedBurnScore) {
      // The new column marks "ratings are on the 1-10 scale". Add it and rescale the legacy
      // 1-5 ratings in one transaction, so a crash in between can never leave a database
      // that has the column but still holds half-scale scores.
      const hasTable = (name) =>
        Boolean(
          this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name),
        );
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec(`
          ALTER TABLE reviews ADD COLUMN burn_score REAL NOT NULL DEFAULT 0;
          UPDATE reviews SET overall_rating = overall_rating * 2 WHERE overall_rating > 0 AND overall_rating <= 5;
          UPDATE reviews SET flavor_score = flavor_score * 2 WHERE flavor_score > 0 AND flavor_score <= 5;
          UPDATE reviews SET potency_score = potency_score * 2 WHERE potency_score > 0 AND potency_score <= 5;
          UPDATE reviews SET smoothness_score = smoothness_score * 2 WHERE smoothness_score > 0 AND smoothness_score <= 5;
          UPDATE reviews SET bag_appeal_score = bag_appeal_score * 2 WHERE bag_appeal_score > 0 AND bag_appeal_score <= 5;
          UPDATE reviews SET value_score = value_score * 2 WHERE value_score > 0 AND value_score <= 5;
        `);
        if (hasTable("strain_reviews")) {
          this.db.exec(
            "UPDATE strain_reviews SET overall_rating = overall_rating * 2 WHERE overall_rating > 0 AND overall_rating <= 5",
          );
        }
        if (hasTable("checkins")) {
          this.db.exec(
            "UPDATE checkins SET overall_rating = overall_rating * 2 WHERE overall_rating > 0 AND overall_rating <= 5",
          );
        }
        this.db.exec("COMMIT");
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    }
    const hasUniqueReviewBatch = this.db
      .prepare("PRAGMA index_list('reviews')")
      .all()
      .some((idx) => idx.unique === 1 && idx.origin === "u");
    if (hasUniqueReviewBatch) {
      this.db.exec("PRAGMA foreign_keys = OFF");
      try {
        this.db.exec("BEGIN IMMEDIATE");
        try {
          this.db.exec(`
            CREATE TABLE reviews_migrated (
              id TEXT PRIMARY KEY,
              batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
              label TEXT NOT NULL DEFAULT '',
              overall_rating REAL NOT NULL DEFAULT 0,
              flavor_score REAL NOT NULL DEFAULT 0,
              potency_score REAL NOT NULL DEFAULT 0,
              smoothness_score REAL NOT NULL DEFAULT 0,
              burn_score REAL NOT NULL DEFAULT 0,
              bag_appeal_score REAL NOT NULL DEFAULT 0,
              value_score REAL NOT NULL DEFAULT 0,
              effects_json TEXT NOT NULL DEFAULT '[]',
              aromas_json TEXT NOT NULL DEFAULT '[]',
              flavors_json TEXT NOT NULL DEFAULT '[]',
              negatives_json TEXT NOT NULL DEFAULT '[]',
              would_buy_again INTEGER NOT NULL DEFAULT 1,
              notes TEXT NOT NULL DEFAULT '',
              created_at TEXT NOT NULL DEFAULT '',
              updated_at TEXT NOT NULL
            );
            INSERT INTO reviews_migrated (
              id, batch_id, label, overall_rating, flavor_score, potency_score,
              smoothness_score, burn_score, bag_appeal_score, value_score, effects_json,
              aromas_json, flavors_json, negatives_json, would_buy_again,
              notes, created_at, updated_at
            )
            SELECT
              id, batch_id, COALESCE(label, ''), overall_rating, flavor_score, potency_score,
              smoothness_score, COALESCE(burn_score, 0), bag_appeal_score, value_score, effects_json,
              COALESCE(aromas_json, flavors_json, '[]'), flavors_json, negatives_json, would_buy_again,
              notes, COALESCE(created_at, updated_at), updated_at
            FROM reviews;
            DROP TABLE reviews;
            ALTER TABLE reviews_migrated RENAME TO reviews;
            CREATE INDEX IF NOT EXISTS idx_reviews_batch ON reviews(batch_id);
          `);
          this.db.exec("COMMIT");
        } catch (err) {
          this.db.exec("ROLLBACK");
          throw err;
        }
      } finally {
        this.db.exec("PRAGMA foreign_keys = ON");
      }
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_reviews_batch ON reviews(batch_id)");

    // Your own verdict on a strain. Batch reviews stay on each buy and never change it.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS strain_reviews (
        strain_id TEXT PRIMARY KEY REFERENCES strains(id) ON DELETE CASCADE,
        overall_rating REAL NOT NULL DEFAULT 0,
        would_buy_again INTEGER NOT NULL DEFAULT 1,
        effects_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
    `);

    const strainReviewCols = this.db.prepare("PRAGMA table_info(strain_reviews)").all();
    if (!strainReviewCols.some((c) => c.name === "negatives_json")) {
      this.db.exec("ALTER TABLE strain_reviews ADD COLUMN negatives_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!strainReviewCols.some((c) => c.name === "time_of_day_json")) {
      this.db.exec("ALTER TABLE strain_reviews ADD COLUMN time_of_day_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!strainReviewCols.some((c) => c.name === "aromas_json")) {
      this.db.exec("ALTER TABLE strain_reviews ADD COLUMN aromas_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!strainReviewCols.some((c) => c.name === "flavors_json")) {
      this.db.exec("ALTER TABLE strain_reviews ADD COLUMN flavors_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!strainReviewCols.some((c) => c.name === "rebuy_tier")) {
      this.db.exec("ALTER TABLE strain_reviews ADD COLUMN rebuy_tier TEXT NOT NULL DEFAULT ''");
    }

    // Live sesh reviews & first impressions: dated scores/impressions, many per jar
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS checkins (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
        overall_rating REAL NOT NULL DEFAULT 0,
        trend TEXT NOT NULL DEFAULT '',
        aromas_json TEXT NOT NULL DEFAULT '[]',
        tastes_json TEXT NOT NULL DEFAULT '[]',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_checkins_batch ON checkins(batch_id);
    `);

    const checkinCols = this.db.prepare("PRAGMA table_info(checkins)").all();
    if (!checkinCols.some((c) => c.name === "entry_kind")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN entry_kind TEXT NOT NULL DEFAULT 'sesh'");
      this.db.exec("UPDATE checkins SET entry_kind = 'nose' WHERE overall_rating = 0");
    }
    if (!checkinCols.some((c) => c.name === "method")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN method TEXT NOT NULL DEFAULT ''");
    }
    if (!checkinCols.some((c) => c.name === "setup_note")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN setup_note TEXT NOT NULL DEFAULT ''");
    }
    if (!checkinCols.some((c) => c.name === "partner_batch_id")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN partner_batch_id TEXT NOT NULL DEFAULT ''");
    }
    if (!checkinCols.some((c) => c.name === "mix_summary")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN mix_summary TEXT NOT NULL DEFAULT ''");
    }
    if (!checkinCols.some((c) => c.name === "hit_id")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN hit_id TEXT NOT NULL DEFAULT ''");
    }
    if (!checkinCols.some((c) => c.name === "effects_json")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN effects_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!checkinCols.some((c) => c.name === "negatives_json")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN negatives_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!checkinCols.some((c) => c.name === "moments_json")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN moments_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!checkinCols.some((c) => c.name === "updated_at")) {
      this.db.exec("ALTER TABLE checkins ADD COLUMN updated_at TEXT");
    }

    // Terpene reference notes the user wrote: edits to a built-in terpene, or one of their own
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS terpene_edits (
        name TEXT PRIMARY KEY COLLATE NOCASE,
        family TEXT NOT NULL,
        aroma TEXT NOT NULL DEFAULT '',
        taste TEXT NOT NULL DEFAULT '',
        also_in TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS smell_words (
        name TEXT PRIMARY KEY COLLATE NOCASE,
        angle REAL,
        updated_at TEXT NOT NULL
      );
    `);

    // Tag words per terpene (NULL keeps the built-in tags)
    const terpEditCols = this.db.prepare("PRAGMA table_info(terpene_edits)").all();
    if (!terpEditCols.some((c) => c.name === "aroma_tags_json")) {
      this.db.exec("ALTER TABLE terpene_edits ADD COLUMN aroma_tags_json TEXT");
    }
    if (!terpEditCols.some((c) => c.name === "taste_tags_json")) {
      this.db.exec("ALTER TABLE terpene_edits ADD COLUMN taste_tags_json TEXT");
    }

    // Upgrade legacy hits table where batch_id was NOT NULL or category column was absent
    const hitCols = this.db.prepare("PRAGMA table_info(hits)").all();
    const batchIdCol = hitCols.find((c) => c.name === "batch_id");
    const hasHitCategory = hitCols.some((c) => c.name === "category");
    if ((batchIdCol && Number(batchIdCol.notnull) === 1) || !hasHitCategory) {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec(`
          CREATE TABLE hits_migrated (
            id TEXT PRIMARY KEY,
            batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
            category TEXT NOT NULL DEFAULT 'flower',
            method TEXT NOT NULL DEFAULT 'bong',
            amount REAL NOT NULL DEFAULT 0,
            deducted_amount REAL,
            unit TEXT NOT NULL DEFAULT 'g',
            count INTEGER NOT NULL DEFAULT 1,
            cost_estimate REAL NOT NULL DEFAULT 0,
            logged_at TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT ''
          );
          INSERT INTO hits_migrated (id, batch_id, category, method, amount, unit, count, cost_estimate, logged_at, note)
          SELECT h.id, h.batch_id, COALESCE(b.category, 'flower'), h.method, h.amount, h.unit, h.count, h.cost_estimate, h.logged_at, h.note
          FROM hits h
          LEFT JOIN batches b ON b.id = h.batch_id;
          DROP TABLE hits;
          ALTER TABLE hits_migrated RENAME TO hits;
          CREATE INDEX IF NOT EXISTS idx_hits_batch ON hits(batch_id);
          CREATE INDEX IF NOT EXISTS idx_hits_logged_at ON hits(logged_at);
        `);
        this.db.exec("COMMIT");
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    }

    const hitColsAfter = this.db.prepare("PRAGMA table_info(hits)").all();
    if (!hitColsAfter.some((c) => c.name === "deducted_amount")) {
      this.db.exec("ALTER TABLE hits ADD COLUMN deducted_amount REAL");
    }
    if (!hitColsAfter.some((c) => c.name === "concentrate_kind")) {
      this.db.exec("ALTER TABLE hits ADD COLUMN concentrate_kind TEXT NOT NULL DEFAULT ''");
    }
    if (!hitColsAfter.some((c) => c.name === "ingestible_kind")) {
      this.db.exec("ALTER TABLE hits ADD COLUMN ingestible_kind TEXT NOT NULL DEFAULT ''");
    }
    if (!hitColsAfter.some((c) => c.name === "mix_group_id")) {
      this.db.exec("ALTER TABLE hits ADD COLUMN mix_group_id TEXT");
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_hits_mix_group ON hits(mix_group_id)");

    // Pool cycles. A pool "cycle" runs from the first jar bought until the last one is
    // finished; cycle_id counts the resets. A jar finished mid-cycle remembers the cycle
    // its weight is still counted in, and a hit remembers the cycle it was taken from, so
    // reactivating that jar or undoing that hit later cannot add stock the pool never had.
    const hasCol = (table, col) =>
      this.db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!hasCol("stash_pools", "cycle_id")) {
      this.db.exec("ALTER TABLE stash_pools ADD COLUMN cycle_id INTEGER NOT NULL DEFAULT 0");
    }
    if (!hasCol("batches", "pool_cycle")) {
      this.db.exec("ALTER TABLE batches ADD COLUMN pool_cycle INTEGER");
    }
    if (!hasCol("hits", "pool_cycle")) {
      this.db.exec("ALTER TABLE hits ADD COLUMN pool_cycle INTEGER");
    }

    // Seed stash_pools for flower & concentrate from existing active batches if absent
    const nowIso = new Date().toISOString();
    for (const cat of POOLED_CATEGORIES) {
      const existingPool = this.db
        .prepare("SELECT category FROM stash_pools WHERE category = ?")
        .get(cat);
      if (!existingPool) {
        const totals = this.db
          .prepare(
            `SELECT COALESCE(SUM(remaining_amount), 0) AS rem,
                    COALESCE(SUM(initial_amount), 0) AS init
             FROM batches
             WHERE status = 'active' AND category = ? AND unit = 'g'`,
          )
          .get(cat);
        const hitTotals = this.db
          .prepare(
            `SELECT COALESCE(SUM(h.count), 0) AS c
             FROM hits h
             JOIN batches b ON b.id = h.batch_id
             WHERE b.status = 'active' AND b.category = ?`,
          )
          .get(cat);
        this.db
          .prepare(
            `INSERT INTO stash_pools (category, remaining_amount, cycle_bought_amount, cycle_hits, updated_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(cat, Number(totals.rem || 0), Number(totals.init || 0), Number(hitTotals.c || 0), nowIso);
      }
    }

    const cols = this.db.prepare("PRAGMA table_info(paired_devices)").all();
    if (!cols.some((c) => c.name === "expires_at")) {
      this.db.exec("ALTER TABLE paired_devices ADD COLUMN expires_at TEXT");
    }

    // Backfill expires_at for legacy device rows
    const legacyRows = this.db
      .prepare("SELECT id, created_at FROM paired_devices WHERE expires_at IS NULL")
      .all();
    if (legacyRows.length > 0) {
      const upd = this.db.prepare("UPDATE paired_devices SET expires_at = ? WHERE id = ?");
      for (const r of legacyRows) {
        const baseMs = Date.parse(r.created_at) || Date.now();
        upd.run(new Date(baseMs + SESSION_TTL_MS).toISOString(), r.id);
      }
    }

    // Covering & ordering indexes created after all column/table migrations finish
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_hits_batch_method_count ON hits(batch_id, method, count);
      CREATE INDEX IF NOT EXISTS idx_batches_cat_status ON batches(category, status, purchase_date DESC, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_reviews_batch_order ON reviews(batch_id, created_at DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_checkins_order ON checkins(created_at DESC, id ASC);
      CREATE INDEX IF NOT EXISTS idx_checkins_partner ON checkins(partner_batch_id);
      CREATE INDEX IF NOT EXISTS idx_checkins_hit ON checkins(hit_id);
      CREATE INDEX IF NOT EXISTS idx_notes_order ON notes(created_at DESC, id ASC);
      PRAGMA user_version = ${SCHEMA_USER_VERSION};
    `);
    this._clearStmts();
  }

  getPoolWeightedPricePerUnit(category) {
    if (!isPooledCategory(category)) return 0;
    const active = this._stmt(
      `SELECT COALESCE(SUM(price), 0) AS total_price,
              COALESCE(SUM(initial_amount), 0) AS total_amt
       FROM batches
       WHERE status = 'active' AND category = ? AND unit = 'g' AND initial_amount > 0 AND price > 0`,
    ).get(category);
    if (active && Number(active.total_amt) > 0) {
      return Number(active.total_price) / Number(active.total_amt);
    }
    const recent = this._stmt(
      `SELECT price, initial_amount
       FROM batches
       WHERE category = ? AND unit = 'g' AND initial_amount > 0 AND price > 0
       ORDER BY purchase_date DESC, created_at DESC
       LIMIT 5`,
    ).all(category);
    const totalAmt = recent.reduce((s, r) => s + Number(r.initial_amount), 0);
    const totalPrice = recent.reduce((s, r) => s + Number(r.price), 0);
    return totalAmt > 0 ? totalPrice / totalAmt : 0;
  }

  getPool(category) {
    if (!isPooledCategory(category)) {
      throw new ValidationError("Invalid stash pool category.");
    }
    const row = this._stmt("SELECT * FROM stash_pools WHERE category = ?").get(category);
    const activeRow = this._stmt(
      `SELECT COUNT(*) AS c, COALESCE(SUM(initial_amount), 0) AS active_init
       FROM batches WHERE status = 'active' AND category = ?`,
    ).get(category);
    const avgPrice = this.getPoolWeightedPricePerUnit(category);
    return {
      category,
      remaining_amount: row ? Number(row.remaining_amount) : 0,
      cycle_bought_amount: row ? Number(row.cycle_bought_amount) : 0,
      cycle_hits: row ? Number(row.cycle_hits) : 0,
      cycle_id: row ? Number(row.cycle_id) || 0 : 0,
      active_batch_count: Number(activeRow?.c || 0),
      active_initial_total: Number(activeRow?.active_init || 0),
      avg_price_per_unit: avgPrice,
      unit: "g",
      updated_at: row ? row.updated_at : new Date().toISOString(),
    };
  }

  getPools() {
    return {
      flower: this.getPool("flower"),
      concentrate: this.getPool("concentrate"),
    };
  }

  setPoolTotal(category, newRemaining) {
    if (!isPooledCategory(category)) {
      throw new ValidationError("Invalid stash pool category.");
    }
    const rem = assertFiniteNumber(newRemaining, 0, 1_000_000, undefined, "remaining_amount");
    const rounded = Math.round(rem * 1000) / 1000;
    const now = new Date().toISOString();
    const cur = this.getPool(category);
    const nextBought =
      rounded === 0 && cur.active_batch_count === 0
        ? 0
        : Math.max(cur.cycle_bought_amount, rounded);
    const nextHits = rounded === 0 && cur.active_batch_count === 0 ? 0 : cur.cycle_hits;

    this._stmt(
      `INSERT INTO stash_pools (category, remaining_amount, cycle_bought_amount, cycle_hits, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(category) DO UPDATE SET
         remaining_amount = excluded.remaining_amount,
         cycle_bought_amount = excluded.cycle_bought_amount,
         cycle_hits = excluded.cycle_hits,
         updated_at = excluded.updated_at`,
    ).run(category, rounded, nextBought, nextHits, now);
    if (rounded === 0 && cur.active_batch_count === 0) {
      // Weighed down to nothing with no jar open: the cycle is over
      this._stmt("UPDATE stash_pools SET cycle_id = cycle_id + 1 WHERE category = ?").run(category);
    }
    this._bumpRev();
    return this.getPools();
  }

  /** Ends a pool's cycle: nothing left, nothing bought, and a new cycle id. */
  resetPool(category) {
    this._stmt(
      `UPDATE stash_pools
       SET remaining_amount = 0, cycle_bought_amount = 0, cycle_hits = 0,
           cycle_id = cycle_id + 1, updated_at = ?
       WHERE category = ?`,
    ).run(new Date().toISOString(), category);
    this._bumpRev();
  }

  adjustPoolDelta(category, remainingDelta, boughtDelta = 0, hitsDelta = 0) {
    if (!isPooledCategory(category)) return;
    const cur = this.getPool(category);
    const nextRem = Math.max(0, Math.round((cur.remaining_amount + remainingDelta) * 10000) / 10000);
    const nextBought = Math.max(
      0,
      Math.round((cur.cycle_bought_amount + boughtDelta) * 10000) / 10000,
    );
    const nextHits = Math.max(0, Math.round(cur.cycle_hits + hitsDelta));
    const now = new Date().toISOString();
    this._stmt(
      `INSERT INTO stash_pools (category, remaining_amount, cycle_bought_amount, cycle_hits, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(category) DO UPDATE SET
         remaining_amount = excluded.remaining_amount,
         cycle_bought_amount = excluded.cycle_bought_amount,
         cycle_hits = excluded.cycle_hits,
         updated_at = excluded.updated_at`,
    ).run(category, nextRem, nextBought, nextHits, now);
    this._bumpRev();
  }

  getSettings() {
    if (this._settingsCache) {
      return structuredClone(this._settingsCache);
    }
    const row = this._stmt("SELECT value FROM settings WHERE key = 'app_settings'").get();
    const defs = defaultSettings();
    let result = defs;
    if (row) {
      const parsed = safeJsonParse(row.value, defs);
      try {
        const upgraded = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...parsed } : defs;
        if (Array.isArray(upgraded.ingestible_kinds)) {
          const ingSig = upgraded.ingestible_kinds.map((k) => k?.id).join(",");
          if (ingSig === "gummies,chocolate,capsules,oil,drink,rso") {
            upgraded.ingestible_kinds = DEFAULT_INGESTIBLE_KINDS.map((k) => ({ ...k }));
          }
        }
        if (Array.isArray(upgraded.concentrate_kinds)) {
          upgraded.concentrate_kinds = upgraded.concentrate_kinds.map((k) =>
            k && k.id === "distillate" && k.label === "Distillate / RSO"
              ? { ...k, label: "Distillate" }
              : k,
          );
        }
        // v0.1.5 moved capsules from grams to mg and tincture from grams to mL. A stored
        // dose that is still the old gram default (0.05) would now log 0.05 mg / 0.05 mL.
        if (upgraded.default_doses && typeof upgraded.default_doses === "object") {
          const doses = { ...upgraded.default_doses };
          if (Number(doses.capsules) === 0.05) doses.capsules = defs.default_doses.capsules;
          if (Number(doses.tincture) === 0.05) doses.tincture = defs.default_doses.tincture;
          upgraded.default_doses = doses;
        }
        if (upgraded.methods_by_category && typeof upgraded.methods_by_category === "object") {
          const defMbc = defaultMethodsByCategory();
          const fSig = Array.isArray(upgraded.methods_by_category.flower)
            ? upgraded.methods_by_category.flower.join(",")
            : "";
          const cSig = Array.isArray(upgraded.methods_by_category.concentrate)
            ? upgraded.methods_by_category.concentrate.join(",")
            : "";
          const kSig = Array.isArray(upgraded.methods_by_category.cart)
            ? upgraded.methods_by_category.cart.join(",")
            : "";
          const eSig = Array.isArray(upgraded.methods_by_category.edible)
            ? upgraded.methods_by_category.edible.join(",")
            : "";
          const nextMbc = { ...upgraded.methods_by_category };
          if (fSig === "bong,joint,pipe,dry_herb_vape") {
            nextMbc.flower = defMbc.flower;
          }
          if (
            cSig === "dab,edible,capsules,tincture,hash" ||
            cSig === "dab,hash,dry_herb_vape,bong,pipe,joint"
          ) {
            nextMbc.concentrate = defMbc.concentrate;
          }
          if (kSig === "cart" && eSig === "edible,capsules,tincture,rso") {
            nextMbc.cart = defMbc.cart;
          }
          if (eSig === "edible" || eSig === "edible,capsules,tincture,rso") {
            nextMbc.edible = defMbc.edible;
          }
          upgraded.methods_by_category = nextMbc;
        }
        result = sanitizeSettingsObject(upgraded, defs);
      } catch {
        result = defs;
      }
    }
    this._settingsCache = result;
    return structuredClone(result);
  }

  saveSettings(settings) {
    const current = this.getSettings();
    const sanitized = sanitizeSettingsObject(settings, current);
    this._stmt(
      `INSERT INTO settings (key, value) VALUES ('app_settings', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(JSON.stringify(sanitized));
    this._settingsCache = null;
    this._bumpRev();
    return sanitized;
  }

  getUnreferencedPhotos(candidates) {
    if (!Array.isArray(candidates) || candidates.length === 0) return [];
    const validUnique = [];
    const seen = new Set();
    for (const c of candidates) {
      if (typeof c === "string" && isValidPhotoFilename(c) && !seen.has(c)) {
        seen.add(c);
        validUnique.push(c);
      }
    }
    if (validUnique.length === 0) return [];
    const referenced = new Set();
    for (const row of this._stmt("SELECT photos_json FROM batches").all()) {
      for (const p of safeJsonParse(row.photos_json, [])) {
        if (typeof p === "string") referenced.add(p);
      }
    }
    return validUnique.filter((c) => !referenced.has(c));
  }

  /**
   * The single "Your notes" text box from earlier versions becomes the first
   * dated entry, stamped with the strain's creation time. The old column is
   * left as it was so an older TerpJar still shows it.
   */
  migrateLegacyStrainNotes() {
    const rows = this._stmt("SELECT id, notes, created_at FROM strains WHERE notes_migrated = 0").all();
    if (rows.length === 0) return;
    const ins = this._stmt(
      "INSERT INTO notes (id, strain_id, batch_id, body, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)",
    );
    const mark = this._stmt("UPDATE strains SET notes_migrated = 1 WHERE id = ?");
    this.db.exec("BEGIN");
    try {
      for (const r of rows) {
        const body = String(r.notes || "").trim();
        if (body) ins.run(crypto.randomUUID(), r.id, body, r.created_at, r.created_at);
        mark.run(r.id);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    this._bumpRev();
  }

  customTerpeneNames() {
    if (this._customTerpenesCache) {
      return this._customTerpenesCache;
    }
    const list = this._stmt("SELECT name FROM terpene_edits")
      .all()
      .map((r) => r.name)
      .filter((n) => !CANONICAL_BY_KEY.has(n.toLowerCase()));
    this._customTerpenesCache = list;
    return list;
  }

  findOrCreateStrain(name, strainType, lineage, sativaPct = undefined, { allowClearLineage = false } = {}) {
    const trimmed = cleanStr(name, 120);
    if (!trimmed) throw new ValidationError("Strain name is required.");

    const safeType = assertEnum(strainType, ALLOWED_STRAIN_TYPES, "hybrid", "strain_type");
    const safeLineage = cleanStr(lineage, 160);
    const parsedSativa = assertOptionalInt(sativaPct, 0, 100, "sativa_pct");

    const existing = this._stmt(
      "SELECT id, strain_type, sativa_pct, lineage FROM strains WHERE name = ? COLLATE NOCASE",
    ).get(trimmed);

    if (existing) {
      const nextType = strainType ? safeType : existing.strain_type;
      const nextLineage = allowClearLineage ? safeLineage : safeLineage || existing.lineage;
      const nextSativa =
        nextType === "hybrid"
          ? parsedSativa != null
            ? parsedSativa
            : existing.sativa_pct != null
              ? Number(existing.sativa_pct)
              : 50
          : null;
      this._stmt("UPDATE strains SET strain_type = ?, sativa_pct = ?, lineage = ? WHERE id = ?").run(
        nextType,
        nextSativa,
        nextLineage,
        existing.id,
      );
      this._bumpRev();
      return existing.id;
    }

    const finalSativa = safeType === "hybrid" ? (parsedSativa ?? 50) : null;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this._stmt(
      `INSERT INTO strains (id, name, strain_type, sativa_pct, lineage, notes, notes_migrated, created_at)
       VALUES (?, ?, ?, ?, ?, '', 1, ?)`,
    ).run(id, trimmed, safeType, finalSativa, safeLineage, now);
    this._bumpRev();
    return id;
  }

  /** Runs fn in one transaction, so a validation error part-way leaves nothing behind. */
  inTransaction(fn) {
    this.db.exec("BEGIN");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  // A failed save must not leave a new, empty strain in the library
  createBatch(input) {
    return this.inTransaction(() => this.createBatchUnsafe(input));
  }

  updateBatch(input) {
    return this.inTransaction(() => this.updateBatchUnsafe(input));
  }

  createBatchUnsafe(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid batch payload.");
    }
    const category = assertEnum(input.category, ALLOWED_CATEGORIES, "flower", "category");
    const productName = cleanStr(input.product_name, 120);
    const rawStrainName = cleanStr(input.strain_name, 120);

    const strainlessAllowed = new Set(
      this.getSettings().buy_defaults?.strainless_categories ?? ["edible"],
    ).has(category);
    if (!rawStrainName && !productName) {
      throw new ValidationError(
        strainlessAllowed ? "Product name is required." : "Strain name is required.",
      );
    }
    if (!strainlessAllowed && !rawStrainName) {
      throw new ValidationError("Strain name is required.");
    }

    let strainId = null;
    let batchStrainType = null;
    let batchSativaPct = null;
    if (rawStrainName) {
      strainId = this.findOrCreateStrain(
        rawStrainName,
        input.strain_type,
        input.lineage,
        input.sativa_pct,
      );
    } else {
      const rawType =
        input.strain_type == null || String(input.strain_type).trim() === ""
          ? null
          : String(input.strain_type).trim();
      if (rawType !== null && !ALLOWED_STRAIN_TYPES.has(rawType)) {
        throw new ValidationError("Invalid strain_type.");
      }
      batchStrainType = rawType;
      const parsedSativa = assertOptionalInt(input.sativa_pct, 0, 100, "sativa_pct");
      batchSativaPct = batchStrainType === "hybrid" ? (parsedSativa ?? 50) : null;
    }

    const ingestibleKind =
      category === "edible" ? assertKindSlug(input.ingestible_kind, "ingestible_kind") : "";
    const concentrateKind =
      hasConcentrateKind(category) ? assertKindSlug(input.concentrate_kind, "concentrate_kind") : "";
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const purchaseDate = cleanStr(input.purchase_date, 32) || localDateKey(new Date());

    const unit = assertEnum(input.unit, ALLOWED_UNITS, "g", "unit");
    const initAmt = assertFiniteNumber(input.initial_amount, 0, 1_000_000, 0, "initial_amount");
    const pieces = assertOptionalInt(input.pieces_total, 0, 100_000, "pieces_total");
    const price = assertFiniteNumber(input.price, 0, 1_000_000, 0, "price");
    const thcPct = assertFiniteOptional(input.thc_pct, 0, 100, "thc_pct");
    const cbdPct = assertFiniteOptional(input.cbd_pct, 0, 100, "cbd_pct");
    const cbgPct = assertFiniteOptional(input.cbg_pct, 0, 100, "cbg_pct");
    const totalTerpsPct = assertFiniteOptional(input.total_terps_pct, 0, 100, "total_terps_pct");

    const pinnedCount = this._stmt(
      "SELECT COUNT(*) AS c FROM batches WHERE is_pinned = 1 AND status = 'active'",
    ).get().c;
    const shouldPin = Boolean(input.pin_active) || pinnedCount === 0;
    if (shouldPin) {
      this._stmt("UPDATE batches SET is_pinned = 0").run();
    }

    this._stmt(
      `INSERT INTO batches (
        id, strain_id, product_name, batch_strain_type, batch_sativa_pct, ingestible_kind, concentrate_kind,
        category, grower, dispensary, purchase_date, harvest_date, date_kind,
        batch_code, initial_amount, remaining_amount, unit, pieces_total, pieces_remaining,
        price, thc_pct, cbd_pct, cbg_pct, total_terps_pct, terpenes_json, status, is_pinned,
        photos_json, bud_flaws_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
    ).run(
      id,
      strainId,
      productName,
      batchStrainType,
      batchSativaPct,
      ingestibleKind,
      concentrateKind,
      category,
      cleanStr(input.grower, 160),
      cleanStr(input.dispensary, 160),
      purchaseDate,
      cleanStr(input.harvest_date, 32),
      assertEnum(input.date_kind, ALLOWED_DATE_KINDS, "packaged", "date_kind"),
      cleanStr(input.batch_code, 80),
      initAmt,
      initAmt,
      unit,
      pieces,
      pieces,
      price,
      thcPct,
      cbdPct,
      cbgPct,
      totalTerpsPct,
      JSON.stringify(cleanTerpenes(input.terpenes, this.customTerpeneNames())),
      shouldPin ? 1 : 0,
      JSON.stringify(cleanPhotos(input.photos)),
      JSON.stringify(cleanStringArray(input.bud_flaws, 20, 60)),
      now,
    );

    if (isPooledCategory(category) && unit === "g" && initAmt > 0) {
      this.adjustPoolDelta(category, initAmt, initAmt, 0);
    }

    this._bumpRev();
    return this.getBatch(id);
  }

  updateBatchUnsafe(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid batch payload.");
    }
    const batchId = cleanStr(input.id, 64);
    if (!batchId) throw new ValidationError("Batch id is required.");

    const existing = this.getBatch(batchId);
    if (!existing) throw new NotFoundError("Batch not found.");

    const category = assertEnum(input.category, ALLOWED_CATEGORIES, existing.category, "category");
    const productName =
      input.product_name !== undefined ? cleanStr(input.product_name, 120) : existing.product_name;
    const rawStrainName =
      input.strain_name !== undefined ? cleanStr(input.strain_name, 120) : existing.strain_name;

    const strainlessAllowed = new Set(
      this.getSettings().buy_defaults?.strainless_categories ?? ["edible"],
    ).has(category);
    if (!rawStrainName && !productName) {
      throw new ValidationError(
        strainlessAllowed ? "Product name is required." : "Strain name is required.",
      );
    }
    if (!strainlessAllowed && !rawStrainName) {
      throw new ValidationError("Strain name is required.");
    }

    let strainId = null;
    let batchStrainType = null;
    let batchSativaPct = null;
    if (rawStrainName) {
      strainId = this.findOrCreateStrain(
        rawStrainName,
        input.strain_type,
        input.lineage,
        input.sativa_pct,
        { allowClearLineage: input.lineage !== undefined },
      );
    } else {
      const hasIncomingType = Object.prototype.hasOwnProperty.call(input, "strain_type");
      const rawType = hasIncomingType
        ? input.strain_type == null || String(input.strain_type).trim() === ""
          ? null
          : String(input.strain_type).trim()
        : existing.strain_type;
      if (rawType !== null && !ALLOWED_STRAIN_TYPES.has(rawType)) {
        throw new ValidationError("Invalid strain_type.");
      }
      batchStrainType = rawType;
      const parsedSativa =
        input.sativa_pct !== undefined
          ? assertOptionalInt(input.sativa_pct, 0, 100, "sativa_pct")
          : existing.sativa_pct;
      batchSativaPct = batchStrainType === "hybrid" ? (parsedSativa ?? 50) : null;
    }

    const ingestibleKind =
      category === "edible"
        ? input.ingestible_kind !== undefined
          ? assertKindSlug(input.ingestible_kind, "ingestible_kind")
          : existing.ingestible_kind
        : "";
    const concentrateKind =
      hasConcentrateKind(category)
        ? input.concentrate_kind !== undefined
          ? assertKindSlug(input.concentrate_kind, "concentrate_kind")
          : existing.concentrate_kind
        : "";
    const unit = assertEnum(input.unit, ALLOWED_UNITS, existing.unit, "unit");
    const status = assertEnum(input.status, ALLOWED_STATUSES, existing.status, "status");
    const initAmt = assertFiniteNumber(
      input.initial_amount,
      0,
      1_000_000,
      existing.initial_amount,
      "initial_amount",
    );
    const remAmt = assertFiniteNumber(
      input.remaining_amount,
      0,
      1_000_000,
      existing.remaining_amount,
      "remaining_amount",
    );
    // A field the caller leaves out keeps its stored value. Without this a partial
    // update zeroes the price, clears the lab numbers and drops the photo list
    // (whose files are then deleted from disk as orphans).
    const keep = (key) => (input[key] !== undefined ? input[key] : existing[key]);
    const piecesTotal = assertOptionalInt(keep("pieces_total"), 0, 100_000, "pieces_total");
    const piecesRem = assertOptionalInt(keep("pieces_remaining"), 0, 100_000, "pieces_remaining");
    const price = assertFiniteNumber(keep("price"), 0, 1_000_000, 0, "price");
    const thcPct = assertFiniteOptional(keep("thc_pct"), 0, 100, "thc_pct");
    const cbdPct = assertFiniteOptional(keep("cbd_pct"), 0, 100, "cbd_pct");
    const cbgPct = assertFiniteOptional(keep("cbg_pct"), 0, 100, "cbg_pct");
    const totalTerpsPct = assertFiniteOptional(keep("total_terps_pct"), 0, 100, "total_terps_pct");

    const nextPinned = status === "active" ? (existing.is_pinned ? 1 : 0) : 0;

    this._stmt(
      `UPDATE batches SET
        strain_id = ?, product_name = ?, batch_strain_type = ?, batch_sativa_pct = ?,
        ingestible_kind = ?, concentrate_kind = ?, category = ?, grower = ?, dispensary = ?,
        purchase_date = ?, harvest_date = ?, date_kind = ?, batch_code = ?,
        initial_amount = ?, remaining_amount = ?, unit = ?,
        pieces_total = ?, pieces_remaining = ?, price = ?,
        thc_pct = ?, cbd_pct = ?, cbg_pct = ?, total_terps_pct = ?,
        terpenes_json = ?, status = ?, is_pinned = ?, photos_json = ?
       WHERE id = ?`,
    ).run(
      strainId,
      productName,
      batchStrainType,
      batchSativaPct,
      ingestibleKind,
      concentrateKind,
      category,
      cleanStr(keep("grower"), 160),
      cleanStr(keep("dispensary"), 160),
      cleanStr(input.purchase_date, 32) || existing.purchase_date,
      cleanStr(keep("harvest_date"), 32),
      assertEnum(input.date_kind, ALLOWED_DATE_KINDS, existing.date_kind, "date_kind"),
      cleanStr(keep("batch_code"), 80),
      initAmt,
      status === "empty" ? 0 : remAmt,
      unit,
      piecesTotal,
      status === "empty" && piecesTotal != null ? 0 : piecesRem,
      price,
      thcPct,
      cbdPct,
      cbgPct,
      totalTerpsPct,
      JSON.stringify(cleanTerpenes(keep("terpenes"), this.customTerpeneNames())),
      status,
      nextPinned,
      JSON.stringify(cleanPhotos(keep("photos"))),
      batchId,
    );
    // An older phone client doesn't send the list; leave what is stored alone then
    if (Array.isArray(input.bud_flaws)) {
      this._stmt("UPDATE batches SET bud_flaws_json = ? WHERE id = ?").run(
        JSON.stringify(cleanStringArray(input.bud_flaws, 20, 60)),
        batchId,
      );
    }

    if (existing.is_pinned && status !== "active") {
      const nextActive = this._stmt(
        "SELECT id FROM batches WHERE status = 'active' ORDER BY purchase_date DESC, created_at DESC LIMIT 1",
      ).get();
      if (nextActive) {
        this._stmt("UPDATE batches SET is_pinned = 1 WHERE id = ?").run(nextActive.id);
      }
    }

    // Keep pooled stash in sync across amount, category, and status transitions
    const wasPooledActive =
      isPooledCategory(existing.category) && existing.unit === "g" && existing.status === "active";
    const isPooledActive = isPooledCategory(category) && unit === "g" && status === "active";
    if (wasPooledActive && isPooledActive) {
      if (existing.category === category) {
        const delta = initAmt - existing.initial_amount;
        if (Math.abs(delta) > 1e-9) {
          this.adjustPoolDelta(category, delta, delta, 0);
        }
      } else {
        this.adjustPoolDelta(existing.category, -existing.initial_amount, -existing.initial_amount, 0);
        this.adjustPoolDelta(category, initAmt, initAmt, 0);
      }
    } else if (wasPooledActive && !isPooledActive) {
      if (status === "empty" && existing.category === category) {
        // Its weight stays counted in this cycle (it was smoked from the pool)
        this._stmt("UPDATE batches SET pool_cycle = ? WHERE id = ?").run(
          this.getPool(existing.category).cycle_id,
          batchId,
        );
        const remainingActive = Number(
          this._stmt("SELECT COUNT(*) AS c FROM batches WHERE status = 'active' AND category = ?").get(
            existing.category,
          ).c || 0,
        );
        if (remainingActive === 0) {
          this.resetPool(existing.category);
        }
      } else {
        this.adjustPoolDelta(existing.category, -existing.initial_amount, -existing.initial_amount, 0);
        this._stmt("UPDATE batches SET pool_cycle = NULL WHERE id = ?").run(batchId);
      }
    } else if (!wasPooledActive && isPooledActive) {
      // A jar finished earlier in this same cycle is still counted in the pool's
      // bought total; putting it back on the shelf must not add its weight twice.
      // (If some is really left, a re-weigh corrects the pool.)
      const stamp = this._stmt("SELECT pool_cycle FROM batches WHERE id = ?").get(batchId);
      const stillCounted =
        stamp?.pool_cycle != null &&
        existing.category === category &&
        Number(stamp.pool_cycle) === this.getPool(category).cycle_id;
      if (!stillCounted) {
        this.adjustPoolDelta(category, initAmt, initAmt, 0);
      }
      this._stmt("UPDATE batches SET pool_cycle = NULL WHERE id = ?").run(batchId);
    }

    this._bumpRev();
    const updated = this.getBatch(batchId);
    if (!updated) throw new NotFoundError("Batch not found.");
    return updated;
  }

  deleteBatch(batchId) {
    const id = cleanStr(batchId, 64);
    const existing = this.getBatch(id);
    const photos = existing ? existing.photos : [];
    if (existing && isPooledCategory(existing.category) && existing.unit === "g" && existing.status === "active") {
      this.adjustPoolDelta(existing.category, -existing.initial_amount, -existing.initial_amount, 0);
    }
    this._stmt("UPDATE checkins SET partner_batch_id = '' WHERE partner_batch_id = ?").run(id);
    this._stmt("DELETE FROM batches WHERE id = ?").run(id);
    if (existing?.is_pinned) {
      const nextActive = this._stmt(
        "SELECT id FROM batches WHERE status = 'active' ORDER BY purchase_date DESC, created_at DESC LIMIT 1",
      ).get();
      if (nextActive) {
        this._stmt("UPDATE batches SET is_pinned = 1 WHERE id = ?").run(nextActive.id);
      }
    }
    if (existing && isPooledCategory(existing.category)) {
      const remainingActive = Number(
        this._stmt("SELECT COUNT(*) AS c FROM batches WHERE status = 'active' AND category = ?").get(
          existing.category,
        ).c || 0,
      );
      if (remainingActive === 0) {
        this.resetPool(existing.category);
      }
    }
    this._bumpRev();
    return this.getUnreferencedPhotos(photos);
  }

  pinBatch(batchId) {
    const id = cleanStr(batchId, 64);
    const existing = this.getBatch(id);
    if (!existing) throw new NotFoundError("Batch not found.");
    if (existing.status !== "active") {
      throw new ValidationError("Only active items can be pinned.");
    }
    this._stmt("UPDATE batches SET is_pinned = 0").run();
    this._stmt("UPDATE batches SET is_pinned = 1 WHERE id = ?").run(id);
    this._bumpRev();
    return this.getBatch(id);
  }

  _formatReviewRow(r) {
    return {
      id: r.id,
      batch_id: r.batch_id,
      label: r.label || "",
      overall_rating: Number(r.overall_rating),
      flavor_score: Number(r.flavor_score),
      potency_score: Number(r.potency_score),
      smoothness_score: Number(r.smoothness_score),
      burn_score: Number(r.burn_score) || 0,
      bag_appeal_score: Number(r.bag_appeal_score),
      value_score: Number(r.value_score),
      effects: safeJsonParse(r.effects_json, []),
      aromas: safeJsonParse(r.aromas_json, []),
      flavors: safeJsonParse(r.flavors_json, []),
      negatives: safeJsonParse(r.negatives_json, []),
      would_buy_again: Boolean(r.would_buy_again),
      notes: r.notes || "",
      created_at: r.created_at || r.updated_at,
      updated_at: r.updated_at,
    };
  }

  _formatCheckinRow(c) {
    const rating = Number(c.overall_rating);
    const entryKind =
      c.entry_kind === "nose" || (rating === 0 && c.entry_kind !== "sesh") ? "nose" : "sesh";
    return {
      id: c.id,
      batch_id: c.batch_id,
      entry_kind: entryKind,
      overall_rating: rating,
      trend: ALLOWED_TRENDS.has(c.trend) ? c.trend : "",
      method: c.method || "",
      setup_note: c.setup_note || "",
      partner_batch_id: c.partner_batch_id || null,
      mix_summary: c.mix_summary || "",
      hit_id: c.hit_id || null,
      aromas: safeJsonParse(c.aromas_json, []),
      tastes: safeJsonParse(c.tastes_json, []),
      effects: safeJsonParse(c.effects_json, []),
      negatives: safeJsonParse(c.negatives_json, []),
      moments: cleanMoments(safeJsonParse(c.moments_json, [])),
      note: c.note || "",
      created_at: c.created_at,
      updated_at: c.updated_at || null,
    };
  }

  _formatNoteRow(n) {
    return {
      id: n.id,
      strain_id: n.strain_id ?? null,
      batch_id: n.batch_id ?? null,
      body: n.body,
      created_at: n.created_at,
      updated_at: n.updated_at,
    };
  }

  _hydrateBatchRows(batchRows, reviewsByBatch, checkinsByBatch, notesByBatch, hitCountsByBatch) {
    if (batchRows.length === 0) return [];
    const customTerps = this.customTerpeneNames();
    return batchRows.map((r) => {
      const hasStrain = Boolean(r.strain_id && r.strain_name);
      const ownType = ALLOWED_STRAIN_TYPES.has(r.batch_strain_type) ? r.batch_strain_type : null;
      const effectiveType = hasStrain ? r.strain_type : ownType;
      const effectiveSativa = hasStrain
        ? r.sativa_pct != null
          ? Number(r.sativa_pct)
          : null
        : effectiveType === "hybrid" && r.batch_sativa_pct != null
          ? Number(r.batch_sativa_pct)
          : null;
      const batchReviews = reviewsByBatch.get(r.id) || [];
      return {
        id: r.id,
        strain_id: hasStrain ? r.strain_id : null,
        product_name: r.product_name || "",
        strain_name: hasStrain ? r.strain_name : "",
        strain_type: effectiveType,
        sativa_pct: effectiveSativa,
        lineage: hasStrain ? r.lineage || "" : "",
        category: r.category,
        ingestible_kind:
          r.category === "edible" && isSafeSlug(r.ingestible_kind) ? r.ingestible_kind : "",
        concentrate_kind:
          hasConcentrateKind(r.category) && isSafeSlug(r.concentrate_kind) ? r.concentrate_kind : "",
        grower: r.grower || "",
        dispensary: r.dispensary || "",
        purchase_date: r.purchase_date,
        harvest_date: r.harvest_date || "",
        date_kind: ALLOWED_DATE_KINDS.has(r.date_kind) ? r.date_kind : "packaged",
        batch_code: r.batch_code || "",
        initial_amount: Number(r.initial_amount),
        remaining_amount: Number(r.remaining_amount),
        unit: r.unit,
        pieces_total: r.pieces_total != null ? Number(r.pieces_total) : null,
        pieces_remaining: r.pieces_remaining != null ? Number(r.pieces_remaining) : null,
        price: Number(r.price),
        thc_pct: r.thc_pct != null ? Number(r.thc_pct) : null,
        cbd_pct: r.cbd_pct != null ? Number(r.cbd_pct) : null,
        cbg_pct: r.cbg_pct != null ? Number(r.cbg_pct) : null,
        total_terps_pct: r.total_terps_pct != null ? Number(r.total_terps_pct) : null,
        terpenes: mergeTerpenes(cleanTerpenesLoose(safeJsonParse(r.terpenes_json, [])), customTerps),
        status: r.status,
        is_pinned: Boolean(r.is_pinned),
        photos: safeJsonParse(r.photos_json, []),
        bud_flaws: safeJsonParse(r.bud_flaws_json, []),
        created_at: r.created_at,
        hit_count: hitCountsByBatch.get(r.id) || 0,
        review: batchReviews[0] || null,
        reviews: batchReviews,
        checkins: checkinsByBatch.get(r.id) || [],
        notes_log: notesByBatch.get(r.id) || [],
      };
    });
  }

  getBatch(batchId) {
    const id = cleanStr(batchId, 64);
    if (!id) return null;
    const row = this._stmt(
      `SELECT b.*, s.name AS strain_name, s.strain_type, s.sativa_pct, s.lineage
       FROM batches b
       LEFT JOIN strains s ON s.id = b.strain_id
       WHERE b.id = ?`,
    ).get(id);
    if (!row) return null;

    const reviews = this._stmt(
      "SELECT * FROM reviews WHERE batch_id = ? ORDER BY created_at DESC, updated_at DESC, rowid DESC",
    )
      .all(id)
      .map((r) => this._formatReviewRow(r));
    const reviewsByBatch = new Map([[id, reviews]]);

    const checkins = this._stmt(
      `SELECT * FROM checkins
       WHERE batch_id = ? OR partner_batch_id = ?
       ORDER BY created_at DESC, id ASC`,
    )
      .all(id, id)
      .map((c) => this._formatCheckinRow(c));
    const checkinsByBatch = new Map([[id, checkins]]);

    const notes = this._stmt(
      "SELECT * FROM notes WHERE batch_id = ? ORDER BY created_at DESC, id ASC",
    )
      .all(id)
      .map((n) => this._formatNoteRow(n));
    const notesByBatch = new Map([[id, notes]]);

    const hitRow = this._stmt(
      "SELECT COALESCE(SUM(count), 0) AS c FROM hits WHERE batch_id = ?",
    ).get(id);
    const hitCountsByBatch = new Map([[id, Number(hitRow?.c || 0)]]);

    return this._hydrateBatchRows(
      [row],
      reviewsByBatch,
      checkinsByBatch,
      notesByBatch,
      hitCountsByBatch,
    )[0];
  }

  getTrayActiveBatches(limit = 12) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 12));
    const rows = this._stmt(
      `SELECT b.id, b.strain_id, b.product_name, b.category, b.initial_amount,
              b.remaining_amount, b.unit, b.pieces_remaining, b.status, b.is_pinned,
              s.name AS strain_name
       FROM batches b
       LEFT JOIN strains s ON s.id = b.strain_id
       WHERE b.status = 'active'
       ORDER BY b.is_pinned DESC, b.purchase_date DESC, b.created_at DESC
       LIMIT ?`,
    ).all(safeLimit);
    return rows.map((r) => {
      const hasStrain = Boolean(r.strain_id && r.strain_name);
      return {
        id: r.id,
        product_name: r.product_name || "",
        strain_name: hasStrain ? r.strain_name : "",
        category: r.category,
        initial_amount: Number(r.initial_amount),
        remaining_amount: Number(r.remaining_amount),
        unit: r.unit,
        pieces_remaining: r.pieces_remaining != null ? Number(r.pieces_remaining) : null,
        status: r.status,
        is_pinned: Boolean(r.is_pinned),
      };
    });
  }

  listBatches(prefetchedNotes = null) {
    const reviewsByBatch = new Map();
    for (const r of this._stmt(
      "SELECT * FROM reviews ORDER BY created_at DESC, updated_at DESC, rowid DESC",
    ).all()) {
      const item = this._formatReviewRow(r);
      if (!reviewsByBatch.has(r.batch_id)) reviewsByBatch.set(r.batch_id, []);
      reviewsByBatch.get(r.batch_id).push(item);
    }

    const checkinsByBatch = new Map();
    for (const c of this.listCheckins()) {
      if (!checkinsByBatch.has(c.batch_id)) checkinsByBatch.set(c.batch_id, []);
      checkinsByBatch.get(c.batch_id).push(c);
      if (c.partner_batch_id && c.partner_batch_id !== c.batch_id) {
        if (!checkinsByBatch.has(c.partner_batch_id)) checkinsByBatch.set(c.partner_batch_id, []);
        checkinsByBatch.get(c.partner_batch_id).push(c);
      }
    }

    const notesByBatch = new Map();
    for (const n of prefetchedNotes ?? this.listNotes()) {
      if (!n.batch_id) continue;
      if (!notesByBatch.has(n.batch_id)) notesByBatch.set(n.batch_id, []);
      notesByBatch.get(n.batch_id).push(n);
    }

    const hitCounts = new Map();
    for (const row of this._stmt(
      "SELECT batch_id, COALESCE(SUM(count), 0) AS c FROM hits WHERE batch_id IS NOT NULL GROUP BY batch_id",
    ).all()) {
      hitCounts.set(row.batch_id, Number(row.c));
    }

    const rows = this._stmt(
      `SELECT b.*, s.name AS strain_name, s.strain_type, s.sativa_pct, s.lineage
       FROM batches b
       LEFT JOIN strains s ON s.id = b.strain_id
       ORDER BY b.is_pinned DESC,
                CASE b.status WHEN 'active' THEN 0 WHEN 'empty' THEN 1 ELSE 2 END,
                b.purchase_date DESC, b.created_at DESC`,
    ).all();

    return this._hydrateBatchRows(rows, reviewsByBatch, checkinsByBatch, notesByBatch, hitCounts);
  }

  /** Live sesh reviews & first impressions, newest first. */
  listCheckins() {
    return this._stmt("SELECT * FROM checkins ORDER BY created_at DESC, id ASC")
      .all()
      .map((c) => this._formatCheckinRow(c));
  }

  getCheckin(checkinId) {
    const id = cleanStr(checkinId, 64);
    if (!id) return null;
    const c = this._stmt("SELECT * FROM checkins WHERE id = ?").get(id);
    return c ? this._formatCheckinRow(c) : null;
  }

  addCheckin(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid check-in payload.");
    }
    const batchId = cleanStr(input.batch_id, 64);
    if (!batchId || !this._stmt("SELECT 1 FROM batches WHERE id = ?").get(batchId)) {
      throw new NotFoundError("Batch not found.");
    }
    const rating = Number(input.overall_rating ?? 0);
    // A score of 0 marks an unrated sesh or first-nose entry; scored entries are 1..10
    if (!Number.isFinite(rating) || (rating !== 0 && (rating < 1 || rating > 10))) {
      throw new ValidationError("A check-in needs a score from 1 to 10.");
    }
    const entryKind = ALLOWED_ENTRY_KINDS.has(input.entry_kind)
      ? input.entry_kind
      : rating === 0
        ? "nose"
        : "sesh";
    const rawPartner = input.partner_batch_id ? cleanStr(input.partner_batch_id, 64) : "";
    let partnerBatchId = "";
    if (rawPartner && rawPartner !== batchId) {
      if (!this._stmt("SELECT 1 FROM batches WHERE id = ?").get(rawPartner)) {
        throw new NotFoundError("Partner batch not found.");
      }
      partnerBatchId = rawPartner;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this._stmt(
      `INSERT INTO checkins (
         id, batch_id, entry_kind, overall_rating, trend, method, setup_note,
         partner_batch_id, mix_summary, hit_id, aromas_json, tastes_json,
         effects_json, negatives_json, moments_json, note, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(
      id,
      batchId,
      entryKind,
      rating,
      ALLOWED_TRENDS.has(input.trend) ? input.trend : "",
      cleanStr(input.method, 64),
      cleanStr(input.setup_note, 120),
      partnerBatchId,
      cleanStr(input.mix_summary, 200),
      cleanStr(input.hit_id, 64),
      JSON.stringify(cleanStringArray(input.aromas, 30, 60)),
      JSON.stringify(cleanStringArray(input.tastes, 30, 60)),
      JSON.stringify(cleanStringArray(input.effects, 30, 60)),
      JSON.stringify(cleanStringArray(input.negatives, 30, 60)),
      JSON.stringify(cleanMoments(input.moments)),
      cleanStr(input.note, 1000),
      now,
    );
    this._bumpRev();
    return this.getCheckin(id);
  }

  updateCheckin(checkinId, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid check-in payload.");
    }
    const id = cleanStr(checkinId, 64);
    const existing = this._stmt("SELECT * FROM checkins WHERE id = ?").get(id);
    if (!existing) throw new NotFoundError("Check-in not found.");

    const nextBatchId = input.batch_id !== undefined ? cleanStr(input.batch_id, 64) : existing.batch_id;
    if (!nextBatchId || !this._stmt("SELECT 1 FROM batches WHERE id = ?").get(nextBatchId)) {
      throw new NotFoundError("Batch not found.");
    }
    const nextRating =
      input.overall_rating !== undefined ? Number(input.overall_rating) : Number(existing.overall_rating);
    if (!Number.isFinite(nextRating) || (nextRating !== 0 && (nextRating < 1 || nextRating > 10))) {
      throw new ValidationError("A check-in needs a score from 1 to 10.");
    }
    const prevKind = existing.entry_kind === "nose" ? "nose" : "sesh";
    const nextKind =
      input.entry_kind !== undefined && ALLOWED_ENTRY_KINDS.has(input.entry_kind)
        ? input.entry_kind
        : prevKind;

    let nextPartner = existing.partner_batch_id || "";
    if (input.partner_batch_id !== undefined) {
      const rawPartner = input.partner_batch_id ? cleanStr(input.partner_batch_id, 64) : "";
      if (rawPartner && rawPartner !== nextBatchId) {
        if (!this._stmt("SELECT 1 FROM batches WHERE id = ?").get(rawPartner)) {
          throw new NotFoundError("Partner batch not found.");
        }
        nextPartner = rawPartner;
      } else {
        nextPartner = "";
      }
    } else if (nextPartner === nextBatchId) {
      nextPartner = "";
    }

    const nextTrend =
      input.trend !== undefined
        ? ALLOWED_TRENDS.has(input.trend)
          ? input.trend
          : ""
        : ALLOWED_TRENDS.has(existing.trend)
          ? existing.trend
          : "";
    const nextMethod = input.method !== undefined ? cleanStr(input.method, 64) : existing.method || "";
    const nextSetup =
      input.setup_note !== undefined ? cleanStr(input.setup_note, 120) : existing.setup_note || "";
    const nextMixSummary =
      input.mix_summary !== undefined ? cleanStr(input.mix_summary, 200) : existing.mix_summary || "";
    const nextHitId = input.hit_id !== undefined ? cleanStr(input.hit_id, 64) : existing.hit_id || "";
    const nextAromas =
      input.aromas !== undefined
        ? cleanStringArray(input.aromas, 30, 60)
        : safeJsonParse(existing.aromas_json, []);
    const nextTastes =
      input.tastes !== undefined
        ? cleanStringArray(input.tastes, 30, 60)
        : safeJsonParse(existing.tastes_json, []);
    const nextEffects =
      input.effects !== undefined
        ? cleanStringArray(input.effects, 30, 60)
        : safeJsonParse(existing.effects_json, []);
    const nextNegatives =
      input.negatives !== undefined
        ? cleanStringArray(input.negatives, 30, 60)
        : safeJsonParse(existing.negatives_json, []);
    const nextMoments =
      input.moments !== undefined
        ? cleanMoments(input.moments)
        : cleanMoments(safeJsonParse(existing.moments_json, []));
    const nextNote = input.note !== undefined ? cleanStr(input.note, 1000) : existing.note || "";

    this._stmt(
      `UPDATE checkins SET
         batch_id = ?, entry_kind = ?, overall_rating = ?, trend = ?, method = ?, setup_note = ?,
         partner_batch_id = ?, mix_summary = ?, hit_id = ?, aromas_json = ?, tastes_json = ?,
         effects_json = ?, negatives_json = ?, moments_json = ?, note = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextBatchId,
      nextKind,
      nextRating,
      nextTrend,
      nextMethod,
      nextSetup,
      nextPartner,
      nextMixSummary,
      nextHitId,
      JSON.stringify(nextAromas),
      JSON.stringify(nextTastes),
      JSON.stringify(nextEffects),
      JSON.stringify(nextNegatives),
      JSON.stringify(nextMoments),
      nextNote,
      new Date().toISOString(),
      id,
    );
    this._bumpRev();
    return this.getCheckin(id);
  }

  deleteCheckin(checkinId) {
    const res = this._stmt("DELETE FROM checkins WHERE id = ?").run(cleanStr(checkinId, 64));
    if (res.changes === 0) throw new NotFoundError("Check-in not found.");
    this._bumpRev();
  }

  _formatTerpeneEditRow(r) {
    return {
      name: r.name,
      family: r.family,
      aroma: r.aroma,
      taste: r.taste,
      also_in: r.also_in,
      notes: r.notes,
      aroma_tags: r.aroma_tags_json ? cleanTagList(safeJsonParse(r.aroma_tags_json, null)) : null,
      taste_tags: r.taste_tags_json ? cleanTagList(safeJsonParse(r.taste_tags_json, null)) : null,
      custom: !CANONICAL_BY_KEY.has(r.name.toLowerCase()),
      updated_at: r.updated_at,
    };
  }

  /** Edited built-in terpenes and the user's own, by name. */
  listTerpeneEdits() {
    return this._stmt("SELECT * FROM terpene_edits ORDER BY name COLLATE NOCASE")
      .all()
      .map((r) => this._formatTerpeneEditRow(r));
  }

  /** Smell family ids a terpene may use: the built-in ones plus any the user added. */
  terpeneFamilyIds() {
    const ids = new Set(BUILTIN_TERPENE_FAMILIES);
    for (const f of this.getTerpeneLayout()?.families ?? []) ids.add(f.id);
    return ids;
  }

  /** The user's smell families and clock spokes, or null while the defaults are in use. */
  getTerpeneLayout() {
    const row = this._stmt("SELECT value FROM settings WHERE key = 'terpene_layout'").get();
    if (!row) return null;
    try {
      return sanitizeTerpeneLayout(safeJsonParse(row.value, null));
    } catch {
      return null;
    }
  }

  /** Saves the smell families and clock spokes; null puts the defaults back. */
  saveTerpeneLayout(input) {
    if (input == null) {
      this._stmt("DELETE FROM settings WHERE key = 'terpene_layout'").run();
      this._bumpRev();
      return null;
    }
    const layout = sanitizeTerpeneLayout(input);
    this._stmt(
      `INSERT INTO settings (key, value) VALUES ('terpene_layout', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(JSON.stringify(layout));
    this._bumpRev();
    return layout;
  }

  /**
   * Saves reference notes for a terpene. `original_name` is the terpene being
   * edited; leave it out to add a new one. Only the user's own can be renamed,
   * and a rename follows through to the jars that list the old name.
   */
  saveTerpene(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid terpene payload.");
    }
    const raw = cleanStr(input.name, 40);
    if (!raw) throw new ValidationError("A terpene needs a name.");
    if (raw === "." || raw === "..") throw new ValidationError("Invalid terpene name.");
    const canonical = canonicalTerpeneName(raw);
    const builtin = CANONICAL_BY_KEY.has(canonical.toLowerCase());
    if (builtin && canonical.toLowerCase() !== raw.toLowerCase()) {
      throw new ValidationError(`"${raw}" is a spelling of ${canonical}: edit that one instead.`);
    }
    const name = builtin ? canonical : raw;
    const original = cleanStr(input.original_name, 40);
    const keyChanging = Boolean(original) && original.toLowerCase() !== name.toLowerCase();
    const renaming = Boolean(original) && original !== name;
    if (keyChanging && CANONICAL_BY_KEY.has(original.toLowerCase())) {
      throw new ValidationError("Built-in terpenes can't be renamed.");
    }
    const exists = Boolean(this._stmt("SELECT 1 FROM terpene_edits WHERE name = ?").get(name));
    if ((!original || keyChanging) && (builtin || exists)) {
      throw new ValidationError(`${name} already exists: edit that one instead.`);
    }
    const family = assertEnum(input.family, this.terpeneFamilyIds(), undefined, "smell family");
    const aromaTags = cleanTagList(input.aroma_tags);
    const tasteTags = cleanTagList(input.taste_tags);

    this.inTransaction(() => {
      if (renaming) {
        if (keyChanging) {
          this._stmt("DELETE FROM terpene_edits WHERE name = ?").run(original);
        }
        const extraNames = [...this.customTerpeneNames().filter((n) => n.toLowerCase() !== original.toLowerCase()), name];
        const update = this._stmt("UPDATE batches SET terpenes_json = ? WHERE id = ?");
        for (const b of this._stmt("SELECT id, terpenes_json FROM batches").all()) {
          const list = cleanTerpenesLoose(safeJsonParse(b.terpenes_json, []));
          if (!list.some((t) => t.name.toLowerCase() === original.toLowerCase())) continue;
          const renamed = list.map((t) => (t.name.toLowerCase() === original.toLowerCase() ? { ...t, name } : t));
          update.run(JSON.stringify(mergeTerpenes(renamed, extraNames)), b.id);
        }
        const curLayout = this.getTerpeneLayout();
        if (curLayout && curLayout.clock.some((c) => c.toLowerCase() === original.toLowerCase())) {
          this.saveTerpeneLayout({
            ...curLayout,
            clock: curLayout.clock.map((c) => (c.toLowerCase() === original.toLowerCase() ? name : c)),
          });
        }
      }
      this._stmt(
        `INSERT INTO terpene_edits (name, family, aroma, taste, also_in, notes, aroma_tags_json, taste_tags_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET
           name = excluded.name, family = excluded.family, aroma = excluded.aroma, taste = excluded.taste,
           also_in = excluded.also_in, notes = excluded.notes, aroma_tags_json = excluded.aroma_tags_json,
           taste_tags_json = excluded.taste_tags_json, updated_at = excluded.updated_at`,
      ).run(
        name,
        family,
        cleanStr(input.aroma, 160),
        cleanStr(input.taste, 160),
        cleanStr(input.also_in, 160),
        cleanStr(input.notes, 400),
        aromaTags ? JSON.stringify(aromaTags) : null,
        tasteTags ? JSON.stringify(tasteTags) : null,
        new Date().toISOString(),
      );
    });
    this._customTerpenesCache = null;
    clearCanonicalTerpeneCache();
    this._bumpRev();
    const saved = this._stmt("SELECT * FROM terpene_edits WHERE name = ?").get(name);
    return saved ? this._formatTerpeneEditRow(saved) : null;
  }

  /** Puts a built-in terpene back to its original notes, or removes one of the user's own. */
  deleteTerpene(name) {
    const res = this._stmt("DELETE FROM terpene_edits WHERE name = ?").run(cleanStr(name, 40));
    if (res.changes === 0) throw new NotFoundError("Terpene not found.");
    this._customTerpenesCache = null;
    clearCanonicalTerpeneCache();
    this._bumpRev();
  }

  _formatSmellWordRow(r) {
    const builtin = BUILTIN_SMELL_BY_KEY.get(r.name.toLowerCase());
    return {
      name: builtin ? builtin.name : r.name,
      angle: r.angle == null ? null : Number(r.angle),
      custom: !builtin,
      updated_at: r.updated_at,
    };
  }

  listSmellWords() {
    return this._stmt("SELECT name, angle, updated_at FROM smell_words ORDER BY name COLLATE NOCASE ASC")
      .all()
      .map((r) => this._formatSmellWordRow(r));
  }

  /**
   * Saves a smell word's angle (or null for off the clock). `original_name` is
   * the word being edited; leave it out to add a new word. Only custom words
   * can be renamed, and renames follow through to reviews and check-ins.
   */
  saveSmellWord(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid smell word payload.");
    }
    const trimmed = typeof input.name === "string" ? input.name.replace(/\0/g, "").trim() : "";
    if (!trimmed) throw new ValidationError("A smell word needs a name.");
    if (trimmed === "." || trimmed === "..") throw new ValidationError("Invalid smell word name.");
    // A custom sub-note is stored as "Family: Sub". It has no place of its own: it follows its family.
    const isSubNote = trimmed.includes(": ");
    if (isSubNote) {
      const sep = trimmed.indexOf(": ");
      const fam = trimmed.slice(0, sep).trim();
      const sub = trimmed.slice(sep + 2).trim();
      if (!fam) throw new ValidationError("A sub-note needs a smell family.");
      if (!sub) throw new ValidationError("A sub-note needs a name.");
      if (fam.includes(":") || sub.includes(":")) {
        throw new ValidationError("A sub-note name can't contain a colon.");
      }
      if (sub.length > 30) throw new ValidationError("Sub-note name must be 30 characters or fewer.");
      if (trimmed.length > 64) throw new ValidationError("Sub-note name is too long.");
    } else if (trimmed.includes(":")) {
      throw new ValidationError("A smell word name can't contain a colon.");
    } else if (trimmed.toLowerCase() === "diesel") {
      throw new ValidationError("Diesel is already a sub-note under Gassy.");
    } else if (trimmed.length > 30) {
      throw new ValidationError("Smell word name must be 30 characters or fewer.");
    }

    const angle = isSubNote ? null : parseSmellAngle(input.angle);
    const builtin = BUILTIN_SMELL_BY_KEY.get(trimmed.toLowerCase());
    const name = builtin ? builtin.name : trimmed;

    const original = typeof input.original_name === "string" ? input.original_name.replace(/\0/g, "").trim() : "";
    if (original) {
      if (original.includes(": ") !== isSubNote) {
        throw new ValidationError("A smell family can't be renamed into a sub-note.");
      }
      const origBuiltin = BUILTIN_SMELL_BY_KEY.get(original.toLowerCase());
      if (origBuiltin && origBuiltin.name.toLowerCase() !== name.toLowerCase()) {
        throw new ValidationError("Built-in smell words can't be renamed.");
      }
    }

    const changingKey = !original || original.toLowerCase() !== name.toLowerCase();
    const exists = Boolean(this._stmt("SELECT 1 FROM smell_words WHERE name = ?").get(name));
    if (changingKey && (Boolean(builtin) || exists)) {
      throw new ValidationError(`${name} already exists.`);
    }

    if (builtin && angle === builtin.angle) {
      this._stmt("DELETE FROM smell_words WHERE name = ?").run(name);
      this._bumpRev();
      return {
        name,
        angle,
        custom: false,
        updated_at: new Date().toISOString(),
      };
    }

    const dedupeRename = (list) => {
      if (!Array.isArray(list)) return { changed: false, next: [] };
      const origKey = original.toLowerCase();
      let changed = false;
      const seen = new Set();
      const next = [];
      for (const item of list) {
        const str = String(item || "").trim();
        if (!str) continue;
        // Renaming a family carries its sub-notes ("Family: Sub") along with it
        const replaced =
          str.toLowerCase() === origKey
            ? name
            : !isSubNote && str.toLowerCase().startsWith(`${origKey}: `)
              ? `${name}${str.slice(original.length)}`
              : str;
        if (replaced !== str) changed = true;
        const key = replaced.toLowerCase();
        if (seen.has(key)) {
          changed = true;
          continue;
        }
        seen.add(key);
        next.push(replaced);
      }
      return { changed, next };
    };

    this.inTransaction(() => {
      if (original && !builtin && original !== name) {
        if (original.toLowerCase() !== name.toLowerCase()) {
          this._stmt("DELETE FROM smell_words WHERE name = ?").run(original);
        }
        // The family's custom sub-notes ("Family: Sub") move to the new name or casing
        if (!isSubNote) {
          const prefix = `${original.toLowerCase()}: `;
          for (const row of this._stmt("SELECT name, updated_at FROM smell_words").all()) {
            if (!row.name.toLowerCase().startsWith(prefix)) continue;
            const nextSubName = `${name}${row.name.slice(original.length)}`;
            if (row.name !== nextSubName) {
              this._stmt("DELETE FROM smell_words WHERE name = ?").run(row.name);
              this._stmt("INSERT OR REPLACE INTO smell_words (name, angle, updated_at) VALUES (?, NULL, ?)").run(
                nextSubName,
                row.updated_at,
              );
            }
          }
        }
        const updReview = this._stmt("UPDATE reviews SET aromas_json = ?, flavors_json = ? WHERE id = ?");
        for (const r of this._stmt("SELECT id, aromas_json, flavors_json FROM reviews").all()) {
          const ar = dedupeRename(safeJsonParse(r.aromas_json, []));
          const fl = dedupeRename(safeJsonParse(r.flavors_json, []));
          if (ar.changed || fl.changed) {
            updReview.run(JSON.stringify(ar.next), JSON.stringify(fl.next), r.id);
          }
        }
        const updCheckin = this._stmt("UPDATE checkins SET aromas_json = ?, tastes_json = ? WHERE id = ?");
        for (const c of this._stmt("SELECT id, aromas_json, tastes_json FROM checkins").all()) {
          const ar = dedupeRename(safeJsonParse(c.aromas_json, []));
          const ta = dedupeRename(safeJsonParse(c.tastes_json, []));
          if (ar.changed || ta.changed) {
            updCheckin.run(JSON.stringify(ar.next), JSON.stringify(ta.next), c.id);
          }
        }
        const updStrainRev = this._stmt(
          "UPDATE strain_reviews SET aromas_json = ?, flavors_json = ? WHERE strain_id = ?",
        );
        for (const sr of this._stmt("SELECT strain_id, aromas_json, flavors_json FROM strain_reviews").all()) {
          const ar = dedupeRename(safeJsonParse(sr.aromas_json, []));
          const fl = dedupeRename(safeJsonParse(sr.flavors_json, []));
          if (ar.changed || fl.changed) {
            updStrainRev.run(JSON.stringify(ar.next), JSON.stringify(fl.next), sr.strain_id);
          }
        }
        const updTerpTags = this._stmt(
          "UPDATE terpene_edits SET aroma_tags_json = ?, taste_tags_json = ? WHERE name = ?",
        );
        for (const te of this._stmt("SELECT name, aroma_tags_json, taste_tags_json FROM terpene_edits").all()) {
          const arRaw = te.aroma_tags_json ? safeJsonParse(te.aroma_tags_json, null) : null;
          const taRaw = te.taste_tags_json ? safeJsonParse(te.taste_tags_json, null) : null;
          const ar = arRaw ? dedupeRename(arRaw) : { changed: false, next: null };
          const ta = taRaw ? dedupeRename(taRaw) : { changed: false, next: null };
          if (ar.changed || ta.changed) {
            updTerpTags.run(
              arRaw ? JSON.stringify(ar.next) : null,
              taRaw ? JSON.stringify(ta.next) : null,
              te.name,
            );
          }
        }
      }
      this._stmt(
        `INSERT INTO smell_words (name, angle, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET
           name = excluded.name, angle = excluded.angle, updated_at = excluded.updated_at`,
      ).run(name, angle, new Date().toISOString());
    });

    this._bumpRev();
    const row = this._stmt("SELECT name, angle, updated_at FROM smell_words WHERE name = ?").get(name);
    return row ? this._formatSmellWordRow(row) : null;
  }

  /** Puts a built-in smell word back to its default angle, or removes a custom one. */
  deleteSmellWord(name) {
    const trimmed = typeof name === "string" ? name.replace(/\0/g, "").trim() : "";
    if (!trimmed) throw new NotFoundError("Smell word not found.");
    const builtin = BUILTIN_SMELL_BY_KEY.get(trimmed.toLowerCase());
    const res = this._stmt("DELETE FROM smell_words WHERE name = ?").run(builtin ? builtin.name : trimmed);
    if (!builtin && res.changes === 0) throw new NotFoundError("Smell word not found.");
    // Removing a custom family takes its custom sub-notes with it
    if (!builtin && !trimmed.includes(": ")) {
      const prefix = `${trimmed.toLowerCase()}: `;
      for (const row of this._stmt("SELECT name FROM smell_words").all()) {
        if (row.name.toLowerCase().startsWith(prefix)) {
          this._stmt("DELETE FROM smell_words WHERE name = ?").run(row.name);
        }
      }
    }
    this._bumpRev();
  }

  /** Removes overrides for all built-in smell words while keeping custom words intact. */
  resetSmellWords() {
    this.inTransaction(() => {
      const del = this._stmt("DELETE FROM smell_words WHERE name = ?");
      for (const b of BUILTIN_SMELL_BY_KEY.values()) {
        del.run(b.name);
      }
    });
    this._bumpRev();
  }

  upsertReview(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid review payload.");
    }
    const batchId = cleanStr(input.batch_id, 64);
    if (!batchId || !this._stmt("SELECT 1 FROM batches WHERE id = ?").get(batchId)) {
      throw new NotFoundError("Batch not found.");
    }

    const now = new Date().toISOString();
    const clamp10 = (n) => {
      const v = Number(n);
      return Number.isFinite(v) ? Math.max(0, Math.min(10, v)) : 0;
    };

    const reqId = cleanStr(input.id, 64);
    const createNew = Boolean(input.create_new);
    let existing = null;
    if (reqId) {
      existing = this._stmt("SELECT id, created_at FROM reviews WHERE id = ? AND batch_id = ?").get(
        reqId,
        batchId,
      );
      if (!existing) throw new NotFoundError("Review not found.");
    } else if (!createNew) {
      existing = this._stmt(
        "SELECT id, created_at FROM reviews WHERE batch_id = ? ORDER BY created_at DESC, updated_at DESC, rowid DESC LIMIT 1",
      ).get(batchId);
    }

    const finalId = existing ? existing.id : crypto.randomUUID();
    const payload = {
      id: finalId,
      batch_id: batchId,
      label: cleanStr(input.label, 80),
      overall_rating: clamp10(input.overall_rating),
      flavor_score: clamp10(input.flavor_score),
      potency_score: clamp10(input.potency_score),
      smoothness_score: clamp10(input.smoothness_score),
      burn_score: clamp10(input.burn_score ?? 0),
      bag_appeal_score: clamp10(input.bag_appeal_score),
      value_score: clamp10(input.value_score),
      effects: cleanStringArray(input.effects, 30, 60),
      // A client from before the split sends one list: use it for both
      aromas: cleanStringArray(Array.isArray(input.aromas) ? input.aromas : input.flavors, 30, 60),
      flavors: cleanStringArray(input.flavors, 30, 60),
      negatives: cleanStringArray(input.negatives, 30, 60),
      would_buy_again: Boolean(input.would_buy_again),
      notes: cleanStr(input.notes, 4000),
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    if (existing) {
      this._stmt(
        `UPDATE reviews SET
          label = ?, overall_rating = ?, flavor_score = ?, potency_score = ?,
          smoothness_score = ?, burn_score = ?, bag_appeal_score = ?, value_score = ?,
          effects_json = ?, aromas_json = ?, flavors_json = ?, negatives_json = ?,
          would_buy_again = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        payload.label,
        payload.overall_rating,
        payload.flavor_score,
        payload.potency_score,
        payload.smoothness_score,
        payload.burn_score,
        payload.bag_appeal_score,
        payload.value_score,
        JSON.stringify(payload.effects),
        JSON.stringify(payload.aromas),
        JSON.stringify(payload.flavors),
        JSON.stringify(payload.negatives),
        payload.would_buy_again ? 1 : 0,
        payload.notes,
        payload.updated_at,
        finalId,
      );
    } else {
      this._stmt(
        `INSERT INTO reviews (
          id, batch_id, label, overall_rating, flavor_score, potency_score,
          smoothness_score, burn_score, bag_appeal_score, value_score,
          effects_json, aromas_json, flavors_json, negatives_json,
          would_buy_again, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        payload.id,
        payload.batch_id,
        payload.label,
        payload.overall_rating,
        payload.flavor_score,
        payload.potency_score,
        payload.smoothness_score,
        payload.burn_score,
        payload.bag_appeal_score,
        payload.value_score,
        JSON.stringify(payload.effects),
        JSON.stringify(payload.aromas),
        JSON.stringify(payload.flavors),
        JSON.stringify(payload.negatives),
        payload.would_buy_again ? 1 : 0,
        payload.notes,
        payload.created_at,
        payload.updated_at,
      );
    }

    this._bumpRev();
    return payload;
  }

  deleteReview(reviewId) {
    const res = this._stmt("DELETE FROM reviews WHERE id = ?").run(cleanStr(reviewId, 64));
    if (res.changes === 0) throw new NotFoundError("Review not found.");
    this._bumpRev();
  }

  _formatHitTargetRow(r) {
    if (!r) return null;
    const hasStrain = Boolean(r.strain_id && r.strain_name);
    return {
      id: r.id,
      product_name: r.product_name || "",
      strain_name: hasStrain ? r.strain_name : "",
      category: r.category,
      concentrate_kind:
        hasConcentrateKind(r.category) && isSafeSlug(r.concentrate_kind) ? r.concentrate_kind : "",
      ingestible_kind:
        r.category === "edible" && isSafeSlug(r.ingestible_kind) ? r.ingestible_kind : "",
      grower: r.grower || "",
      initial_amount: Number(r.initial_amount),
      remaining_amount: Number(r.remaining_amount),
      unit: r.unit,
      pieces_total: r.pieces_total != null ? Number(r.pieces_total) : null,
      pieces_remaining: r.pieces_remaining != null ? Number(r.pieces_remaining) : null,
      price: Number(r.price),
      status: r.status,
      is_pinned: Boolean(r.is_pinned),
    };
  }

  _getBatchHitTarget(batchId) {
    const r = this._stmt(
      `SELECT b.id, b.strain_id, b.product_name, b.category, b.concentrate_kind, b.ingestible_kind,
              b.grower, b.initial_amount, b.remaining_amount, b.unit, b.pieces_total, b.pieces_remaining,
              b.price, b.status, b.is_pinned, s.name AS strain_name
       FROM batches b
       LEFT JOIN strains s ON s.id = b.strain_id
       WHERE b.id = ?`,
    ).get(batchId);
    return this._formatHitTargetRow(r);
  }

  logMixHitUnsafe(mixInput, settings) {
    if (!mixInput || typeof mixInput !== "object" || Array.isArray(mixInput)) {
      throw new ValidationError("Invalid mix payload.");
    }
    const countRaw = mixInput.count == null ? 1 : Number(mixInput.count);
    if (!Number.isFinite(countRaw) || !Number.isInteger(countRaw) || countRaw < 1 || countRaw > 1000) {
      throw new ValidationError("Invalid hit count.");
    }
    const count = countRaw;

    const flowerUnitAmt = assertFiniteNumber(mixInput.flower_amount, 0.001, 1000, undefined, "flower_amount");
    const concUnitAmt = assertFiniteNumber(
      mixInput.concentrate_amount,
      0.001,
      1000,
      undefined,
      "concentrate_amount",
    );
    const flowerAmount = Math.round(flowerUnitAmt * count * 10000) / 10000;
    const concAmount = Math.round(concUnitAmt * count * 10000) / 10000;

    const flowerBatchId = mixInput.flower_batch_id ? cleanStr(mixInput.flower_batch_id, 64) : null;
    const flowerTarget = flowerBatchId ? this._getBatchHitTarget(flowerBatchId) : null;
    if (flowerBatchId && !flowerTarget) {
      throw new NotFoundError("Selected flower jar not found.");
    }
    if (flowerTarget && flowerTarget.category !== "flower") {
      throw new ValidationError("Mix dry herb source must be a flower jar.");
    }

    const concBatchId = mixInput.concentrate_batch_id ? cleanStr(mixInput.concentrate_batch_id, 64) : null;
    const concTarget = concBatchId ? this._getBatchHitTarget(concBatchId) : null;
    if (concBatchId && !concTarget) {
      throw new NotFoundError("Selected concentrate jar not found.");
    }
    if (concTarget && concTarget.category !== "concentrate") {
      throw new ValidationError("Mix infuser source must be a concentrate jar.");
    }

    const rawConcKind = assertKindSlug(mixInput.concentrate_kind, "concentrate_kind");
    const concKind = concTarget?.concentrate_kind || rawConcKind;

    const validMethods = allowedMethodSet(settings);
    const method = assertEnum(mixInput.method, validMethods, "dry_herb_vape", "method");
    const note = cleanStr(mixInput.note, 1000);
    const now = new Date().toISOString();
    const mixGroupId = crypto.randomUUID();
    const flowerHitId = crypto.randomUUID();
    const concHitId = crypto.randomUUID();

    const flowerCost =
      flowerTarget && flowerTarget.initial_amount > 0 && flowerTarget.price > 0
        ? (flowerAmount / flowerTarget.initial_amount) * flowerTarget.price
        : flowerAmount * this.getPoolWeightedPricePerUnit("flower");
    const concCost =
      concTarget && concTarget.initial_amount > 0 && concTarget.price > 0
        ? (concAmount / concTarget.initial_amount) * concTarget.price
        : concAmount * this.getPoolWeightedPricePerUnit("concentrate");

    const flowerPool = this.getPool("flower");
    const concPool = this.getPool("concentrate");
    const flowerDeducted = Math.max(0, Math.min(flowerPool.remaining_amount, flowerAmount));
    const concDeducted = Math.max(0, Math.min(concPool.remaining_amount, concAmount));

    const ins = this._stmt(
      `INSERT INTO hits (
         id, batch_id, category, concentrate_kind, ingestible_kind, mix_group_id,
         method, amount, deducted_amount, unit, count, cost_estimate, logged_at, note, pool_cycle
       ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, 'g', ?, ?, ?, ?, ?)`,
    );

    ins.run(
      flowerHitId,
      flowerTarget ? flowerTarget.id : null,
      "flower",
      "",
      mixGroupId,
      method,
      flowerAmount,
      flowerDeducted,
      count,
      flowerCost,
      now,
      note,
      flowerPool.cycle_id,
    );
    ins.run(
      concHitId,
      concTarget ? concTarget.id : null,
      "concentrate",
      concKind,
      mixGroupId,
      method,
      concAmount,
      concDeducted,
      count,
      concCost,
      now,
      "",
      concPool.cycle_id,
    );

    this.adjustPoolDelta("flower", -flowerAmount, 0, count);
    this.adjustPoolDelta("concentrate", -concAmount, 0, count);
    this._bumpRev();
    this._appendAnalyticsHitCache(
      [
        {
          batch_id: concTarget ? concTarget.id : null,
          category: "concentrate",
          mix_group_id: mixGroupId,
          method,
          amount: concAmount,
          unit: "g",
          count,
          cost_estimate: concCost,
          logged_at: now,
        },
        {
          batch_id: flowerTarget ? flowerTarget.id : null,
          category: "flower",
          mix_group_id: mixGroupId,
          method,
          amount: flowerAmount,
          unit: "g",
          count,
          cost_estimate: flowerCost,
          logged_at: now,
        },
      ],
      2,
    );

    const pools = this.getPools();
    const flowerLabel = flowerTarget ? batchDisplayLabel(flowerTarget) : "Flower mix";
    const concLabel = concTarget
      ? batchDisplayLabel(concTarget)
      : concKind
        ? kindLabelFrom(concKind, settings?.concentrate_kinds ?? DEFAULT_CONCENTRATE_KINDS)
        : "Concentrate";

    const hit = {
      id: flowerHitId,
      batch_id: flowerTarget ? flowerTarget.id : null,
      strain_name: `${flowerLabel} + ${concLabel}`,
      category: "flower",
      concentrate_kind: concKind,
      ingestible_kind: "",
      mix_group_id: mixGroupId,
      grower: flowerTarget ? flowerTarget.grower : "",
      method,
      amount: Math.round((flowerAmount + concAmount) * 10000) / 10000,
      unit: "g",
      count,
      cost_estimate: flowerCost + concCost,
      logged_at: now,
      note,
    };

    return {
      hit,
      batch: flowerTarget ? this.getBatch(flowerTarget.id) : concTarget ? this.getBatch(concTarget.id) : null,
      pools,
    };
  }

  logHit(input = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid hit payload.");
    }
    const settings = this.getSettings();

    if (input.mix != null) {
      return this.inTransaction(() => this.logMixHitUnsafe(input.mix, settings));
    }

    const explicitBatchId = input.batch_id ? cleanStr(input.batch_id, 64) : null;
    let target = explicitBatchId ? this._getBatchHitTarget(explicitBatchId) : null;
    if (explicitBatchId && !target) {
      throw new NotFoundError("Selected stash item not found.");
    }

    const countRaw = input.count == null ? 1 : Number(input.count);
    if (!Number.isFinite(countRaw) || !Number.isInteger(countRaw) || countRaw < 1 || countRaw > 1000) {
      throw new ValidationError("Invalid hit count.");
    }
    const count = countRaw;

    const validMethods = allowedMethodSet(settings);

    // Resolve category & whether this hit logs to a pooled stash (flower/concentrate) or per-item batch
    let category;
    if (target) {
      category = target.category;
    } else if (input.category && ALLOWED_CATEGORIES.has(String(input.category))) {
      category = String(input.category);
    } else if (input.method && validMethods.has(String(input.method))) {
      category = categoryForMethod(String(input.method), settings);
    } else {
      const pools = this.getPools();
      if (pools.flower.remaining_amount > 0 || pools.flower.active_batch_count > 0) {
        category = "flower";
      } else if (pools.concentrate.remaining_amount > 0 || pools.concentrate.active_batch_count > 0) {
        category = "concentrate";
      } else {
        const activeRow = this._stmt(
          `SELECT b.id, b.strain_id, b.product_name, b.category, b.concentrate_kind, b.ingestible_kind,
                  b.grower, b.initial_amount, b.remaining_amount, b.unit, b.pieces_total, b.pieces_remaining,
                  b.price, b.status, b.is_pinned, s.name AS strain_name
           FROM batches b
           LEFT JOIN strains s ON s.id = b.strain_id
           WHERE b.status = 'active'
           ORDER BY b.is_pinned DESC, b.purchase_date DESC, b.created_at DESC
           LIMIT 1`,
        ).get();
        target = this._formatHitTargetRow(activeRow);
        category = target ? target.category : "flower";
      }
    }

    const method = assertEnum(
      input.method,
      validMethods,
      defaultMethodForCategory(category, settings),
      "method",
    );

    const rawConcKind =
      hasConcentrateKind(category) ? assertKindSlug(input.concentrate_kind, "concentrate_kind") : "";
    const rawIngKind =
      category === "edible" ? assertKindSlug(input.ingestible_kind, "ingestible_kind") : "";
    const concentrateKind =
      hasConcentrateKind(category) ? rawConcKind || target?.concentrate_kind || "" : "";
    const ingestibleKind =
      category === "edible"
        ? rawIngKind ||
          target?.ingestible_kind ||
          (method === "capsules"
            ? "capsule"
            : method === "tincture"
              ? "tincture"
              : method === "rso"
                ? "rso"
                : "")
        : "";

    const ingDef =
      category === "edible" && ingestibleKind
        ? settings.ingestible_kinds?.find((k) => k.id === ingestibleKind)
        : null;
    const isUntaggedNonPieceIngestible =
      !target &&
      category === "edible" &&
      Boolean(
        ingDef
          ? ingDef.non_piece
          : ingestibleKind === "tincture" || ingestibleKind === "oil" || ingestibleKind === "rso",
      );

    const unit = target
      ? target.unit
      : category === "cart"
        ? "mL"
        : category === "edible"
          ? isUntaggedNonPieceIngestible && settings.buy_defaults?.non_piece_edible_unit === "mL"
            ? "mL"
            : "mg"
          : unitForMethod(method, settings) === "mL" && !isPooledCategory(category)
            ? "mL"
            : "g";

    let defaultUnitDose;
    if (target && target.category === "edible" && target.pieces_total && target.pieces_total > 0) {
      defaultUnitDose = target.initial_amount / target.pieces_total;
    } else if (target && target.category === "edible" && target.unit === "mL") {
      const mlKey = target.ingestible_kind === "rso" || method === "rso" ? "rso" : "tincture";
      const fallbackMl = mlKey === "rso" ? 0.05 : 1;
      defaultUnitDose =
        settings.default_doses[mlKey] != null ? Number(settings.default_doses[mlKey]) : fallbackMl;
    } else if (!target && category === "edible") {
      if (unit === "mL") {
        const mlKey = ingestibleKind === "rso" || method === "rso" ? "rso" : "tincture";
        const fallbackMl = mlKey === "rso" ? 0.05 : 1;
        defaultUnitDose =
          settings.default_doses[mlKey] != null ? Number(settings.default_doses[mlKey]) : fallbackMl;
      } else {
        const mgKey = unitForMethod(method, settings) === "mg" ? method : "edible";
        defaultUnitDose =
          settings.default_doses[mgKey] != null
            ? Number(settings.default_doses[mgKey])
            : settings.default_doses.edible != null
              ? Number(settings.default_doses.edible)
              : 10;
      }
    } else {
      const canonicalFallback =
        category === "concentrate"
          ? "dab"
          : category === "cart"
            ? "cart"
            : category === "edible"
              ? "edible"
              : "bong";
      const methodUnit = unitForMethod(method, settings);
      const prefFallback = defaultMethodForCategory(category, settings);
      const doseMethod =
        methodUnit === unit
          ? method
          : unitForMethod(prefFallback, settings) === unit
            ? prefFallback
            : canonicalFallback;
      defaultUnitDose =
        settings.default_doses[doseMethod] != null ? Number(settings.default_doses[doseMethod]) : 0.2;
    }

    const amount =
      input.amount != null
        ? assertFiniteNumber(input.amount, 0, 1_000_000, undefined, "amount")
        : Math.max(0, defaultUnitDose * count);

    let costEstimate = 0;
    if (target && target.initial_amount > 0 && target.price > 0) {
      costEstimate = (amount / target.initial_amount) * target.price;
    } else if (isPooledCategory(category)) {
      costEstimate = amount * this.getPoolWeightedPricePerUnit(category);
    }

    const hitId = crypto.randomUUID();
    const now = new Date().toISOString();
    const note = cleanStr(input.note, 1000);

    let deductedAmount = amount;
    let poolCycle = null;
    if (isPooledCategory(category) && unit === "g") {
      const curPool = this.getPool(category);
      deductedAmount = Math.max(0, Math.min(curPool.remaining_amount, amount));
      poolCycle = curPool.cycle_id;
    } else if (target) {
      deductedAmount = Math.max(0, Math.min(target.remaining_amount, amount));
    }

    this.inTransaction(() => {
      this._stmt(
        `INSERT INTO hits (
           id, batch_id, category, concentrate_kind, ingestible_kind, mix_group_id,
           method, amount, deducted_amount, unit, count, cost_estimate, logged_at, note, pool_cycle
         ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        hitId,
        target ? target.id : null,
        category,
        concentrateKind,
        ingestibleKind,
        method,
        amount,
        deductedAmount,
        unit,
        count,
        costEstimate,
        now,
        note,
        poolCycle,
      );

      if (isPooledCategory(category) && unit === "g") {
        this.adjustPoolDelta(category, -amount, 0, count);
      } else if (target) {
        const newRemaining = Math.max(0, target.remaining_amount - amount);
        const newPiecesRem =
          target.pieces_remaining != null ? Math.max(0, target.pieces_remaining - count) : null;
        this._stmt("UPDATE batches SET remaining_amount = ?, pieces_remaining = ? WHERE id = ?").run(
          newRemaining,
          newPiecesRem,
          target.id,
        );
      }
    });

    this._bumpRev();
    this._appendAnalyticsHitCache(
      [
        {
          batch_id: target ? target.id : null,
          category,
          mix_group_id: null,
          method,
          amount,
          unit,
          count,
          cost_estimate: costEstimate,
          logged_at: now,
        },
      ],
      1,
    );
    const updatedBatch = target ? this.getBatch(target.id) : null;
    const pools = this.getPools();
    const hit = {
      id: hitId,
      batch_id: target ? target.id : null,
      strain_name: target
        ? batchDisplayLabel(target)
        : poolLabelForCategory(category, concentrateKind, ingestibleKind, settings),
      category,
      concentrate_kind: concentrateKind,
      ingestible_kind: ingestibleKind,
      mix_group_id: null,
      grower: target ? target.grower : "",
      method,
      amount,
      unit,
      count,
      cost_estimate: costEstimate,
      logged_at: now,
      note,
    };

    return { hit, batch: updatedBatch, pools };
  }

  deleteHit(hitId) {
    const id = cleanStr(hitId, 64);
    const first = this._stmt(
      "SELECT id, batch_id, category, amount, deducted_amount, unit, count, mix_group_id, pool_cycle FROM hits WHERE id = ?",
    ).get(id);
    if (!first) return;

    const rows = first.mix_group_id
      ? this._stmt(
          "SELECT id, batch_id, category, amount, deducted_amount, unit, count, pool_cycle FROM hits WHERE mix_group_id = ?",
        ).all(first.mix_group_id)
      : [first];

    this.inTransaction(() => {
      const del = this._stmt("DELETE FROM hits WHERE id = ?");
      const restoreBatch = this._stmt(
        `UPDATE batches
         SET remaining_amount = CASE WHEN status = 'empty' THEN remaining_amount
                                     ELSE MIN(initial_amount, remaining_amount + ?) END,
             pieces_remaining = CASE WHEN status = 'empty' THEN pieces_remaining
                                     WHEN pieces_remaining IS NOT NULL AND pieces_total IS NOT NULL
                                     THEN MIN(pieces_total, pieces_remaining + ?)
                                     ELSE pieces_remaining END
         WHERE id = ?`,
      );
      const clearHitLink = this._stmt("UPDATE checkins SET hit_id = '' WHERE hit_id = ?");
      for (const info of rows) {
        del.run(info.id);
        const restoreAmt =
          info.deducted_amount != null ? Number(info.deducted_amount) : Number(info.amount || 0);
        if (isPooledCategory(info.category) && info.unit === "g") {
          const pool = this.getPool(info.category);
          // A hit from a finished cycle came out of stock that is gone; undoing it removes
          // the log entry but gives nothing back. (No stamp = older data: treated as current.)
          const sameCycle = info.pool_cycle == null || Number(info.pool_cycle) === pool.cycle_id;
          if (sameCycle) {
            // Never restore past what this cycle bought (e.g. undo after a re-weigh)
            const room = Math.max(0, pool.cycle_bought_amount - pool.remaining_amount);
            this.adjustPoolDelta(
              info.category,
              Math.min(restoreAmt, room),
              0,
              -Number(info.count || 0),
            );
          }
        } else if (info.batch_id) {
          restoreBatch.run(restoreAmt, info.count, info.batch_id);
        }
        clearHitLink.run(info.id);
      }
    });
    this._bumpRev();
  }

  markBatchEmpty(batchId) {
    const id = cleanStr(batchId, 64);
    const batch = this.getBatch(id);
    if (!batch) throw new NotFoundError("Batch not found.");
    const settings = this.getSettings();

    this._stmt(
      `UPDATE batches
       SET status = 'empty', remaining_amount = 0,
           pieces_remaining = CASE WHEN pieces_remaining IS NOT NULL THEN 0 ELSE NULL END,
           is_pinned = 0
       WHERE id = ?`,
    ).run(id);
    if (isPooledCategory(batch.category) && batch.unit === "g" && batch.status === "active") {
      // Remember the cycle this jar's weight is counted in (see updateBatchUnsafe)
      this._stmt("UPDATE batches SET pool_cycle = ? WHERE id = ?").run(
        this.getPool(batch.category).cycle_id,
        id,
      );
    }

    // Hand the pin on only when no active jar holds it; otherwise finishing an
    // unpinned jar would leave two jars pinned.
    const stillPinned = this._stmt(
      "SELECT 1 FROM batches WHERE is_pinned = 1 AND status = 'active' LIMIT 1",
    ).get();
    if (!stillPinned) {
      const nextActive = this._stmt(
        "SELECT id FROM batches WHERE status = 'active' ORDER BY purchase_date DESC, created_at DESC LIMIT 1",
      ).get();
      if (nextActive) {
        this._stmt("UPDATE batches SET is_pinned = 1 WHERE id = ?").run(nextActive.id);
      }
    }

    this._bumpRev();

    // Pooled categories (flower / concentrate) do NOT double-subtract on jar finish;
    // calibration runs across the entire pool cycle once the last active jar of that category finishes.
    if (isPooledCategory(batch.category)) {
      const remainingActive = Number(
        this._stmt("SELECT COUNT(*) AS c FROM batches WHERE status = 'active' AND category = ?").get(
          batch.category,
        ).c || 0,
      );
      const prefMethod = defaultMethodForCategory(batch.category, settings);
      const primaryMethod =
        unitForMethod(prefMethod, settings) === "g"
          ? prefMethod
          : batch.category === "concentrate"
            ? "dab"
            : "bong";
      const prevDefault =
        settings.default_doses[primaryMethod] != null
          ? Number(settings.default_doses[primaryMethod])
          : 0.2;

      if (remainingActive > 0) {
        return {
          batch_id: batch.id,
          strain_name: batchDisplayLabel(batch),
          total_hits: 0,
          initial_amount: batch.initial_amount,
          unit: batch.unit,
          computed_avg_dose: null,
          primary_method: primaryMethod,
          previous_default_dose: prevDefault,
          pool_cleared: false,
          remaining_active_in_pool: remainingActive,
        };
      }

      const pool = this.getPool(batch.category);
      const totalHits = pool.cycle_hits;
      const totalBought = pool.cycle_bought_amount;
      const computedAvgDose =
        totalHits > 0 && totalBought > 0
          ? Math.round((totalBought / totalHits) * 1000) / 1000
          : null;

      // Reset pool now that all active jars in this category are finished
      this.resetPool(batch.category);

      return {
        batch_id: batch.id,
        strain_name: batch.category === "flower" ? "Flower Stash" : "Concentrate Stash",
        total_hits: totalHits,
        initial_amount: Math.round(totalBought * 1000) / 1000,
        unit: "g",
        computed_avg_dose: computedAvgDose,
        primary_method: primaryMethod,
        previous_default_dose: prevDefault,
        pool_cleared: true,
        remaining_active_in_pool: 0,
      };
    }

    const totalRow = this._stmt("SELECT COALESCE(SUM(count), 0) AS c FROM hits WHERE batch_id = ?").get(id);
    const totalHits = Number(totalRow.c || 0);

    const methodRow = this._stmt(
      "SELECT method FROM hits WHERE batch_id = ? GROUP BY method ORDER BY SUM(count) DESC LIMIT 1",
    ).get(id);
    const primaryMethod =
      (methodRow && methodRow.method) || defaultMethodForCategory(batch.category, settings);

    const computedAvgDose =
      totalHits > 0 && batch.initial_amount > 0
        ? Math.round((batch.initial_amount / totalHits) * 1000) / 1000
        : null;

    const prevDefault =
      settings.default_doses[primaryMethod] != null
        ? Number(settings.default_doses[primaryMethod])
        : 0.2;

    return {
      batch_id: batch.id,
      strain_name: batchDisplayLabel(batch),
      total_hits: totalHits,
      initial_amount: batch.initial_amount,
      unit: batch.unit,
      computed_avg_dose: computedAvgDose,
      primary_method: primaryMethod,
      previous_default_dose: prevDefault,
      pool_cleared: true,
      remaining_active_in_pool: 0,
    };
  }

  /**
   * `unit` is the unit the dose was measured in (the finished jar's). A method's default
   * dose has one fixed unit, so 33 mg measured on a tincture bought in mg must not become
   * a 33 mL tincture default. Older clients do not send it and are not checked.
   */
  applyCalibration(method, newDose, unit = null) {
    const settings = this.getSettings();
    const validMethods = allowedMethodSet(settings);
    if (typeof method !== "string" || !validMethods.has(method)) {
      throw new ValidationError("Invalid calibration method.");
    }
    if (unit != null && unit !== unitForMethod(method, settings)) {
      throw new ValidationError(
        `That dose was measured in ${String(unit).slice(0, 8)}, but this method's default is in ${unitForMethod(method, settings)}.`,
      );
    }
    const val = Number(newDose);
    if (!Number.isFinite(val) || val <= 0 || val > 10_000) {
      throw new ValidationError("Invalid calibration dose.");
    }
    settings.default_doses[method] = Math.round(val * 1000) / 1000;
    return this.saveSettings(settings);
  }

  listHits(limit = 100) {
    const safeLimit = Math.max(1, Math.min(100_000, Number(limit) || 100));
    const settings = this.getSettings();
    const rows = this._stmt(
      `SELECT h.*, s.name AS strain_name, b.product_name, b.category AS batch_category, b.grower,
              b.concentrate_kind AS batch_concentrate_kind, b.ingestible_kind AS batch_ingestible_kind
       FROM hits h
       LEFT JOIN batches b ON b.id = h.batch_id
       LEFT JOIN strains s ON s.id = b.strain_id
       ORDER BY h.logged_at DESC, CASE h.category WHEN 'flower' THEN 0 ELSE 1 END ASC
       LIMIT ?`,
    ).all(safeLimit);

    return rows.map((r) => {
      const cat = r.category || r.batch_category || "flower";
      const concKind =
        hasConcentrateKind(cat)
          ? (isSafeSlug(r.concentrate_kind) && r.concentrate_kind) ||
            (isSafeSlug(r.batch_concentrate_kind) && r.batch_concentrate_kind) ||
            ""
          : "";
      const ingKind =
        cat === "edible"
          ? (isSafeSlug(r.ingestible_kind) && r.ingestible_kind) ||
            (isSafeSlug(r.batch_ingestible_kind) && r.batch_ingestible_kind) ||
            ""
          : "";
      const label = batchDisplayLabel({ product_name: r.product_name, strain_name: r.strain_name });
      return {
        id: r.id,
        batch_id: r.batch_id || null,
        strain_name: label || poolLabelForCategory(cat, concKind, ingKind, settings),
        category: cat,
        concentrate_kind: concKind,
        ingestible_kind: ingKind,
        mix_group_id: r.mix_group_id || null,
        grower: r.grower || "",
        method: r.method,
        amount: Number(r.amount),
        unit: r.unit,
        count: Number(r.count),
        cost_estimate: Number(r.cost_estimate),
        logged_at: r.logged_at,
        note: r.note || "",
        // What actually left the stash (less than `amount` when it ran dry); undo restores this
        deducted_amount: r.deducted_amount != null ? Number(r.deducted_amount) : null,
      };
    });
  }

  _formatStrainReviewRow(r) {
    return {
      overall_rating: Number(r.overall_rating) || 0,
      would_buy_again: Boolean(r.would_buy_again),
      rebuy_tier: ALLOWED_REBUY_TIERS.has(r.rebuy_tier) ? r.rebuy_tier : "",
      time_of_day: safeJsonParse(r.time_of_day_json, []),
      aromas: safeJsonParse(r.aromas_json, []),
      flavors: safeJsonParse(r.flavors_json, []),
      effects: safeJsonParse(r.effects_json, []),
      negatives: safeJsonParse(r.negatives_json, []),
      notes: r.notes || "",
      updated_at: r.updated_at,
    };
  }

  _formatStrainRow(s, review) {
    return {
      id: s.id,
      name: s.name,
      strain_type: s.strain_type,
      sativa_pct: s.sativa_pct != null ? Number(s.sativa_pct) : null,
      lineage: s.lineage || "",
      notes: s.notes || "",
      created_at: s.created_at,
      review,
    };
  }

  getStrain(strainId) {
    const id = cleanStr(strainId, 64);
    if (!id) return null;
    const s = this._stmt("SELECT * FROM strains WHERE id = ?").get(id);
    if (!s) return null;
    const rev = this._stmt("SELECT * FROM strain_reviews WHERE strain_id = ?").get(id);
    return this._formatStrainRow(s, rev ? this._formatStrainReviewRow(rev) : null);
  }

  listStrainsRaw() {
    const reviews = new Map(
      this._stmt("SELECT * FROM strain_reviews")
        .all()
        .map((r) => [r.strain_id, this._formatStrainReviewRow(r)]),
    );
    return this._stmt("SELECT * FROM strains ORDER BY name COLLATE NOCASE ASC")
      .all()
      .map((s) => this._formatStrainRow(s, reviews.get(s.id) ?? null));
  }

  /** Your own review of a strain; null removes it and the batches speak for it again. */
  saveStrainReview(strainId, input) {
    const id = cleanStr(strainId, 64);
    if (!id || !this._stmt("SELECT id FROM strains WHERE id = ?").get(id)) {
      throw new NotFoundError("Strain not found.");
    }
    if (input == null) {
      this._stmt("DELETE FROM strain_reviews WHERE strain_id = ?").run(id);
      this._bumpRev();
      return null;
    }
    if (typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid strain review.");
    }
    const score = Number(input.overall_rating);
    if (!Number.isFinite(score) || score < 1 || score > 10) {
      throw new ValidationError("A strain review needs a score from 1 to 10.");
    }
    const rawTier = typeof input.rebuy_tier === "string" ? input.rebuy_tier.trim() : "";
    const rebuyTier = ALLOWED_REBUY_TIERS.has(rawTier) ? rawTier : "";
    const wouldBuy = rebuyTier
      ? rebuyTier === "staple" || rebuyTier === "rebuy"
        ? 1
        : rebuyTier === "pass"
          ? 0
          : input.would_buy_again
            ? 1
            : 0
      : input.would_buy_again
        ? 1
        : 0;
    this._stmt(
      `INSERT INTO strain_reviews (
         strain_id, overall_rating, would_buy_again, rebuy_tier,
         time_of_day_json, aromas_json, flavors_json,
         effects_json, negatives_json, notes, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(strain_id) DO UPDATE SET
         overall_rating = excluded.overall_rating,
         would_buy_again = excluded.would_buy_again,
         rebuy_tier = excluded.rebuy_tier,
         time_of_day_json = excluded.time_of_day_json,
         aromas_json = excluded.aromas_json,
         flavors_json = excluded.flavors_json,
         effects_json = excluded.effects_json,
         negatives_json = excluded.negatives_json,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
    ).run(
      id,
      score,
      wouldBuy,
      rebuyTier,
      JSON.stringify(cleanStringArray(input.time_of_day, 10, 40)),
      JSON.stringify(cleanStringArray(input.aromas, 30, 60)),
      JSON.stringify(cleanStringArray(input.flavors, 30, 60)),
      JSON.stringify(cleanStringArray(input.effects, 30, 60)),
      JSON.stringify(cleanStringArray(input.negatives, 30, 60)),
      cleanStr(input.notes, 4000),
      new Date().toISOString(),
    );
    this._bumpRev();
    const row = this._stmt("SELECT * FROM strain_reviews WHERE strain_id = ?").get(id);
    return row ? this._formatStrainReviewRow(row) : null;
  }

  updateStrain(id, name, strainType, lineage, notes, sativaPct = undefined) {
    const strainId = cleanStr(id, 64);
    const cleanName = cleanStr(name, 120);
    if (!strainId || !cleanName) throw new ValidationError("Strain id and name are required.");
    const safeType = assertEnum(strainType, ALLOWED_STRAIN_TYPES, "hybrid", "strain_type");
    const parsedSativa = assertOptionalInt(sativaPct, 0, 100, "sativa_pct");
    const finalSativa = safeType === "hybrid" ? (parsedSativa ?? 50) : null;

    const clash = this._stmt(
      "SELECT id, name FROM strains WHERE name = ? COLLATE NOCASE AND id <> ?",
    ).get(cleanName, strainId);
    if (clash) {
      throw new ValidationError(
        `There's already a strain called ${clash.name}. Merge the two instead of renaming.`,
        409,
      );
    }

    const res = this._stmt(
      "UPDATE strains SET name = ?, strain_type = ?, sativa_pct = ?, lineage = ?, notes = ? WHERE id = ?",
    ).run(
      cleanName,
      safeType,
      finalSativa,
      cleanStr(lineage, 160),
      cleanStr(notes, 4000),
      strainId,
    );
    if (res.changes === 0) throw new NotFoundError("Strain not found.");
    this._bumpRev();
    return this.getStrain(strainId);
  }

  /**
   * Moves every buy and note from one strain onto another, then deletes the
   * first. This is how a misspelled duplicate gets folded into the real one.
   */
  mergeStrains(sourceId, targetId) {
    const from = cleanStr(sourceId, 64);
    const into = cleanStr(targetId, 64);
    if (!from || !into) throw new ValidationError("Both strains are required.");
    if (from === into) throw new ValidationError("Pick a different strain to merge into.");
    const source = this._stmt("SELECT * FROM strains WHERE id = ?").get(from);
    const target = this._stmt("SELECT * FROM strains WHERE id = ?").get(into);
    if (!source || !target) throw new NotFoundError("Strain not found.");

    this.db.exec("BEGIN");
    try {
      this._stmt("UPDATE batches SET strain_id = ? WHERE strain_id = ?").run(into, from);
      this._stmt("UPDATE notes SET strain_id = ? WHERE strain_id = ?").run(into, from);
      // The target's own strain review score wins; preserve unique tags and notes from source
      const targetRev = this._stmt("SELECT * FROM strain_reviews WHERE strain_id = ?").get(into);
      const sourceRev = this._stmt("SELECT * FROM strain_reviews WHERE strain_id = ?").get(from);
      if (targetRev && sourceRev) {
        const unionStrings = (a, b) => {
          const out = [];
          const seen = new Set();
          for (const item of [...a, ...b]) {
            const str = String(item || "").trim();
            if (!str || seen.has(str.toLowerCase())) continue;
            seen.add(str.toLowerCase());
            out.push(str);
          }
          return out;
        };
        const mergedEffects = unionStrings(
          safeJsonParse(targetRev.effects_json, []),
          safeJsonParse(sourceRev.effects_json, []),
        );
        const mergedNegatives = unionStrings(
          safeJsonParse(targetRev.negatives_json, []),
          safeJsonParse(sourceRev.negatives_json, []),
        );
        const mergedAromas = unionStrings(
          safeJsonParse(targetRev.aromas_json, []),
          safeJsonParse(sourceRev.aromas_json, []),
        );
        const mergedFlavors = unionStrings(
          safeJsonParse(targetRev.flavors_json, []),
          safeJsonParse(sourceRev.flavors_json, []),
        );
        const mergedTod = unionStrings(
          safeJsonParse(targetRev.time_of_day_json, []),
          safeJsonParse(sourceRev.time_of_day_json, []),
        );
        const mergedTier = ALLOWED_REBUY_TIERS.has(targetRev.rebuy_tier)
          ? targetRev.rebuy_tier
          : ALLOWED_REBUY_TIERS.has(sourceRev.rebuy_tier)
            ? sourceRev.rebuy_tier
            : "";
        const tNotes = String(targetRev.notes || "").trim();
        const sNotes = String(sourceRev.notes || "").trim();
        const mergedNotes =
          !sNotes || tNotes.toLowerCase().includes(sNotes.toLowerCase())
            ? tNotes
            : tNotes
              ? `${tNotes}\n\n${sNotes}`.slice(0, 4000)
              : sNotes;
        this._stmt(
          "UPDATE strain_reviews SET rebuy_tier = ?, time_of_day_json = ?, aromas_json = ?, flavors_json = ?, effects_json = ?, negatives_json = ?, notes = ? WHERE strain_id = ?",
        ).run(
          mergedTier,
          JSON.stringify(mergedTod),
          JSON.stringify(mergedAromas),
          JSON.stringify(mergedFlavors),
          JSON.stringify(mergedEffects),
          JSON.stringify(mergedNegatives),
          mergedNotes,
          into,
        );
        this._stmt("DELETE FROM strain_reviews WHERE strain_id = ?").run(from);
      } else if (!targetRev && sourceRev) {
        this._stmt("UPDATE strain_reviews SET strain_id = ? WHERE strain_id = ?").run(into, from);
      }
      // Keep what the target lacks; the target's own details win
      if (!String(target.lineage || "").trim() && String(source.lineage || "").trim()) {
        this._stmt("UPDATE strains SET lineage = ? WHERE id = ?").run(source.lineage, into);
      }
      if (target.strain_type === "hybrid" && target.sativa_pct == null && source.sativa_pct != null) {
        this._stmt("UPDATE strains SET sativa_pct = ? WHERE id = ?").run(source.sativa_pct, into);
      }
      if (String(target.created_at) > String(source.created_at)) {
        this._stmt("UPDATE strains SET created_at = ? WHERE id = ?").run(source.created_at, into);
      }
      this._stmt("DELETE FROM strains WHERE id = ?").run(from);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    this._bumpRev();
    return this.getStrain(into);
  }

  /** Only a strain with no buys can go, so no history is ever lost this way. */
  deleteStrain(strainId) {
    const id = cleanStr(strainId, 64);
    const row = this._stmt("SELECT id FROM strains WHERE id = ?").get(id);
    if (!row) throw new NotFoundError("Strain not found.");
    const used = this._stmt("SELECT COUNT(*) AS c FROM batches WHERE strain_id = ?").get(id).c;
    if (used > 0) {
      throw new ValidationError(
        `This strain still has ${used} ${used === 1 ? "buy" : "buys"}. Merge it into another strain instead.`,
        409,
      );
    }
    this._stmt("DELETE FROM strain_reviews WHERE strain_id = ?").run(id);
    this._stmt("DELETE FROM strains WHERE id = ?").run(id);
    this._bumpRev();
  }

  listNotes() {
    return this._stmt("SELECT * FROM notes ORDER BY created_at DESC, id ASC")
      .all()
      .map((n) => this._formatNoteRow(n));
  }

  getNote(noteId) {
    const id = cleanStr(noteId, 64);
    if (!id) return null;
    const n = this._stmt("SELECT * FROM notes WHERE id = ?").get(id);
    return n ? this._formatNoteRow(n) : null;
  }

  addNote(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ValidationError("Invalid note payload.");
    }
    const body = cleanStr(input.body, 4000);
    if (!body) throw new ValidationError("A note can't be empty.");
    const strainId = input.strain_id ? cleanStr(input.strain_id, 64) : null;
    const batchId = input.batch_id ? cleanStr(input.batch_id, 64) : null;
    if (Boolean(strainId) === Boolean(batchId)) {
      throw new ValidationError("A note belongs to either a strain or a jar.");
    }
    if (strainId && !this._stmt("SELECT 1 FROM strains WHERE id = ?").get(strainId)) {
      throw new NotFoundError("Strain not found.");
    }
    if (batchId && !this._stmt("SELECT 1 FROM batches WHERE id = ?").get(batchId)) {
      throw new NotFoundError("Batch not found.");
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this._stmt(
      "INSERT INTO notes (id, strain_id, batch_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(id, strainId, batchId, body, now, now);
    this._bumpRev();
    return this.getNote(id);
  }

  updateNote(noteId, body, target = null) {
    const id = cleanStr(noteId, 64);
    const clean = cleanStr(body, 4000);
    if (!clean) throw new ValidationError("A note can't be empty.");
    const now = new Date().toISOString();
    let res;
    if (target && typeof target === "object" && !Array.isArray(target)) {
      const strainId = target.strain_id ? cleanStr(target.strain_id, 64) : null;
      const batchId = target.batch_id ? cleanStr(target.batch_id, 64) : null;
      if (Boolean(strainId) === Boolean(batchId)) {
        throw new ValidationError("A note belongs to either a strain or a jar.");
      }
      if (strainId && !this._stmt("SELECT 1 FROM strains WHERE id = ?").get(strainId)) {
        throw new NotFoundError("Strain not found.");
      }
      if (batchId && !this._stmt("SELECT 1 FROM batches WHERE id = ?").get(batchId)) {
        throw new NotFoundError("Batch not found.");
      }
      res = this._stmt(
        "UPDATE notes SET body = ?, strain_id = ?, batch_id = ?, updated_at = ? WHERE id = ?",
      ).run(clean, strainId, batchId, now, id);
    } else {
      res = this._stmt("UPDATE notes SET body = ?, updated_at = ? WHERE id = ?").run(clean, now, id);
    }
    if (res.changes === 0) throw new NotFoundError("Note not found.");
    this._bumpRev();
    return this.getNote(id);
  }

  deleteNote(noteId) {
    const id = cleanStr(noteId, 64);
    const res = this._stmt("DELETE FROM notes WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError("Note not found.");
    this._bumpRev();
  }

  listStrainSummaries(prefetchedBatches = null, prefetchedNotes = null) {
    const strains = this.listStrainsRaw();
    const notes = prefetchedNotes ?? this.listNotes();
    const batches = prefetchedBatches ?? this.listBatches(notes);
    const notesByStrain = new Map();
    for (const n of notes) {
      if (!n.strain_id) continue;
      if (!notesByStrain.has(n.strain_id)) notesByStrain.set(n.strain_id, []);
      notesByStrain.get(n.strain_id).push(n);
    }
    const byStrain = new Map();
    for (const b of batches) {
      if (!b.strain_id) continue;
      if (!byStrain.has(b.strain_id)) byStrain.set(b.strain_id, []);
      byStrain.get(b.strain_id).push(b);
    }

    const summaries = strains.map((strain) => {
      const sBatches = byStrain.get(strain.id) || [];
      const totalSpent = sBatches.reduce((sum, b) => sum + b.price, 0);
      const totalHits = sBatches.reduce((sum, b) => sum + b.hit_count, 0);
      const lastPurchasedAt =
        sBatches.map((b) => b.purchase_date).sort().at(-1) || null;
      const reviews = sBatches.map((b) => b.review).filter(Boolean);
      const avg = (fn) => {
        const vals = reviews.map(fn).filter((v) => v > 0);
        return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
      };
      // Each batch counts once: its review, or the average of its rated check-ins
      // when it has none. First-nose entries (score 0) carry no rating.
      const overalls = sBatches
        .map((b) => {
          if (b.review) return b.review.overall_rating;
          const rated = b.checkins.filter((c) => c.overall_rating > 0);
          return rated.length ? rated.reduce((s, c) => s + c.overall_rating, 0) / rated.length : null;
        })
        .filter((v) => v != null);
      const batchAvg = overalls.length > 0 ? overalls.reduce((s, v) => s + v, 0) / overalls.length : null;
      const buyAgainCount = reviews.filter((r) => r.would_buy_again).length;

      const terpWeight = new Map();
      const terpDisplay = new Map();
      for (const b of sBatches) {
        for (const t of b.terpenes) {
          const name = String(t.name || "").trim();
          if (name) {
            const key = name.toLowerCase();
            if (!terpDisplay.has(key)) terpDisplay.set(key, name);
            terpWeight.set(key, (terpWeight.get(key) || 0) + Math.max(0.1, Number(t.pct) || 0));
          }
        }
      }
      const topTerpenes = [...terpWeight.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k]) => terpDisplay.get(k) || k);

      return {
        strain,
        batch_count: sBatches.length,
        // Your strain review when there is one; the batches speak for it otherwise
        avg_rating: strain.review ? strain.review.overall_rating : batchAvg,
        rating_source: strain.review ? "own" : batchAvg != null ? "batches" : null,
        batch_avg_rating: batchAvg,
        rebuy: strain.review ? strain.review.would_buy_again : buyAgainCount > 0,
        avg_flavor: avg((r) => r.flavor_score),
        avg_potency: avg((r) => r.potency_score),
        total_spent: totalSpent,
        total_hits: totalHits,
        buy_again_count: buyAgainCount,
        last_purchased_at: lastPurchasedAt,
        top_terpenes: topTerpenes,
        batches: sBatches,
        notes_log: notesByStrain.get(strain.id) || [],
      };
    });

    summaries.sort((a, b) => {
      const ra = a.avg_rating ?? -1;
      const rb = b.avg_rating ?? -1;
      if (rb !== ra) return rb - ra;
      return b.batch_count - a.batch_count;
    });
    return summaries;
  }

  computeAnalytics(opts = null) {
    const now = new Date();
    const todayKey = localDateKey(now);
    const tzOffset = now.getTimezoneOffset();
    const rt = this._rtState();
    const dayKey = `${this._dataRev}:${rt.tc}:${todayKey}:${tzOffset}`;
    if (this._analyticsCache && this._analyticsCache.key === dayKey) {
      return this._analyticsCache.value;
    }

    const batches = opts?.batches ?? this.listBatches();
    const pools = opts?.pools ?? this.getPools();

    let hitCache = this._analyticsHitsCache;
    if (!hitCache || hitCache.hitsVer !== rt.hits_ver || hitCache.tzOffset !== tzOffset) {
      const rawHits = this._stmt(
        `SELECT batch_id, category, mix_group_id, method, amount, unit, count, cost_estimate, logged_at
         FROM hits
         ORDER BY logged_at DESC
         LIMIT 10000`,
      ).all();
      const minHitRow = this._stmt("SELECT MIN(logged_at) AS min_ts FROM hits").get();
      let minHitTs = null;
      if (minHitRow?.min_ts) {
        const parsedMin = Date.parse(minHitRow.min_ts);
        if (!Number.isNaN(parsedMin)) minHitTs = parsedMin;
      }
      hitCache = {
        hitsVer: rt.hits_ver,
        tzOffset,
        minHitTs,
        rows: rawHits.map((r) => this._parseAnalyticsHitRow(r)),
      };
      this._analyticsHitsCache = hitCache;
    }

    const ms7d = now.getTime() - 7 * 86400_000;
    const ms14d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14).getTime();
    const ms30d = now.getTime() - 30 * 86400_000;

    let todayHits = 0;
    let todayGrams = 0;
    let todayCost = 0;

    let hits7d = 0;
    let grams7d = 0;
    let hits30d = 0;
    let grams30d = 0;
    let cost30d = 0;
    let flowerGrams30d = 0;
    let concentrateGrams30d = 0;

    let earliestEverMs = hitCache.minHitTs;

    const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
    const weekdayTotals = Array(7).fill(0);
    const hourlyTotals = Array(24).fill(0);

    const dailyMap = new Map();
    const methodMap = new Map();
    const batch30dUsage = new Map();

    let allHitsCost = 0;
    let allHitsCount = 0;

    // THC per hit: the jar's own lab number (including 0% CBD flower), else the average of that format's jars.
    const thcByBatch = new Map();
    const formatThcCache = new Map();
    for (const b of batches) {
      if (b.thc_pct != null && b.thc_pct >= 0) thcByBatch.set(b.id, b.thc_pct);
    }
    const formatThc = (category) => {
      if (formatThcCache.has(category)) return formatThcCache.get(category);
      const weighted = (list, weightOf) => {
        let sum = 0;
        let weight = 0;
        for (const b of list) {
          const w = weightOf(b);
          if (w > 0) {
            sum += b.thc_pct * w;
            weight += w;
          }
        }
        return weight > 0 ? sum / weight : null;
      };
      const labelled = batches.filter((b) => b.category === category && b.thc_pct != null && b.thc_pct > 0);
      const pct =
        weighted(
          labelled.filter((b) => b.status === "active"),
          (b) => b.remaining_amount,
        ) ?? weighted(labelled, (b) => b.initial_amount);
      formatThcCache.set(category, pct);
      return pct;
    };
    /** Milligrams of THC in one logged hit, or null when no lab number covers it. */
    const thcMgOf = (h, hAmount) => {
      if (h.unit === "mg") return hAmount; // edibles are logged in mg already
      const pct = (h.batch_id ? thcByBatch.get(h.batch_id) : undefined) ?? formatThc(h.category);
      if (pct == null) return null;
      return hAmount * 10 * pct; // grams (a cart's mL counts as a gram) x 1000 x pct / 100
    };
    let thcMg30d = 0;
    let thcHits30d = 0;
    const seenMixGroups = new Set();

    for (const h of hitCache.rows) {
      const hCount = h.count;
      const hAmount = h.amount;
      const hCost = h.cost_estimate;
      const isSecondaryMixLeg = Boolean(h.mix_group_id) && seenMixGroups.has(h.mix_group_id);
      if (h.mix_group_id) seenMixGroups.add(h.mix_group_id);
      const sessionCount = isSecondaryMixLeg ? 0 : hCount;

      allHitsCost += hCost;
      allHitsCount += sessionCount;

      const hitThcMg = thcMgOf(h, hAmount);
      const m = methodMap.get(h.method) || {
        method: h.method,
        hit_count: 0,
        total_amount: 0,
        unit: h.unit,
        total_cost: 0,
        thc_mg_acc: 0,
      };
      m.hit_count += sessionCount;
      if (m.unit === h.unit) {
        m.total_amount += hAmount;
      } else if (m.unit === "mg" || h.unit === "mg") {
        // When "edible" is logged both on packaged edibles (mg) and concentrates (g), express the combined total in mg THC
        if (m.unit !== "mg") {
          m.unit = "mg";
          m.total_amount = m.thc_mg_acc;
        }
        m.total_amount += h.unit === "mg" ? hAmount : (hitThcMg ?? 0);
      } else {
        m.total_amount += hAmount;
      }
      m.thc_mg_acc += h.unit === "mg" ? hAmount : (hitThcMg ?? 0);
      m.total_cost += hCost;
      methodMap.set(h.method, m);

      if (h.ts === null) continue;
      const ts = h.ts;
      const dow = h.dow;
      const hr = h.hr;

      heatmap[dow][hr] += sessionCount;
      weekdayTotals[dow] += sessionCount;
      hourlyTotals[hr] += sessionCount;

      const thcMg = hitThcMg;
      if (ts >= ms14d) {
        const dKey = h.dKey;
        const dp = dailyMap.get(dKey) || { hits: 0, grams: 0, cost: 0, thc_mg: 0 };
        dp.hits += sessionCount;
        if (h.unit === "g") dp.grams += hAmount;
        dp.cost += hCost;
        if (thcMg != null) dp.thc_mg += thcMg;
        dailyMap.set(dKey, dp);

        if (dKey === todayKey) {
          todayHits += sessionCount;
          if (h.unit === "g") todayGrams += hAmount;
          todayCost += hCost;
        }
      }

      if (ts >= ms7d) {
        hits7d += sessionCount;
        if (h.unit === "g") grams7d += hAmount;
      }

      if (earliestEverMs === null || ts < earliestEverMs) earliestEverMs = ts;

      if (ts >= ms30d) {
        hits30d += sessionCount;
        if (h.unit === "g") grams30d += hAmount;
        if (h.category === "flower" && h.unit === "g") flowerGrams30d += hAmount;
        if (h.category === "concentrate" && h.unit === "g") concentrateGrams30d += hAmount;
        cost30d += hCost;
        if (thcMg != null) {
          thcMg30d += thcMg;
          thcHits30d += sessionCount;
        }
        if (h.batch_id) {
          batch30dUsage.set(h.batch_id, (batch30dUsage.get(h.batch_id) || 0) + hAmount);
        }
      }
    }

    const elapsedHistoryDays =
      earliestEverMs !== null
        ? Math.max(1, Math.floor((now.getTime() - earliestEverMs) / 86400_000) + 1)
        : 1;
    const denom7d = Math.min(7, elapsedHistoryDays);
    const denom30d = Math.min(30, elapsedHistoryDays);

    const avgHits7d = hits7d / denom7d;
    const avgGrams7d = grams7d / denom7d;
    const avgHits30d = hits30d / denom30d;
    const avgGrams30d = grams30d / denom30d;
    const costPerDay30d = cost30d / denom30d;
    const avgFlowerPerDay = flowerGrams30d / denom30d;
    const avgConcentratePerDay = concentrateGrams30d / denom30d;

    const cutoff30dKey = localDateKey(new Date(ms30d));
    const totalSpentAllTime = batches.reduce((s, b) => s + b.price, 0);
    const totalSpent30d = batches
      .filter((b) => b.purchase_date >= cutoff30dKey)
      .reduce((s, b) => s + b.price, 0);

    const activeFlowerGrams = pools.flower.remaining_amount;
    const activeConcentrateGrams = pools.concentrate.remaining_amount;

    const daysUntilDryFlower =
      avgFlowerPerDay > 0.001 && activeFlowerGrams > 0
        ? Math.round((activeFlowerGrams / avgFlowerPerDay) * 10) / 10
        : null;
    const daysUntilDryConcentrate =
      avgConcentratePerDay > 0.001 && activeConcentrateGrams > 0
        ? Math.round((activeConcentrateGrams / avgConcentratePerDay) * 10) / 10
        : null;

    const itemForecasts = [];
    if (activeFlowerGrams > 0 || pools.flower.active_batch_count > 0) {
      itemForecasts.push({
        batch_id: "pool:flower",
        strain_name: `Flower Stash (${pools.flower.active_batch_count} ${pools.flower.active_batch_count === 1 ? "jar" : "jars"})`,
        category: "flower",
        remaining_amount: activeFlowerGrams,
        unit: "g",
        days_remaining: daysUntilDryFlower,
      });
    }
    if (activeConcentrateGrams > 0 || pools.concentrate.active_batch_count > 0) {
      itemForecasts.push({
        batch_id: "pool:concentrate",
        strain_name: `Concentrate Stash (${pools.concentrate.active_batch_count} ${pools.concentrate.active_batch_count === 1 ? "jar" : "jars"})`,
        category: "concentrate",
        remaining_amount: activeConcentrateGrams,
        unit: "g",
        days_remaining: daysUntilDryConcentrate,
      });
    }
    for (const b of batches.filter((x) => x.status === "active" && !isPooledCategory(x.category))) {
      const used30d = batch30dUsage.get(b.id) || 0;
      const dailyRate = used30d > 0 ? used30d / denom30d : 0;
      const daysRemaining =
        dailyRate > 0.0001 && b.remaining_amount > 0
          ? Math.round((b.remaining_amount / dailyRate) * 10) / 10
          : null;
      itemForecasts.push({
        batch_id: b.id,
        strain_name: batchDisplayLabel(b),
        category: b.category,
        remaining_amount: b.remaining_amount,
        unit: b.unit,
        days_remaining: daysRemaining,
      });
    }

    const dailyTrend14d = [];
    for (let offset = 13; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12, 0, 0);
      const key = localDateKey(d);
      const pt = dailyMap.get(key) || { hits: 0, grams: 0, cost: 0, thc_mg: 0 };
      dailyTrend14d.push({ date: key, ...pt });
    }

    let peakHour = 20;
    let bestH = -1;
    hourlyTotals.forEach((v, i) => {
      if (v > bestH) {
        bestH = v;
        peakHour = i;
      }
    });

    let peakDay = 4;
    let bestD = -1;
    weekdayTotals.forEach((v, i) => {
      if (v > bestD) {
        bestD = v;
        peakDay = i;
      }
    });

    const methodBreakdown = [...methodMap.values()]
      .map(({ thc_mg_acc: _ignore, ...rest }) => rest)
      .sort((a, b) => b.hit_count - a.hit_count);

    const catMap = new Map();
    for (const b of batches) {
      const c = catMap.get(b.category) || {
        category: b.category,
        batch_count: 0,
        total_spent: 0,
        hit_count: 0,
      };
      c.batch_count += 1;
      c.total_spent += b.price;
      c.hit_count += b.hit_count;
      catMap.set(b.category, c);
    }
    const categoryBreakdown = [...catMap.values()].sort((a, b) => b.total_spent - a.total_spent);

    // Terpene insights
    const terpAcc = new Map();
    for (const b of batches) {
      for (const t of b.terpenes) {
        const name = String(t.name || "").trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const acc = terpAcc.get(key) || {
          name,
          batchCount: 0,
          measuredCount: 0,
          ratingSum: 0,
          ratingCnt: 0,
          flavorSum: 0,
          flavorCnt: 0,
          pctSum: 0,
          effects: new Map(),
        };
        acc.batchCount += 1;
        const pctVal = Number(t.pct) || 0;
        if (pctVal > 0) {
          acc.pctSum += pctVal;
          acc.measuredCount += 1;
        }
        if (b.review) {
          acc.ratingSum += b.review.overall_rating;
          acc.ratingCnt += 1;
          if (b.review.flavor_score > 0) {
            acc.flavorSum += b.review.flavor_score;
            acc.flavorCnt += 1;
          }
          for (const eff of b.review.effects) {
            acc.effects.set(eff, (acc.effects.get(eff) || 0) + 1);
          }
        }
        terpAcc.set(key, acc);
      }
    }
    const terpeneInsights = [...terpAcc.values()]
      .map((acc) => ({
        name: acc.name,
        batch_count: acc.batchCount,
        measured_count: acc.measuredCount,
        avg_rating: acc.ratingCnt > 0 ? acc.ratingSum / acc.ratingCnt : 0,
        avg_flavor_score: acc.flavorCnt > 0 ? acc.flavorSum / acc.flavorCnt : 0,
        avg_pct: acc.measuredCount > 0 ? acc.pctSum / acc.measuredCount : 0,
        top_effects: [...acc.effects.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k]) => k),
      }))
      .sort(
        (a, b) =>
          (b.avg_rating > 0 ? 1 : 0) - (a.avg_rating > 0 ? 1 : 0) ||
          b.avg_rating - a.avg_rating ||
          b.batch_count - a.batch_count,
      );

    // Grower insights
    const growerAcc = new Map();
    for (const b of batches) {
      const g = b.grower.trim();
      if (!g) continue;
      const gKey = g.toLowerCase();
      const acc = growerAcc.get(gKey) || {
        grower: g,
        batchCount: 0,
        ratingSum: 0,
        valueSum: 0,
        ratingCnt: 0,
        valueCnt: 0,
        buyAgainCnt: 0,
        spent: 0,
      };
      acc.batchCount += 1;
      acc.spent += b.price;
      if (b.review) {
        acc.ratingSum += b.review.overall_rating;
        acc.ratingCnt += 1;
        if (b.review.value_score > 0) {
          acc.valueSum += b.review.value_score;
          acc.valueCnt += 1;
        }
        if (b.review.would_buy_again) acc.buyAgainCnt += 1;
      }
      growerAcc.set(gKey, acc);
    }
    const growerInsights = [...growerAcc.values()]
      .map((acc) => ({
        grower: acc.grower,
        batch_count: acc.batchCount,
        avg_rating: acc.ratingCnt > 0 ? acc.ratingSum / acc.ratingCnt : 0,
        avg_value_score: acc.valueCnt > 0 ? acc.valueSum / acc.valueCnt : 0,
        buy_again_rate: acc.ratingCnt > 0 ? (acc.buyAgainCnt / acc.ratingCnt) * 100 : 0,
        total_spent: acc.spent,
      }))
      .sort(
        (a, b) =>
          (b.avg_rating > 0 ? 1 : 0) - (a.avg_rating > 0 ? 1 : 0) ||
          b.avg_rating - a.avg_rating ||
          b.batch_count - a.batch_count,
      );

    // Type insights
    const typeAcc = new Map();
    for (const b of batches) {
      if (!b.strain_type) continue;
      const acc = typeAcc.get(b.strain_type) || {
        strain_type: b.strain_type,
        batch_count: 0,
        rSum: 0,
        rCnt: 0,
        hit_count: 0,
      };
      acc.batch_count += 1;
      acc.hit_count += b.hit_count;
      if (b.review) {
        acc.rSum += b.review.overall_rating;
        acc.rCnt += 1;
      }
      typeAcc.set(b.strain_type, acc);
    }
    const typeInsights = [...typeAcc.values()]
      .map((a) => ({
        strain_type: a.strain_type,
        batch_count: a.batch_count,
        avg_rating: a.rCnt > 0 ? a.rSum / a.rCnt : null,
        hit_count: a.hit_count,
      }))
      .sort((a, b) => b.hit_count - a.hit_count);

    const result = {
      burn_rate: {
        today_hits: todayHits,
        today_grams: todayGrams,
        today_cost: todayCost,
        avg_hits_per_day_7d: avgHits7d,
        avg_hits_per_day_30d: avgHits30d,
        avg_grams_per_day_7d: avgGrams7d,
        avg_grams_per_day_30d: avgGrams30d,
        cost_per_day_30d: costPerDay30d,
        cost_per_week_30d: costPerDay30d * 7,
        cost_per_month_30d: costPerDay30d * 30,
        avg_cost_per_rip: allHitsCount > 0 ? allHitsCost / allHitsCount : 0,
        total_spent_30d: totalSpent30d,
        total_spent_all_time: totalSpentAllTime,
        active_flower_grams: activeFlowerGrams,
        active_concentrate_grams: activeConcentrateGrams,
        days_until_dry_flower: daysUntilDryFlower,
        item_forecasts: itemForecasts,
      },
      heatmap,
      weekday_totals: weekdayTotals,
      hourly_totals: hourlyTotals,
      peak_hour: peakHour,
      peak_day: peakDay,
      daily_trend_14d: dailyTrend14d,
      method_breakdown: methodBreakdown,
      category_breakdown: categoryBreakdown,
      terpene_insights: terpeneInsights,
      grower_insights: growerInsights,
      type_insights: typeInsights,
      potency: {
        thc_mg_per_day_30d: thcMg30d / denom30d,
        thc_mg_per_hit_30d: thcHits30d > 0 ? thcMg30d / thcHits30d : 0,
        hits_30d: hits30d,
        hits_with_thc_30d: thcHits30d,
      },
    };
    this._analyticsCache = { key: dayKey, value: result };
    return result;
  }

  bootstrap() {
    const notes = this.listNotes();
    const batches = this.listBatches(notes);
    const pools = this.getPools();
    return {
      batches,
      strains: this.listStrainSummaries(batches, notes),
      recent_hits: this.listHits(100),
      analytics: this.computeAnalytics({ batches, pools }),
      settings: this.getSettings(),
      pools,
      terpenes: this.listTerpeneEdits(),
      terpene_layout: this.getTerpeneLayout(),
      smell_words: this.listSmellWords(),
    };
  }

  bootstrapWire() {
    const payload = this.bootstrap();
    return {
      ...payload,
      strains: payload.strains.map((s) => ({ ...s, batches: [] })),
    };
  }

  exportJson() {
    const s = this.getSettings();
    const notes = this.listNotes();
    return JSON.stringify(
      {
        // 4: ratings are on the 1-10 scale (3 and earlier may be 1-5, see importJson)
        version: 4,
        exported_at: new Date().toISOString(),
        // notes_migrated tells an import that these strains' old notes already live in `notes`
        strains: this.listStrainsRaw().map((st) => ({ ...st, notes_migrated: true })),
        batches: this.listBatches(notes),
        notes,
        hits: this.listHits(100000),
        pools: this.getPools(),
        terpenes: this.listTerpeneEdits(),
        terpene_layout: this.getTerpeneLayout(),
        smell_words: this.listSmellWords(),
        // Exclude host-specific Tailscale/hotkey settings from portable backups
        settings: {
          theme: s.theme,
          currency_symbol: s.currency_symbol,
          default_doses: s.default_doses,
          custom_methods: s.custom_methods,
          methods_by_category: s.methods_by_category,
          concentrate_kinds: s.concentrate_kinds,
          ingestible_kinds: s.ingestible_kinds,
          condition_tags_by_category: s.condition_tags_by_category,
          mix_presets: s.mix_presets,
          buy_defaults: s.buy_defaults,
        },
      },
      null,
      2,
    );
  }

  exportCsv() {
    // Neutralize spreadsheet formula prefixes (CWE-1236) before CSV quoting
    const esc = (s) => {
      let str = String(s ?? "");
      if (/^[\t\r\n ]*[=+\-@|]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };
    const lines = [
      "logged_at,strain,category,grower,method,count,amount,unit,cost_estimate,note",
    ];
    for (const h of this.listHits(100000)) {
      lines.push(
        [
          esc(h.logged_at),
          esc(h.strain_name),
          esc(h.category),
          esc(h.grower),
          esc(h.method),
          h.count,
          h.amount.toFixed(4),
          esc(h.unit),
          h.cost_estimate.toFixed(4),
          esc(h.note),
        ].join(","),
      );
    }
    return lines.join("\n") + "\n";
  }

  importJson(jsonStr) {
    if (typeof jsonStr !== "string" || jsonStr.length > MAX_IMPORT_BYTES) {
      throw new ValidationError("Backup JSON is invalid or exceeds 25 MB limit.");
    }
    let bundle;
    try {
      bundle = JSON.parse(jsonStr);
    } catch {
      throw new ValidationError("Invalid JSON syntax.");
    }
    if (!bundle || !Array.isArray(bundle.strains) || !Array.isArray(bundle.batches)) {
      throw new ValidationError("Invalid TerpJar backup JSON.");
    }
    const hits = Array.isArray(bundle.hits) ? bundle.hits : [];
    if (
      bundle.strains.length > MAX_IMPORT_ITEMS ||
      bundle.batches.length > MAX_IMPORT_ITEMS ||
      // exportJson writes up to 100,000 hits; a backup this app made must re-import
      hits.length > Math.max(MAX_IMPORT_ITEMS, 100_000)
    ) {
      throw new ValidationError("Backup exceeds maximum supported record count.");
    }

    const now = new Date().toISOString();
    // Backups written before the 1-10 scale carry 1-5 ratings; double them on the way in.
    // Importing into a stash that already has jars is a merge: its pool totals and its
    // pinned jar stay, and only the jars this import actually adds are counted in.
    const hadBatches = Number(this._stmt("SELECT COUNT(*) AS c FROM batches").get().c) > 0;
    const hadPinned = Boolean(
      this._stmt("SELECT 1 FROM batches WHERE is_pinned = 1 AND status = 'active' LIMIT 1").get(),
    );
    const addedToPool = {};
    const ratingFactor = bundleUsesFivePointScale(bundle) ? 2 : 1;
    const clamp10 = (n) => {
      const v = Number(n) * ratingFactor;
      return Number.isFinite(v) ? Math.max(0, Math.min(10, v)) : 0;
    };

    this.db.exec("BEGIN");
    try {
      // Smell families and clock spokes: the backup's layout replaces what is here (including null -> defaults)
      if ("terpene_layout" in bundle) {
        try {
          this.saveTerpeneLayout(bundle.terpene_layout);
        } catch {
          // A malformed layout is skipped; the rest of the backup still imports
        }
      }
      const familyIds = this.terpeneFamilyIds();

      // Terpene notes: import before batches so custom terpene names fold cleanly
      const insTerpene = this._stmt(
        `INSERT OR REPLACE INTO terpene_edits (name, family, aroma, taste, also_in, notes, aroma_tags_json, taste_tags_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const t of Array.isArray(bundle.terpenes) ? bundle.terpenes.slice(0, 500) : []) {
        if (!t || typeof t !== "object") continue;
        const tName = cleanStr(t.name, 40);
        if (!tName || tName === "." || tName === ".." || !familyIds.has(t.family)) continue;
        const tAroma = cleanTagList(t.aroma_tags);
        const tTaste = cleanTagList(t.taste_tags);
        insTerpene.run(
          CANONICAL_BY_KEY.get(tName.toLowerCase()) ?? tName,
          t.family,
          cleanStr(t.aroma, 160),
          cleanStr(t.taste, 160),
          cleanStr(t.also_in, 160),
          cleanStr(t.notes, 400),
          tAroma ? JSON.stringify(tAroma) : null,
          tTaste ? JSON.stringify(tTaste) : null,
          cleanStr(t.updated_at, 64) || now,
        );
      }
      this._customTerpenesCache = null;
      this._settingsCache = null;
      clearCanonicalTerpeneCache();

      const customTerps = this.customTerpeneNames();
      const findStrainByName = this._stmt("SELECT id FROM strains WHERE name = ? COLLATE NOCASE");
      const strainExists = this._stmt("SELECT 1 FROM strains WHERE id = ?");
      const batchExists = this._stmt("SELECT 1 FROM batches WHERE id = ?");
      const strainIdMap = new Map();

      const insStrain = this._stmt(
        "INSERT OR IGNORE INTO strains (id, name, strain_type, sativa_pct, lineage, notes, notes_migrated, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      );
      const insStrainReview = this._stmt(
        `INSERT OR IGNORE INTO strain_reviews (
           strain_id, overall_rating, would_buy_again, rebuy_tier,
           time_of_day_json, aromas_json, flavors_json,
           effects_json, negatives_json, notes, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const s of bundle.strains) {
        if (!s || typeof s !== "object") continue;
        const sid = cleanStr(s.id, 64);
        const sname = cleanStr(s.name, 120);
        if (!sid || !sname) continue;
        const existingByName = findStrainByName.get(sname);
        let effectiveSid = sid;
        if (existingByName) {
          effectiveSid = existingByName.id;
        } else {
          const stype = ALLOWED_STRAIN_TYPES.has(s.strain_type) ? s.strain_type : "hybrid";
          const sativaPct =
            stype === "hybrid" ? assertOptionalInt(s.sativa_pct, 0, 100, "sativa_pct") : null;
          insStrain.run(
            sid,
            sname,
            stype,
            sativaPct,
            cleanStr(s.lineage, 160),
            cleanStr(s.notes, 4000),
            s.notes_migrated ? 1 : 0,
            cleanStr(s.created_at, 64) || now,
          );
          const afterInsert = findStrainByName.get(sname);
          if (afterInsert) effectiveSid = afterInsert.id;
        }
        strainIdMap.set(sid, effectiveSid);
        if (!strainExists.get(effectiveSid)) continue;

        const sr = s.review;
        const srScore = Number(sr?.overall_rating);
        if (sr && typeof sr === "object" && Number.isFinite(srScore) && srScore > 0) {
          const srRawTier = typeof sr.rebuy_tier === "string" ? sr.rebuy_tier.trim() : "";
          const srTier = ALLOWED_REBUY_TIERS.has(srRawTier) ? srRawTier : "";
          const srWouldBuy = srTier
            ? srTier === "staple" || srTier === "rebuy"
              ? 1
              : srTier === "pass"
                ? 0
                : sr.would_buy_again
                  ? 1
                  : 0
            : sr.would_buy_again
              ? 1
              : 0;
          insStrainReview.run(
            effectiveSid,
            clamp10(srScore),
            srWouldBuy,
            srTier,
            JSON.stringify(cleanStringArray(sr.time_of_day, 10, 40)),
            JSON.stringify(cleanStringArray(sr.aromas, 30, 60)),
            JSON.stringify(cleanStringArray(sr.flavors, 30, 60)),
            JSON.stringify(cleanStringArray(sr.effects, 30, 60)),
            JSON.stringify(cleanStringArray(sr.negatives, 30, 60)),
            cleanStr(sr.notes, 4000),
            cleanStr(sr.updated_at, 64) || now,
          );
        }
      }

      if (bundle.settings && typeof bundle.settings === "object" && !Array.isArray(bundle.settings)) {
        try {
          this.saveSettings(pickRemoteSafeSettings(bundle.settings, this.getSettings()));
        } catch {
          // Malformed settings in backup are skipped cleanly
        }
      }

      const activeSettings = this.getSettings();
      const validHitMethods = allowedMethodSet(activeSettings);

      const insBatch = this._stmt(
        `INSERT OR IGNORE INTO batches (
          id, strain_id, product_name, batch_strain_type, batch_sativa_pct, ingestible_kind, concentrate_kind,
          category, grower, dispensary, purchase_date, harvest_date, date_kind,
          batch_code, initial_amount, remaining_amount, unit, pieces_total, pieces_remaining,
          price, thc_pct, cbd_pct, cbg_pct, total_terps_pct, terpenes_json, status, is_pinned,
          photos_json, bud_flaws_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const updBatchBudFlaws = this._stmt(
        "UPDATE batches SET bud_flaws_json = ? WHERE id = ? AND bud_flaws_json = '[]'",
      );
      const insRev = this._stmt(
        `INSERT OR IGNORE INTO reviews (
          id, batch_id, label, overall_rating, flavor_score, potency_score,
          smoothness_score, burn_score, bag_appeal_score, value_score,
          effects_json, flavors_json, negatives_json,
          would_buy_again, notes, updated_at, aromas_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insCheckin = this._stmt(
        `INSERT OR IGNORE INTO checkins (
           id, batch_id, entry_kind, overall_rating, trend,
           aromas_json, tastes_json, effects_json, negatives_json,
           method, setup_note, partner_batch_id, mix_summary, hit_id, moments_json,
           note, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const b of bundle.batches) {
        if (!b || typeof b !== "object") continue;
        const bid = cleanStr(b.id, 64);
        if (!bid) continue;
        const cat = ALLOWED_CATEGORIES.has(b.category) ? b.category : "flower";
        const rawStrainId = cleanStr(b.strain_id, 64);
        let bStrainId = null;
        if (rawStrainId) {
          const mapped = strainIdMap.get(rawStrainId) ?? rawStrainId;
          if (!strainExists.get(mapped)) continue;
          bStrainId = mapped;
        }
        const productName = cleanStr(b.product_name, 120) || (!bStrainId ? cleanStr(b.strain_name, 120) : "");
        if (!bStrainId && !productName) continue;
        const ownType = !bStrainId && ALLOWED_STRAIN_TYPES.has(b.strain_type) ? b.strain_type : null;
        const ownSativa =
          !bStrainId && ownType === "hybrid" ? assertOptionalInt(b.sativa_pct, 0, 100, "sativa_pct") : null;
        const ingestibleKind =
          cat === "edible" && isSafeSlug(b.ingestible_kind) ? b.ingestible_kind : "";
        const concentrateKind =
          hasConcentrateKind(cat) && isSafeSlug(b.concentrate_kind) ? b.concentrate_kind : "";
        const unit = ALLOWED_UNITS.has(b.unit) ? b.unit : "g";
        const status = ALLOWED_STATUSES.has(b.status) ? b.status : "active";
        const initAmt = assertFiniteNumber(b.initial_amount, 0, 1_000_000, 0, "initial_amount");
        const remAmt = assertFiniteNumber(b.remaining_amount, 0, 1_000_000, 0, "remaining_amount");
        const price = assertFiniteNumber(b.price, 0, 1_000_000, 0, "price");
        const hasBudFlaws = Array.isArray(b.bud_flaws) && b.bud_flaws.length > 0;
        const budFlawsJson = hasBudFlaws ? JSON.stringify(cleanStringArray(b.bud_flaws, 20, 60)) : "[]";

        const inserted = insBatch.run(
          bid,
          bStrainId,
          productName,
          ownType,
          ownSativa,
          ingestibleKind,
          concentrateKind,
          cat,
          cleanStr(b.grower, 160),
          cleanStr(b.dispensary, 160),
          cleanStr(b.purchase_date, 32) || localDateKey(new Date()),
          cleanStr(b.harvest_date, 32),
          ALLOWED_DATE_KINDS.has(b.date_kind) ? b.date_kind : "packaged",
          cleanStr(b.batch_code, 80),
          initAmt,
          remAmt,
          unit,
          assertOptionalInt(b.pieces_total, 0, 100_000, "pieces_total"),
          assertOptionalInt(b.pieces_remaining, 0, 100_000, "pieces_remaining"),
          price,
          assertFiniteOptional(b.thc_pct, 0, 100, "thc_pct"),
          assertFiniteOptional(b.cbd_pct, 0, 100, "cbd_pct"),
          assertFiniteOptional(b.cbg_pct, 0, 100, "cbg_pct"),
          assertFiniteOptional(b.total_terps_pct, 0, 100, "total_terps_pct"),
          JSON.stringify(cleanTerpenes(b.terpenes, customTerps)),
          status,
          b.is_pinned && !hadPinned ? 1 : 0,
          JSON.stringify(cleanPhotos(b.photos)),
          budFlawsJson,
          cleanStr(b.created_at, 64) || now,
        );
        if (
          Number(inserted.changes) > 0 &&
          status === "active" &&
          unit === "g" &&
          isPooledCategory(cat) &&
          initAmt > 0
        ) {
          addedToPool[cat] = (addedToPool[cat] || 0) + initAmt;
        }
        if (!batchExists.get(bid)) continue;
        if (Number(inserted.changes) === 0 && hasBudFlaws) {
          updBatchBudFlaws.run(budFlawsJson, bid);
        }
        const revsToImport =
          Array.isArray(b.reviews) && b.reviews.length > 0
            ? b.reviews.slice(0, 200)
            : b.review && typeof b.review === "object"
              ? [b.review]
              : [];
        for (const r of revsToImport) {
          if (!r || typeof r !== "object") continue;
          const rid = cleanStr(r.id, 64) || crypto.randomUUID();
          insRev.run(
            rid,
            bid,
            cleanStr(r.label, 80),
            clamp10(r.overall_rating),
            clamp10(r.flavor_score),
            clamp10(r.potency_score),
            clamp10(r.smoothness_score),
            clamp10(r.burn_score ?? 0),
            clamp10(r.bag_appeal_score),
            clamp10(r.value_score),
            JSON.stringify(cleanStringArray(r.effects, 30, 60)),
            JSON.stringify(cleanStringArray(r.flavors, 30, 60)),
            JSON.stringify(cleanStringArray(r.negatives, 30, 60)),
            r.would_buy_again ? 1 : 0,
            cleanStr(r.notes, 4000),
            cleanStr(r.updated_at, 64) || now,
            // Backups from before the aroma/taste split carry one list
            JSON.stringify(cleanStringArray(Array.isArray(r.aromas) ? r.aromas : r.flavors, 30, 60)),
            cleanStr(r.created_at, 64) || cleanStr(r.updated_at, 64) || now,
          );
        }
      }

      // Second pass for checkins so partner_batch_id and primary batch_id resolve in any batch order
      for (const b of bundle.batches) {
        if (!b || typeof b !== "object") continue;
        const fallbackBid = cleanStr(b.id, 64);
        if (!fallbackBid || !batchExists.get(fallbackBid)) continue;
        for (const c of Array.isArray(b.checkins) ? b.checkins.slice(0, 2000) : []) {
          if (!c || typeof c !== "object") continue;
          const cid = cleanStr(c.id, 64);
          if (!cid) continue;
          const rawPrimary = cleanStr(c.batch_id, 64);
          const primaryBid = rawPrimary && batchExists.get(rawPrimary) ? rawPrimary : fallbackBid;
          const rawPartner = cleanStr(c.partner_batch_id, 64);
          const partnerBid =
            rawPartner && rawPartner !== primaryBid && batchExists.get(rawPartner) ? rawPartner : "";
          const score = clamp10(c.overall_rating);
          const kind = ALLOWED_ENTRY_KINDS.has(c.entry_kind)
            ? c.entry_kind
            : score > 0
              ? "sesh"
              : "nose";
          const created = cleanStr(c.created_at, 64) || now;
          insCheckin.run(
            cid,
            primaryBid,
            kind,
            score,
            ALLOWED_TRENDS.has(c.trend) ? c.trend : "",
            JSON.stringify(cleanStringArray(c.aromas, 30, 60)),
            JSON.stringify(cleanStringArray(c.tastes, 30, 60)),
            JSON.stringify(cleanStringArray(c.effects, 30, 60)),
            JSON.stringify(cleanStringArray(c.negatives, 30, 60)),
            cleanStr(c.method, 64),
            cleanStr(c.setup_note, 200),
            partnerBid,
            cleanStr(c.mix_summary, 200),
            cleanStr(c.hit_id, 64),
            JSON.stringify(cleanMoments(c.moments)),
            cleanStr(c.note, 1000),
            created,
            cleanStr(c.updated_at, 64) || created,
          );
        }
      }

      const insHit = this._stmt(
        `INSERT OR IGNORE INTO hits (
           id, batch_id, category, concentrate_kind, ingestible_kind, mix_group_id,
           method, amount, deducted_amount, unit, count, cost_estimate, logged_at, note
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const h of hits) {
        if (!h || typeof h !== "object") continue;
        const hid = cleanStr(h.id, 64);
        if (!hid) continue;
        const rawBatchId = h.batch_id ? cleanStr(h.batch_id, 64) : null;
        const hBatchId = rawBatchId && batchExists.get(rawBatchId) ? rawBatchId : null;
        const method = validHitMethods.has(h.method) ? h.method : "bong";
        const cat = ALLOWED_CATEGORIES.has(h.category)
          ? h.category
          : categoryForMethod(method, activeSettings);
        const hConcKind =
          hasConcentrateKind(cat) && isSafeSlug(h.concentrate_kind) ? h.concentrate_kind : "";
        const hIngKind =
          cat === "edible" && isSafeSlug(h.ingestible_kind) ? h.ingestible_kind : "";
        const hMixGroup = h.mix_group_id ? cleanStr(h.mix_group_id, 64) || null : null;
        const unit = ALLOWED_UNITS.has(h.unit) ? h.unit : "g";
        const amount = assertFiniteNumber(h.amount, 0, 1_000_000, 0, "amount");
        const count = Math.max(1, Math.min(1000, Math.round(Number(h.count) || 1)));
        const cost = assertFiniteNumber(h.cost_estimate, 0, 1_000_000, 0, "cost_estimate");
        // Never more than the hit itself; absent in older backups (undo then restores `amount`)
        const rawDeducted = h.deducted_amount == null ? NaN : Number(h.deducted_amount);
        const deducted = Number.isFinite(rawDeducted)
          ? Math.max(0, Math.min(amount, rawDeducted))
          : null;
        insHit.run(
          hid,
          hBatchId,
          cat,
          hConcKind,
          hIngKind,
          hMixGroup,
          method,
          amount,
          deducted,
          unit,
          count,
          cost,
          cleanStr(h.logged_at, 64) || now,
          cleanStr(h.note, 1000),
        );
      }
      this._stmt(
        "UPDATE checkins SET hit_id = '' WHERE hit_id != '' AND hit_id NOT IN (SELECT id FROM hits)",
      ).run();

      // Dated notes (v3 backups). A note whose strain or jar didn't import is skipped.
      const bundleNotes = Array.isArray(bundle.notes) ? bundle.notes.slice(0, MAX_IMPORT_ITEMS) : [];
      const insNote = this._stmt(
        "INSERT OR IGNORE INTO notes (id, strain_id, batch_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      );
      for (const n of bundleNotes) {
        if (!n || typeof n !== "object") continue;
        const nid = cleanStr(n.id, 64);
        const body = cleanStr(n.body, 4000);
        const rawNStrain = n.strain_id ? cleanStr(n.strain_id, 64) : null;
        const nStrain = rawNStrain ? (strainIdMap.get(rawNStrain) ?? rawNStrain) : null;
        const nBatch = n.batch_id ? cleanStr(n.batch_id, 64) : null;
        if (!nid || !body || Boolean(nStrain) === Boolean(nBatch)) continue;
        if (nStrain && !strainExists.get(nStrain)) continue;
        if (nBatch && !batchExists.get(nBatch)) continue;
        const created = cleanStr(n.created_at, 64) || now;
        insNote.run(nid, nStrain, nBatch, body, created, cleanStr(n.updated_at, 64) || created);
      }

      // Smell map overrides and custom smell words: the backup's version replaces what is here
      const insSmell = this._stmt(
        "INSERT OR REPLACE INTO smell_words (name, angle, updated_at) VALUES (?, ?, ?)",
      );
      const delSmell = this._stmt("DELETE FROM smell_words WHERE name = ?");
      if (Array.isArray(bundle.smell_words)) {
        for (const b of BUILTIN_SMELL_BY_KEY.values()) {
          delSmell.run(b.name);
        }
      }
      for (const w of Array.isArray(bundle.smell_words) ? bundle.smell_words.slice(0, 500) : []) {
        if (!w || typeof w !== "object") continue;
        const rawName = typeof w.name === "string" ? w.name.replace(/\0/g, "").trim() : "";
        if (!rawName || rawName === "." || rawName === "..") continue;
        const isSubNote = rawName.includes(": ");
        if (!isSubNote && rawName.includes(":")) continue;
        if (!isSubNote && rawName.toLowerCase() === "diesel") continue;
        if (isSubNote) {
          const sep = rawName.indexOf(": ");
          const fam = rawName.slice(0, sep).trim();
          const sub = rawName.slice(sep + 2).trim();
          if (!fam || !sub || fam.includes(":") || sub.includes(":") || sub.length > 30) continue;
        }
        if (rawName.length > (isSubNote ? 64 : 30)) continue;
        let angle;
        try {
          angle = isSubNote ? null : parseSmellAngle(w.angle);
        } catch {
          continue;
        }
        const builtin = BUILTIN_SMELL_BY_KEY.get(rawName.toLowerCase());
        const canonicalName = builtin ? builtin.name : rawName;
        if (builtin && angle === builtin.angle) {
          delSmell.run(canonicalName);
          continue;
        }
        insSmell.run(canonicalName, angle, cleanStr(w.updated_at, 64) || now);
      }

      // A backup may itself carry more than one pinned jar; keep a single pin
      const pinnedRows = this._stmt(
        "SELECT id FROM batches WHERE is_pinned = 1 ORDER BY (status = 'active') DESC, purchase_date DESC, created_at DESC",
      ).all();
      const unpinStmt = this._stmt("UPDATE batches SET is_pinned = 0 WHERE id = ?");
      for (const extra of pinnedRows.slice(1)) {
        unpinStmt.run(extra.id);
      }

      if (hadBatches) {
        for (const cat of POOLED_CATEGORIES) {
          if (addedToPool[cat] > 0) this.adjustPoolDelta(cat, addedToPool[cat], addedToPool[cat], 0);
        }
      } else if (bundle.pools && typeof bundle.pools === "object") {
        const upsertPool = this._stmt(
          `INSERT INTO stash_pools (category, remaining_amount, cycle_bought_amount, cycle_hits, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(category) DO UPDATE SET
             remaining_amount = excluded.remaining_amount,
             cycle_bought_amount = excluded.cycle_bought_amount,
             cycle_hits = excluded.cycle_hits,
             updated_at = excluded.updated_at`,
        );
        for (const cat of POOLED_CATEGORIES) {
          const p = bundle.pools[cat];
          if (!p || typeof p !== "object") continue;
          upsertPool.run(
            cat,
            assertFiniteNumber(p.remaining_amount, 0, 1_000_000, 0, "remaining_amount"),
            assertFiniteNumber(p.cycle_bought_amount, 0, 1_000_000, 0, "cycle_bought_amount"),
            Math.max(0, Math.round(Number(p.cycle_hits) || 0)),
            cleanStr(p.updated_at, 64) || now,
          );
        }
      }

      this.db.exec("COMMIT");
      this._settingsCache = null;
      this._analyticsHitsCache = null;
      this._customTerpenesCache = null;
      clearCanonicalTerpeneCache();
      this._bumpRev();
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // already rolled back
      }
      this._settingsCache = null;
      this._analyticsHitsCache = null;
      this._customTerpenesCache = null;
      clearCanonicalTerpeneCache();
      this._bumpRev();
      throw err;
    }
    // Older backups carry strain notes as one text field; turn those into dated entries
    this.migrateLegacyStrainNotes();

    return `Imported ${bundle.strains.length} strains, ${bundle.batches.length} batches, ${hits.length} hits.`;
  }

  /**
   * Clears all logged stash, strain, review, check-in, note, and hit data while keeping
   * settings, custom taxonomy, and paired devices intact. Returns orphaned photo filenames.
   */
  clearAllData() {
    const photos = [];
    for (const row of this._stmt("SELECT photos_json FROM batches").all()) {
      for (const p of safeJsonParse(row.photos_json, [])) {
        if (typeof p === "string") photos.push(p);
      }
    }
    const now = new Date().toISOString();
    this.inTransaction(() => {
      this._stmt("DELETE FROM hits").run();
      this._stmt("DELETE FROM checkins").run();
      this._stmt("DELETE FROM reviews").run();
      this._stmt("DELETE FROM notes").run();
      this._stmt("DELETE FROM batches").run();
      this._stmt("DELETE FROM strain_reviews").run();
      this._stmt("DELETE FROM strains").run();
      this._stmt(
        `UPDATE stash_pools
         SET remaining_amount = 0, cycle_bought_amount = 0, cycle_hits = 0,
             cycle_id = cycle_id + 1, updated_at = ?`,
      ).run(now);
    });
    this._settingsCache = null;
    this._analyticsHitsCache = null;
    this._customTerpenesCache = null;
    clearCanonicalTerpeneCache();
    this._bumpRev();
    return [...new Set(photos)];
  }

  // --- Secure Pairing & Device Sessions ---
  createPairingCode(serveUrl) {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let raw = "";
    for (let i = 0; i < 8; i++) {
      raw += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const displayCode = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const codeHash = sha256Hex(raw);
    const now = new Date();
    const expires = new Date(now.getTime() + 2 * 60 * 1000); // 2-minute TTL
    const nowIso = now.toISOString();
    const expIso = expires.toISOString();

    // Invalidate all previously generated unused codes when creating a fresh one
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this._stmt("DELETE FROM pairing_codes").run();
      this._stmt(
        "INSERT INTO pairing_codes (code_hash, expires_at, created_at) VALUES (?, ?, ?)",
      ).run(codeHash, expIso, nowIso);
      this.db.exec("COMMIT");
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // already rolled back
      }
      throw err;
    }

    // Deliver single-use code via URL fragment (#pair=) so it never appears in HTTP requests/logs
    const pairUrl = serveUrl
      ? `${serveUrl.replace(/\/+$/, "")}/#pair=${displayCode}`
      : null;

    return {
      code: displayCode,
      expires_at: expIso,
      pair_url: pairUrl,
    };
  }

  redeemPairingCode(codeInput, label, userAgent, tailscaleUser) {
    const normalized = String(codeInput || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    if (normalized.length !== 8) {
      throw new ValidationError("Invalid pairing code.", 401);
    }

    const candidateHash = Buffer.from(sha256Hex(normalized), "hex");
    const now = new Date();
    const nowIso = now.toISOString();
    const sessionExpiresIso = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = sha256Hex(rawToken);
    const deviceId = crypto.randomUUID();
    const cleanLabel = cleanStr(label, 60) || "Paired Phone";
    const cleanUa = String(userAgent || "").slice(0, 180);
    const cleanTsUser = tailscaleUser ? cleanStr(tailscaleUser, 160) : null;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this._stmt("DELETE FROM pairing_codes WHERE expires_at < ?").run(nowIso);

      const rows = this._stmt("SELECT code_hash, expires_at FROM pairing_codes").all();
      let matchedHash = null;
      for (const row of rows) {
        const storedBuf = Buffer.from(row.code_hash, "hex");
        const isEqual =
          storedBuf.length === candidateHash.length &&
          crypto.timingSafeEqual(storedBuf, candidateHash);
        if (isEqual && row.expires_at >= nowIso && !matchedHash) {
          matchedHash = row.code_hash;
        }
      }

      if (!matchedHash) {
        this.db.exec("ROLLBACK");
        throw new ValidationError("Pairing code is invalid or expired.", 401);
      }

      // Single-use atomic consumption
      const del = this._stmt("DELETE FROM pairing_codes WHERE code_hash = ?").run(matchedHash);
      if (del.changes !== 1) {
        this.db.exec("ROLLBACK");
        throw new ValidationError("Pairing code already consumed.", 401);
      }

      this._stmt(
        `INSERT INTO paired_devices (id, label, token_hash, user_agent, tailscale_user, created_at, last_seen_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        deviceId,
        cleanLabel,
        tokenHash,
        cleanUa,
        cleanTsUser,
        nowIso,
        nowIso,
        sessionExpiresIso,
      );

      this.db.exec("COMMIT");
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // already rolled back
      }
      throw err;
    }

    return {
      rawToken,
      device: {
        id: deviceId,
        label: cleanLabel,
        user_agent: cleanUa,
        tailscale_user: cleanTsUser,
        created_at: nowIso,
        last_seen_at: nowIso,
        expires_at: sessionExpiresIso,
      },
    };
  }

  verifySessionToken(rawToken) {
    if (typeof rawToken !== "string" || !/^[0-9a-f]{64}$/i.test(rawToken)) return null;
    const tokenHash = sha256Hex(rawToken);
    const row = this._stmt(
      `SELECT id, label, user_agent, tailscale_user, created_at, last_seen_at, expires_at
       FROM paired_devices WHERE token_hash = ?`,
    ).get(tokenHash);
    if (!row) return null;

    const nowIso = new Date().toISOString();
    const effectiveExpiresAt =
      row.expires_at ||
      new Date((Date.parse(row.created_at) || 0) + SESSION_TTL_MS).toISOString();

    if (effectiveExpiresAt <= nowIso) {
      this._stmt("DELETE FROM paired_devices WHERE id = ?").run(row.id);
      return null;
    }

    this._stmt("UPDATE paired_devices SET last_seen_at = ? WHERE id = ?").run(nowIso, row.id);
    return {
      id: row.id,
      label: row.label,
      user_agent: row.user_agent,
      tailscale_user: row.tailscale_user || null,
      created_at: row.created_at,
      last_seen_at: nowIso,
      expires_at: effectiveExpiresAt,
    };
  }
}
