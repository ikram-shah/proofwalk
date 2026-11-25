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

/** Last-resort read of a cut-off or malformed answer: "d" and "cs" by pattern. */
function salvage(raw: string): Record<string, unknown> | null {
  const d = /"d"\s*:\s*"([^"]{1,6})"/.exec(raw)?.[1];
  const cs = /"cs"\s*:\s*([1-4])\b/.exec(raw)?.[1];
  if (d === undefined) return null;
  return { d, cs: cs === undefined ? null : Number(cs), _salvaged: true };
}

/** Pick one object from what the model wrote: an array of calls gives the one with the highest cs. */
function oneObject(raw: string): Record<string, unknown> | null {
  const s = raw.replace(/```(?:json)?/gi, "");
  const a = s.indexOf("["), o = s.indexOf("{");
  if (a >= 0 && (o < 0 || a < o)) {
    const b = s.lastIndexOf("]");
    if (b > a) {
      try {
        const arr = JSON.parse(s.slice(a, b + 1)) as unknown[];
        const objs = arr.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
        if (objs.length) return objs.reduce((m, x) => ((isInt(x.cs) ? x.cs : 0) > (isInt(m.cs) ? m.cs : 0) ? x : m));
      } catch { /* fall through */ }
    }
  }
  const j = jsonObject(raw);
  if (j && typeof j === "object" && !Array.isArray(j)) return j as Record<string, unknown>;
  return salvage(raw);
}

const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : undefined);

/**
 * Tolerant parse + strict validation of {"d","v","cs","q","loc","m","a"}. No retry on failure.
 * d "0" = no defect, "?" = could not read the note (cs then defaults to 1 and means nothing).
 */
export function parseCall(raw: string): CallParse {
  const o = oneObject(raw);
  if (!o) return { ok: false, call: null, errors: ["no JSON object"] };
  const errors: string[] = [];
  if (o._salvaged) errors.push("salvaged");
  let d: string | null = null;
  if (typeof o.d === "string") d = o.d.trim().toUpperCase();
  else if (isInt(o.d)) d = String(o.d);
  if (d === null || !/^(?:[A-Z0-9]{1,6}|\?)$/.test(d)) { errors.push("d"); d = null; }
  let cs = isInt(o.cs) && o.cs >= 1 && o.cs <= 4 ? o.cs : null;
  if (cs === null && (d === "0" || d === "?")) cs = 1;
  if (cs === null) errors.push("cs");
  let q: number | null = null;
  const qv = typeof o.q === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(o.q) ? Number(o.q) : o.q; // the on-device model often writes "q": "40"
  if (typeof qv === "number" && Number.isFinite(qv) && qv >= 0) q = qv;
  else if (o.q !== null && o.q !== undefined) errors.push("q");
  const m: number[] = [];
  if (Array.isArray(o.m)) { for (const x of o.m) { const n = typeof x === "string" && /^\d{1,2}$/.test(x) ? Number(x) : x; if (isInt(n) && n >= 1 && n <= 99) { if (!m.includes(n)) m.push(n); } else errors.push("m item"); } }
  else if (o.m !== undefined && o.m !== null) errors.push("m");
  if (d === null || cs === null) return { ok: false, call: null, errors };
  const call: ModelCall = { d, cs, q, m };
  if (o._salvaged) call.cut = true;
  const v = text(o.v, 80), loc = text(o.loc, 80);
  if (v) call.v = v;
  if (loc) call.loc = loc;
  return { ok: errors.length === 0, call, errors };
}

/** The model's follow-up question ("a"), when it wrote one. Codes are parsed by parseCall; this is display text only. */
export function askOf(raw: string): string | null {
  const o = oneObject(raw);
  const a = o && typeof o.a === "string" ? o.a.trim() : "";
  return a && a.length <= 160 ? a : null;
}
