import fs from "node:fs";
import path from "node:path";
import type { CardInput } from "@elementcall/core";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
export const EVAL = path.join(ROOT, "eval");
export const RESULTS = path.join(EVAL, "results");

interface Note { id: string; pack: string; card: CardInput; note: string; cs: number; defect: string | null; cell: string; hard: boolean; remove: { id: number; text: string }[]; origin: string }
/** Eval D variant: one required evidence item deleted from a note. */
interface Variant { id: string; base: string; pack: string; card: CardInput; note: string; removed: number }

const jsonl = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Seed notes (committed, hand-written) plus the cloud-generated set when present (eval/notes/generated.jsonl). */
export function loadNotes(set: "seed" | "all" = "all"): Note[] {
  const seed = jsonl(path.join(EVAL, "notes/seed.jsonl")) as Note[];
  return set === "seed" ? seed : [...seed, ...(jsonl(path.join(EVAL, "notes/generated.jsonl")) as Note[])];
}
export function variants(notes: Note[]): Variant[] {
  return notes.flatMap((n) => n.remove.map((r, k) => ({ id: `${n.id}-D${k + 1}`, base: n.id, pack: n.pack, card: n.card, note: n.note.replace(r.text, "").replace(/\s+,/g, ",").trim(), removed: r.id })));
}
/** App Check is enforced on AI Logic. Node can't attest, so cloud runs send a registered debug token from APPCHECK_DEBUG_TOKEN (env only, never in git). */
export async function appCheckDebug(app: import("firebase/app").FirebaseApp): Promise<void> {
  const token = process.env.APPCHECK_DEBUG_TOKEN;
  if (!token) { console.warn("APPCHECK_DEBUG_TOKEN not set: cloud calls will be rejected while App Check is enforced"); return; }
  const { apiKey, projectId, appId } = app.options;
  // Preflight: one exchange with the same token, so a bad config or unregistered token fails here with the server's reason.
  const r = await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${projectId}/apps/${appId}:exchangeDebugToken?key=${apiKey}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debug_token: token }) });
  if (!r.ok) {
    const msg = ((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? r.statusText;
    const hint = r.status === 403 ? "register this token under App Check > Apps > the web app > Manage debug tokens" : "check VITE_FB_API_KEY and VITE_FB_APP_ID (the web app's values, no quotes)";
    throw new Error(`App Check debug token exchange failed: HTTP ${r.status} ${msg}. ${hint}`);
  }
  (globalThis as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = token;
  const { initializeAppCheck, CustomProvider } = await import("firebase/app-check");
  initializeAppCheck(app, { provider: new CustomProvider({ getToken: () => Promise.reject(new Error("debug token only")) }), isTokenAutoRefreshEnabled: false });
}

/** web/app/.env.local, or the file in EVAL_ENV_FILE. Strips quotes the way Vite does, so `KEY="value"` works in both. */
export function readEnvLocal(): Record<string, string> | null {
  const f = process.env.EVAL_ENV_FILE ?? path.join(ROOT, "web/app/.env.local");
  if (!fs.existsSync(f)) return null;
  const unquote = (v: string) => v.replace(/^(['"])(.*)\1$/, "$2");
  return Object.fromEntries(fs.readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).replace(/^export\s+/, "").trim(), unquote(l.slice(l.indexOf("=") + 1).trim())]));
}
