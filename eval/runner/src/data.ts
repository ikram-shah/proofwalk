import fs from "node:fs";
import path from "node:path";
import type { Note, StressCase } from "./metrics";
export const ROOT = path.resolve(__dirname, "../../..");
export const EVAL = path.join(ROOT, "eval");
const jsonl = <T>(p: string): T[] => fs.readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
export const loadNotes = () => jsonl<Note>(path.join(EVAL, "notes/notes.jsonl"));
export const loadStress = () => jsonl<StressCase>(path.join(EVAL, "guard-stress/cases.jsonl"));
export function readEnvLocal(): Record<string, string> | null {
  const p = path.join(ROOT, "web/app/.env.local");
  if (!fs.existsSync(p)) return null;
  const env: Record<string, string> = {};
  for (const l of fs.readFileSync(p, "utf8").split("\n")) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  return env;
}
