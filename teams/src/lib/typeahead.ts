/**
 * Lightweight browser mock of semantic_typeahead.py
 * — lexical only (no real embeddings). Good enough for Teams UI demo.
 * Production: call your Python/API backend instead.
 */

import { STOPWORDS } from "./stopwords";

export type RankMode = "balanced" | "semantic_first";

export interface Suggestion {
  text: string;
  score: number;
  lexical: number;
  /** Placeholder “semantic” signal derived from token overlap (mock). */
  semantic: number;
  source: "catalog" | "free";
}

export interface SuggestOptions {
  k?: number;
  mode?: RankMode;
  finalThreshold?: number | null;
}

const TOKEN_RE = /[a-z0-9äöüß]+(?:\.[a-z0-9äöüß]+)*/gi;

function tokens(text: string): string[] {
  const out: string[] = [];
  const m = text.toLowerCase().match(TOKEN_RE) ?? [];
  for (const raw of m) {
    if (raw.includes(".")) {
      const parts = raw.split(".").filter(Boolean);
      if (parts.length && parts.every((p) => /^\d+$/.test(p))) {
        out.push(parts.join("."));
      } else {
        out.push(...parts);
      }
    } else {
      out.push(raw);
    }
  }
  return out;
}

function contentTokens(text: string): string[] {
  return tokens(text).filter((t) => !STOPWORDS.has(t) && t.length > 1);
}

function contentString(text: string): string {
  const c = contentTokens(text);
  return c.length ? c.join(" ") : text.trim().toLowerCase();
}

/** Dice coefficient on bigrams — cheap fuzzy stand-in for rapidfuzz. */
function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const bigrams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const [g, n] of A) {
    inter += Math.min(n, B.get(g) ?? 0);
  }
  return (2 * inter) / (a.length - 1 + (b.length - 1));
}

function tokenOverlap(q: Set<string>, t: Set<string>): number {
  if (!q.size || !t.size) return 0;
  let hit = 0;
  for (const x of q) if (t.has(x)) hit++;
  return hit / q.size;
}

function minmax(arr: number[]): number[] {
  if (!arr.length) return arr;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of arr) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo < 1e-9) return arr.map(() => 0.5);
  return arr.map((v) => (v - lo) / (hi - lo));
}

export class MockTypeahead {
  readonly texts: string[];
  private lower: string[];
  private content: string[];
  private contentSets: Set<string>[];

  constructor(texts: string[]) {
    const seen = new Set<string>();
    this.texts = [];
    for (const t of texts) {
      const s = (t ?? "").trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      this.texts.push(s);
    }
    this.lower = this.texts.map((t) => t.toLowerCase());
    this.content = this.texts.map(contentString);
    this.contentSets = this.texts.map((t) => new Set(contentTokens(t)));
  }

  suggest(query: string, opts: SuggestOptions = {}): Suggestion[] {
    const q = (query ?? "").trim();
    if (!q) return [];

    const k = Math.max(1, Math.min(opts.k ?? 8, this.texts.length));
    const mode = opts.mode ?? "balanced";
    const tauFinal = opts.finalThreshold ?? null;
    const qLower = q.toLowerCase();
    const qContent = contentString(q);
    const qToks = new Set(contentTokens(q));

    const lexRaw: number[] = [];
    const semRaw: number[] = [];
    const prefix: number[] = [];
    const contains: number[] = [];

    for (let i = 0; i < this.texts.length; i++) {
      const tl = this.lower[i];
      const tc = this.content[i];
      const tset = this.contentSets[i];

      const fuzzy = 0.55 * dice(qContent, tc) + 0.45 * dice(qLower, tl);
      const pref = tl.startsWith(qLower) ? 1 : 0;
      let cont = 0;
      if (tl.includes(qLower)) cont = 1;
      else if (qToks.size && [...qToks].every((t) => tset.has(t))) cont = 1;
      else if (qToks.size) {
        const long = [...qToks].filter((t) => t.length >= 3);
        if (long.length) {
          const hits = long.filter((t) => tset.has(t)).length;
          const r = hits / long.length;
          if (r >= 1) cont = 1;
          else if (r >= 0.67) cont = 0.5;
        }
      }

      lexRaw.push(Math.min(1, fuzzy + 0.15 * pref));
      semRaw.push(tokenOverlap(qToks, tset)); // mock “semantic”
      prefix.push(pref);
      contains.push(cont);
    }

    const lexN = minmax(lexRaw);
    const semN = minmax(semRaw);
    const alpha =
      mode === "semantic_first"
        ? q.length < 3
          ? 0.3
          : 0.85
        : 0.7 * Math.min(q.length / 6, 1);

    const scored: { i: number; final: number; lex: number; sem: number; boost: number }[] =
      [];

    for (let i = 0; i < this.texts.length; i++) {
      let final: number;
      const boost = Math.max(prefix[i], Math.min(contains[i], 1));
      if (mode === "semantic_first" && q.length >= 3) {
        const base = 0.92 * semN[i] + 0.08 * lexN[i];
        final = 0.75 * base + 0.2 * boost;
      } else {
        const base = (1 - alpha) * lexN[i] + alpha * semN[i];
        final = 0.82 * base + 0.12 * Math.min(contains[i], 1) + 0.06 * prefix[i];
      }
      final = Math.max(0, Math.min(1, final));
      if (tauFinal != null && final < tauFinal && boost < 1) continue;
      scored.push({ i, final, lex: lexRaw[i], sem: semRaw[i], boost });
    }

    scored.sort((a, b) => {
      if (mode === "semantic_first" && q.length >= 3 && b.boost !== a.boost) {
        return b.boost - a.boost;
      }
      return b.final - a.final;
    });

    return scored.slice(0, k).map((s) => ({
      text: this.texts[s.i],
      score: s.final,
      lexical: s.lex,
      semantic: s.sem,
      source: "catalog" as const,
    }));
  }

  hasExact(query: string): string | null {
    const n = query.trim().toLowerCase();
    if (!n) return null;
    return this.texts.find((t) => t.toLowerCase() === n) ?? null;
  }
}

/** Build dropdown rows: free-text first, then catalog hits. */
export function buildOptions(
  engine: MockTypeahead,
  query: string,
  opts?: SuggestOptions,
): Suggestion[] {
  const q = query.trim();
  if (!q) return [];

  const exact = engine.hasExact(q);
  const hits = engine.suggest(q, opts).filter((h) => h.text.toLowerCase() !== q.toLowerCase());

  const head: Suggestion = exact
    ? {
        text: exact,
        score: 1,
        lexical: 1,
        semantic: 1,
        source: "catalog",
      }
    : {
        text: q,
        score: 1,
        lexical: 1,
        semantic: 1,
        source: "free",
      };

  return [head, ...hits];
}
