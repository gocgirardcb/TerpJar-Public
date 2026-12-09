import { t } from "../i18n";

export type StrainType = "indica" | "sativa" | "hybrid" | "cbd";
export type BatchCategory = "flower" | "concentrate" | "cart" | "edible";
export type PooledCategory = "flower" | "concentrate";
export type BatchUnit = "g" | "mL" | "mg";
export type ConcentrateKind = string;
export type IngestibleKind = string;
/** Vape cart hardware: a 510-thread cartridge or an all-in-one. "" for carts logged before this was asked. */
export type CartType = "" | "510" | "aio";

export const CART_TYPES: readonly { id: Exclude<CartType, "">; label: string }[] = [
  { id: "510", label: "510 cartridge" },
  { id: "aio", label: "AIO" },
];

export interface ConcentrateKindDef {
  id: string;
  label: string;
}

export interface IngestibleKindDef {
  id: string;
  label: string;
  non_piece: boolean;
}

export const DEFAULT_CONCENTRATE_KINDS: readonly ConcentrateKindDef[] = [
  { id: "live_rosin", label: "Live Rosin" },
  { id: "hash_rosin", label: "Hash Rosin" },
  { id: "live_resin", label: "Live Resin" },
  { id: "hash", label: "Hash" },
  { id: "badder", label: "Badder / Budder" },
  { id: "shatter", label: "Shatter / Wax" },
  { id: "diamonds", label: "Diamonds / Sauce" },
  { id: "distillate", label: "Distillate" },
];

export const DEFAULT_INGESTIBLE_KINDS: readonly IngestibleKindDef[] = [
  { id: "edible", label: "Edible", non_piece: false },
  { id: "capsule", label: "Capsule", non_piece: false },
  { id: "tincture", label: "Tincture", non_piece: true },
  { id: "rso", label: "RSO", non_piece: true },
];

export const LEGACY_INGESTIBLE_KIND_LABELS: Readonly<Record<string, string>> = {
  gummies: "Gummies",
  chocolate: "Chocolate / Baked",
  capsules: "Capsules / Softgels",
  oil: "Oil / Drops",
  drink: "Drink",
};

/** Maps legacy ingestible kind slugs onto the four standard sub-categories while leaving custom slugs intact. */
export function normalizeIngestibleKind(id?: string | null): string {
  if (!id) return "";
  switch (id) {
    case "gummies":
    case "chocolate":
    case "drink":
      return "edible";
    case "capsules":
      return "capsule";
    case "oil":
      return "tincture";
    default:
      return id;
  }
}

export const CONCENTRATE_KIND_LABELS: Record<string, string> = Object.fromEntries(
  DEFAULT_CONCENTRATE_KINDS.map((k) => [k.id, k.label]),
);

export const INGESTIBLE_KIND_LABELS: Record<string, string> = {
  ...LEGACY_INGESTIBLE_KIND_LABELS,
  ...Object.fromEntries(DEFAULT_INGESTIBLE_KINDS.map((k) => [k.id, k.label])),
};

export function isPooledCategory(cat: BatchCategory): cat is PooledCategory {
  return cat === "flower" || cat === "concentrate";
}

export function hasConcentrateKind(cat: BatchCategory): boolean {
  return cat === "concentrate" || cat === "cart";
}

export interface StashPool {
  category: PooledCategory;
  remaining_amount: number;
  cycle_bought_amount: number;
  cycle_hits: number;
  active_batch_count: number;
  active_initial_total: number;
  avg_price_per_unit: number;
  unit: "g";
  updated_at: string;
}

export interface StashPools {
  flower: StashPool;
  concentrate: StashPool;
}
export type BatchStatus = "active" | "empty" | "archived";
export type BuiltinHitMethod =
  | "bong"
  | "joint"
  | "blunt"
  | "pipe"
  | "dry_herb_vape"
  | "dab"
  | "dab_pen"
  | "hash"
  | "conc_vape"
  | "cart"
  | "disposable"
  | "cart_bubbler"
  | "edible"
  | "drink"
  | "capsules"
  | "tincture"
  | "rso";

export type HitMethod = BuiltinHitMethod | (string & {});

export interface MixPreset {
  id: string;
  label: string;
  flower_batch_id: string | null;
  flower_amount: number;
  concentrate_batch_id: string | null;
  concentrate_kind: ConcentrateKind;
  concentrate_amount: number;
  method: HitMethod;
}

export const DEFAULT_MIX_PRESETS: readonly MixPreset[] = [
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

export interface CustomMethodDef {
  id: string;
  label: string;
  unit: BatchUnit;
  default_dose: number;
  category?: BatchCategory;
}

export type MethodsByCategory = Record<BatchCategory, HitMethod[]>;

export interface BuyDefaults {
  default_category: BatchCategory;
  strainless_categories: BatchCategory[];
  expand_full_spectrum: boolean;
  strainless_default_type: StrainType | null;
  non_piece_edible_unit: "mg" | "mL";
  show_flower_sections_on_edible: boolean;
  condition_categories?: BatchCategory[];
}

export interface TerpeneEntry {
  name: string;
  pct: number;
}

/** What the label date in `harvest_date` is: most jars carry a packaged date, some a harvest date. */
export type DateKind = "packaged" | "harvest";

export const DATE_KIND_LABELS: Record<DateKind, string> = {
  packaged: t("Packaged"),
  harvest: t("Harvested"),
};

/** One dated note, on a strain or on a single jar. */
export interface NoteEntry {
  id: string;
  strain_id: string | null;
  batch_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface Strain {
  id: string;
  name: string;
  strain_type: StrainType;
  sativa_pct: number | null;
  lineage: string;
  notes: string;
  created_at: string;
  /** Your own verdict on the strain. Batch reviews never change it. */
  review: StrainReview | null;
}

export type RebuyTier = "" | "staple" | "rebuy" | "grower" | "pass";

export const REBUY_TIER_LABELS: Record<Exclude<RebuyTier, "">, { label: string; hint: string }> = {
  staple: { label: t("Staple — keep stocked"), hint: t("Always want a jar around") },
  rebuy: { label: t("Would buy again"), hint: t("Glad to grab another batch") },
  grower: { label: t("Try a different grower"), hint: t("Like the cut, want better execution") },
  pass: { label: t("Pass for now"), hint: t("Not rushing back to it") },
};

export const TIME_OF_DAY_TAGS = [
  "Morning",
  "Daytime",
  "Afternoon",
  "Evening",
  "Nightcap",
] as const;

export interface StrainReview {
  overall_rating: number;
  would_buy_again: boolean;
  rebuy_tier?: RebuyTier;
  time_of_day?: string[];
  aromas?: string[];
  flavors?: string[];
  effects: string[];
  /** Downsides of the strain itself, not of one batch. */
  negatives: string[];
  notes: string;
  updated_at: string;
}

export interface StrainReviewInput {
  overall_rating: number;
  would_buy_again: boolean;
  rebuy_tier?: RebuyTier;
  time_of_day?: string[];
  aromas?: string[];
  flavors?: string[];
  effects: string[];
  negatives: string[];
  notes: string;
}

export type TrichomeHeads = "intact" | "some_lost" | "mostly_lost";
export type TrichomeCoverage = "sparse" | "average" | "frosty";
export type TrichomeHeadSize = "small" | "medium" | "large";

/** Share of heads at each stage, whole percents that total 100. */
export interface TrichomeRatio {
  clear: number;
  cloudy: number;
  amber: number;
}

/** What the trichomes looked like up close. Every part is optional. */
export interface TrichomeCheck {
  /** Null when the maturity split wasn't looked at. */
  ratio: TrichomeRatio | null;
  heads: TrichomeHeads | "";
  coverage: TrichomeCoverage | "";
  head_size: TrichomeHeadSize | "";
}

export const TRICHOME_HEADS: readonly [TrichomeHeads, string][] = [
  ["intact", t("Intact")],
  ["some_lost", t("Some knocked off")],
  ["mostly_lost", t("Mostly gone")],
];

export const TRICHOME_COVERAGE: readonly [TrichomeCoverage, string][] = [
  ["sparse", t("Sparse")],
  ["average", t("Average")],
  ["frosty", t("Frosty")],
];

export const TRICHOME_HEAD_SIZES: readonly [TrichomeHeadSize, string][] = [
  ["small", t("Small")],
  ["medium", t("Medium")],
  ["large", t("Bulbous")],
];

/** Null when nothing at all was recorded. */
export function trichomeCheckOrNull(tc: TrichomeCheck | null | undefined): TrichomeCheck | null {
  return tc && (tc.ratio || tc.heads || tc.coverage || tc.head_size) ? tc : null;
}

/** A trichome check as short phrases, ready to show: the split first, then the other findings. */
export function trichomeSummary(tc: TrichomeCheck | null | undefined): string[] {
  if (!tc) return [];
  const out: string[] = [];
  if (tc.ratio) {
    const { clear, cloudy, amber } = tc.ratio;
    const split = [
      clear > 0 ? t("{n}% clear", { n: clear }) : "",
      cloudy > 0 ? t("{n}% cloudy", { n: cloudy }) : "",
      amber > 0 ? t("{n}% amber", { n: amber }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (split) out.push(split);
  }
  const heads = TRICHOME_HEADS.find(([k]) => k === tc.heads)?.[1];
  if (heads) out.push(t("Heads: {v}", { v: heads.toLowerCase() }));
  const coverage = TRICHOME_COVERAGE.find(([k]) => k === tc.coverage)?.[1];
  if (coverage) out.push(t("Coverage: {v}", { v: coverage.toLowerCase() }));
  const size = TRICHOME_HEAD_SIZES.find(([k]) => k === tc.head_size)?.[1];
  if (size) out.push(t("Head size: {v}", { v: size.toLowerCase() }));
  return out;
}

export interface Review {
  id: string;
  batch_id: string;
  label?: string;
  overall_rating: number;
  flavor_score: number;
  potency_score: number;
  smoothness_score: number;
  burn_score: number;
  bag_appeal_score: number;
  value_score: number;
  effects: string[];
  /** The nose: what it smells like out of the jar. */
  aromas: string[];
  /** Taste on the inhale and exhale. */
  flavors: string[];
  negatives: string[];
  /** What the trichomes looked like; null when not recorded. */
  trichomes?: TrichomeCheck | null;
  would_buy_again: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type CheckInTrend = "better" | "same" | "faded" | "";
export type CheckInKind = "sesh" | "nose";

export interface SeshMoment {
  time: string;
  text: string;
}

/** A live sesh review or first-impression nose entry on one jar (or Mix). */
export interface CheckIn {
  id: string;
  batch_id: string;
  entry_kind?: CheckInKind;
  overall_rating: number;
  trend: CheckInTrend;
  aromas: string[];
  tastes: string[];
  effects?: string[];
  negatives?: string[];
  method?: string;
  setup_note?: string;
  partner_batch_id?: string | null;
  mix_summary?: string;
  hit_id?: string | null;
  moments?: SeshMoment[];
  note: string;
  created_at: string;
  updated_at?: string;
}

export interface AddCheckInInput {
  batch_id: string;
  entry_kind?: CheckInKind;
  overall_rating: number;
  trend: CheckInTrend;
  aromas: string[];
  tastes: string[];
  effects?: string[];
  negatives?: string[];
  method?: string;
  setup_note?: string;
  partner_batch_id?: string | null;
  mix_summary?: string;
  hit_id?: string | null;
  moments?: SeshMoment[];
  note: string;
}

export type UpdateCheckInInput = Partial<Omit<AddCheckInInput, "batch_id">> & {
  batch_id?: string;
};

export interface Batch {
  id: string;
  strain_id: string | null;
  product_name: string;
  strain_name: string;
  strain_type: StrainType | null;
  sativa_pct: number | null;
  lineage: string;
  category: BatchCategory;
  ingestible_kind: IngestibleKind;
  concentrate_kind: ConcentrateKind;
  cart_type: CartType;
  grower: string;
  dispensary: string;
  purchase_date: string;
  harvest_date: string;
  date_kind: DateKind;
  batch_code: string;
  initial_amount: number;
  remaining_amount: number;
  unit: BatchUnit;
  pieces_total: number | null;
  pieces_remaining: number | null;
  price: number;
  thc_pct: number | null;
  cbd_pct: number | null;
  cbg_pct: number | null;
  total_terps_pct: number | null;
  terpenes: TerpeneEntry[];
  status: BatchStatus;
  is_pinned: boolean;
  photos: string[];
  /** What was wrong with the bud when you got it (BUD_NEGATIVE_TAGS). */
  bud_flaws: string[];
  created_at: string;
  hit_count: number;
  review: Review | null;
  reviews?: Review[];
  /** Live seshes and first impressions, newest first. */
  checkins: CheckIn[];
  notes_log: NoteEntry[];
}

export interface StrainSummary {
  strain: Strain;
  batch_count: number;
  /** The strain's score: your strain review, or the batch average when you have none. */
  avg_rating: number | null;
  rating_source: "own" | "batches" | null;
  /** Each batch counted once: its review, or the average of its check-ins. */
  batch_avg_rating: number | null;
  /** Would buy again: from your strain review, or from any batch when you have none. */
  rebuy: boolean;
  avg_flavor: number | null;
  avg_potency: number | null;
  total_spent: number;
  total_hits: number;
  buy_again_count: number;
  last_purchased_at: string | null;
  top_terpenes: string[];
  batches: Batch[];
  /** Strain-level notes, newest first. Jar notes live on each batch. */
  notes_log: NoteEntry[];
}

export interface Hit {
  id: string;
  batch_id: string | null;
  strain_name: string;
  category: BatchCategory;
  concentrate_kind?: ConcentrateKind;
  ingestible_kind?: IngestibleKind;
  mix_group_id?: string | null;
  grower: string;
  method: HitMethod;
  amount: number;
  unit: BatchUnit;
  count: number;
  cost_estimate: number;
  logged_at: string;
  note: string;
}

export interface CreateBatchInput {
  product_name?: string;
  strain_name: string;
  strain_type: StrainType | null;
  sativa_pct: number | null;
  lineage: string;
  category: BatchCategory;
  ingestible_kind?: IngestibleKind;
  concentrate_kind?: ConcentrateKind;
  cart_type?: CartType;
  grower: string;
  dispensary: string;
  purchase_date: string;
  harvest_date: string;
  date_kind: DateKind;
  batch_code: string;
  initial_amount: number;
  unit: BatchUnit;
  pieces_total: number | null;
  price: number;
  thc_pct: number | null;
  cbd_pct: number | null;
  cbg_pct: number | null;
  total_terps_pct: number | null;
  terpenes: TerpeneEntry[];
  photos: string[];
  bud_flaws?: string[];
  pin_active: boolean;
}

export interface UpdateBatchInput {
  id: string;
  product_name?: string;
  strain_name: string;
  strain_type: StrainType | null;
  sativa_pct: number | null;
  lineage: string;
  category: BatchCategory;
  ingestible_kind?: IngestibleKind;
  concentrate_kind?: ConcentrateKind;
  cart_type?: CartType;
  grower: string;
  dispensary: string;
  purchase_date: string;
  harvest_date: string;
  date_kind: DateKind;
  batch_code: string;
  initial_amount: number;
  remaining_amount: number;
  unit: BatchUnit;
  pieces_total: number | null;
  pieces_remaining: number | null;
  price: number;
  thc_pct: number | null;
  cbd_pct: number | null;
  cbg_pct: number | null;
  total_terps_pct: number | null;
  terpenes: TerpeneEntry[];
  status: BatchStatus;
  photos: string[];
  bud_flaws?: string[];
}

export interface UpsertReviewInput {
  id?: string;
  create_new?: boolean;
  batch_id: string;
  label?: string;
  overall_rating: number;
  flavor_score: number;
  potency_score: number;
  smoothness_score: number;
  burn_score?: number;
  bag_appeal_score: number;
  value_score: number;
  effects: string[];
  aromas: string[];
  flavors: string[];
  negatives: string[];
  /** Null clears it; left out, the review keeps what it had. */
  trichomes?: TrichomeCheck | null;
  would_buy_again: boolean;
  notes: string;
}

export interface LogMixInput {
  flower_batch_id?: string | null;
  flower_amount: number;
  concentrate_batch_id?: string | null;
  concentrate_kind?: ConcentrateKind | null;
  concentrate_amount: number;
  method?: HitMethod | null;
  count?: number | null;
  note?: string | null;
}

export interface LogHitInput {
  batch_id?: string | null;
  category?: BatchCategory | null;
  concentrate_kind?: ConcentrateKind | null;
  ingestible_kind?: IngestibleKind | null;
  method?: HitMethod | null;
  amount?: number | null;
  count?: number | null;
  note?: string | null;
  mix?: LogMixInput | null;
}

export interface CalibrationResult {
  batch_id: string;
  strain_name: string;
  total_hits: number;
  initial_amount: number;
  unit: BatchUnit;
  computed_avg_dose: number | null;
  primary_method: HitMethod;
  previous_default_dose: number;
  pool_cleared?: boolean;
  remaining_active_in_pool?: number;
}

export interface ItemForecast {
  batch_id: string;
  strain_name: string;
  category: BatchCategory;
  remaining_amount: number;
  unit: BatchUnit;
  days_remaining: number | null;
}

export interface BurnRateStats {
  today_hits: number;
  today_grams: number;
  today_cost: number;
  avg_hits_per_day_7d: number;
  avg_hits_per_day_30d: number;
  avg_grams_per_day_7d: number;
  avg_grams_per_day_30d: number;
  cost_per_day_30d: number;
  cost_per_week_30d: number;
  cost_per_month_30d: number;
  avg_cost_per_rip: number;
  total_spent_30d: number;
  total_spent_all_time: number;
  active_flower_grams: number;
  active_concentrate_grams: number;
  days_until_dry_flower: number | null;
  item_forecasts: ItemForecast[];
}

export interface MethodStat {
  method: HitMethod;
  hit_count: number;
  total_amount: number;
  unit: string;
  total_cost: number;
}

export interface CategoryStat {
  category: BatchCategory;
  batch_count: number;
  total_spent: number;
  hit_count: number;
}

export interface TerpeneInsight {
  name: string;
  batch_count: number;
  measured_count: number;
  avg_rating: number;
  avg_flavor_score: number;
  avg_pct: number;
  top_effects: string[];
}

export interface GrowerInsight {
  grower: string;
  batch_count: number;
  avg_rating: number;
  avg_value_score: number;
  buy_again_rate: number;
  total_spent: number;
}

export interface TypeInsight {
  strain_type: StrainType;
  batch_count: number;
  avg_rating: number | null;
  hit_count: number;
}

export interface DailyTrendPoint {
  date: string;
  hits: number;
  grams: number;
  cost: number;
  /** Estimated milligrams of THC, from each hit's amount and its jar's lab number. */
  thc_mg: number;
}

export interface PotencyStats {
  thc_mg_per_day_30d: number;
  thc_mg_per_hit_30d: number;
  hits_30d: number;
  /** Hits a lab number covered. The rest are left out of the THC figures. */
  hits_with_thc_30d: number;
}

export interface AnalyticsSnapshot {
  burn_rate: BurnRateStats;
  heatmap: number[][];
  weekday_totals: number[];
  hourly_totals: number[];
  peak_hour: number;
  peak_day: number;
  daily_trend_14d: DailyTrendPoint[];
  method_breakdown: MethodStat[];
  category_breakdown: CategoryStat[];
  terpene_insights: TerpeneInsight[];
  grower_insights: GrowerInsight[];
  type_insights: TypeInsight[];
  potency: PotencyStats;
}

export interface AppSettings {
  theme: "system" | "light" | "dark";
  currency_symbol: string;
  hotkey: string;
  toast_on_hotkey: boolean;
  default_doses: Record<string, number>;
  custom_methods: CustomMethodDef[];
  methods_by_category: MethodsByCategory;
  concentrate_kinds: ConcentrateKindDef[];
  ingestible_kinds: IngestibleKindDef[];
  condition_tags_by_category?: Record<BatchCategory, string[]>;
  mix_presets: MixPreset[];
  buy_defaults: BuyDefaults;
  tailscale_enabled: boolean;
  tailscale_port: number;
  tailscale_allowed_user: string | null;
}

export interface PairedDevice {
  id: string;
  label: string;
  user_agent: string;
  tailscale_user: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface PairingTicket {
  code: string;
  expires_at: string;
  pair_url: string | null;
  qr_data_url?: string | null;
}

export interface TailscaleStatus {
  installed: boolean;
  running: boolean;
  /** Tailscale's own word for its state: Running, Stopped, NeedsLogin… */
  backend_state: string | null;
  tailscale_ip: string | null;
  dns_name: string | null;
  self_user_login: string | null;
  serve_active: boolean;
  serve_url: string | null;
  /** TerpJar's own private address, whether or not it is open right now. */
  direct_url: string | null;
  /** Another app already holds TerpJar's private port. */
  port_conflict: boolean;
  server_running: boolean;
  local_port: number;
  /** The Tailscale App Hub started this copy of TerpJar and opens its address on demand. */
  hub_managed: boolean;
  hub_running: boolean;
  /** The Hub's own address is open to the tailnet. */
  hub_serve_active: boolean;
  hub_url: string | null;
  error: string | null;
}

export interface BootstrapPayload {
  batches: Batch[];
  strains: StrainSummary[];
  recent_hits: Hit[];
  analytics: AnalyticsSnapshot;
  settings: AppSettings;
  pools: StashPools;
  /** Terpene notes the user wrote; the app's own notes cover the rest. */
  terpenes?: TerpeneEdit[];
  /** The user's smell families and clock spokes; null or absent while the defaults are in use. */
  terpene_layout?: TerpeneLayout | null;
  /** Built-in smell words moved on the clock, plus custom smell words added by the user. */
  smell_words?: SmellWord[];
}

/**
 * The terpenes cannabis labs report most often. The first eight are the core
 * set Leafly shows on strain pages and the spokes of the terpene fingerprint;
 * the rest turn up on fuller lab labels. Keep in step with
 * CANONICAL_TERPENES in electron/db.mjs.
 */
export const CORE_TERPENES = [
  "Myrcene",
  "Caryophyllene",
  "Limonene",
  "Terpinolene",
  "Pinene",
  "Humulene",
  "Linalool",
  "Ocimene",
] as const;

export const MORE_TERPENES = [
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
] as const;

const BUILTIN_TERPENES: readonly string[] = [...CORE_TERPENES, ...MORE_TERPENES];

/** Every terpene the app has notes for: the built-in ones, then any the user added. */
export const COMMON_TERPENES: string[] = [...BUILTIN_TERPENES];

/** A smell family's id: one of the five built-in ones, or one the user added. */
export type TerpeneFamily = string;

/** A smell family: an arc of the clock. `color` is a hex the user picked, or null for the app's own. */
export interface TerpeneFamilyDef {
  id: TerpeneFamily;
  label: string;
  color: string | null;
}

/** The user's smell families (in clock order) and the twelve clock spokes. */
export interface TerpeneLayout {
  families: TerpeneFamilyDef[];
  clock: string[];
}

/** The families the app ships with, in order around the clock from 12. */
export const BUILTIN_TERPENE_FAMILIES: readonly TerpeneFamilyDef[] = [
  { id: "citrus", label: "Citrus & fruit", color: null },
  { id: "floral", label: "Floral", color: null },
  { id: "fresh", label: "Fresh & pine", color: null },
  { id: "woody", label: "Woody", color: null },
  { id: "earthy", label: "Earthy & spicy", color: null },
];

const BUILTIN_FAMILY_COLOR: Record<string, string> = {
  citrus: "var(--terp-limonene)",
  floral: "var(--terp-linalool)",
  fresh: "var(--terp-pinene)",
  woody: "var(--terp-humulene)",
  earthy: "var(--terp-caryophyllene)",
};

/** Family ids from before the clock's arcs and the editor's list became one. */
const LEGACY_FAMILY: Record<string, TerpeneFamily> = { fruit: "citrus", pine: "fresh", spicy: "earthy" };

/** Live smell families, in clock order. Mutated in place by applyTerpeneEdits(). */
export const TERPENE_FAMILIES: TerpeneFamilyDef[] = BUILTIN_TERPENE_FAMILIES.map((f) => ({ ...f }));

export function familyDef(id: TerpeneFamily | undefined, families: TerpeneFamilyDef[] = TERPENE_FAMILIES) {
  return id ? families.find((f) => f.id === id) : undefined;
}

/** Position of a family around the clock; families.length for one the app doesn't know. */
export function familyIndex(id: TerpeneFamily | undefined, families: TerpeneFamilyDef[] = TERPENE_FAMILIES): number {
  const i = id ? families.findIndex((f) => f.id === id) : -1;
  return i < 0 ? families.length : i;
}

/** A family's name for display, translated when it is a built-in one. The stored label stays as it is. */
export function familyLabel(id: TerpeneFamily | undefined, families: TerpeneFamilyDef[] = TERPENE_FAMILIES): string {
  const def = familyDef(id, families);
  return def ? t(def.label) : t("Other");
}

/** CSS colour of a family: the user's pick, the app's own, or a neutral. */
export function familyColor(id: TerpeneFamily | undefined, families: TerpeneFamilyDef[] = TERPENE_FAMILIES): string {
  const def = familyDef(id, families);
  if (!def) return "var(--terp-other)";
  return def.color ?? BUILTIN_FAMILY_COLOR[def.id] ?? "var(--terp-other)";
}

/** The app's own colour for a family, ignoring the user's pick. */
export function builtinFamilyColor(id: TerpeneFamily): string {
  return BUILTIN_FAMILY_COLOR[id] ?? "var(--terp-other)";
}

/**
 * The twelve spokes the app ships with, ordered so neighbours smell alike:
 * citrus and fruit at the top, floral on the right, fresh pine and wood at the
 * bottom, earthy and spicy on the left.
 */
export const BUILTIN_CLOCK_TERPENES: readonly string[] = [
  "Limonene",
  "Ocimene",
  "Farnesene",
  "Linalool",
  "Bisabolol",
  "Terpineol",
  "Terpinolene",
  "Pinene",
  "Humulene",
  "Nerolidol",
  "Myrcene",
  "Caryophyllene",
];

/** Live clock spokes: always twelve, grouped by family. Mutated in place by applyTerpeneEdits(). */
export const CLOCK_TERPENES: string[] = [...BUILTIN_CLOCK_TERPENES];

/** A run of neighbouring spokes that share a smell family. */
export interface ClockFamilyRun {
  id: TerpeneFamily | undefined;
  from: number;
  to: number;
  label: string;
  /** CSS colour of the arc. */
  color: string;
}

/** Live family arcs around the clock. Mutated in place by applyTerpeneEdits(). */
export const CLOCK_FAMILIES: ClockFamilyRun[] = [];

/** Spokes grouped by family, in family order; the order inside a family is kept. */
export function arrangeClock(
  clock: readonly string[],
  familyOf: (name: string) => TerpeneFamily | undefined,
  families: TerpeneFamilyDef[] = TERPENE_FAMILIES,
): string[] {
  return clock
    .map((name, i) => ({ name, i, g: familyIndex(familyOf(name), families) }))
    .sort((a, b) => a.g - b.g || a.i - b.i)
    .map((x) => x.name);
}

/** The family arcs for a clock: one per run of neighbouring spokes in the same family. */
export function clockRuns(
  clock: readonly string[],
  familyOf: (name: string) => TerpeneFamily | undefined,
  families: TerpeneFamilyDef[] = TERPENE_FAMILIES,
): ClockFamilyRun[] {
  const runs: ClockFamilyRun[] = [];
  clock.forEach((name, i) => {
    const id = familyDef(familyOf(name), families)?.id;
    const last = runs[runs.length - 1];
    if (last && last.id === id) last.to = i;
    else runs.push({ id, from: i, to: i, label: familyLabel(id, families), color: familyColor(id, families) });
  });
  return runs;
}

/** "12 o'clock" for the first spoke, "1 o'clock" for the next. */
export function clockHour(spoke: number): string {
  return t("{n} o'clock", { n: spoke === 0 ? 12 : spoke });
}

export interface TerpeneInfo {
  family: TerpeneFamily;
  /** How it smells, in a phrase. */
  aroma: string;
  /** How it tends to taste. */
  taste: string;
  alsoIn: string;
  notes: string;
  /** The same, in the app's own tag words, so they can be compared with what you noted. */
  aromaTags: string[];
  tasteTags: string[];
}

/**
 * Aroma, taste and where else each terpene turns up: what people commonly
 * report. Folk wisdom, not medical claims.
 */
export const TERPENE_INFO: Record<string, TerpeneInfo> = {
  Myrcene: {
    family: "earthy",
    aroma: "Earthy and musky, with ripe mango and a hint of clove",
    taste: "Herbal, slightly sweet, mango-like",
    alsoIn: "Mango, hops, thyme, lemongrass",
    notes: "The most common terpene in cannabis and usually the one at the top of the label. Often linked with heavier, couch-leaning highs.",
    aromaTags: ["Earthy", "Herbal", "Tropical"],
    tasteTags: ["Earthy", "Sweet"],
  },
  Caryophyllene: {
    family: "earthy",
    aroma: "Black pepper and clove, warm and woody",
    taste: "Pepper bite on the exhale, warm spice",
    alsoIn: "Black pepper, cloves, cinnamon, hops",
    notes: "The peppery bite in gassy and OG strains. Often reported as calming and body-centred.",
    aromaTags: ["Spicy", "Woody"],
    tasteTags: ["Spicy"],
  },
  Limonene: {
    family: "citrus",
    aroma: "Lemon and orange peel, bright and clean",
    taste: "Citrus rind, sweet-sour, candy-like",
    alsoIn: "Citrus rinds, juniper",
    notes: "Common in dessert and citrus strains. Often described as uplifting and mood-brightening.",
    aromaTags: ["Citrus", "Sweet"],
    tasteTags: ["Citrus", "Sour", "Sweet"],
  },
  Terpinolene: {
    family: "fresh",
    aroma: "Fresh and piney, with floral, herbal and citrus all at once",
    taste: "Fresh, herbal, slightly sweet",
    alsoIn: "Lilac, apples, nutmeg, tea tree",
    notes: "Rarely the top terpene, but the signature of Jack Herer, Durban and Haze lines. Often called energetic.",
    aromaTags: ["Pine", "Herbal", "Floral", "Citrus"],
    tasteTags: ["Herbal", "Sweet", "Pine"],
  },
  Pinene: {
    family: "fresh",
    aroma: "Fresh pine needles and resin",
    taste: "Pine, sharp, a little herbal",
    alsoIn: "Pine needles, rosemary, basil",
    notes: "Alpha- and beta-pinene are counted together here. Often linked with a clearer, alert head.",
    aromaTags: ["Pine", "Herbal"],
    tasteTags: ["Pine", "Herbal"],
  },
  Humulene: {
    family: "woody",
    aroma: "Hoppy, woody and herbal, like a dry beer",
    taste: "Dry, hoppy, earthy",
    alsoIn: "Hops, sage, ginseng",
    notes: "Usually travels with caryophyllene. Gives beer-like, dry, earthy notes.",
    aromaTags: ["Woody", "Herbal", "Earthy"],
    tasteTags: ["Earthy", "Herbal"],
  },
  Linalool: {
    family: "floral",
    aroma: "Lavender: sweet floral with a little spice",
    taste: "Perfumed, sweet, soft",
    alsoIn: "Lavender, coriander seed, basil, birch",
    notes: "Found in purple and floral strains. Often reported as soothing and relaxing.",
    aromaTags: ["Floral", "Sweet"],
    tasteTags: ["Floral", "Sweet"],
  },
  Ocimene: {
    family: "citrus",
    aroma: "Sweet and herbal, with citrus and a woody edge",
    taste: "Sweet, tropical, a little green",
    alsoIn: "Mint, parsley, basil, orchids",
    notes: "Shows up in sweet, fruity sativas. Often described as light and uplifting.",
    aromaTags: ["Sweet", "Tropical", "Herbal"],
    tasteTags: ["Sweet", "Tropical"],
  },
  Bisabolol: {
    family: "floral",
    aroma: "Soft chamomile floral, lightly sweet",
    taste: "Soft, honeyed",
    alsoIn: "German chamomile, candeia tree",
    notes: "A gentle, sweet note in smaller amounts. Common in skin-care for its mild scent.",
    aromaTags: ["Floral", "Sweet"],
    tasteTags: ["Sweet"],
  },
  Nerolidol: {
    family: "woody",
    aroma: "Woody and floral, like fresh bark with a little fruit",
    taste: "Bark and flowers, soft",
    alsoIn: "Jasmine, neroli, ginger, tea tree",
    notes: "A minor terpene that adds a soft bark-and-flowers note. Often linked with sedating strains.",
    aromaTags: ["Woody", "Floral"],
    tasteTags: ["Woody"],
  },
  Valencene: {
    family: "citrus",
    aroma: "Sweet orange and grapefruit, a little woody",
    taste: "Juicy citrus",
    alsoIn: "Valencia oranges, grapefruit",
    notes: "Adds juicy citrus sweetness on top of limonene.",
    aromaTags: ["Citrus", "Sweet"],
    tasteTags: ["Citrus", "Sweet"],
  },
  Farnesene: {
    family: "citrus",
    aroma: "Green apple skin, then wood and earth",
    taste: "Crisp, tart-sweet",
    alsoIn: "Apple peel, ginger, turmeric, hops",
    notes: "A fruity minor terpene, often in fruit-forward hybrids.",
    aromaTags: ["Sweet", "Woody"],
    tasteTags: ["Sweet", "Sour"],
  },
  Guaiol: {
    family: "woody",
    aroma: "Pine and wood with a light rose note",
    taste: "Smooth wood",
    alsoIn: "Guaiacum wood, cypress pine",
    notes: "A minor terpene with a smooth, woody pine note.",
    aromaTags: ["Pine", "Woody", "Floral"],
    tasteTags: ["Woody"],
  },
  Camphene: {
    family: "fresh",
    aroma: "Damp woods and fir needles, camphor-sharp",
    taste: "Earthy, foresty",
    alsoIn: "Fir, camphor, nutmeg, ginger",
    notes: "Often mistaken for pinene. Adds an earthy, foresty depth.",
    aromaTags: ["Pine", "Earthy"],
    tasteTags: ["Earthy"],
  },
  Geraniol: {
    family: "floral",
    aroma: "Rose, sweet floral, a little fruit",
    taste: "Perfumed, a little fruit",
    alsoIn: "Roses, geraniums, lemongrass",
    notes: "A perfume-like note that often travels with linalool.",
    aromaTags: ["Floral", "Sweet"],
    tasteTags: ["Floral"],
  },
  Eucalyptol: {
    family: "fresh",
    aroma: "Cool, minty, eucalyptus",
    taste: "Cooling, sinus-clearing",
    alsoIn: "Eucalyptus, rosemary, sage, bay leaves",
    notes: "Also called cineole. Gives a cooling edge in small amounts.",
    aromaTags: ["Mint", "Herbal"],
    tasteTags: ["Mint"],
  },
  Terpineol: {
    family: "floral",
    aroma: "Lilac with pine and a little citrus",
    taste: "Floral, a little pine",
    alsoIn: "Lilac, pine, lime blossom",
    notes: "Usually appears alongside pinene. Often linked with mellow, relaxed strains.",
    aromaTags: ["Floral", "Pine"],
    tasteTags: ["Floral", "Pine"],
  },
  Carene: {
    family: "woody",
    aroma: "Sweet and earthy, pine and cedar",
    taste: "Dry, woody",
    alsoIn: "Cedar, rosemary, basil, bell pepper",
    notes: "Delta-3-carene on lab labels. A dry, woody background note.",
    aromaTags: ["Pine", "Woody", "Sweet"],
    tasteTags: ["Woody"],
  },
  Cedrene: {
    family: "woody",
    aroma: "Fresh cedar, sometimes slightly sweet",
    taste: "Dry wood, pencil shavings",
    alsoIn: "Cedar, juniper",
    notes: "The smell of a cedar chest. Uncommon on labels, a dry woody note when it shows.",
    aromaTags: ["Woody"],
    tasteTags: ["Woody"],
  },
  Phellandrene: {
    family: "citrus",
    aroma: "Peppery citrus, a little minty",
    taste: "Peppery-citrus, cooling",
    alsoIn: "Dill, black pepper, eucalyptus",
    notes: "A bright, peppery-citrus minor terpene.",
    aromaTags: ["Citrus", "Mint", "Spicy"],
    tasteTags: ["Citrus", "Spicy"],
  },
};

/** The notes the app ships with, untouched by the user's edits. */
export const BUILTIN_TERPENE_INFO: Readonly<Record<string, TerpeneInfo>> = { ...TERPENE_INFO };

/** Reference notes the user wrote: an edited built-in terpene, or one of their own. */
export interface TerpeneEdit {
  name: string;
  family: TerpeneFamily;
  aroma: string;
  taste: string;
  also_in: string;
  notes: string;
  /** Tag words the user picked; null or absent keeps the built-in ones. */
  aroma_tags?: string[] | null;
  taste_tags?: string[] | null;
  custom: boolean;
}

export interface SaveTerpeneInput {
  name: string;
  /** The terpene being edited; leave out to add a new one. */
  original_name?: string;
  family: TerpeneFamily;
  aroma: string;
  taste: string;
  also_in: string;
  notes: string;
  aroma_tags?: string[];
  taste_tags?: string[];
}

export function isBuiltinTerpene(name: string): boolean {
  return name in BUILTIN_TERPENE_INFO;
}

const editedTerpenes = new Set<string>();

/** "edited" is a built-in the user changed, "custom" one they added. */
export function terpeneState(name: string): "builtin" | "edited" | "custom" | "unknown" {
  if (isBuiltinTerpene(name)) return editedTerpenes.has(name) ? "edited" : "builtin";
  return name in TERPENE_INFO ? "custom" : "unknown";
}

/** Whether the families or the clock spokes differ from what the app ships with. */
export function isDefaultLayout(layout: TerpeneLayout): boolean {
  if (layout.families.length !== BUILTIN_TERPENE_FAMILIES.length) return false;
  for (let i = 0; i < layout.families.length; i++) {
    const f = layout.families[i];
    const b = BUILTIN_TERPENE_FAMILIES[i];
    if (f.id !== b.id || f.label !== b.label || Boolean(f.color)) return false;
  }
  if (layout.clock.length !== 12) return false;
  const arranged = arrangeClock(layout.clock, (n) => TERPENE_INFO[n]?.family);
  const builtinArranged = arrangeClock(BUILTIN_CLOCK_TERPENES, (n) => TERPENE_INFO[n]?.family);
  return arranged.join("|") === builtinArranged.join("|");
}

/** The families and spokes on screen now, as a layout that can be saved. */
export function currentLayout(): TerpeneLayout {
  return { families: TERPENE_FAMILIES.map((f) => ({ ...f })), clock: [...CLOCK_TERPENES] };
}

function setClock(clock: readonly string[]): void {
  const familyOf = (name: string) => TERPENE_INFO[name]?.family;
  CLOCK_TERPENES.length = 0;
  CLOCK_TERPENES.push(...arrangeClock(clock, familyOf));
  CLOCK_FAMILIES.length = 0;
  CLOCK_FAMILIES.push(...clockRuns(CLOCK_TERPENES, familyOf));
}
setClock(BUILTIN_CLOCK_TERPENES);

const canonicalTerpeneCache = new Map<string, string>();
const MAX_CANONICAL_TERPENE_CACHE = 2048;

/**
 * Lays the user's terpene notes, smell families and clock spokes over the
 * built-in ones. TERPENE_INFO, COMMON_TERPENES, TERPENE_FAMILIES and
 * CLOCK_TERPENES are read at render time all over the app, so this runs
 * whenever fresh data arrives, before it is put on screen.
 */
export function applyTerpeneEdits(edits: TerpeneEdit[], layout?: TerpeneLayout | null): void {
  canonicalTerpeneCache.clear();
  const families = layout?.families?.length ? layout.families : BUILTIN_TERPENE_FAMILIES;
  TERPENE_FAMILIES.length = 0;
  TERPENE_FAMILIES.push(...families.map((f) => ({ id: f.id, label: f.label, color: f.color || null })));

  for (const key of Object.keys(TERPENE_INFO)) delete TERPENE_INFO[key];
  Object.assign(TERPENE_INFO, BUILTIN_TERPENE_INFO);
  COMMON_TERPENES.length = 0;
  COMMON_TERPENES.push(...BUILTIN_TERPENES);
  editedTerpenes.clear();
  for (const e of edits) {
    const base = BUILTIN_TERPENE_INFO[e.name];
    TERPENE_INFO[e.name] = {
      family: LEGACY_FAMILY[e.family] ?? e.family,
      aroma: e.aroma,
      taste: e.taste,
      alsoIn: e.also_in,
      notes: e.notes,
      aromaTags: e.aroma_tags ?? base?.aromaTags ?? [],
      tasteTags: e.taste_tags ?? base?.tasteTags ?? [],
    };
    if (base) editedTerpenes.add(e.name);
    else COMMON_TERPENES.push(e.name);
  }

  // A saved clock is used only while it still holds twelve different terpenes the app knows
  const saved = layout?.clock ?? [];
  const usable = saved.length === 12 && new Set(saved).size === 12 && saved.every((n) => n in TERPENE_INFO);
  setClock(usable ? saved : BUILTIN_CLOCK_TERPENES);
}

const TERPENE_ALIASES: Record<string, string> = {
  cineole: "Eucalyptol",
  "1,8-cineole": "Eucalyptol",
};

/**
 * Folds lab-label spellings onto one name: "β-Pinene" and "alpha-pinene" both
 * become "Pinene", "d-Limonene" becomes "Limonene". Unknown names pass through.
 * Mirrors canonicalTerpeneName in electron/db.mjs.
 */
export function canonicalTerpeneName(raw: string): string {
  const cached = canonicalTerpeneCache.get(raw);
  if (cached !== undefined) return cached;
  const name = raw.trim();
  if (!name) return "";
  const lower = name.toLowerCase();
  const find = (key: string) =>
    COMMON_TERPENES.find((name) => name.toLowerCase() === key) ?? TERPENE_ALIASES[key] ?? null;
  const direct = find(lower);
  let result: string;
  if (direct) {
    result = direct;
  } else {
    const stripped = lower
      .replace(/^(?:(?:\([+-rsze]+\)|alpha|beta|gamma|delta|trans|cis|[αβγδΔabdl])[\s-]+)+/iu, "")
      .replace(/^(delta[\s-]*|δ|Δ)?3[\s-]+/iu, "");
    result = find(stripped) ?? name;
  }
  if (canonicalTerpeneCache.size < MAX_CANONICAL_TERPENE_CACHE) {
    canonicalTerpeneCache.set(raw, result);
  }
  return result;
}

export function formatStrainTypeLabel(
  strainType: StrainType | null | undefined,
  sativaPct?: number | null,
): string {
  if (!strainType) return "";
  if (strainType === "cbd") return "CBD";
  if (strainType === "hybrid") {
    if (sativaPct == null) return t("Hybrid");
    const s = Math.max(0, Math.min(100, Math.round(sativaPct)));
    const i = 100 - s;
    if (s === 50) return t("Hybrid 50/50");
    if (s > 50) return t("Hybrid {s}S/{i}I", { s, i });
    return t("Hybrid {i}I/{s}S", { s, i });
  }
  return strainType === "indica" ? t("Indica") : t("Sativa");
}

/** Primary display title for a jar or ingestible: product name when set, otherwise strain name. */
export function batchTitle(b: Pick<Batch, "product_name" | "strain_name">): string {
  return b.product_name || b.strain_name;
}

function slugToTitle(slug: string): string {
  return slug
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function slugifyTaxonomyId(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
}

export function formatConcentrateKind(id?: string | null): string {
  if (!id) return "";
  return t(CONCENTRATE_KIND_LABELS[id] ?? slugToTitle(id));
}

export function formatIngestibleKind(id?: string | null): string {
  if (!id) return "";
  return t(INGESTIBLE_KIND_LABELS[id] ?? slugToTitle(id));
}

export function formatCartType(type?: CartType | null): string {
  const def = CART_TYPES.find((c) => c.id === type);
  return def ? t(def.label) : "";
}

/** What a vape cart is, in a few words: "Live Resin · AIO", "510 cartridge", or "" when nothing is known. */
export function cartKindLabel(b: Partial<Pick<Batch, "concentrate_kind" | "cart_type">>): string {
  return [b.concentrate_kind ? formatConcentrateKind(b.concentrate_kind) : "", formatCartType(b.cart_type)]
    .filter(Boolean)
    .join(" · ");
}

/** The method a cart of this type is hit with, when that method is on offer. */
export function methodForCartType(type: CartType | undefined, available: readonly HitMethod[], fallback: HitMethod): HitMethod {
  const want: HitMethod | null = type === "aio" ? "disposable" : type === "510" ? "cart" : null;
  return want && available.includes(want) ? want : fallback;
}

/** Secondary label line under the title on jar cards and previews. */
export function batchSubtitle(
  b: Pick<Batch, "product_name" | "strain_name" | "lineage" | "category"> &
    Partial<Pick<Batch, "ingestible_kind" | "concentrate_kind" | "cart_type">>,
): string {
  const kindLabel =
    b.category === "edible" && b.ingestible_kind
      ? formatIngestibleKind(b.ingestible_kind)
      : b.category === "cart"
        ? cartKindLabel(b)
        : hasConcentrateKind(b.category) && b.concentrate_kind
          ? formatConcentrateKind(b.concentrate_kind)
          : "";
  if (b.product_name && b.strain_name && b.product_name.toLowerCase() !== b.strain_name.toLowerCase()) {
    return [b.strain_name, kindLabel || b.lineage].filter(Boolean).join(" · ");
  }
  if (b.lineage) {
    return [kindLabel, b.lineage].filter(Boolean).join(" · ");
  }
  return kindLabel || CATEGORY_LABELS[b.category];
}

export const EFFECT_TAGS = [
  "Relaxed",
  "Euphoric",
  "Focused",
  "Creative",
  "Giggly",
  "Uplifted",
  "Sleepy",
  "Couch-Lock",
  "Talkative",
  "Hungry",
  "Clear-Headed",
  "Pain Relief",
];

export interface FlavorFamilyDef {
  name: string;
  /** Short name used when space is tight (e.g. outer clock arc labels). */
  short: string;
  colorVar: string;
  subs: readonly string[];
}

export const FLAVOR_FAMILIES: readonly FlavorFamilyDef[] = [
  {
    name: "Sweet",
    short: "Sweet",
    colorVar: "var(--terp-ocimene)",
    subs: ["Candy", "Confectionery", "Pastry", "Cake / Batter", "Cookie / Dough", "Caramel", "Honey", "Sugary"],
  },
  {
    name: "Citrus",
    short: "Citrus",
    colorVar: "var(--terp-limonene)",
    subs: ["Lemon", "Lime", "Orange", "Tangerine", "Grapefruit", "Blood Orange", "Zest / Peel"],
  },
  {
    name: "Berry",
    short: "Berry",
    colorVar: "var(--terp-bisabolol)",
    subs: ["Blueberry", "Strawberry", "Raspberry", "Blackberry", "Grape / Purple", "Cherry"],
  },
  {
    name: "Tropical",
    short: "Tropical",
    colorVar: "var(--terp-farnesene)",
    subs: ["Mango", "Pineapple", "Papaya", "Guava", "Melon", "Peach / Stone Fruit", "Green Apple", "Pear"],
  },
  {
    name: "Creamy",
    short: "Pastry & Cream",
    colorVar: "var(--terp-bisabolol)",
    subs: ["Vanilla", "Sweet Cream", "Gelato / Custard", "Butter", "Milk / Dairy", "Nutty"],
  },
  {
    name: "Sour",
    short: "Sour",
    colorVar: "var(--terp-valencene)",
    subs: ["Sour Candy", "Tart", "Tangy", "Sour Citrus", "Fermented"],
  },
  {
    name: "Gassy",
    short: "Gassy",
    colorVar: "var(--terp-gassy)",
    subs: ["Diesel", "Jet Fuel", "Kerosene", "Chem / Ammonia", "Burnt Rubber", "Sharp / Pungent"],
  },
  {
    name: "Skunky",
    short: "Skunky",
    colorVar: "var(--terp-myrcene)",
    subs: ["Classic Skunk", "Dank", "Acrid", "Sour Skunk", "Hashy"],
  },
  {
    name: "Garlic / Funk",
    short: "Garlic & Funk",
    colorVar: "var(--terp-humulene)",
    subs: ["Garlic / GMO", "Cheese", "Onion / Savory", "Mushroom", "Broth / Umami", "Barnyard"],
  },
  {
    name: "Earthy",
    short: "Earthy",
    colorVar: "var(--terp-myrcene)",
    subs: ["Damp Soil", "Forest Floor", "Moss / Peat", "Musky", "Coffee / Roasted", "Cocoa"],
  },
  {
    name: "Pine",
    short: "Pine",
    colorVar: "var(--terp-pinene)",
    subs: ["Pine Needle", "Sap / Resin", "Fir / Spruce", "Juniper", "Rosemary"],
  },
  {
    name: "Woody",
    short: "Woody",
    colorVar: "var(--terp-nerolidol)",
    subs: ["Cedar", "Oak", "Sandalwood", "Dry Wood", "Bark", "Incense"],
  },
  {
    name: "Herbal",
    short: "Herbal",
    colorVar: "var(--terp-terpinolene)",
    subs: ["Green Tea", "Hops", "Sage", "Lemongrass", "Fresh-Cut Grass", "Thyme"],
  },
  {
    name: "Floral",
    short: "Floral",
    colorVar: "var(--terp-linalool)",
    subs: ["Lavender", "Rose", "Lilac", "Jasmine", "Chamomile", "Perfumed"],
  },
  {
    name: "Spicy",
    short: "Spicy",
    colorVar: "var(--terp-caryophyllene)",
    subs: ["Black Pepper", "Clove", "Cinnamon", "Nutmeg", "Ginger", "Anise / Licorice"],
  },
  {
    name: "Mint",
    short: "Mint",
    colorVar: "var(--terp-eucalyptol)",
    subs: ["Peppermint", "Spearmint", "Menthol", "Eucalyptus", "Cooling"],
  },
];

export const FAMILY_MAP: Readonly<Record<string, FlavorFamilyDef>> = Object.fromEntries(
  FLAVOR_FAMILIES.map((f) => [f.name, f]),
);

const FAMILY_ORDER = FLAVOR_FAMILIES.map((f) => f.name);

/**
 * A word on the smell map. Families (built-in or custom) carry a clock angle.
 * A custom sub-note is stored under the name "Family: Sub" with no angle: it
 * always follows its family on the clock.
 */
export interface SmellWord {
  name: string;
  angle: number | null;
  custom: boolean;
  updated_at?: string;
}

export interface SaveSmellWordInput {
  name: string;
  /** The smell word being edited or moved; leave out to add a new word. */
  original_name?: string;
  angle: number | null;
}

/**
 * Default positions of the sixteen aroma families on the 24-slot clock (0–345
 * in 15° steps), or null when off the clock. Sub-notes sit with their family.
 */
export const BUILTIN_SMELL_ANGLES: Readonly<Record<string, number | null>> = {
  Citrus: 0,
  Sour: 15,
  Tropical: 30,
  Sweet: 45,
  Berry: 60,
  Floral: 90,
  Creamy: 120,
  Mint: 150,
  Herbal: 180,
  Pine: 195,
  Woody: 225,
  Earthy: 255,
  Skunky: 300,
  Spicy: 330,
  Gassy: null,
  "Garlic / Funk": null,
};

const BUILTIN_SMELL_KEYS = new Map(Object.keys(BUILTIN_SMELL_ANGLES).map((k) => [k.toLowerCase(), k]));

/** Live family angles, updated in place by applySmellWords() whenever bootstrap data arrives. */
export const SMELL_ANGLES: Record<string, number | null> = { ...BUILTIN_SMELL_ANGLES };

/** Built-in families followed by any custom families the user added. Mutated in place by applySmellWords(). */
export const FLAVOR_TAGS: string[] = [...FAMILY_ORDER];

/** Custom sub-notes the user added under each family. Mutated in place by applySmellWords(). */
export const CUSTOM_SUB_NOTES: Record<string, string[]> = {};

const movedSmellWords = new Set<string>();

/** The family a stored tag belongs to: "Sweet: Pastry" and "Sweet" are both Sweet; a legacy "Diesel" is Gassy. */
export function familyOfTag(tag: string): string {
  const t = tag.trim();
  const i = t.indexOf(": ");
  const isLegacyDiesel =
    i < 0 &&
    t.toLowerCase() === "diesel" &&
    !Object.keys(SMELL_ANGLES).some((k) => k.toLowerCase() === "diesel");
  const fam = i >= 0 ? t.slice(0, i).trim() : isLegacyDiesel ? "Gassy" : t;
  const builtin = BUILTIN_SMELL_KEYS.get(fam.toLowerCase());
  if (builtin) return builtin;
  const customMatch = Object.keys(SMELL_ANGLES).find((k) => k.toLowerCase() === fam.toLowerCase());
  return customMatch ?? fam;
}

/** Whether a smell-word row is a custom sub-note ("Family: Sub") rather than a family on the map. */
export function isSubNoteWord(name: string): boolean {
  return name.includes(": ");
}

/** Angle for a tag's family on the user's map, null when off the clock, or undefined if not on the map. */
export function smellAngle(word: string): number | null | undefined {
  const fam = familyOfTag(word);
  if (Object.prototype.hasOwnProperty.call(SMELL_ANGLES, fam)) return SMELL_ANGLES[fam];
  const lower = fam.toLowerCase();
  const match = Object.keys(SMELL_ANGLES).find((k) => k.toLowerCase() === lower);
  return match !== undefined ? SMELL_ANGLES[match] : undefined;
}

/** Whether a family is an untouched built-in, a moved built-in, a user custom family, or unknown. */
export function smellWordState(word: string): "builtin" | "moved" | "custom" | "unknown" {
  const builtin = BUILTIN_SMELL_KEYS.get(word.toLowerCase());
  if (builtin) return movedSmellWords.has(builtin) ? "moved" : "builtin";
  return smellAngle(word) !== undefined ? "custom" : "unknown";
}

/**
 * Resets the smell map, FLAVOR_TAGS and custom sub-notes to the defaults and
 * lays the user's stored overrides, custom families and custom sub-notes over
 * them. Called in App.tsx whenever fresh data loads.
 */
export function applySmellWords(edits: SmellWord[]): void {
  for (const key of Object.keys(SMELL_ANGLES)) delete SMELL_ANGLES[key];
  Object.assign(SMELL_ANGLES, BUILTIN_SMELL_ANGLES);
  FLAVOR_TAGS.length = 0;
  FLAVOR_TAGS.push(...FAMILY_ORDER);
  for (const key of Object.keys(CUSTOM_SUB_NOTES)) delete CUSTOM_SUB_NOTES[key];
  movedSmellWords.clear();

  const customWords: string[] = [];
  for (const e of edits) {
    if (isSubNoteWord(e.name)) {
      const i = e.name.indexOf(": ");
      const fam = familyOfTag(e.name);
      const sub = e.name.slice(i + 2).trim();
      if (!sub) continue;
      const list = (CUSTOM_SUB_NOTES[fam] ??= []);
      if (!list.some((x) => x.toLowerCase() === sub.toLowerCase())) list.push(sub);
      continue;
    }
    const builtin = BUILTIN_SMELL_KEYS.get(e.name.toLowerCase());
    if (builtin) {
      if (e.angle !== BUILTIN_SMELL_ANGLES[builtin]) {
        SMELL_ANGLES[builtin] = e.angle;
        movedSmellWords.add(builtin);
      }
    } else {
      SMELL_ANGLES[e.name] = e.angle;
      customWords.push(e.name);
    }
  }
  FLAVOR_TAGS.push(...customWords);
}

/** Built-in families followed by the user's custom families (which start with no sub-notes of their own). */
export function flavorFamilies(): FlavorFamilyDef[] {
  const custom = FLAVOR_TAGS.filter((t) => !(t in FAMILY_MAP)).map((name) => ({
    name,
    short: name,
    colorVar: "var(--terp-other)",
    subs: [] as readonly string[],
  }));
  return [...FLAVOR_FAMILIES, ...custom];
}

export function aromaFamilyColorVar(family: string): string {
  return FAMILY_MAP[family]?.colorVar ?? "var(--terp-other)";
}

/** Parent family -> picked sub-notes (empty array = broad parent family only). */
export type TagSelection = Record<string, string[]>;

/**
 * Reads stored review/check-in tag strings ("Sweet: Pastry", "Citrus", or legacy
 * standalone "Diesel") into an Option B family -> sub-notes map.
 */
export function parseTagSelection(tags: readonly string[]): TagSelection {
  const sel: TagSelection = {};
  for (const raw of tags) {
    const t = String(raw ?? "").trim();
    if (!t) continue;
    if (t.includes(": ")) {
      const i = t.indexOf(": ");
      const fam = familyOfTag(t.slice(0, i));
      const sub = t.slice(i + 2).trim();
      if (!fam) continue;
      if (!sel[fam]) sel[fam] = [];
      if (sub && !sel[fam].some((s) => s.toLowerCase() === sub.toLowerCase())) sel[fam].push(sub);
    } else if (
      t.toLowerCase() === "diesel" &&
      !Object.keys(SMELL_ANGLES).some((k) => k.toLowerCase() === "diesel")
    ) {
      if (!sel.Gassy) sel.Gassy = [];
      if (!sel.Gassy.includes("Diesel")) sel.Gassy.push("Diesel");
    } else {
      const fam = familyOfTag(t);
      if (!sel[fam]) sel[fam] = [];
    }
  }
  return sel;
}

/** Writes an Option B selection back into flat strings ("Sweet" or "Sweet: Pastry"). */
export function serializeTagSelection(sel: TagSelection): string[] {
  const out: string[] = [];
  const keys = [
    ...FAMILY_ORDER.filter((k) => k in sel),
    ...Object.keys(sel).filter((k) => !(k in FAMILY_MAP)),
  ];
  for (const fam of keys) {
    const subs = sel[fam] ?? [];
    if (subs.length === 0) out.push(fam);
    else for (const s of subs) out.push(`${fam}: ${s}`);
  }
  return out;
}

export interface GroupedTag {
  family: string;
  subs: string[];
}

export function groupTags(tags: readonly string[]): GroupedTag[] {
  const sel = parseTagSelection(tags);
  const keys = [
    ...FAMILY_ORDER.filter((k) => k in sel),
    ...Object.keys(sel).filter((k) => !(k in FAMILY_MAP)),
  ];
  return keys.map((family) => ({ family, subs: sel[family] ?? [] }));
}

/** What was wrong with the bud in this jar: cure, storage and handling, not the strain. */
export const BUD_NEGATIVE_TAGS = [
  "Too Dry",
  "Too Wet",
  "Hay Smell",
  "Mold",
  "Oxidized",
  "Old / Stale",
  "Seeds / Stems",
  "Poor Trim",
];

/** What was wrong with a concentrate batch: purge, storage, texture and melt, not the strain. */
export const CONCENTRATE_NEGATIVE_TAGS = [
  "Sulfur Taste",
  "Runny",
  "Old / Stale",
  "Muted Terps",
  "Dry / Crumbly",
  "Dark / Oxidized",
  "Dirty Melt",
  "Solvent / Harsh",
];

/** What was wrong with a vape cart or disposable hardware and oil. */
export const CART_NEGATIVE_TAGS = [
  "Bad Tech",
  "Too Thick",
  "Air Bubbles",
  "Clogged",
  "Leaking",
  "Burnt Coil",
  "Old / Oxidized",
  "Muted Terps",
];

/** What was wrong with an ingestible package or batch. */
export const INGESTIBLE_NEGATIVE_TAGS = [
  "Stale / Hard",
  "Melted / Stuck",
  "Uneven Dosing",
  "Bad Texture",
  "Weedy Aftertaste",
  "Artificial Taste",
  "Separated / Cloudy",
  "Sticky / Leaky Pack",
];

export const DEFAULT_CONDITION_TAGS_BY_CATEGORY: Readonly<Record<BatchCategory, readonly string[]>> = {
  flower: BUD_NEGATIVE_TAGS,
  concentrate: CONCENTRATE_NEGATIVE_TAGS,
  cart: CART_NEGATIVE_TAGS,
  edible: INGESTIBLE_NEGATIVE_TAGS,
};

export const CONDITION_TAGS_BY_CATEGORY: Record<BatchCategory, string[]> = {
  flower: [...BUD_NEGATIVE_TAGS],
  concentrate: [...CONCENTRATE_NEGATIVE_TAGS],
  cart: [...CART_NEGATIVE_TAGS],
  edible: [...INGESTIBLE_NEGATIVE_TAGS],
};

export function conditionTagsForCategory(
  cat: BatchCategory,
  settings?: Pick<AppSettings, "condition_tags_by_category"> | null,
): string[] {
  const configured = settings?.condition_tags_by_category?.[cat];
  if (Array.isArray(configured)) return configured;
  return CONDITION_TAGS_BY_CATEGORY[cat] ?? [...BUD_NEGATIVE_TAGS];
}

export function isConditionTag(tag: string): boolean {
  return (
    CONDITION_TAGS_BY_CATEGORY.flower.includes(tag) ||
    CONDITION_TAGS_BY_CATEGORY.concentrate.includes(tag) ||
    CONDITION_TAGS_BY_CATEGORY.cart.includes(tag) ||
    CONDITION_TAGS_BY_CATEGORY.edible.includes(tag) ||
    BUD_NEGATIVE_TAGS.includes(tag) ||
    CONCENTRATE_NEGATIVE_TAGS.includes(tag) ||
    CART_NEGATIVE_TAGS.includes(tag) ||
    INGESTIBLE_NEGATIVE_TAGS.includes(tag)
  );
}

export const CONDITION_SECTION_COPY: Record<
  BatchCategory,
  { buyTitle: string; buyHint: string; reviewLabel: string; cardTitle: string }
> = {
  flower: {
    buyTitle: t("Bud condition"),
    buyHint: t(
      "Optional. Anything wrong with the bud itself. It stays with this buy and never counts against the strain.",
    ),
    reviewLabel: t("The bud in this jar"),
    cardTitle: t("Bud condition noted on this buy"),
  },
  concentrate: {
    buyTitle: t("Concentrate condition"),
    buyHint: t(
      "Optional. Anything wrong with this concentrate batch. It stays with this buy and never counts against the strain.",
    ),
    reviewLabel: t("This concentrate batch"),
    cardTitle: t("Concentrate condition noted on this buy"),
  },
  cart: {
    buyTitle: t("Cart condition"),
    buyHint: t(
      "Optional. Anything wrong with the cart hardware or oil. It stays with this buy and never counts against the strain.",
    ),
    reviewLabel: t("The cart & oil"),
    cardTitle: t("Cart condition noted on this buy"),
  },
  edible: {
    buyTitle: t("Product condition"),
    buyHint: t(
      "Optional. Anything wrong with this package or batch. It stays with this buy and never counts against the strain.",
    ),
    reviewLabel: t("This batch / package"),
    cardTitle: t("Product condition noted on this buy"),
  },
};

/** How it hit you: these can be true of a batch or of the strain itself. */
export const NEGATIVE_TAGS = [
  "Dry Mouth",
  "Dry Eyes",
  "Harsh Smoke",
  "Anxious",
  "Headache",
  "Short-Lived",
  "Muted Terps",
];

export const BUILTIN_METHOD_LABELS: Readonly<Record<BuiltinHitMethod, string>> = {
  bong: "Bong / Water Pipe",
  joint: "Joint",
  blunt: "Blunt",
  pipe: "Pipe / Bowl",
  dry_herb_vape: "Dry Herb Vape",
  dab: "Dab Rig / E-Rig",
  dab_pen: "Dab Pen / Straw",
  hash: "Hash Pipe / Kettle",
  conc_vape: "Concentrate Vape",
  cart: "510 cartridge",
  disposable: "AIO",
  cart_bubbler: "Bubbler / Bong Adapter",
  edible: "Edible / Chew",
  drink: "Beverage / Drink",
  capsules: "Capsule / Softgel",
  tincture: "Sublingual Tincture",
  rso: "RSO / FECO",
};

export const METHOD_LABELS: Record<string, string> = { ...BUILTIN_METHOD_LABELS };

export function formatMethodLabel(method: string): string {
  return t(METHOD_LABELS[method] ?? slugToTitle(method));
}

/** Built-in methods of consumption physically valid for each format. */
export const CATEGORY_BUILTIN_METHODS: Readonly<Record<BatchCategory, readonly BuiltinHitMethod[]>> = {
  flower: ["bong", "joint", "blunt", "pipe", "dry_herb_vape"],
  concentrate: ["dab", "dab_pen", "hash", "conc_vape"],
  cart: ["cart", "disposable", "cart_bubbler"],
  edible: ["edible", "drink", "capsules", "tincture", "rso"],
};

export const DEFAULT_METHODS_BY_CATEGORY: Readonly<MethodsByCategory> = {
  flower: ["bong", "joint", "blunt", "pipe", "dry_herb_vape"],
  concentrate: ["dab", "dab_pen", "hash", "conc_vape"],
  cart: ["cart", "disposable"],
  edible: ["edible", "drink", "capsules", "tincture", "rso"],
};

export const DEFAULT_BUY_DEFAULTS: Readonly<BuyDefaults> = {
  default_category: "flower",
  strainless_categories: ["edible"],
  expand_full_spectrum: false,
  strainless_default_type: null,
  non_piece_edible_unit: "mL",
  show_flower_sections_on_edible: false,
  condition_categories: ["flower", "concentrate", "cart", "edible"],
};

export function applyTaxonomySettings(
  settings?: Partial<
    Pick<
      AppSettings,
      "custom_methods" | "concentrate_kinds" | "ingestible_kinds" | "condition_tags_by_category"
    >
  > | null,
): void {
  for (const k of Object.keys(METHOD_LABELS)) delete METHOD_LABELS[k];
  Object.assign(METHOD_LABELS, BUILTIN_METHOD_LABELS);
  for (const cm of settings?.custom_methods ?? []) {
    if (cm?.id && cm.label) METHOD_LABELS[cm.id] = cm.label;
  }

  for (const k of Object.keys(CONCENTRATE_KIND_LABELS)) delete CONCENTRATE_KIND_LABELS[k];
  for (const k of DEFAULT_CONCENTRATE_KINDS) CONCENTRATE_KIND_LABELS[k.id] = k.label;
  for (const k of settings?.concentrate_kinds ?? []) {
    if (k?.id && k.label) CONCENTRATE_KIND_LABELS[k.id] = k.label;
  }

  for (const k of Object.keys(INGESTIBLE_KIND_LABELS)) delete INGESTIBLE_KIND_LABELS[k];
  Object.assign(INGESTIBLE_KIND_LABELS, LEGACY_INGESTIBLE_KIND_LABELS);
  for (const k of DEFAULT_INGESTIBLE_KINDS) INGESTIBLE_KIND_LABELS[k.id] = k.label;
  for (const k of settings?.ingestible_kinds ?? []) {
    if (k?.id && k.label) INGESTIBLE_KIND_LABELS[k.id] = k.label;
  }

  for (const cat of ["flower", "concentrate", "cart", "edible"] as BatchCategory[]) {
    const customList = settings?.condition_tags_by_category?.[cat];
    CONDITION_TAGS_BY_CATEGORY[cat] = Array.isArray(customList)
      ? [...customList]
      : [...DEFAULT_CONDITION_TAGS_BY_CATEGORY[cat]];
  }
}

export const CATEGORY_LABELS: Record<BatchCategory, string> = {
  flower: t("Flower"),
  concentrate: t("Concentrate"),
  cart: t("Vape Cart"),
  edible: t("Ingestible"),
};

export function isMethodAllowedForCategory(
  cat: BatchCategory,
  method: HitMethod,
  settings?: Partial<Pick<AppSettings, "custom_methods" | "methods_by_category">> | null,
): boolean {
  if ((CATEGORY_BUILTIN_METHODS[cat] as readonly string[]).includes(method)) {
    return true;
  }
  if (method in BUILTIN_METHOD_LABELS) {
    return false;
  }
  const cm = settings?.custom_methods?.find((x) => x.id === method);
  if (!cm) {
    // Allow unhydrated custom slugs if explicitly stored in methods_by_category
    return Boolean(settings?.methods_by_category?.[cat]?.includes(method));
  }
  if (cm.category) return cm.category === cat;
  if (settings?.methods_by_category?.[cat]?.includes(cm.id)) return true;
  if (cat === "flower" || cat === "concentrate") return cm.unit === "g";
  if (cat === "cart") return cm.unit === "mL";
  return cm.unit === "mg" || cm.unit === "mL";
}

export function allowedMethodsForCategory(
  cat: BatchCategory,
  settings?: Partial<Pick<AppSettings, "custom_methods" | "methods_by_category">> | null,
): HitMethod[] {
  const builtins = [...CATEGORY_BUILTIN_METHODS[cat]];
  const customs = (settings?.custom_methods ?? [])
    .filter((cm) => isMethodAllowedForCategory(cat, cm.id, settings))
    .map((cm) => cm.id);
  return [...builtins, ...customs];
}

export function methodsForCategory(
  cat: BatchCategory,
  settings?: Partial<Pick<AppSettings, "methods_by_category" | "custom_methods">> | null,
): HitMethod[] {
  const configured = settings?.methods_by_category?.[cat];
  if (Array.isArray(configured) && configured.length > 0) {
    const valid = configured.filter((m) => isMethodAllowedForCategory(cat, m, settings));
    if (valid.length > 0) return valid;
  }
  return [...DEFAULT_METHODS_BY_CATEGORY[cat]];
}

export function unitForMethod(
  method: HitMethod,
  settings?: Pick<AppSettings, "custom_methods"> | null,
): BatchUnit {
  if (
    method === "cart" ||
    method === "disposable" ||
    method === "cart_bubbler" ||
    method === "rso" ||
    method === "tincture"
  ) {
    return "mL";
  }
  if (method === "edible" || method === "drink" || method === "capsules") {
    return "mg";
  }
  if (method in BUILTIN_METHOD_LABELS) return "g";
  const cm = settings?.custom_methods?.find((x) => x.id === method);
  return cm?.unit ?? "g";
}

export function defaultMethodForCategory(
  cat: BatchCategory,
  settings?: Partial<Pick<AppSettings, "methods_by_category" | "custom_methods">> | null,
): HitMethod {
  const list = methodsForCategory(cat, settings);
  if (list.length > 0) return list[0];
  switch (cat) {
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

export function formatAmount(amount: number, unit: string, pieces?: number | null): string {
  if (unit === "mg" && pieces != null) {
    return t("{n} pcs · {mg}mg", { n: pieces, mg: Math.round(amount) });
  }
  if (unit === "mL") return `${amount.toFixed(2)} mL`;
  if (unit === "mg") return `${Math.round(amount)} mg`;
  return `${amount.toFixed(2)} g`;
}

export function formatMoney(amount: number, currency = "$"): string {
  return `${currency}${amount.toFixed(2)}`;
}
