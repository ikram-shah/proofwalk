import { EVIDENCE } from "./spec";
import { round4 } from "./text";

/**
 * Number reader (evidence.json "scan"). Finds every number in the note, its unit and what it measures,
 * and drops numbers that are not a reading of the defect: member sizes, lengths and spacings,
 * numbers under negation, and earlier readings when the note also gives a current one.
 * Pure string code, mirrored in Swift. Output order = position in the note.
 */
export interface Measurement { kind: string; value: number; tok: number; flag: string }

interface Sc {
  words: Record<string, string>; fractions: [string, string][]; approx: string[]; units: [string, string, number][];
  kindAfter: Record<string, string>; kindBefore: Record<string, string>; members: string[]; skip: string[]; bareNear: string[];
  more: string[]; less: string[]; past: string[]; pastNot: string[]; now: string[]; clauseWords: string[]; notPrep: string[]; locWords: string[];
}
const SC = (EVIDENCE as unknown as { scan: Sc }).scan;

/** Spoken numbers to digits: "point oh six" → "0.06", "a sixteenth" → "1/16", "two inches" → "2 inches". */
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety", ONES = "one|two|three|four|five|six|seven|eight|nine";

export function spokenToDigits(t: string): string {
  const digit = "(?:oh|zero|one|two|three|four|five|six|seven|eight|nine)";
  const dg = (w: string) => (w === "oh" ? "0" : SC.words[w]);
  // "twenty-five" / "twenty five" is 25, before any single word is read.
  t = t.replace(new RegExp(`\\b(${TENS})[\\s-]+(${ONES})\\b`, "g"), (_m, a: string, b: string) => String(Number(SC.words[a]) + Number(SC.words[b])));
  t = t.replace(new RegExp(`\\b(?:(\\d+|${digit})\\s+)?point((?:\\s+${digit})+)\\b`, "g"), (_m, ip: string | undefined, fr: string) => {
    const i = ip === undefined ? "0" : /\d/.test(ip) ? ip : dg(ip);
    return i + "." + fr.trim().split(/\s+/).map(dg).join("");
  });
  t = t.replace(/\bpoint\s+(\d+)\b/g, "0.$1");
  t = t.replace(/\b(\d+),(\d{1,2})(?=\s*(?:in\b|inch|mm\b|"|%))/g, "$1.$2");
  for (const [k, v] of SC.fractions) t = t.replace(new RegExp(k, "g"), v);
  const w = Object.keys(SC.words).join("|");
  t = t.replace(new RegExp(`\\b(${w})(?=\\s+(?:and a half|thousandths|hundredths|inch|inches|in\\b|mm\\b|millimeters?\\b|feet|foot|ft\\b|percent\\b|square|sq\\b|sf\\b|linear|lf\\b|places\\b|locations\\b|each\\b|ea\\b))`, "g"), (_m, x: string) => SC.words[x]);
  // "abutment one", "pier two": a number word right after a location word is a location number.
  t = t.replace(new RegExp(`\\b(${SC.locWords.filter((x) => x !== "no").join("|")})(s?\\s+)(${w})\\b`, "g"), (_m, a: string, sp: string, x: string) => a + sp + SC.words[x]);
  t = t.replace(/\b(\d+)\s+(thousandths|hundredths)\b(?:\s+of\s+an?\s+inch|\s+inch(?:es)?)?/g, (_m, n: string, u: string) => String(Number(n) / (u === "thousandths" ? 1000 : 100)) + " in");
  t = t.replace(/\b(\d+) and a half\b/g, (_m, n: string) => String(Number(n) + 0.5));
  return t;
}

const NUM = /(\d+)(?:-|\s)(\d+)\/(\d+)|(\d+)\/(\d+)|(\d*\.\d+|\d+)/g;
const isDen = (n: number) => [2, 4, 8, 16, 32, 64].includes(n);

interface Raw { value: number; start: number; end: number; unit: string; factor: number; kind: string; assumed: boolean }

/** Word tokens with char offsets, plus clause breaks: punctuation (not inside a number) and clause words. */
export function wordsOf(t: string): { w: string; s: number; e: number; brk: boolean }[] {
  const out: { w: string; s: number; e: number; brk: boolean }[] = [];
  const re = /[a-z0-9']+|[,;.:?!()]/g;
  let pendingBrk = false;
  for (const m of t.matchAll(re)) {
    const s = m.index!, x = m[0];
    if (/^[,;.:?!()]$/.test(x)) {
      const decimal = x === "." && /\d/.test(t[s + 1] ?? "");
      const thousands = x === "," && /\d/.test(t[s - 1] ?? "") && /^\d{3}\b/.test(t.slice(s + 1));
      if (!decimal && !thousands) pendingBrk = true;
      continue;
    }
    const w = x.replace(/^'+|'+$/g, "");
    if (!w) continue;
    out.push({ w, s, e: s + x.length, brk: pendingBrk || SC.clauseWords.includes(w) });
    pendingBrk = false;
  }
  return out;
}

/** Scan a lowercased, normalized note. Returns kept measurements and the token index of each. */
export function scanNumbers(t: string): Measurement[] {
  const ws = wordsOf(t);
  const wordAt = (pos: number) => { let i = 0; while (i < ws.length && ws[i].e <= pos) i++; return i; }; // index of first word ending after pos
  const raws: Raw[] = [];
  for (const m of t.matchAll(NUM)) {
    const s = m.index!;
    if (s > 0 && /[a-z]/.test(t[s - 1]) && !/(?:^|[^a-z])(?:w|d|x)$/.test(t.slice(Math.max(0, s - 2), s))) continue; // part of a word like "b2"
    let v: number;
    if (m[1] !== undefined) {
      const a = +m[1], b = +m[2], c = +m[3];
      const before = ws[wordAt(s) - 1]?.w ?? "";
      if (isDen(c) && b < c && !SC.locWords.includes(before) && m[0].includes("/")) v = a + b / c;
      else {
        raws.push(unitAfter(t, a, s, s + m[1].length));
        const fs = s + m[0].lastIndexOf(m[2] + "/" + m[3]);
        if (c !== 0) raws.push(unitAfter(t, b / c, fs, s + m[0].length));
        continue;
      }
    } else if (m[4] !== undefined) { const a = +m[4], b = +m[5]; if (b === 0) continue; v = a / b; }
    else v = parseFloat(m[6]);
    raws.push(unitAfter(t, v, s, s + m[0].length));
  }
  // Ranges and dimension strings share the last unit: "0.02-0.03 in", "8 x 6 x 1.5 in", "8 by 6 by 1 inches".
  const joins: ("range" | "dim" | null)[] = raws.map((r, i) => {
    const n = raws[i + 1];
    if (!n || (r.unit && r.unit !== n.unit)) return null;
    const gap = t.slice(r.end, n.start);
    if (/^\s*(?:-|–|to)\s*$/.test(gap)) return "range";
    if (/^\s*(?:x|by|\*)\s*$/.test(gap)) return "dim";
    return null;
  });
  for (let i = raws.length - 2; i >= 0; i--) if (joins[i] && raws[i + 1].unit && !raws[i].unit) { raws[i].unit = raws[i + 1].unit; raws[i].factor = raws[i + 1].factor; raws[i].kind = raws[i + 1].kind; }
  // "1 ft 2 in" is 14 in.
  for (let i = 0; i + 1 < raws.length; i++) {
    const r = raws[i], n = raws[i + 1];
    if (r.kind === "length" && n.kind === "in" && n.factor === 1 && /^\s*$/.test(t.slice(r.end, n.start))) { n.value = r.value * 12 + n.value; n.start = r.start; raws.splice(i, 1); }
  }
  // 3-D sizes: depth = last, diameter = largest of the others (only for inch/mm sizes).
  const dimGroup = new Map<number, number>();
  for (let i = 0; i < raws.length; i++) {
    if (joins[i] !== "dim" || dimGroup.has(i)) continue;
    let j = i; while (joins[j] === "dim") j++;
    for (let k = i; k <= j; k++) dimGroup.set(k, i);
    if (raws[j].kind === "length") for (let k = i; k <= j; k++) { raws[k].kind = "in"; raws[k].factor = 12; } // "spall 2 ft by 3 ft"
    if (raws[j].kind === "in") {
      if (j - i >= 2) { raws[j].kind = "depth"; for (let k = i; k < j; k++) raws[k].kind = "diameter"; }
      else for (let k = i; k <= j; k++) raws[k].kind = "diameter";
    }
  }

  const out: Measurement[] = [];
  const pastTmp: { m: Measurement; past: boolean }[] = [];
  let usedTo = -1; // words up to here belong to an earlier number (its unit and kind word)
  for (let i = 0; i < raws.length; i++) {
    const r = raws[i];
    const wi = wordAt(r.start); // first word of the number
    let we = wordAt(r.end); // first word after the number and its unit
    while (we < ws.length && ws[we].s < r.end) we++;
    if (!r.unit && !(dimGroup.has(i))) {
      // Bare number: only a crack width shorthand ("w=.02", ".03 wide", "crack .02") counts, as inches, when small.
      if (r.value > 0.1 || r.value <= 0) continue;
      const near = [ws[we]?.w, ws[wi - 1]?.w, ws[wi - 2]?.w];
      const crackBefore = ws.slice(Math.max(0, wi - 8), wi).some((x) => /^crack/.test(x.w));
      if (!near.some((x) => x && (x === "wide" || x === "width" || x === "widest" || x === "w" || /^crack/.test(x) || (crackBefore && SC.bareNear.includes(x))))) continue;
      r.unit = "in"; r.factor = 1; r.kind = "width"; r.assumed = true;
    }
    let kind = r.kind;
    let flag = r.assumed ? "assumed inches" : "";
    let other = false, member = false;
    // Word after (skip one filler): decides the kind.
    let a = we; if (ws[a] && SC.skip.includes(ws[a].w) && !ws[a].brk) a++;
    const after = ws[a] && !ws[a].brk ? ws[a].w : "";
    const afterKind = SC.kindAfter[after];
    const floorWord = usedTo;
    usedTo = afterKind ? a : we - 1;
    if (kind === "length" && (afterKind === "diameter" || afterKind === "depth" || afterKind === "width")) { kind = "in"; r.factor = 12; } // "spall 2 ft across"
    if (SC.members.includes(after)) member = true;
    // "36 in deep girder" is a member size; "0.06 in wide girder 2" is a crack width read at girder 2.
    if (afterKind && ws[a + 1] && !ws[a + 1].brk && SC.members.includes(ws[a + 1].w) && r.value * r.factor >= 1) member = true;
    if (kind === "in" || kind === "width" || kind === "depth" || kind === "diameter" || kind === "thickness") {
      if (afterKind === "other") other = true;
      else if (afterKind && kind === "in") kind = afterKind;
      else if (afterKind && !dimGroup.has(i)) kind = afterKind;
    }
    // Words before, same clause (up to 6): comparator, kind, negation, member, other.
    let cmp = 0, negated = false;
    const pre = t.slice(Math.max(0, r.start - 3), r.start);
    if (/>\s*=?\s*$/.test(pre)) cmp = 1; else if (/<\s*=?\s*$/.test(pre)) cmp = -1;
    if (/^\s*(?:\+|plus\b)/.test(t.slice(r.end))) cmp = 1; // "0.05 plus"
    const before: string[] = [];
    for (let k = ws[wi]?.brk ? -1 : wi - 1; k > floorWord && before.length < 6; k--) { if (/^\d/.test(ws[k].w)) break; before.push(ws[k].w); if (ws[k].brk) break; }
    const close = before.filter((w) => !SC.approx.includes(w));
    const one = close[0] ?? "", two = close[1] !== undefined ? close[1] + " " + close[0] : "";
    if (!cmp && (SC.more.includes(one) || SC.more.includes(two))) cmp = 1;
    if (!cmp && (SC.less.includes(one) || SC.less.includes(two))) cmp = -1;
    // Negated only right before the number ("not 0.06") or as a ruled-out size ("no cracks wider than 0.012 in").
    const isNeg = (w: string) => (EVIDENCE.negators as string[]).includes(w) || /n't$/.test(w);
    const ruledOut = cmp > 0 || before.some((w) => ["wider", "deeper", "larger", "bigger", "greater", "over", "more", "exceeding", "exceeds", "above", "than"].includes(w));
    for (let n = 0; n < before.length; n++) {
      const w = before[n];
      if (isNeg(w) && ((n === 0 && w !== "no") || ruledOut)) negated = true;
      const bk = SC.kindBefore[w];
      if (bk && n < 4 && kind === "in" && !afterKind) { if (bk === "other") other = true; else kind = bk; }
    }
    if (SC.members.includes(one) && (kind === "depth" || kind === "width") && r.value * r.factor >= 1 && !dimGroup.has(i)) member = true;
    if (negated || member || other) continue;
    if (kind === "in") kind = "size";
    let value = round4(r.value * r.factor);
    if (cmp) { value = round4(value + cmp * 0.0001); flag = (flag ? flag + ", " : "") + (cmp > 0 ? "over" : "under"); }
    const m: Measurement = { kind, value, tok: tokIndex(t, r.start), flag };
    pastTmp.push({ m, past: isPast(ws, wi) });
  }
  const group = (k: string) => (["width", "depth", "diameter", "thickness", "size"].includes(k) ? "in" : k === "pct" ? "pct" : "");
  for (const { m, past } of pastTmp) {
    if (past && group(m.kind)) {
      const current = pastTmp.some((o) => !o.past && group(o.m.kind) === group(m.kind));
      if (current) continue;
      m.flag = m.flag ? m.flag + ", earlier reading" : "earlier reading";
    }
    out.push(m);
  }
  return out;
}

function unitAfter(t: string, value: number, start: number, end: number): Raw {
  const rest = t.slice(end);
  for (const [pat, kind, factor] of SC.units) {
    const m = new RegExp("^\\s*(?:" + pat + ")").exec(rest);
    if (!m) continue;
    if (kind === "in" && /^\s*in\b/.test(rest)) {
      const next = /^\s*in\s+([a-z]+)/.exec(rest)?.[1];
      if (next && SC.notPrep.includes(next) && Number.isInteger(value)) continue; // "2 in span 3" is a count; "1.5 in span 3" is inches
    }
    return { value, start, end: end + m[0].length, unit: kind, factor, kind: kind === "in" || kind === "mm" ? "in" : kind, assumed: false };
  }
  return { value, start, end, unit: "", factor: 1, kind: "", assumed: false };
}

/** Index in rawTokens(t) of the token at char position pos. */
function tokIndex(t: string, pos: number): number { return t.slice(0, pos).split(/[^a-z0-9']+/).filter((x) => x.replace(/^'+|'+$/g, "").length > 0).length; }

/** Is the clause holding word wi an earlier reading ("was 0.03 last cycle")? */
function isPast(ws: { w: string; brk: boolean }[], wi: number): boolean {
  let s = wi; while (s > 0 && !ws[s].brk) s--;
  let e = wi + 1; while (e < ws.length && !ws[e].brk) e++;
  const clause = ws.slice(s, e).map((x) => x.w);
  const text = " " + clause.join(" ") + " ";
  if (SC.now.some((p) => text.includes(" " + p + " "))) return false;
  if (SC.pastNot.some((p) => text.includes(" " + p + " "))) return false;
  return SC.past.some((p) => text.includes(" " + p + " ")) || /\b(?:19|20)\d\d\b/.test(text);
}
