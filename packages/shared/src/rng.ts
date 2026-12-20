/**
 * Deterministic Seeded PRNG (Mulberry32 + FNV-1a named stream derivation).
 * Zero Math.random() allowed anywhere in game core, combat, economy, or AI.
 */

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deriveSeed(baseSeed: number, ...keys: Array<string | number>): number {
  const joined = [String(baseSeed >>> 0), ...keys.map(String)].join('|');
  return fnv1a32(joined) || 0x9e3779b9;
}

export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x6d2b79f5;
  }

  /** Returns float in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Deterministic boolean with probability p. */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  /** Pick one element uniformly from non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called on empty array');
    }
    return items[Math.floor(this.next() * items.length)];
  }

  /** Weighted pick given positive weights. */
  weightedPick<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] > 0) total += weights[i];
    }
    if (total <= 0 || items.length === 0) {
      throw new Error('SeededRng.weightedPick called with non-positive weights');
    }
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      const w = weights[i] > 0 ? weights[i] : 0;
      if (roll < w) return items[i];
      roll -= w;
    }
    return items[items.length - 1];
  }

  /** Fisher-Yates in-place shuffle returning a new array. */
  shuffle<T>(items: readonly T[]): T[] {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /** Create an isolated child stream without mutating parent stream order. */
  fork(...keys: Array<string | number>): SeededRng {
    return new SeededRng(deriveSeed(this.state, ...keys));
  }
}

export function canonicalHash(obj: unknown): string {
  const serialize = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e5) / 1e5) : '0';
    if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(serialize).join(',') + ']';
    if (typeof v === 'object') {
      const rec = v as Record<string, unknown>;
      const keys = Object.keys(rec).sort();
      return '{' + keys.map((k) => JSON.stringify(k) + ':' + serialize(rec[k])).join(',') + '}';
    }
    return 'null';
  };
  const s = serialize(obj);
  const h1 = fnv1a32(s);
  const h2 = fnv1a32('salt|' + s + '|' + s.length);
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
