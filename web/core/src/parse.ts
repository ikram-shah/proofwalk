import type { ModelCall } from "./types";

export interface CallParse { ok: boolean; call: ModelCall | null; errors: string[] }

/** Strip code fences, take the outermost {...}, JSON.parse. Null on failure. */
export function jsonObject(raw: string): unknown {
  const s = raw.replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Tolerant parse + strict validation of {"d","cs","q","m"}. No retry on failure. */
export function parseCall(raw: string): CallParse {
  const o = jsonObject(raw) as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Array.isArray(o)) return { ok: false, call: null, errors: ["no JSON object"] };
  const errors: string[] = [];
  let d: string | null = null;
  if (typeof o.d === "string") d = o.d.trim().toUpperCase();
  else if (isInt(o.d)) d = String(o.d);
  if (d === null || !/^[A-Z0-9]{1,6}$/.test(d)) { errors.push("d"); d = null; }
  const cs = isInt(o.cs) && o.cs >= 1 && o.cs <= 4 ? o.cs : null;
  if (cs === null) errors.push("cs");
  let q: number | null = null;
  if (typeof o.q === "number" && Number.isFinite(o.q) && o.q >= 0) q = o.q;
  else if (o.q !== null && o.q !== undefined) errors.push("q");
  const m: number[] = [];
  if (Array.isArray(o.m)) { for (const x of o.m) { if (isInt(x) && x >= 1 && x <= 99) { if (!m.includes(x)) m.push(x); } else errors.push("m item"); } }
  else if (o.m !== undefined && o.m !== null) errors.push("m");
  if (d === null || cs === null) return { ok: false, call: null, errors };
  return { ok: errors.length === 0, call: { d, cs, q, m }, errors };
}

/** The model's follow-up question ("a"), when it wrote one. Codes are parsed by parseCall; this is display text only. */
export function askOf(raw: string): string | null {
  const o = jsonObject(raw) as Record<string, unknown> | null;
  const a = o && typeof o.a === "string" ? o.a.trim() : "";
  return a && a.length <= 160 ? a : null;
}
