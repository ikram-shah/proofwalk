// The v2 eval set (eval/notes/v2.jsonl) as the runners see it: notes of a split, their missing-evidence (D) variants, blind ambiguity flags.
import fs from "node:fs";
import path from "node:path";
import { EVAL } from "./data";

export interface Note { id: string; pack: string; card: any; note: string; cs: number; defect: string | null; hard: boolean; hardType: string | null; split: string; remove: { id: number; text: string }[] }
export interface Variant { id: string; base: Note; note: string; removed: number }
export type Split = "test" | "dev" | "all";

export const jsonl = (f: string) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
export const blind = new Map<string, { ambiguous: boolean }>((jsonl(path.join(EVAL, "notes/v2.blind.jsonl")) as any[]).map((b) => [b.id, b]));

/** Notes of a split sorted by id (optionally the first N), and one D variant per removable evidence span. */
export function loadV2(split: Split, subset: number | null = null): { notes: Note[]; variants: Variant[] } {
  let notes = (jsonl(path.join(EVAL, "notes/v2.jsonl")) as Note[]).filter((n) => split === "all" || n.split === split).sort((a, b) => a.id.localeCompare(b.id));
  if (subset) notes = notes.slice(0, subset);
  const variants = notes.flatMap((n) => n.remove.map((r) => ({ id: `${n.id}-D`, base: n, note: n.note.replace(r.text, "").replace(/\s+,/g, ",").trim(), removed: r.id })));
  return { notes, variants };
}

/** The model's own answer, before the code layer's floors: what the model alone would have said. */
export const rawCall = (t: string): { d?: string; cs?: number } | null => { try { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } };
