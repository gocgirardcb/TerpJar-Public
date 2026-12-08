import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { getLang, resolveLang, setLang, t, tn, tx } from "./i18n";
import { FR } from "./i18n/fr/index";
// @ts-expect-error plain .mjs script, no types
import { check, frenchKeys } from "../scripts/check-i18n.mjs";

test("English is the default and the fallback", () => {
  assert.equal(getLang(), "en");
  assert.equal(t("Save"), "Save");
  assert.equal(t("{n} g left", { n: 3 }), "3 g left");
  assert.equal(t("Open##verb"), "Open");
});

test("French translates, fills placeholders and leaves unknown text alone", () => {
  setLang("fr");
  try {
    assert.equal(t("Save"), "Enregistrer");
    assert.equal(t("Purple Kush #4"), "Purple Kush #4");
    assert.equal(t("Never translated {x}", { x: 1 }), "Never translated 1");
  } finally {
    setLang("en");
  }
});

test("plurals follow each language's rule", () => {
  assert.equal(tn(0, "{n} jar", "{n} jars"), "0 jars");
  assert.equal(tn(1, "{n} jar", "{n} jars"), "1 jar");
  setLang("fr");
  try {
    // No French for these keys: the English form picked by the French rule (0 is singular).
    assert.equal(tn(0, "{n} zzz", "{n} zzzs"), "0 zzz");
    assert.equal(tn(2, "{n} zzz", "{n} zzzs"), "2 zzzs");
  } finally {
    setLang("en");
  }
});

test("tx keeps markup inside a sentence", () => {
  const html = renderToStaticMarkup(tx("Tap {b} twice", { b: "X" }) as never);
  assert.equal(html, "Tap X twice");
});

test("system language picks French only for French devices", () => {
  assert.equal(resolveLang("fr"), "fr");
  assert.equal(resolveLang("en"), "en");
  assert.equal(resolveLang("system"), "en");
});

test("every string in the app has French, and every French file is merged", async () => {
  assert.deepEqual(await check(), []);
  const missing = [...(await frenchKeys())].filter((k) => !(k in FR));
  assert.deepEqual(missing, []);
});

test("French only uses placeholders its English has", () => {
  // French may drop or repeat one, or take a capitalised twin ({Kind} beside {kind}) the caller also passes.
  const names = (s: string) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1].toLowerCase()));
  const off = Object.entries(FR)
    .filter(([en, fr]) => [...names(fr)].some((n) => !names(en).has(n)))
    .map(([en]) => en);
  assert.deepEqual(off, []);
});
