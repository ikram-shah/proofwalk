import { useState } from "react";
import { capture, SPEC } from "@riserscribe/core";
import { getProvider } from "./ai";

/** /try?eval=1 — runs the 50 eval notes ONLY_ON_DEVICE (Chrome built-in model) and downloads runner-format JSON for eval/results/device/. */
export default function EvalWeb() {
  const [log, setLog] = useState("Needs live config with VITE_HYBRID_ON_DEVICE=true in Chrome with the built-in model. Offline builds run on MOCK (useful only as a dry run).");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const { provider } = await getProvider();
    const notes = (await (await fetch("/eval-notes.jsonl")).text()).trim().split("\n").map((l) => JSON.parse(l));
    const perNote = []; let model = "unknown";
    for (const [i, n] of notes.entries()) {
      const r = await capture({ note: n.note, context: n.context, provider, mode: "ONLY_ON_DEVICE" });
      if (r.inference) model = r.inference.modelId;
      perNote.push({ id: n.id, origin: n.origin, schemaValid: r.schemaValid, latencyMs: r.inference?.latencyMs ?? null, source: r.inference?.source ?? "NONE", error: r.error,
        predictions: r.findings.map((f) => ({ comp: f.comp, modelClass: f.modelClass, finalClass: f.finalClass, rule: f.rule, label: f.confidence.label, ruleVerified: f.confidence.checks.ruleVerified, fromGuard: f.fromGuard })) });
      setLog(`${i + 1}/${notes.length} ${n.id}: ${r.inference?.source ?? r.error}`);
      await new Promise((s) => setTimeout(s, 1500));
    }
    const doc = { provider: "device", platform: "web", model, promptVersion: SPEC.promptVersion, rulePackVersion: SPEC.rulePackVersion, generatedAt: new Date().toISOString(), notes: perNote.length, perNote };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: "application/json" })); a.download = "web-device-eval.json"; a.click();
    setBusy(false); setLog((l) => l + "\nDone. Save the file into eval/results/device/ and run npm run eval:table.");
  }
  return <main className="stack"><h1>Eval (on-device, web)</h1><pre className="mono small" style={{ whiteSpace: "pre-wrap" }}>{log}</pre><button className="primary" disabled={busy} onClick={run}>{busy ? "Running…" : "Run 50 notes"}</button></main>;
}
