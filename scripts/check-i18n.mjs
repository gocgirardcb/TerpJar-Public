// Lists strings passed to t() / tn() / tx() that have no French yet.
//   node --import ./scripts/ts-loader.mjs scripts/check-i18n.mjs            (whole app)
//   node --import ./scripts/ts-loader.mjs scripts/check-i18n.mjs src/App.tsx (some files)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FR_DIR = path.join(root, "src", "i18n", "fr");

const STR = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\]|\\\\.)*`)";
const CALL = new RegExp(String.raw`(?<![\w.$])(t|tn|tx)\(\s*` + STR, "g");
const TN = new RegExp(String.raw`(?<![\w.$])tn\(\s*[^,]+?,\s*` + STR + String.raw`\s*,\s*` + STR, "g");

function literal(src) {
  if (src.startsWith("`") && src.includes("${")) return null;
  return Function(`"use strict"; return ${src};`)();
}

export function sourceFiles(dir = path.join(root, "src")) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full !== path.join(root, "src", "i18n")) out.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) && entry.name !== "i18n.ts") {
      out.push(full);
    }
  }
  return out;
}

/** Keys used in one file, plus any calls whose text is built at run time (those can't be translated). */
export function keysIn(file) {
  const text = fs.readFileSync(file, "utf8");
  const keys = new Set();
  const dynamic = [];
  for (const m of text.matchAll(CALL)) {
    if (m[1] === "tn") continue;
    const value = literal(m[2]);
    if (value === null) dynamic.push(m[0]);
    else keys.add(value);
  }
  for (const m of text.matchAll(TN)) {
    for (const src of [m[1], m[2]]) {
      const value = literal(src);
      if (value === null) dynamic.push(m[0]);
      else keys.add(value);
    }
  }
  return { keys, dynamic };
}

/** Every French fragment merged, read straight from the files so unmerged ones count too. */
export async function frenchKeys() {
  const all = new Set();
  for (const name of fs.readdirSync(FR_DIR)) {
    if (!name.endsWith(".ts") || name === "index.ts") continue;
    const mod = await import(pathToFileURL(path.join(FR_DIR, name)).href);
    for (const key of Object.keys(mod.default ?? {})) all.add(key);
  }
  return all;
}

export async function check(files = sourceFiles()) {
  const fr = await frenchKeys();
  const problems = [];
  for (const file of files) {
    const { keys, dynamic } = keysIn(file);
    const rel = path.relative(root, file);
    for (const key of keys) if (!fr.has(key)) problems.push(`${rel}: no French for ${JSON.stringify(key)}`);
    for (const call of dynamic) problems.push(`${rel}: text built at run time, use {placeholders}: ${call}`);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2).map((f) => path.resolve(f));
  const problems = await check(args.length ? args : undefined);
  for (const p of problems) console.log(p);
  console.log(problems.length ? `\n${problems.length} missing.` : "Every string has French.");
  process.exitCode = problems.length ? 1 : 0;
}
