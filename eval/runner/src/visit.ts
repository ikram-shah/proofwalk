// Eval V: the cloud task. Scores the one visit report per bridge on eval/visits/visits.jsonl (built by
// eval/datagen/build-visits.mjs) against planted gold: trend per part (including a crack that widens inside one
// condition state), which links between parts are real, which repair comes first, and whether a Severe part is NOW.
// npm run visit -w eval/runner -- --provider code|firebase [--model NAME] [--no-write]
// code runs offline (draftVisit, the report the app writes when there is no model). firebase makes one cloud call per
// visit (96 calls), caches every answer in eval/cache/visit-<model>/, and needs web/app/.env.local like the other cloud runs.
import fs from "node:fs";
import path from "node:path";
import { draftVisit, parseVisit, recordPayload, sha256, visitHistory, RC_DEFAULTS, type VisitReport, type InferenceProvider } from "@elementcall/core";
import { EVAL, RESULTS } from "./data";

interface Visit {
  id: string; type: string; why: string;
  bridge: { structureId: string; name: string; elements: { id: string; totalQty: number }[]; record: Record<string, string> };
  calls: { elementId: string; cs: number | null; q: number | null; unit: string; defect: string | null; location: string | null; note: string }[];
  history: { elementId: string; year: number; cs: number; qty: number; defect: string | null; note: string }[];
  gold: { dirs: Record<string, string>; links: [string, string][]; top: string | null; now: string[]; creep: string[] };
}
export interface VisitScore { id: string; type: string; ok: boolean; dirsRight: number; dirsTotal: number; creepFound: number; creepTotal: number; linkTp: number; linkFp: number; linkFn: number; linksExact: boolean; top: boolean | null; now: boolean | null; ms: number | null }

/** Score one report against the planted gold. A link counts as the pair (cause, part); order inside elements[] after the first doesn't matter. */
export function scoreVisit(v: Visit, rep: VisitReport | null, ms: number | null = null): VisitScore {
  const dir = new Map((rep?.changes ?? []).map((c) => [c.elementId, c.dir]));
  const eids = Object.keys(v.gold.dirs);
  const pred = new Set((rep?.links ?? []).flatMap((l) => l.elements.slice(1).map((e) => `${l.elements[0]}>${e}`)));
  const gold = new Set(v.gold.links.map(([a, b]) => `${a}>${b}`));
  const tp = [...pred].filter((x) => gold.has(x)).length;
  const first = rep?.repairs[0]?.elementId ?? null;
  return {
    id: v.id, type: v.type, ok: !!rep, ms,
    // A part the report leaves out of changes counts as SAME (the report only has to mention what moved).
    dirsRight: eids.filter((e) => (dir.get(e) ?? "SAME") === v.gold.dirs[e]).length, dirsTotal: eids.length,
    creepFound: v.gold.creep.filter((e) => dir.get(e) === "WORSE").length, creepTotal: v.gold.creep.length,
    linkTp: tp, linkFp: pred.size - tp, linkFn: gold.size - tp, linksExact: tp === gold.size && pred.size === gold.size,
    top: v.gold.top === null ? null : first === v.gold.top,
    now: v.gold.now.length ? v.gold.now.every((e) => rep?.repairs.some((r) => r.elementId === e && r.when === "NOW")) : null,
  };
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");
export function summarize(rows: VisitScore[]) {
  const sum = (f: (r: VisitScore) => number) => rows.reduce((a, r) => a + f(r), 0);
  const tops = rows.filter((r) => r.top !== null); const nows = rows.filter((r) => r.now !== null);
  const tp = sum((r) => r.linkTp), fp = sum((r) => r.linkFp), fn = sum((r) => r.linkFn);
  return {
    visits: rows.length, unreadable: rows.filter((r) => !r.ok).length,
    trend: { right: sum((r) => r.dirsRight), total: sum((r) => r.dirsTotal), pct: pct(sum((r) => r.dirsRight), sum((r) => r.dirsTotal)) },
    creep: { found: sum((r) => r.creepFound), total: sum((r) => r.creepTotal), pct: pct(sum((r) => r.creepFound), sum((r) => r.creepTotal)) },
    links: { tp, fp, fn, precision: pct(tp, tp + fp), recall: pct(tp, tp + fn), exactVisits: pct(rows.filter((r) => r.linksExact).length, rows.length) },
    topRepair: { right: tops.filter((r) => r.top).length, total: tops.length, pct: pct(tops.filter((r) => r.top).length, tops.length) },
    severeNow: { right: nows.filter((r) => r.now).length, total: nows.length },
    byType: Object.fromEntries([...new Set(rows.map((r) => r.type))].map((t) => {
      const x = rows.filter((r) => r.type === t);
      return [t, { visits: x.length, linksExact: x.filter((r) => r.linksExact).length, topRight: x.filter((r) => r.top).length, topTotal: x.filter((r) => r.top !== null).length,
        trendRight: x.reduce((a, r) => a + r.dirsRight, 0), trendTotal: x.reduce((a, r) => a + r.dirsTotal, 0) }];
    })),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const system = opt("provider") ?? "code";
  const write = !args.includes("--no-write");
  const visits: Visit[] = fs.readFileSync(path.join(EVAL, "visits/visits.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  let model = "code";
  let provider: InferenceProvider | null = null;
  if (system === "firebase") {
    const { firebase } = await import("./cloudprov");
    model = opt("model") ?? RC_DEFAULTS.model_routine;
    provider = await firebase(model);
  }
  const rows: VisitScore[] = [];
  let failed = 0;
  for (const v of visits) {
    if (!provider) { rows.push(scoreVisit(v, draftVisit("bridge", v.calls, v.history, []))); continue; }
    const payload = recordPayload("bridge", v.bridge, v.calls.map((c) => ({ pack: "bridge", elementId: c.elementId, defect: c.defect, cs: c.cs, q: c.q, unit: c.unit, location: c.location, photo: false, source: "ON_DEVICE", note: c.note })), visitHistory(v.history));
    const dir = path.join(EVAL, "cache", `visit-${model}`); fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, sha256(model + "\n" + String(payload)) + ".json");
    let res: { json: string; latencyMs: number } | null = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
    if (!res) {
      // Free-tier pacing, as in the other cloud runs.
      await new Promise((ok) => setTimeout(ok, Number(process.env.EVAL_CLOUD_GAP_MS ?? 4500)));
      try { const r = await provider.cloud(payload, "RECORD"); res = { json: r.json, latencyMs: r.latencyMs }; fs.writeFileSync(f, JSON.stringify(res)); }
      catch (e) {
        const m = String((e as Error).message); console.error(v.id, m.slice(0, 160)); failed++;
        // A rate or quota limit: stop at once, keep the cached answers, write nothing (a rerun resumes from the cache).
        if (/429|quota|RESOURCE_EXHAUSTED|PerDay|per day/i.test(m)) { console.error(`Stopped at ${v.id}: rate or quota limit. ${rows.length} visits done and cached; no result written.`); process.exitCode = 2; return; }
      }
    }
    rows.push(scoreVisit(v, res ? parseVisit(res.json).report : null, res?.latencyMs ?? null));
  }
  const out = { system, model, generatedAt: new Date().toISOString(), summary: summarize(rows), rows };
  console.log(JSON.stringify(out.summary, null, 1));
  // A failed call would score as a report that says nothing; never write a result that mixes those in.
  if (write && failed) { console.error(`${failed} calls failed; no result written. Rerun to retry them (answers so far are cached).`); process.exitCode = 2; return; }
  if (write) {
    const dir = path.join(RESULTS, "visit"); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${system === "firebase" ? model : "code"}.json`), JSON.stringify(out, null, 1) + "\n");
  }
}
await main();
