import { createElement, Fragment, type ReactNode } from "react";
import { FR } from "./i18n/fr/index";

/**
 * Translations. The English text in the source is the key: `t("Save")` returns
 * "Enregistrer" in French and "Save" otherwise, so a string with no translation
 * yet simply stays English. French lives in src/i18n/fr/*.ts.
 *
 * The language is a per-device choice kept in localStorage (like the theme
 * family) and is fixed for the life of the page: changing it reloads, so labels
 * held in module-level constants pick it up too.
 */
export type Lang = "en" | "fr";
export type LangPref = "system" | Lang;

export const LANGUAGES: { id: LangPref; label: string }[] = [
  { id: "system", label: "System" },
  { id: "en", label: "English" },
  { id: "fr", label: "Français" },
];

const KEY = "terpjar.lang";

export function loadLangPref(): LangPref {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    if (v === "en" || v === "fr") return v;
  } catch {
    // storage unavailable (private mode); fall through to the system language
  }
  return "system";
}

export function saveLangPref(pref: LangPref) {
  try {
    if (pref === "system") globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, pref);
  } catch {
    // ignore: nothing to persist to
  }
}

function systemLanguages(): readonly string[] {
  const nav = globalThis.navigator;
  if (!nav) return [];
  return nav.languages?.length ? nav.languages : nav.language ? [nav.language] : [];
}

export function resolveLang(pref: LangPref): Lang {
  if (pref !== "system") return pref;
  const first = systemLanguages()[0] ?? "en";
  return first.toLowerCase().startsWith("fr") ? "fr" : "en";
}

let lang: Lang = resolveLang(loadLangPref());

/** The language this page is showing. */
export function getLang(): Lang {
  return lang;
}

/** Switches language in place. The app itself reloads instead; this is for tests. */
export function setLang(next: Lang) {
  lang = next;
}

/** Locale for Intl formatters: the user's own regional flavour of the app language when they have one. */
export function getLocale(): string {
  const mine = systemLanguages().find((l) => l.toLowerCase().startsWith(lang));
  return mine ?? (lang === "fr" ? "fr-CA" : "en-US");
}

const DICTS: Record<Lang, Readonly<Record<string, string>> | null> = { en: null, fr: FR };

/** "Open##verb" and "Open##adjective" translate separately; English shows only "Open". */
function stripContext(key: string) {
  const at = key.indexOf("##");
  return at < 0 ? key : key.slice(0, at);
}

function lookup(key: string): string {
  return DICTS[lang]?.[key] ?? stripContext(key);
}

type Vars = Record<string, string | number>;

function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/**
 * Translates `key` (the English text). `{name}` placeholders are filled from
 * `vars`. Also used on stored English values such as tag and terpene names:
 * anything without a translation comes back unchanged.
 */
export function t(key: string, vars?: Vars): string {
  return fill(lookup(key), vars);
}

/** French counts 0 and 1 as singular; English only 1. */
function isOne(n: number) {
  const a = Math.abs(n);
  return lang === "fr" ? a < 2 : a === 1;
}

/** Plural-aware t(): `tn(n, "{n} jar", "{n} jars")`. `{n}` is filled in for you. */
export function tn(n: number, one: string, other: string, vars?: Vars): string {
  return fill(lookup(isOne(n) ? one : other), { n, ...vars });
}

/**
 * t() for sentences with markup inside: `tx("Tap {b} to pair", { b: <b>Pair</b> })`.
 * Keeps the sentence whole so the translation can reorder it.
 */
export function tx(key: string, vars: Record<string, ReactNode>): ReactNode {
  const parts = lookup(key).split(/\{(\w+)\}/g);
  return createElement(
    Fragment,
    null,
    ...parts.map((part, i) => (i % 2 === 1 ? (part in vars ? vars[part] : `{${part}}`) : part)),
  );
}

/** Reflects the language on <html lang>, for screen readers and hyphenation. */
export function applyLangAttribute() {
  globalThis.document?.documentElement.setAttribute("lang", lang);
}
