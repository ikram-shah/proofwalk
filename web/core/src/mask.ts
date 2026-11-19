import { MASK } from "./spec";

declare const MaskedBrand: unique symbol;
/** Text that has passed through mask(). Cloud request builders accept only this type. */
export type MaskedText = string & { readonly [MaskedBrand]: true };

export interface MaskResult { text: MaskedText; replacements: { kind: string; token: string; start: number; end: number }[]; counts: Record<string, number> }

interface Pat { kind: string; regex: string; flags: string; group: number }

/** Replace codes, PINs, phones, emails and long digit runs with [KIND-n] tokens (D12). */
export function mask(input: string): MaskResult {
  let text = input;
  const counts: Record<string, number> = {};
  const replacements: MaskResult["replacements"] = [];
  for (const p of MASK.patterns as Pat[]) {
    const values = new Map<string, string>();
    const re = new RegExp(p.regex, "g" + p.flags + (p.group > 0 ? "d" : ""));
    let out = "";
    let last = 0;
    for (const m of text.matchAll(re)) {
      const idx = m.index ?? 0;
      let s = idx, e = idx + m[0].length;
      if (p.group > 0) {
        const ind = (m as RegExpMatchArray & { indices: [number, number][] }).indices[p.group];
        if (!ind) continue;
        [s, e] = ind;
      }
      const secret = text.slice(s, e);
      let token = values.get(secret);
      if (!token) { counts[p.kind] = (counts[p.kind] ?? 0) + 1; token = `[${p.kind}-${counts[p.kind]}]`; values.set(secret, token); }
      out += text.slice(last, s) + token;
      replacements.push({ kind: p.kind, token, start: out.length - token.length, end: out.length });
      last = e;
    }
    text = out + text.slice(last);
  }
  return { text: text as MaskedText, replacements, counts };
}

/** Only for text that is known to contain no secrets (app-generated: rule lines, deadlines). */
export function trustedConstant(s: string): MaskedText { return s as MaskedText; }
