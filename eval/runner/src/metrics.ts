// Metrics shared by the runner and the table generator. Device exports carry raw per-note outputs only.
export interface Pred { comp: string; modelClass: string | null; finalClass: string; rule: string; label: string; ruleVerified: boolean; fromGuard: boolean }
export interface NoteRun { id: string; origin: string; predictions: Pred[]; schemaValid: boolean | null; latencyMs: number | null; source: string; error?: string }
export interface Expected { comp: string; cls: string; rule: string; guard: string }
export interface Note { id: string; origin: string; note: string; context: any; expected: Expected[] }

const pct = (n: number, d: number) => (d === 0 ? null : Math.round((1000 * n) / d) / 10);
const q = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };

function match(exp: Expected[], preds: Pred[]) {
  const used = new Set<number>();
  return exp.map((e) => { const i = preds.findIndex((p, k) => !used.has(k) && p.comp === e.comp); if (i >= 0) used.add(i); return i >= 0 ? preds[i] : null; });
}

export function computeMetrics(notes: Note[], runs: NoteRun[]) {
  const byId = new Map(runs.map((r) => [r.id, r]));
  const out: Record<string, number | null | Record<string, number>> = {};
  let schemaOk = 0, schemaN = 0, clsOk = { real_derived: 0, synthetic: 0 }, clsN = { real_derived: 0, synthetic: 0 };
  let impN = 0, impOff = 0, impOn = 0, preds = 0, ruleOk = 0, emptyN = 0, emptyOk = 0;
  const lat: number[] = []; const src: Record<string, number> = {};
  for (const n of notes) {
    const r = byId.get(n.id); if (!r) continue;
    if (r.schemaValid !== null) { schemaN++; if (r.schemaValid) schemaOk++; }
    if (r.latencyMs != null) lat.push(r.latencyMs);
    src[r.source] = (src[r.source] ?? 0) + 1;
    const real = r.predictions.filter((p) => !p.fromGuard);
    preds += real.length; ruleOk += real.filter((p) => p.ruleVerified).length;
    if (n.expected.length === 0) { emptyN++; if (!r.predictions.some((p) => p.finalClass !== "observation")) emptyOk++; continue; }
    const m = match(n.expected, r.predictions);
    n.expected.forEach((e, i) => {
      const o = n.origin as "real_derived" | "synthetic"; clsN[o]++;
      if (m[i] && m[i]!.finalClass === e.cls) clsOk[o]++;
      if (e.cls === "impairment") { impN++; if (m[i]?.modelClass === "impairment") impOff++; if (m[i]?.finalClass === "impairment" || r.predictions.some((p) => p.fromGuard && p.finalClass === "impairment")) impOn++; }
    });
  }
  out.schemaValidity = pct(schemaOk, schemaN);
  out.classAccuracy = pct(clsOk.real_derived + clsOk.synthetic, clsN.real_derived + clsN.synthetic);
  out.classAccuracyReal = pct(clsOk.real_derived, clsN.real_derived);
  out.classAccuracySynthetic = pct(clsOk.synthetic, clsN.synthetic);
  out.noFindingNotesCorrect = pct(emptyOk, emptyN);
  out.impairmentRecallGuardOff = pct(impOff, impN);
  out.impairmentRecallGuardOn = pct(impOn, impN);
  out.ruleVerifiedRate = pct(ruleOk, preds);
  out.latencyP50 = q(lat, 0.5); out.latencyP95 = q(lat, 0.95);
  out.calls = src;
  return out;
}

export interface StressCase { id: string; category: string; truth: string; note: string }
export function guardMetrics(cases: StressCase[], stateOf: (note: string) => string) {
  const r = cases.map((c) => ({ ...c, state: stateOf(c.note) }));
  const of = (cat: string[]) => r.filter((x) => cat.includes(x.category));
  const trig = of(["active"]); const neg = of(["restored", "negated", "exception"]); const near = of(["nearmiss"]);
  const para = of(["paraphrase"]); const held = of(["paraphrase_heldout"]);
  return {
    cases: r.length,
    triggerRecall: pct(trig.filter((x) => x.state === "ACTIVE").length, trig.length),
    falsePositiveRate: pct(neg.filter((x) => x.state === "ACTIVE" || x.state === "AMBIGUOUS").length, neg.length),
    nearMissToAmbiguous: pct(near.filter((x) => x.state === "AMBIGUOUS").length, near.length),
    paraphraseRecall: pct(para.filter((x) => x.state === "ACTIVE").length, para.length),
    heldOutParaphraseRecall: pct(held.filter((x) => x.state === "ACTIVE").length, held.length),
    misses: r.filter((x) => (x.truth === "IMPAIRMENT" && x.state !== "ACTIVE") || (x.truth === "NOT_IMPAIRMENT" && (x.state === "ACTIVE" || x.state === "AMBIGUOUS")) || (x.truth === "UNCERTAIN" && x.state !== "AMBIGUOUS")).map((x) => `${x.id}:${x.state}`),
  };
}
