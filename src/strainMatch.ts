import type { StrainSummary } from "./types/domain";

/** "Gelato #41" and "gelato41" compare equal: case, spaces and punctuation don't count. */
export function normalizeStrainName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Edits between two names, counting a swap of neighbouring letters ("Glelato") as one. */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** How many typos a name of this length can absorb before it reads as a different strain. */
function allowance(len: number) {
  if (len >= 9) return 2;
  if (len >= 4) return 1;
  return 0;
}

/**
 * Library strains that look like a slip of the given name, closest first.
 * An exact match (ignoring case) returns nothing: that name is already known.
 */
export function similarStrains(name: string, strains: StrainSummary[], excludeId?: string): StrainSummary[] {
  const typed = name.trim();
  if (!typed) return [];
  const pool = strains.filter((s) => s.strain.id !== excludeId);
  if (pool.some((s) => s.strain.name.toLowerCase() === typed.toLowerCase())) return [];
  const key = normalizeStrainName(typed);
  if (key.length < 3) return [];
  const max = allowance(key.length);
  const digits = (n: string) => n.replace(/\D/g, "");
  return pool
    // "Gelato 41" and "Gelato 42" are different phenos, not a typo
    .filter((s) => digits(normalizeStrainName(s.strain.name)) === digits(key))
    .map((s) => {
      const other = normalizeStrainName(s.strain.name);
      return { s, d: Math.abs(other.length - key.length) > max ? max + 1 : editDistance(key, other) };
    })
    .filter(({ d }) => d <= max)
    .sort((a, b) => a.d - b.d || b.s.batch_count - a.s.batch_count)
    .map(({ s }) => s);
}
