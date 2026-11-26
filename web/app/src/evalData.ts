// Every eval number on the web comes from here, and this reads the result file the eval runner writes
// (eval/results/v2/summary.json, `npm run reportv2 -w eval/runner`). Nothing is typed by hand.
// Intervals use the same Wilson formula as eval/runner/src/stats.ts.
import summary from "../../../eval/results/v2/summary.json";

type Lab = { n: number; k: number };
type Sys = { n: number; k: number; sevN: number; sevK: number; cs4N: number; cs4K: number; over: number; under: number; p50: number | null; p95: number | null; dN: number; dK: number; invalid: number; labels?: Record<string, Lab> };
type Routed = { n: number; k: number; sevN: number; sevK: number; cloudNotes: number };
const test = summary.splits.test as unknown as Record<string, Sys | Routed>;
const dev = summary.splits.dev as unknown as Record<string, Sys | Routed>;

export function wilson(k: number, n: number, z = 1.959964): [number, number] {
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export interface Rate { k: number; n: number; v: number; lo: number; hi: number }
const rate = (k: number, n: number): Rate => { const [lo, hi] = wilson(k, n); return { k, n, v: k / n, lo, hi }; };

export interface Row {
  key: string; name: string; short: string; where: "phone" | "cloud" | "both" | "code";
  exact: Rate; severe: Rate; missing: Rate | null; p50: number | null; over: number | null; under: number | null; toCloud?: number;
}
function sys(key: string, name: string, short: string, where: Row["where"], split = test): Row {
  const s = split[key] as Sys;
  return { key, name, short, where, exact: rate(s.k, s.n), severe: rate(s.sevK, s.sevN), missing: s.dN ? rate(s.dK, s.dN) : null, p50: s.p50, over: s.over, under: s.under };
}
function routed(cloud: string): Row {
  const s = test[`phoneFirst_${cloud}`] as Routed;
  return { key: `phoneFirst_${cloud}`, name: "Phone first, cloud where the phone had no usable answer (simulated)", short: "Phone + cloud (sim.)", where: "both",
    exact: rate(s.k, s.n), severe: rate(s.sevK, s.sevN), missing: null, p50: null, over: null, under: null, toCloud: s.cloudNotes };
}

/** Held-out test split, the headline. The dev split tuned prompts and rules, so it is never the headline. */
export const EVAL = {
  generatedAt: summary.generatedAt,
  n: (test.code as Sys).n,
  devN: (dev.code as Sys).n,
  keyword: sys("keyword", "Keyword rules (baseline)", "Keyword rules", "code"),
  code: sys("code", "Code layer alone, no model", "Code alone", "code"),
  phone: sys("apple-on-device", "iPhone 17 on-device model + code", "Phone", "phone"),
  routed: routed("gemini-3.5-flash-lite"),
  cloud: sys("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite (cloud) + code", "Cloud", "cloud"),
  cloud31: sys("gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite (cloud) + code", "Cloud 3.1", "cloud"),
  phoneLabels: (test["apple-on-device"] as Sys).labels!,
};
/** Rows in the order a reader compares them: baseline, code, the phone, phone with cloud fallback, the cloud. */
export const ROWS: Row[] = [EVAL.keyword, EVAL.code, EVAL.phone, EVAL.routed, EVAL.cloud, EVAL.cloud31];
