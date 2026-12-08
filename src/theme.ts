import { t } from "./i18n";

/**
 * Theme family (Field Guide / Ledger / Gage / Draftsman) is a per-device
 * preference kept in localStorage, because the v1 backend only accepts
 * "light" | "dark" | "system" for settings.theme. Light/dark keeps syncing
 * through settings as before.
 */
export type ThemeFamily = "fieldguide" | "ledger" | "gage" | "draftsman";

export const THEME_FAMILIES: { id: ThemeFamily; label: string; note: string }[] = [
  { id: "fieldguide", label: t("Field Guide"), note: t("Swiss grid, black rules, big numerals") },
  { id: "ledger", label: t("Ledger"), note: t("Warm terminal, mono data, amber") },
  { id: "gage", label: t("Gage"), note: t("Machined aluminum, recessed readouts, signal orange") },
  { id: "draftsman", label: t("Draftsman"), note: t("Architectural vellum & blueprint CAD, hatched meters") },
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
