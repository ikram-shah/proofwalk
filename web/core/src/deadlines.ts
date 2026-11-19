import { DEADLINES, SPEC } from "./spec";
import type { Cls } from "./types";

export type Tag = "RED" | "YELLOW" | "NONE";
export interface Notice { dueAt: string; text: string; status?: "REQUIRED_IF_UNCORRECTED" | "NOT_REQUIRED" }
export interface Deadlines { supported: boolean; class: Cls; tag: Tag; owner: Notice | null; ahj: Notice | null; cite: string | null }

interface Row { tag: Tag; ownerHours: number | null; ownerText: string | null; ahjHours: number | null; ahjText: string | null; cite: string | null }
const H = 3600 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

/** Owner and AHJ deadlines from code, never from a model (section 7.8). */
export function deadlines(cls: Cls, jurisdiction: string, foundAt: string, correctedAt: string | null = null): Deadlines {
  const table = (DEADLINES as unknown as Record<string, Record<Cls, Row>>)[jurisdiction];
  const tag = (DEADLINES.defaultTags as Record<Cls, Tag>)[cls];
  if (!table || !(SPEC.jurisdictions as string[]).includes(jurisdiction)) return { supported: false, class: cls, tag, owner: null, ahj: null, cite: null };
  const row = table[cls];
  const t0 = Date.parse(foundAt);
  const owner = row.ownerHours == null ? null : { dueAt: iso(t0 + row.ownerHours * H), text: row.ownerText ?? "" };
  let ahj: Notice | null = null;
  if (row.ahjHours != null) {
    const due = t0 + row.ahjHours * H;
    const fixed = correctedAt != null && Date.parse(correctedAt) <= due;
    ahj = { dueAt: iso(due), text: row.ahjText ?? "", status: fixed ? "NOT_REQUIRED" : "REQUIRED_IF_UNCORRECTED" };
  }
  return { supported: true, class: cls, tag: row.tag, owner, ahj, cite: row.cite };
}

const earlier = (a: Notice | null, b: Notice | null): Notice | null => {
  if (!a) return b; if (!b) return a;
  return Date.parse(a.dueAt) <= Date.parse(b.dueAt) ? a : b;
};
const SEV: Record<Cls, number> = { observation: 0, noncritical: 1, critical: 2, impairment: 3 };

/** Escalation adds deadlines but never resets or extends a clock (D11). */
export function escalate(existing: Deadlines, newClass: Cls, jurisdiction: string, foundAt: string, correctedAt: string | null = null): Deadlines {
  if (SEV[newClass] <= SEV[existing.class]) return existing;
  const next = deadlines(newClass, jurisdiction, foundAt, correctedAt);
  return { ...next, owner: earlier(existing.owner, next.owner), ahj: earlier(existing.ahj, next.ahj) };
}

/** Countdown text for the impairment clock, e.g. 71:59:59. */
export function countdown(dueAt: string, now: string): string {
  let s = Math.max(0, Math.floor((Date.parse(dueAt) - Date.parse(now)) / 1000));
  const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
