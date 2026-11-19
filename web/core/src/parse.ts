import { SPEC } from "./spec";
import type { Finding, FindingsDoc } from "./types";

export interface ParseResult { ok: boolean; doc: FindingsDoc; errors: string[]; raw: string }

/** Tolerant JSON parse + strict validation of the compact schema. No retry on failure. */
export function parseFindings(raw: string): ParseResult {
  const errors: string[] = [];
  let s = raw.replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return { ok: false, doc: { f: [] }, errors: ["no JSON object"], raw };
  s = s.slice(a, b + 1);
  let obj: unknown;
  try { obj = JSON.parse(s); } catch { return { ok: false, doc: { f: [] }, errors: ["invalid JSON"], raw }; }
  const arr = (obj as { f?: unknown })?.f;
  if (!Array.isArray(arr)) return { ok: false, doc: { f: [] }, errors: ["missing f array"], raw };
  const f: Finding[] = [];
  arr.forEach((x: any, i: number) => {
    const e: string[] = [];
    if (!x || typeof x !== "object") { errors.push(`f[${i}]: not an object`); return; }
    if (!SPEC.enums.comp.includes(x.comp)) e.push("comp");
    if (!SPEC.enums.cls.includes(x.cls)) e.push("cls");
    if (typeof x.rule !== "string") e.push("rule");
    if (typeof x.text !== "string" || !x.text.trim()) e.push("text");
    if (x.loc != null && typeof x.loc !== "string") e.push("loc");
    if (x.ask != null && typeof x.ask !== "string") e.push("ask");
    if (e.length) { errors.push(`f[${i}]: bad ${e.join(",")}`); return; }
    f.push({ comp: x.comp, loc: (x.loc ?? "").trim(), cls: x.cls, rule: x.rule.trim(), text: x.text.trim(), ask: x.ask && x.ask.trim() ? x.ask.trim() : null });
  });
  if (f.length > SPEC.maxFindings) { errors.push(`more than ${SPEC.maxFindings} findings; extra dropped`); f.length = SPEC.maxFindings; }
  return { ok: errors.length === 0, doc: { f }, errors, raw };
}
