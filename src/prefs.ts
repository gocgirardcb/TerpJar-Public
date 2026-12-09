import { createContext, useContext } from "react";
import type { ThemeFamily } from "./theme";
import { getLang, getLocale, t } from "./i18n";

/**
 * Per-device display preferences. They live in localStorage beside the theme
 * family, because the v1 backend's settings table only knows mode, currency,
 * doses, hotkey and Tailscale. Your phone and your PC keep their own copies.
 */
export const APP_VERSION = "0.1.9";

export type Accent = "default" | "alt1" | "alt2" | "ink";
export type TextSize = 90 | 100 | 110 | 120;
export type Density = "comfortable" | "compact";
export type Motion = "system" | "reduce" | "full";
export type DateStyle = "short" | "dayfirst" | "iso";
export type Clock = "24h" | "12h";
export type WeekStart = "mon" | "sun";
export type StartPool = "auto" | "flower" | "concentrate" | "mix";
export type LibrarySort = "az" | "rating" | "recent" | "most";
export type TerpEntryMode = "dominant" | "pct";
export type JarsView = "cards" | "list";

export interface Prefs {
  accentFieldguide: Accent;
  accentLedger: Accent;
  accentGage: Accent;
  accentDraftsman: Accent;
  textSize: TextSize;
  density: Density;
  motion: Motion;
  fingerprints: boolean;
  /** Each fingerprint spoke in its terpene's colour, or all in one ink. */
  fingerprintColor: boolean;
  /** Start pre-filled families from the last entry folded in Quick Check-in. */
  checkinSmartFold: boolean;
  dateStyle: DateStyle;
  clock: Clock;
  weekStart: WeekStart;
  todayStartPool: StartPool;
  todayStats: boolean;
  todayJars: boolean;
  todayChart: boolean;
  timelineCount: number;
  jarsDefaultStatus: "active" | "all";
  jarsView: JarsView;
  jarTerpCount: number;
  jarPhotos: boolean;
  librarySort: LibrarySort;
  terpEntryMode: TerpEntryMode;
}

export const ACCENT_PREF_KEY: Record<
  ThemeFamily,
  "accentFieldguide" | "accentLedger" | "accentGage" | "accentDraftsman"
> = {
  fieldguide: "accentFieldguide",
  ledger: "accentLedger",
  gage: "accentGage",
  draftsman: "accentDraftsman",
};

export const DEFAULT_PREFS: Prefs = {
  accentFieldguide: "default",
  accentLedger: "default",
  accentGage: "default",
  accentDraftsman: "default",
  textSize: 100,
  density: "comfortable",
  motion: "system",
  fingerprints: true,
  fingerprintColor: true,
  checkinSmartFold: true,
  dateStyle: "short",
  clock: "24h",
  weekStart: "mon",
  todayStartPool: "auto",
  todayStats: true,
  todayJars: true,
  todayChart: true,
  timelineCount: 9,
  jarsDefaultStatus: "active",
  jarsView: "cards",
  jarTerpCount: 3,
  jarPhotos: true,
  librarySort: "az",
  terpEntryMode: "dominant",
};

/** Accent swatches per theme; "default" is the theme's own ink. */
export const ACCENTS: Record<ThemeFamily, { id: Accent; label: string; light: string; dark: string }[]> = {
  fieldguide: [
    { id: "default", label: t("Cobalt"), light: "#2340c8", dark: "#7088ff" },
    { id: "alt1", label: t("Forest"), light: "#17663f", dark: "#4fbf86" },
    { id: "alt2", label: t("Oxblood"), light: "#a02b2b", dark: "#f07a6a" },
    { id: "ink", label: t("Ink"), light: "#111111", dark: "#f2f2ee" },
  ],
  ledger: [
    { id: "default", label: t("Amber"), light: "#b86b00", dark: "#f2a33a" },
    { id: "alt1", label: t("Teal"), light: "#2f7f6f", dark: "#5fc4ad" },
    { id: "alt2", label: t("Plum"), light: "#7a3f8f", dark: "#c08ad6" },
    { id: "ink", label: t("Ink"), light: "#1c1b19", dark: "#e8e3d6" },
  ],
  gage: [
    { id: "default", label: t("Signal"), light: "#e85002", dark: "#ff5e0e" },
    { id: "alt1", label: t("Braun Amber"), light: "#c78d00", dark: "#f5b81d" },
    { id: "alt2", label: t("Leica Red"), light: "#c92a2a", dark: "#ff4d4d" },
    { id: "ink", label: t("Graphite"), light: "#18191c", dark: "#eceef2" },
  ],
  draftsman: [
    { id: "default", label: t("Cyanotype"), light: "#0057b8", dark: "#f5c400" },
    { id: "alt1", label: t("Redline"), light: "#d12c1f", dark: "#ff6b57" },
    { id: "alt2", label: t("Surveyor"), light: "#0d7a5f", dark: "#38d9a9" },
    { id: "ink", label: t("Technical"), light: "#0c1720", dark: "#e6f0fa" },
  ],
};

const KEY = "terpjar.prefs";
const LEGACY_JARS_VIEW_KEY = "terpjar.jarsView";
const LIBRARY_LIST_WIDTH_KEY = "terpjar.libraryListWidth";

/** Width of the Library's strain list in px, dragged with the divider beside it. */
export const LIBRARY_LIST_WIDTH = { min: 200, max: 560, default: 280 } as const;

export function loadLibraryListWidth(): number {
  try {
    const n = Number(window.localStorage.getItem(LIBRARY_LIST_WIDTH_KEY));
    if (Number.isFinite(n) && n >= LIBRARY_LIST_WIDTH.min && n <= LIBRARY_LIST_WIDTH.max) return n;
  } catch {
    // ignore
  }
  return LIBRARY_LIST_WIDTH.default;
}

export function saveLibraryListWidth(px: number) {
  try {
    window.localStorage.setItem(LIBRARY_LIST_WIDTH_KEY, String(Math.round(px)));
  } catch {
    // storage unavailable: the width still applies for this session
  }
}

const ONE_OF = {
  accent: ["default", "alt1", "alt2", "ink"],
  textSize: [90, 100, 110, 120],
  density: ["comfortable", "compact"],
  motion: ["system", "reduce", "full"],
  dateStyle: ["short", "dayfirst", "iso"],
  clock: ["24h", "12h"],
  weekStart: ["mon", "sun"],
  todayStartPool: ["auto", "flower", "concentrate", "mix"],
  jarsDefaultStatus: ["active", "all"],
  jarsView: ["cards", "list"],
  librarySort: ["az", "rating", "recent", "most"],
  terpEntryMode: ["dominant", "pct"],
} as const;

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function int(value: unknown, min: number, max: number, fallback: number) {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

/** Reads stored prefs, keeping only values this version understands. */
export function loadPrefs(): Prefs {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(window.localStorage.getItem(KEY) || "{}") ?? {};
  } catch {
    raw = {};
  }
  let rawJarsView = raw.jarsView;
  if (rawJarsView == null) {
    try {
      rawJarsView = window.localStorage.getItem(LEGACY_JARS_VIEW_KEY);
    } catch {
      rawJarsView = undefined;
    }
  }
  const d = DEFAULT_PREFS;
  return {
    accentFieldguide: pick(raw.accentFieldguide, ONE_OF.accent, d.accentFieldguide),
    accentLedger: pick(raw.accentLedger, ONE_OF.accent, d.accentLedger),
    accentGage: pick(raw.accentGage, ONE_OF.accent, d.accentGage),
    accentDraftsman: pick(raw.accentDraftsman, ONE_OF.accent, d.accentDraftsman),
    textSize: pick(raw.textSize, ONE_OF.textSize, d.textSize),
    density: pick(raw.density, ONE_OF.density, d.density),
    motion: pick(raw.motion, ONE_OF.motion, d.motion),
    fingerprints: bool(raw.fingerprints, d.fingerprints),
    fingerprintColor: bool(raw.fingerprintColor, d.fingerprintColor),
    checkinSmartFold: bool(raw.checkinSmartFold, d.checkinSmartFold),
    dateStyle: pick(raw.dateStyle, ONE_OF.dateStyle, d.dateStyle),
    clock: pick(raw.clock, ONE_OF.clock, d.clock),
    weekStart: pick(raw.weekStart, ONE_OF.weekStart, d.weekStart),
    todayStartPool: pick(raw.todayStartPool, ONE_OF.todayStartPool, d.todayStartPool),
    todayStats: bool(raw.todayStats, d.todayStats),
    todayJars: bool(raw.todayJars, d.todayJars),
    todayChart: bool(raw.todayChart, d.todayChart),
    timelineCount: int(raw.timelineCount, 3, 30, d.timelineCount),
    jarsDefaultStatus: pick(raw.jarsDefaultStatus, ONE_OF.jarsDefaultStatus, d.jarsDefaultStatus),
    jarsView: pick(rawJarsView, ONE_OF.jarsView, d.jarsView),
    jarTerpCount: int(raw.jarTerpCount, 0, 99, d.jarTerpCount),
    jarPhotos: bool(raw.jarPhotos, d.jarPhotos),
    librarySort: pick(raw.librarySort, ONE_OF.librarySort, d.librarySort),
    terpEntryMode: pick(raw.terpEntryMode, ONE_OF.terpEntryMode, d.terpEntryMode),
  };
}

export function savePrefs(prefs: Prefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable: the choice still applies for this session
  }
}

export function clearPrefs() {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LEGACY_JARS_VIEW_KEY);
    window.localStorage.removeItem(LIBRARY_LIST_WIDTH_KEY);
  } catch {
    // ignore
  }
}

/* ---------- sub-notes an older version kept on this device only ---------- */

const CUSTOM_SUBS_KEY = "terpjar.customSubNotes";

/** Custom sub-notes from before they moved into the database, read once so App can move them over. */
export function loadLegacyCustomSubNotes(): Record<string, string[]> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CUSTOM_SUBS_KEY) || "{}");
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string[]> = {};
    for (const [fam, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        out[fam] = list.map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function clearLegacyCustomSubNotes(): void {
  try {
    window.localStorage.removeItem(CUSTOM_SUBS_KEY);
  } catch {
    // ignore
  }
}

/* ---------- formatting that follows the prefs ---------- */

// Formatters are module-level so plain helpers (shortDate, clockTime) can use
// them without a hook; App calls applyFormatPrefs whenever prefs change.
let dateStyle: DateStyle = DEFAULT_PREFS.dateStyle;
let clock: Clock = DEFAULT_PREFS.clock;
// English keeps its two fixed orders (month first, day first). Other languages have one natural
// order, so both styles use the page's own locale.
const english = getLang() === "en";
const DATE_SHORT = new Intl.DateTimeFormat(english ? "en-US" : getLocale(), { month: "short", day: "numeric", year: "numeric" });
const DATE_DAYFIRST = new Intl.DateTimeFormat(english ? "en-GB" : getLocale(), { day: "numeric", month: "short", year: "numeric" });
const TIME_24 = new Intl.DateTimeFormat(getLocale(), { hour: "2-digit", minute: "2-digit", hour12: false });
const TIME_12 = new Intl.DateTimeFormat(english ? "en-US" : getLocale(), { hour: "numeric", minute: "2-digit", hour12: true });

export function applyFormatPrefs(p: Prefs) {
  dateStyle = p.dateStyle;
  clock = p.clock;
}

/** A calendar date in the chosen style: "Dec 2, 2026", "2 Dec 2026" or "2026-12-02". */
export function formatDate(d: Date) {
  if (Number.isNaN(d.getTime())) return "";
  if (dateStyle === "iso") {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return (dateStyle === "dayfirst" ? DATE_DAYFIRST : DATE_SHORT).format(d);
}

/** Time of day in the chosen clock: "21:42" or "9:42 PM". */
export function clockTime(d: Date) {
  if (Number.isNaN(d.getTime())) return "";
  return (clock === "12h" ? TIME_12 : TIME_24).format(d);
}

/** An hour mark for charts: "18" / "6p". */
export function hourMark(h: number) {
  if (clock === "24h") return String(h).padStart(2, "0");
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

/** An hour in a sentence: "18:00" / "6 pm". */
export function spokenHour(h: number) {
  if (clock === "24h") return t("{h}:00", { h: String(h).padStart(2, "0") });
  if (h === 0) return t("midnight");
  if (h === 12) return t("noon");
  return h < 12 ? t("{h} am", { h }) : t("{h} pm", { h: h - 12 });
}

export const PrefsContext = createContext<Prefs>(DEFAULT_PREFS);
export const usePrefs = () => useContext(PrefsContext);
