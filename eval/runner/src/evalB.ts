// Eval B (cloud only): photo -> defect type, on dacl10k (CC BY 4.0) bridge inspection images. iPhone on-device is text only, so photos are read by the cloud re-check.
// Data: download dacl10k (paper: 9,920 images / 12 classes; Hugging Face copy: 8,922 / 13) into data/raw/dacl10k/{images,annotations} (HUMAN_TODO).
// npm -w eval/runner run evalB -- --check                       counts labels in the local copy (no model)
// npm -w eval/runner run evalB -- --limit 300                   runs the cloud model (needs web/app/.env.local)
import fs from "node:fs";
import path from "node:path";
import { RC_DEFAULTS, trustedConstant, jsonObject } from "@elementcall/core";
import { ROOT, RESULTS, readEnvLocal, appCheckDebug } from "./data";

/** dacl10k labels -> the defect families the bridge pack uses. Others (graffiti, bearing, drainage, ...) are ignored. */
export const CLASS_MAP: Record<string, string> = { Crack: "cracks", ACrack: "cracks", Spalling: "spalling", ExposedRebars: "exposed_rebar", Rust: "rust", Efflorescence: "efflorescence" };
export const CLASSES = ["cracks", "spalling", "exposed_rebar", "rust", "efflorescence"];
export const PROMPT = `You review one bridge inspection photo. List which of these defect types are visible: ${CLASSES.join(", ")}. Output JSON only: {"labels":["..."]}`;

export function goldLabels(annotation: any): string[] {
  const shapes: any[] = annotation?.shapes ?? annotation?.objects ?? [];
  return [...new Set(shapes.map((s) => CLASS_MAP[s.label ?? s.classTitle]).filter(Boolean))];
}
export function perClassRecall(rows: { gold: string[]; pred: string[] }[]) {
  return Object.fromEntries(CLASSES.map((c) => { const g = rows.filter((r) => r.gold.includes(c)); return [c, { n: g.length, recall: g.length ? Math.round((1000 * g.filter((r) => r.pred.includes(c)).length) / g.length) / 1000 : null }]; }));
}

const args = process.argv.slice(2);
const dir = path.join(ROOT, "data/raw/dacl10k");
const annDir = path.join(dir, "annotations"), imgDir = path.join(dir, "images");
if (import.meta.url.endsWith(process.argv[1] ?? "") || args.length) {
  if (!fs.existsSync(annDir)) { console.error(`no ${annDir}: download dacl10k first (HUMAN_TODO E-H6)`); process.exit(2); }
  const files = fs.readdirSync(annDir).filter((f) => f.endsWith(".json"));
  const items = files.map((f) => ({ f, gold: goldLabels(JSON.parse(fs.readFileSync(path.join(annDir, f), "utf8"))) }));
  if (args.includes("--check")) {
    console.log(JSON.stringify({ annotations: files.length, perClass: Object.fromEntries(CLASSES.map((c) => [c, items.filter((i) => i.gold.includes(c)).length])) }, null, 1));
  } else {
    const env = readEnvLocal(); if (!env?.VITE_FB_API_KEY) { console.error("cloud run needs web/app/.env.local (HUMAN_TODO)"); process.exit(2); }
    const limit = Number(args[args.indexOf("--limit") + 1] ?? 300);
    const { initializeApp } = await import("firebase/app");
    const { FirebaseHybridProvider } = await import("@elementcall/core/src/providers/firebase");
    const app = initializeApp({ apiKey: env.VITE_FB_API_KEY, authDomain: env.VITE_FB_AUTH_DOMAIN, projectId: env.VITE_FB_PROJECT_ID, appId: env.VITE_FB_APP_ID }, "evalB");
    await appCheckDebug(app);
    const p = new FirebaseHybridProvider({ app, routineModel: RC_DEFAULTS.model_routine, reviewModel: RC_DEFAULTS.model_review, maxOutputTokens: 256, allowOnDevice: false });
    const rows: { id: string; gold: string[]; pred: string[] }[] = [];
    for (const it of items.filter((i) => i.gold.length).slice(0, limit)) {
      const img = fs.readdirSync(imgDir).find((x) => x.startsWith(it.f.replace(/\.json$/, "")));
      if (!img) continue;
      const res = await p.cloud(trustedConstant(PROMPT), "RECHECK", { mimeType: "image/jpeg", base64: fs.readFileSync(path.join(imgDir, img)).toString("base64") });
      const o = jsonObject(res.json) as { labels?: string[] } | null;
      rows.push({ id: it.f, gold: it.gold, pred: (o?.labels ?? []).filter((l) => CLASSES.includes(l)) });
      await new Promise((r) => setTimeout(r, 1200));
    }
    const out = { system: `cloud ${RC_DEFAULTS.model_review}`, dataset: "dacl10k (CC BY 4.0)", n: rows.length, perClass: perClassRecall(rows), rows };
    fs.mkdirSync(RESULTS, { recursive: true }); fs.writeFileSync(path.join(RESULTS, "evalB-cloud.json"), JSON.stringify(out, null, 1) + "\n");
    console.log(JSON.stringify(out.perClass));
  }
}
