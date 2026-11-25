// Statistics for the v2 eval: Wilson intervals, exact McNemar, paired bootstrap, percentiles, Cohen's kappa.

/** 95% Wilson score interval for k successes in n. */
export function wilson(k: number, n: number, z = 1.959964): [number, number] | null {
  if (!n) return null;
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
const logChoose = (n: number, k: number) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i); return s; };
/** Exact two-sided McNemar test on the discordant pairs: b = only A right, c = only B right. */
export function mcnemar(b: number, c: number): { b: number; c: number; p: number } {
  const n = b + c; if (!n) return { b, c, p: 1 };
  const k = Math.min(b, c); let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return { b, c, p: Math.min(1, 2 * tail) };
}
/** Seeded PRNG so bootstrap intervals are reproducible. */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Paired bootstrap 95% interval for mean(a) - mean(b) over the same items (1 = right, 0 = wrong). */
export function pairedBootstrap(a: number[], b: number[], iters = 10000, seed = 7): [number, number] {
  const r = rng(seed), n = a.length, diffs: number[] = [];
  for (let it = 0; it < iters; it++) { let s = 0; for (let i = 0; i < n; i++) { const j = Math.floor(r() * n); s += a[j] - b[j]; } diffs.push(s / n); }
  diffs.sort((x, y) => x - y);
  return [diffs[Math.floor(0.025 * iters)], diffs[Math.floor(0.975 * iters)]];
}
export function percentile(xs: number[], q: number): number | null {
  if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}
/** Cohen's kappa for two label lists (unweighted). */
export function kappa<T>(a: T[], b: T[]): number {
  const n = a.length; const cats = [...new Set([...a, ...b])];
  const po = a.filter((x, i) => x === b[i]).length / n;
  const pe = cats.reduce((s, c) => s + (a.filter((x) => x === c).length / n) * (b.filter((x) => x === c).length / n), 0);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}
