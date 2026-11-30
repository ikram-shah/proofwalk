// Every eval number on the web comes from here, and this reads the result files the eval runner writes. Nothing is typed by hand.
// - eval/results/v2/rescore-test.json (`npm run rescore -w eval/runner -- --split test`): today's code rules, with the
//   shorthand rule, re-run offline on the stored model answers. These are the headline rows, the same as headline.md.
// - eval/results/v2/summary.json (`npm run reportv2 -w eval/runner`): the rows as run. Times, missing detail and the
//   keyword baseline come from here, and the phone's as-run row is kept as a labelled note.
// Intervals use the same Wilson formula as eval/runner/src/stats.ts.
import summary from "../../../eval/results/v2/summary.json";
import rescore from "../../../eval/results/v2/rescore-test.json";

type Lab = { n: number; k: number };
type Sys = { n: number; k: number; sevN: number; sevK: number; cs4N: number; cs4K: number; over: number; under: number; p50: number | null; p95: number | null; dN: number; dK: number; invalid: number; labels?: Record<string, Lab> };
type Routed = { n: number; k: number; sevN: number; sevK: number; cloudNotes: number };
const test = summary.splits.test as unknown as Record<string, Sys | Routed>;
const dev = summary.splits.dev as unknown as Record<string, Sys | Routed>;
/** Today's code rules on the same stored answers (fields as in summary.json; times and missing detail are not re-run). */
const now = rescore as unknown as Record<string, Partial<Sys> & Routed>;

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
/** A headline row: ratings from today's code rules (rescore-test.json), time and missing detail as run unless re-scored. */
function cur(key: string, name: string, short: string, where: Row["where"]): Row {
  const r = sys(key, name, short, where), s = now[key];
  return { ...r, exact: rate(s.k, s.n), severe: rate(s.sevK, s.sevN), missing: s.dN ? rate(s.dK!, s.dN) : r.missing, over: s.over ?? r.over, under: s.under ?? r.under };
}
function routed(cloud: string): Row {
  const s = now[`phoneFirst_${cloud}`];
  return { key: `phoneFirst_${cloud}`, name: "Phone first, cloud where the phone had no usable answer (simulated)", short: "Phone + cloud (sim.)", where: "both",
    exact: rate(s.k, s.n), severe: rate(s.sevK, s.sevN), missing: null, p50: null, over: null, under: null, toCloud: s.cloudNotes };
}

/** Held-out test split, the headline. The dev split tuned prompts and rules, so it is never the headline. */
export const EVAL = {
  generatedAt: summary.generatedAt,
  n: (test.code as Sys).n,
  devN: (dev.code as Sys).n,
  keyword: sys("keyword", "Keyword rules (baseline)", "Keyword rules", "code"),
  code: cur("code", "Code layer alone, no model", "Code alone", "code"),
  phone: cur("apple-on-device", "iPhone 17 on-device model + code", "Phone", "phone"),
  routed: routed("gemini-3.5-flash-lite"),
  cloud: cur("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite (cloud) + code", "Cloud", "cloud"),
  cloud31: cur("gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite (cloud) + code", "Cloud 3.1", "cloud"),
  phoneLabels: now["apple-on-device"].labels!,
  /** The phone exactly as it ran on the iPhone (Nov 25 build, before the shorthand rule). Shown as a note, not the headline. */
  phoneAsRun: sys("apple-on-device", "iPhone 17 on-device model + code, as run", "Phone, as run", "phone"),
  /** Held-out notes the phone's own model answered, as run (summary.json onDeviceOk); code rated the rest, which its safety filter refused. */
  phoneAnswered: { k: (test["apple-on-device"] as Sys & { onDeviceOk: number }).onDeviceOk, n: (test["apple-on-device"] as Sys).n },
};
/** Rows in the order a reader compares them: baseline, code, the phone, phone with cloud fallback, the cloud. */
export const ROWS: Row[] = [EVAL.keyword, EVAL.code, EVAL.phone, EVAL.routed, EVAL.cloud, EVAL.cloud31];
