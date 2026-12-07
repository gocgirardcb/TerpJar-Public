/**
 * Theme family (Field Guide / Ledger / Gage / Draftsman) is a per-device
 * preference kept in localStorage, because the v1 backend only accepts
 * "light" | "dark" | "system" for settings.theme. Light/dark keeps syncing
 * through settings as before.
 */
export type ThemeFamily = "fieldguide" | "ledger" | "gage" | "draftsman";

export const THEME_FAMILIES: { id: ThemeFamily; label: string; note: string }[] = [
  { id: "fieldguide", label: "Field Guide", note: "Swiss grid, black rules, big numerals" },
  { id: "ledger", label: "Ledger", note: "Warm terminal, mono data, amber" },
  { id: "gage", label: "Gage", note: "Machined aluminum, recessed readouts, signal orange" },
  { id: "draftsman", label: "Draftsman", note: "Architectural vellum & blueprint CAD, hatched meters" },
];

const KEY = "terpjar.themeFamily";

export function loadThemeFamily(): ThemeFamily {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "fieldguide" || v === "ledger" || v === "gage" || v === "draftsman") return v;
  } catch {
    // storage unavailable (private mode); fall through to default
  }
  return "fieldguide";
}

export function saveThemeFamily(family: ThemeFamily) {
  try {
    window.localStorage.setItem(KEY, family);
  } catch {
    // ignore: the choice still applies for this session
  }
}

const loadedFonts = new Set<ThemeFamily>(["fieldguide"]);

export function ensureThemeFonts(family: ThemeFamily): void {
  if (loadedFonts.has(family)) return;
  loadedFonts.add(family);
  if (family === "ledger") {
    void import("@fontsource/ibm-plex-sans/400.css");
    void import("@fontsource/ibm-plex-sans/500.css");
    void import("@fontsource/ibm-plex-sans/600.css");
    void import("@fontsource/ibm-plex-mono/400.css");
    void import("@fontsource/ibm-plex-mono/500.css");
    void import("@fontsource/ibm-plex-mono/600.css");
  } else if (family === "gage") {
    void import("@fontsource-variable/geist/wght.css");
    void import("@fontsource-variable/geist-mono/wght.css");
  } else if (family === "draftsman") {
    void import("@fontsource-variable/jetbrains-mono/wght.css");
    void import("@fontsource/barlow/400.css");
    void import("@fontsource/barlow/500.css");
    void import("@fontsource/barlow/600.css");
    void import("@fontsource/barlow/700.css");
    void import("@fontsource/barlow-semi-condensed/500.css");
    void import("@fontsource/barlow-semi-condensed/600.css");
    void import("@fontsource/barlow-semi-condensed/700.css");
  }
}
