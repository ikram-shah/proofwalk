import fs from "node:fs";
import path from "node:path";
import type { CardInput } from "@elementcall/core";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
export const EVAL = path.join(ROOT, "eval");
export const RESULTS = path.join(EVAL, "results");

export interface Note { id: string; pack: string; card: CardInput; note: string; cs: number; defect: string | null; cell: string; hard: boolean; remove: { id: number; text: string }[]; origin: string }
/** Eval D variant: one required evidence item deleted from a note. */
export interface Variant { id: string; base: string; pack: string; card: CardInput; note: string; removed: number }

const jsonl = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Seed notes (committed, hand-written) plus the cloud-generated set when present (eval/notes/generated.jsonl). */
export function loadNotes(set: "seed" | "all" = "all"): Note[] {
  const seed = jsonl(path.join(EVAL, "notes/seed.jsonl")) as Note[];
  return set === "seed" ? seed : [...seed, ...(jsonl(path.join(EVAL, "notes/generated.jsonl")) as Note[])];
}
export function variants(notes: Note[]): Variant[] {
  return notes.flatMap((n) => n.remove.map((r, k) => ({ id: `${n.id}-D${k + 1}`, base: n.id, pack: n.pack, card: n.card, note: n.note.replace(r.text, "").replace(/\s+,/g, ",").trim(), removed: r.id })));
}
export function readEnvLocal(): Record<string, string> | null {
  const f = path.join(ROOT, "web/app/.env.local");
  if (!fs.existsSync(f)) return null;
  return Object.fromEntries(fs.readFileSync(f, "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
}
