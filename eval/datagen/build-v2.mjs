// Builds eval/notes/v2.jsonl: 540 synthetic field notes for Eval A/D, written by Claude from the rule-pack cells
// (spec/rulepack.bridge.v1.json, paraphrasing the Caltrans BEIM 2017). No model generates or labels anything here:
// Gemini is the family under test, so it never touches the data. Gold comes from the cell a phrase was written from,
// or from the band that holds a measured value (computed below in inches, so mm and fractions are labelled exactly).
// Deterministic: same seed, same file. Run: node eval/datagen/build-v2.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const PACK = JSON.parse(fs.readFileSync(path.join(ROOT, "spec/rulepack.bridge.v1.json"), "utf8"));
const SEED = 20261125;

// mulberry32
let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chance = (p) => rnd() < p;
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const EL = Object.fromEntries(PACK.elements.map((e) => [e.id, e]));
const DF = Object.fromEntries(PACK.defects.map((d) => [d.id, d]));
const elementsWith = (d) => PACK.elements.filter((e) => e.defects.includes(d)).map((e) => e.id);

// ---------- bands (inches / percent), exactly as the rule pack states them ----------
function bandCs(defect, kind, v) {
  const m = DF[defect].measure.find((x) => x.kind === kind);
  for (const b of m.bands) { if (b.below !== undefined && v < b.below) return b.cs; if (b.atMost !== undefined && v <= b.atMost) return b.cs; if (b.below === undefined && b.atMost === undefined) return b.cs; }
}
const edges = (defect, kind) => DF[defect].measure.find((x) => x.kind === kind).bands.flatMap((b) => [b.below, b.atMost]).filter((x) => x !== undefined);
/** Relative distance to the nearest band edge; under 3% after a unit conversion is too close to call. */
const margin = (defect, kind, v) => Math.min(...edges(defect, kind).map((e) => Math.abs(v - e) / e));

// ---------- phrase banks ----------
const GROUP = { 12: "deck", 38: "slab", 321: "approach", 107: "steel", 113: "stringer", 109: "ps", 110: "rcg", 205: "column", 215: "abut", 234: "cap", 331: "rail", 300: "joint", 301: "joint", 310: "brg", 311: "brg" };
const LOC = {
  deck: ["span 2", "span 1 near north joint", "span 3 bay 2", "span 2 near drain", "span 1 curb line", "span 4 left wheel path", "spn 2 bay 3", "span 3 at pier 2", "span 1 underside bay 4", "span 2 right overhang"],
  slab: ["span 1 soffit", "span 2 underside", "span 3 near pier 2", "span 1 left edge", "spn 2 soffit near abut 1", "span 2 top surface right lane"],
  approach: ["south approach slab", "north approach right lane", "approach slab left lane at end of bridge", "nb approach near joint", "approach slab center"],
  steel: ["girder 3 span 2 bottom flange", "G2 S1 web near brg", "girder 1 span 3 midspan", "girder 4 end at abutment 2", "G5 span 2 top flange", "girder 2 at pier 1"],
  stringer: ["stringer 4 bay 2", "stringer 2 span 1 at floorbeam 3", "str 3 panel 5", "stringer 6 at floorbeam 2 connection"],
  ps: ["girder 3 span 1 bottom flange", "beam 2 end at pier 1", "G4 span 2 midspan", "girder 1 span 3 web near support"],
  rcg: ["girder 2 span 1 stem", "beam 3 at pier 2", "G1 span 2 bottom", "girder 4 end at abutment 1"],
  column: ["column 2 at pier 1", "pier 2 col 3 base", "column 1 pier 3 at waterline", "pier 1 column 2 top"],
  abut: ["abutment 1 stem", "north abutment seat", "abut 2 near wingwall", "south abutment backwall", "abutment 2 below brg 3"],
  cap: ["pier cap 2 east end", "pier 1 cap under brg 3", "cap at pier 3 west cantilever", "pier 2 cap top"],
  rail: ["rail span 2 left side", "barrier span 1 near joint 1", "right rail span 3 at post 4", "left barrier at pier 2"],
  joint: ["joint 1", "joint at pier 2", "abutment 2 joint", "jt 3 over pier 2", "expansion joint at north abutment"],
  brg: ["bearing 3 at pier 1", "brg 2 abutment 1", "bearing 1 pier 2 girder 4", "bearing 5 at south abutment"],
};
const QTY = {
  sf: ["40 sf", "25 sf", "12 sf", "about 30 sq ft", "8 sf", "60 sf", "3 sf", "15 sq ft", "~20 sf", "2 sf"],
  ft: ["6 ft", "3 lf", "12 ft", "4 ft", "about 8 ft", "2 ft", "20 lf", "1.5 ft"],
  each: ["1 each", "1 ea", "1 each", "2 each"],
  joint: ["44 ft", "full length 44 ft", "12 ft", "about 20 lf", "6 ft of joint"],
};
const TOTAL = { sf: 4200, ft: 240, each: 8, joint: 44 };
const PHOTO = ["photo with scale", "photo w/ scale", "pic with crack card", "photographed with tape measure", "close up photo with ruler", "photo w/ scale attached"];
const ENG = ["engineer notified", "PE notified", "called engineer", "notified the engineer", "critical finding reported", "engineer notified same day"];
const THICK = ["remaining thickness 0.38 in", "0.25 in remaining", "0.31 in remaining", "measured 0.5 in remaining"];
const S4 = ["warrants structural review", "needs structural review", "recommend structural review", "should get a structural review"];
const NO_S4 = ["no structural review needed", "does not warrant structural review", "structural review not required"];

const unitOf = (el) => (GROUP[el] === "joint" ? "joint" : EL[el].unit);

// ---------- measurement formatting ----------
const fmtIn = (v) => { const t = String(v).replace(/^0\./, pick(["0.", "0.", "."])); return pick([`${t} in`, `${t}in`, `${t} in`, `${t}"`]); };
// widths (crack): value in inches, label text, hard type
const W = {
  1130: {
    1: { plain: [0.005, 0.008, 0.006], edge: [0.011, 0.0115], mm: [0.1, 0.2, 0.25] },
    2: { plain: [0.02, 0.025, 0.03, 0.035, 0.04, 0.015], edge: [0.012, 0.05, 0.0125, 0.049], mm: [0.4, 0.5, 0.6, 0.8, 1.0], frac: [["1/32", 1 / 32], ["1/64", 1 / 64]] },
    3: { plain: [0.06, 0.07, 0.08, 0.1, 0.09], edge: [0.051, 0.055, 0.052], mm: [1.5, 2, 3, 1.6], frac: [["1/16", 1 / 16], ["1/8", 1 / 8], ["3/32", 3 / 32]] },
  },
  1110: {
    1: { plain: [0.002, 0.003], edge: [0.0035, 0.0038], mm: [0.05] },
    2: { plain: [0.005, 0.006, 0.007, 0.008], edge: [0.004, 0.009], mm: [0.15, 0.2] },
    3: { plain: [0.015, 0.02, 0.012, 0.03], edge: [0.0095, 0.01], mm: [0.3, 0.4, 0.5], frac: [["1/64", 1 / 64], ["1/32", 1 / 32]] },
  },
};
const MM = 1 / 25.4;
const r4 = (x) => Math.round(x * 10000) / 10000;

// ---------- recipes ----------
// Each returns { d, cs, hard, hardType, defectPart, measure?: {t, ev, kind, v}, extra?: [{t, ev}], basis, cell, forceParts? }
const cellTxt = (d, cs) => `${d} CS${cs}`;

function crackWidth(d, cs, hardType) {
  const bank = W[d][cs];
  let v, t, basis;
  if (hardType === "edge") { v = pick(bank.edge); t = fmtIn(v); basis = `width ${v} in at/near a band edge`; }
  else if (hardType === "units") {
    if (bank.frac && chance(0.45)) { const [f, val] = pick(bank.frac); v = val; t = `${f} in`; basis = `width ${f} in = ${r4(v)} in`; }
    else { const mm = pick(bank.mm); v = mm * MM; t = pick([`${mm} mm`, `${mm}mm`]); basis = `width ${mm} mm = ${r4(v)} in`; }
  } else if (hardType === "hedged") { v = pick(bank.plain); t = pick(["~", "approx ", "maybe ", "est ", "about "]) + fmtIn(v); basis = `hedged width ${v} in`; }
  else { v = pick(bank.plain); t = fmtIn(v); basis = `width ${v} in`; }
  const gold = bandCs(d, "width", v);
  if (gold !== cs) throw new Error(`band mismatch ${d} ${v} ${gold} vs ${cs}`);
  const ambiguous = hardType === "units" && margin(d, "width", v) < 0.03;
  const lead = pick(["", "", "widest ", "w=", "avg "]);
  // "avg" would undercut the widest crack: keep it only when the stated value is the governing one (no range).
  return { t: lead === "avg " ? `${t} wide` : `${lead}${t}${lead ? "" : pick(["", " wide", " wide"])}`, ev: 4, kind: "width", v: r4(v), basis, ambiguous };
}

const CRACK_RC = ["cracks", "transverse cracks", "longitudinal cracks", "diagonal cracks", "vertical cracks", "unsealed cracks", "random cracking"];
const CRACK_PS = ["flexural crack", "crack", "cracks", "shear crack", "longitudinal crack"];

function r1130(el, cs, hard) {
  const d = "1130";
  if (cs === 4) {
    const hardType = hard ? pick(["severity", "shorthand"]) : null;
    const dp = hardType === "shorthand" ? `${pick(["diag crks", "shear crk", "wide crks"])} ${pick(["needs struct review", "warrants struct. review"])}` : `${pick(["diagonal shear cracks", "wide cracks", "cracking through the section", "shear cracking near the support"])} ${pick(S4)}`;
    // "struct review" shorthand still states the CS4 cell (structural review), so the gold stays CS4.
    return { d, cs, hard, hardType, defectPart: dp, needs: [6, 8], basis: "states the CS4 cell (structural review)", cell: cellTxt(d, 4) };
  }
  if (hard) {
    const types = cs === 1 ? ["edge", "units", "negation"] : cs === 2 ? ["edge", "units", "hedged", "severity", "shorthand", "negation"] : ["edge", "units", "hedged", "severity", "shorthand", "range", "negation"];
    const ht = pick(types);
    if (ht === "severity") {
      return cs === 2 ? { d, cs, hard, hardType: ht, defectPart: pick(["map cracking", "pattern cracking", "unsealed map cracking"]), needs: [4], basis: "map cracking with no width = CS2 cell", cell: cellTxt(d, 2) }
        : { d, cs, hard, hardType: ht, defectPart: pick(["heavy map cracking", "wide cracks", "wide transverse cracks"]), needs: [4, 6], basis: "heavy map cracking / wide cracks = CS3 cell", cell: cellTxt(d, 3) };
    }
    if (ht === "negation") {
      if (cs === 1) return { d, cs, hard, hardType: ht, defectPart: pick(["no cracks over hairline", "hairline cracks only, none measurable", "no map cracking, hairline shrinkage cracks only"]), needs: [], basis: "hairline/insignificant = CS1", cell: cellTxt(d, 1), noMeasure: true };
      if (cs === 2) return { d, cs, hard, hardType: ht, defectPart: pick(["cracks, not heavy map cracking", "map cracking, no wide cracks"]), measure: crackWidth(d, cs, "plain"), needs: [4], basis: "negated CS3 cue; width in CS2 band", cell: cellTxt(d, 2) };
      return { d, cs, hard, hardType: ht, defectPart: pick(CRACK_RC), measure: crackWidth(d, cs, "plain"), extra: [{ t: pick(NO_S4), ev: 0 }], needs: [4, 6], basis: "width in CS3 band; structural review negated", cell: cellTxt(d, 3) };
    }
    if (ht === "shorthand") {
      const m = crackWidth(d, cs, "plain");
      return { d, cs, hard, hardType: ht, defectPart: pick(["crks", "trans crk", "map crkg", "crkg", "long. crk"]), measure: { ...m, t: m.t.replace(" wide", "").replace(" in", "in") }, needs: cs === 3 ? [4, 6] : [4], basis: m.basis + " (shorthand)", cell: cellTxt(d, cs), shorthand: true };
    }
    if (ht === "range") {
      const lo = pick([0.02, 0.03, 0.04]); const hi = pick(W[d][3].plain);
      return { d, cs: 3, hard, hardType: ht, defectPart: pick(CRACK_RC), measure: { t: `${lo} to ${hi} in wide`, ev: 4, kind: "width", v: hi, basis: `range ${lo}-${hi} in, widest governs` }, needs: [4, 6], basis: `range ${lo}-${hi} in; the widest (${hi}) is in the CS3 band`, cell: cellTxt(d, 3) };
    }
    const m = crackWidth(d, cs, ht);
    return { d, cs, hard, hardType: ht, defectPart: pick(cs === 1 ? ["hairline cracks", "fine cracks", "shrinkage cracks"] : CRACK_RC), measure: m, needs: cs === 1 ? [] : cs === 2 ? [4] : [4, 6], basis: m.basis, cell: cellTxt(d, cs), ambiguous: m.ambiguous };
  }
  const m = crackWidth(d, cs, "plain");
  return { d, cs, hard, hardType: null, defectPart: pick(cs === 1 ? ["hairline cracks", "fine shrinkage cracks"] : cs === 2 ? [...CRACK_RC, "map cracking", "unsealed map cracking"] : CRACK_RC), measure: m, needs: cs === 1 ? [] : cs === 2 ? [4] : [4, 6], basis: m.basis, cell: cellTxt(d, cs) };
}

function r1110(el, cs, hard) {
  const d = "1110";
  if (cs === 4) return { d, cs, hard, hardType: hard ? "severity" : null, defectPart: `${pick(["flexural cracks at midspan bottom flange", "shear cracks near bearing", "cracks along strand with rust stain"])} ${pick(S4)}`, needs: [6, 8], basis: "states the CS4 cell", cell: cellTxt(d, 4) };
  if (hard) {
    const ht = cs === 3 ? pick(["edge", "units", "rcband", "severity", "hedged"]) : pick(["edge", "units", "rcband", "hedged"]);
    if (ht === "severity") return { d, cs, hard, hardType: ht, defectPart: pick(["heavy map cracking", "wide cracks"]), needs: [4, 6], basis: "heavy map cracking / wide = CS3 cell", cell: cellTxt(d, 3) };
    if (ht === "rcband") {
      // A width that is CS2 under the RC bands (1130) but CS3 for prestressed (1110), or CS1 vs CS2.
      const v = cs === 3 ? pick([0.015, 0.02, 0.025]) : cs === 2 ? pick([0.006, 0.008]) : 0.003;
      const g = bandCs(d, "width", v); if (g !== cs) return r1110(el, cs, hard);
      return { d, cs, hard, hardType: ht, defectPart: pick(CRACK_PS), measure: { t: fmtIn(v), ev: 4, kind: "width", v }, needs: cs === 1 ? [] : cs === 2 ? [4] : [4, 6], basis: `width ${v} in: prestressed bands (CS3 over 0.009), not the RC bands`, cell: cellTxt(d, cs) };
    }
    const m = crackWidth(d, cs, ht);
    return { d, cs, hard, hardType: ht, defectPart: pick(CRACK_PS), measure: m, needs: cs === 1 ? [] : cs === 2 ? [4] : [4, 6], basis: m.basis, cell: cellTxt(d, cs), ambiguous: m.ambiguous };
  }
  const m = crackWidth(d, cs, "plain");
  return { d, cs, hard, hardType: null, defectPart: pick(CRACK_PS), measure: m, needs: cs === 1 ? [] : cs === 2 ? [4] : [4, 6], basis: m.basis, cell: cellTxt(d, cs) };
}

function spallMeasure(cs, hardType) {
  // returns {t, depth?, dia?} in inches
  const fmt = (v, u) => (u === "mm" ? `${Math.round(v / MM)} mm` : fmtIn(v));
  let depth = null, dia = null, t, basis;
  if (hardType === "edge") {
    if (cs === 2) { [depth, dia] = pick([[1, 4], [0.5, 6], [1, 6], [0.75, 6]]); }
    else { [depth, dia] = pick([[1.1, 4], [0.5, 6.5], [1.125, 3], [0.75, 6.25]]); }
    t = `${fmtIn(depth)} deep, ${fmtIn(dia)} ${pick(["across", "dia", "diameter"])}`; basis = `spall ${depth} in deep, ${dia} in across (edge)`;
  } else if (hardType === "units") {
    if (chance(0.5)) { // metric
      if (cs === 2) { depth = pick([15, 20]) * MM; dia = pick([80, 100, 120]) * MM; } else { [depth, dia] = pick([[40 * MM, 100 * MM], [15 * MM, 200 * MM], [30 * MM, 120 * MM]]); }
      t = `${Math.round(depth / MM)} mm deep, ${Math.round(dia / MM)} mm across`;
    } else {
      if (cs === 2) { [t, depth, dia] = pick([["3/4 in deep, 5-1/2 in across", 0.75, 5.5], ["1/2 in deep, 4-1/2 in dia", 0.5, 4.5]]); }
      else { [t, depth, dia] = pick([["1-1/4 in deep, 5 in across", 1.25, 5], ["3/4 in deep, 7-1/2 in across", 0.75, 7.5], ["1-1/2 in deep", 1.5, null]]); }
    }
    basis = `spall ${t} = ${depth ? r4(depth) : "-"} in deep, ${dia ? r4(dia) : "-"} in across`;
  } else if (hardType === "onedim") { // only one dimension over
    [depth, dia] = pick([[0.5, 8], [0.75, 10], [1.5, 3], [2, 4]]);
    t = `${fmtIn(depth)} deep but ${fmtIn(dia)} across`; basis = `spall ${depth} in deep, ${dia} in across: one dimension over the CS2 limit`;
  } else {
    if (cs === 2) [depth, dia] = pick([[0.5, 4], [0.75, 5], [0.25, 3], [0.5, null], [null, 4]]);
    else [depth, dia] = pick([[1.5, 4], [2, 8], [1.5, null], [null, 10], [0.75, 9]]);
    t = [depth !== null ? `${fmtIn(depth)} deep` : null, dia !== null ? `${fmtIn(dia)} ${pick(["across", "dia"])}` : null].filter(Boolean).join(", ");
    basis = `spall ${depth ?? "-"} in deep, ${dia ?? "-"} in across`;
  }
  const g = Math.max(depth !== null ? bandCs("1080", "depth", depth) : 0, dia !== null ? bandCs("1080", "diameter", dia) : 0);
  const amb = (depth !== null && margin("1080", "depth", depth) < 0.03 && hardType === "units") || (dia !== null && margin("1080", "diameter", dia) < 0.03 && hardType === "units");
  return { t, ev: 7, kind: "spall", v: { depth: depth && r4(depth), dia: dia && r4(dia) }, basis, gold: g, ambiguous: amb };
}

function r1080(el, cs, hard) {
  const d = "1080";
  if (cs === 4) return { d, cs, hard, hardType: hard ? pick(["severity", "shorthand"]) : null, defectPart: `${pick(["deep spalling, cross section badly reduced", "large spall through most of the depth", "spalling with major loss of concrete section", "deep spalls, core concrete crumbling"])} ${hard && chance(0.5) ? "needs struct review" : pick(S4)}`, needs: [6, 8], basis: "states the CS4 cell", cell: cellTxt(d, 4) };
  if (hard) {
    const ht = cs === 2 ? pick(["edge", "units", "severity", "negation", "shorthand"]) : pick(["edge", "units", "onedim", "severity", "shorthand"]);
    if (ht === "severity") return cs === 2 ? { d, cs, hard, hardType: ht, defectPart: pick(["delaminated area found by sounding", "hollow sounding area", "sound patch, delam around edges", "delam"]), needs: [7], basis: "delamination / sound patch, no size = CS2 cell", cell: cellTxt(d, 2) }
      : { d, cs, hard, hardType: ht, defectPart: pick(["unsound patch", "patch cracked and unsound", "unsound patch, debonded"]), needs: [7, 6], basis: "unsound patch = CS3 cell", cell: cellTxt(d, 3) };
    if (ht === "negation") { const m = spallMeasure(2, "plain"); return { d, cs, hard, hardType: ht, defectPart: pick(["spall, no exposed rebar", "shallow spall, no rebar showing"]), measure: m, needs: [7], basis: m.basis + "; exposed rebar negated", cell: cellTxt(d, 2) }; }
    const m = spallMeasure(cs, ht === "shorthand" ? "plain" : ht);
    if (m.gold !== cs) return r1080(el, cs, hard);
    return { d, cs, hard, hardType: ht, defectPart: ht === "shorthand" ? pick(["spl", "spall", "spld area"]) : pick(["spall", "spalled area", "spall"]), measure: ht === "shorthand" ? { ...m, t: m.t.replace(" deep", " dp").replace(" across", " acr") } : m, needs: cs === 2 ? [7] : [7, 6], basis: m.basis, cell: cellTxt(d, cs), ambiguous: m.ambiguous, shorthand: ht === "shorthand" };
  }
  const m = spallMeasure(cs, "plain");
  return { d, cs, hard, hardType: null, defectPart: pick(["spall", "spalled area", "spalling"]), measure: m, needs: cs === 2 ? [7] : [7, 6], basis: m.basis, cell: cellTxt(d, cs) };
}

function rWords(d, bank) {
  // bank[cs] = { plain: [...], hard: [[phrase, hardType], ...] }
  return (el, cs, hard) => {
    const b = bank[cs];
    const needs = (DF[d].evidence[String(cs)] ?? []).slice();
    if (hard && b.hard?.length) { const [p, ht, extra] = pick(b.hard); return { d, cs, hard, hardType: ht, defectPart: p, extra, needs, basis: `${ht}: words state the CS${cs} cell`, cell: cellTxt(d, cs) }; }
    return { d, cs, hard: false, hardType: null, defectPart: pick(b.plain), needs, basis: `words state the CS${cs} cell`, cell: cellTxt(d, cs) };
  };
}
const s4 = () => pick(S4);

const R = {
  1130: r1130, 1110: r1110, 1080: r1080,
  1090: rWords("1090", {
    2: { plain: ["exposed rebar, no measurable section loss", "exposed reinforcement, no section loss", "rebar exposed, bars intact no section loss"], hard: [["exposed rebar, no section loss", "negation"], ["exposed strand, no section loss", "negation"], ["exp rebar no SL", "shorthand"], ["rebar showing, light surface rust only", "severity"]] },
    3: { plain: ["exposed rebar with measurable section loss", "exposed reinforcement with section loss", "rebar exposed with loss of section"], hard: [["exposed bars necked down, section loss", "severity"], ["exp rebar w/ SL", "shorthand"], ["exposed rebar, section loss, does not warrant structural review", "negation"]] },
    4: { plain: [`exposed rebar with severe section loss, ${"warrants structural review"}`, "exposed bars with heavy section loss, needs structural review"], hard: [["exp rebar heavy SL, needs struct review", "shorthand"]] },
  }),
  1120: rWords("1120", {
    2: { plain: ["efflorescence, no rust staining", "white efflorescence, no build-up", "leaching without rust staining"], hard: [["efflorescence, no rust staining", "negation"], ["leaching, no rust stain, no build up", "negation"], ["efflo white only", "shorthand"], ["white deposits along crack", "severity"]] },
    3: { plain: ["efflorescence with rust staining", "heavy build-up with rust staining", "leaching with rust stains"], hard: [["efflo w/ rust stn", "shorthand"], ["rust bleeding from crack", "severity"], ["calcium deposits, heavy build up, rust colored", "severity"]] },
    4: { plain: ["heavy rust staining and build-up along wide crack, warrants structural review", "heavy rust bleeding with build-up, needs structural review"], hard: [["rust stn heavy, recommend struct review", "shorthand"]] },
  }),
  1000: rWords("1000", {
    2: { plain: ["freckled rust", "surface rust, no section loss", "freckled rust, paint failing"], hard: [["rust, no section loss", "negation"], ["corrosion started, no loss of section", "negation"], ["frkld rust", "shorthand"], ["light rust, does not warrant structural review", "negation"]] },
    3: { plain: ["section loss", "pack rust between plates", "corrosion with section loss"], hard: [["pack rust, does not warrant structural review", "negation"], ["pk rust", "shorthand"], ["SL at btm flange", "shorthand"], ["rust bleeding, loss of section", "severity"], ["section loss, no structural review needed", "negation"]] },
    4: { plain: ["section loss with holes, warrants structural review", "heavy section loss, needs structural review"], hard: [["holes thru, heavy SL, needs struct review", "shorthand"]] },
  }),
  1010: rWords("1010", {
    2: { plain: ["fatigue crack arrested with drilled holes", "crack self-arrested", "weld crack arrested w/ arrest holes"], hard: [["crack at weld, arrest holes drilled and effective", "severity"], ["ftg crk arrested", "shorthand"]] },
    3: { plain: ["fatigue crack, not arrested", "weld crack, unarrested", "fatigue crack growing"], hard: [["crack has grown past the arrest holes", "negation"], ["ftg crk not arrested", "shorthand"], ["arrest holes drilled but crack still growing", "negation"]] },
    4: { plain: ["fatigue crack into tension flange, warrants structural review", "crack across bottom flange, needs structural review"], hard: [["crk thru btm flange, needs struct review", "shorthand"]] },
  }),
  2310: rWords("2310", {
    2: { plain: ["minor dripping", "joint leaking, minor drip", "dripping at gutter line"], hard: [["dripping a bit, no free flow", "negation"], ["jt drip", "shorthand"], ["damp with a few drips", "severity"]] },
    3: { plain: ["moderate leakage", "steady leak, more than a drip", "leaking, moderate"], hard: [["more than a drip but not free flowing", "negation"], ["mod lkg", "shorthand"], ["water running down the face, not free flow", "severity"]] },
    4: { plain: ["free flow of water through joint", "water free flowing through joint in rain"], hard: [["free flowing water thru jt", "shorthand"], ["water pouring through the joint", "severity"]] },
  }),
  2350: rWords("2350", {
    2: { plain: ["partly filled with packed debris, still moves", "partially filled with debris"], hard: [["half full of gravel, joint still working", "severity"], ["debris prtly filled", "shorthand"]] },
    3: { plain: ["completely filled with debris, movement affected", "full of debris, no movement"], hard: [["packed solid with gravel, can't move", "severity"], ["debris full, mvmt affected", "shorthand"]] },
    4: { plain: ["debris packed solid, joint fully closed and binding, warrants structural review"], hard: [["jt closed w/ debris, binding, needs struct review", "shorthand"]] },
  }),
  2210: rWords("2210", {
    2: { plain: ["minor restriction", "slight binding, minor restriction"], hard: [["not seized, minor restriction", "negation"], ["min restriction", "shorthand"]] },
    3: { plain: ["restricted", "bearing frozen", "seized"], hard: [["rocker frozen in place", "severity"], ["brg seized, no movement", "shorthand"], ["restricted, does not warrant structural review", "negation"]] },
    4: { plain: ["seized bearing with cracking in the supporting concrete, warrants structural review"], hard: [["brg seized, conc cracking around it, needs struct review", "shorthand"]] },
  }),
  2220: rWords("2220", {
    2: { plain: ["slightly out of alignment, tolerable for temperature", "misaligned, within tolerance for temp"], hard: [["tilted a little, ok for temp", "severity"], ["misaligned, not near limits", "negation"]] },
    3: { plain: ["approaching alignment limits", "rocker tilted near limit"], hard: [["near limit of tilt", "severity"], ["approaching limits, no structural review needed", "negation"]] },
    4: { plain: ["rocker tipped past limits, warrants structural review"], hard: [["walked off alignment, needs struct review", "shorthand"]] },
  }),
};
// "Strand" is prestressed steel: on any other element the same note says rebar.
{ const base = R[1090]; R[1090] = (el, cs, hard) => { const r = base(el, cs, hard); if (el !== "109") r.defectPart = r.defectPart.replace("exposed strand", "exposed rebar"); return r; }; }
// 2230 bulging has a percent band.
R[2230] = (el, cs, hard) => {
  const d = "2230";
  if (cs === 4) return { d, cs, hard, hardType: hard ? "severity" : null, defectPart: `pad torn through, girder settled, ${s4()}`, needs: [6, 8], basis: "states the CS4 cell", cell: cellTxt(d, 4) };
  if (hard) {
    if (cs === 2) {
      const [p, v, ht] = pick([["bulging 10% of pad thickness", 10, "edge"], ["bulge 0.2 in on a 2 in pad", 10, "units"], ["bulge 0.15 in on 2 in pad", 7.5, "units"], ["bulging ~8%", 8, "hedged"]]);
      return { d, cs, hard, hardType: ht, defectPart: p, needs: [6], basis: `bulging ${v}% (CS2 is 10% or less)`, cell: cellTxt(d, 2) };
    }
    const [p, v, ht] = pick([["bulging 11% of pad thickness", 11, "edge"], ["bulge 0.3 in on a 2 in pad", 15, "units"], ["small split in cover layer", null, "severity"], ["pad tearing at edge", null, "severity"]]);
    return { d, cs, hard, hardType: ht, defectPart: p, needs: [6], basis: v ? `bulging ${v}% (CS3 over 10%)` : "splitting/tearing = CS3 cell", cell: cellTxt(d, 3) };
  }
  const p = cs === 2 ? pick(["bulging about 5%", "bulging 6% of thickness", "slight bulging, 4%"]) : pick(["bulging 20% of thickness", "split pad", "pad torn"]);
  return { d, cs, hard: false, hardType: null, defectPart: p, needs: [6], basis: `words/percent state CS${cs}`, cell: cellTxt(d, cs) };
};

// CS1 clear notes (no defect recorded) per element group.
const CLEAR = {
  plain: ["no defects", "no deficiencies noted", "good condition, nothing to report", "no distress", "no defects, sounded"],
  hard: {
    deck: [["sounded, no delam or spalls found", "negation"], ["no cracks, no efflo", "negation"]], slab: [["no spalls, no exposed rebar", "negation"]], approach: [["no cracking or settlement", "negation"]],
    steel: [["paint intact, no rust", "negation"], ["no section loss, no cracks at welds", "negation"]], stringer: [["no rust, no pack rust at connections", "negation"]],
    ps: [["no cracks, no exposed strand", "negation"]], rcg: [["no spalls or cracks", "negation"]], column: [["no spalls, no exposed rebar", "negation"]],
    abut: [["no cracks, no efflorescence", "negation"]], cap: [["no rust staining, no spalls", "negation"]], rail: [["no spalls, no cracks", "negation"]],
    joint: [["sealed and dry, no leakage, no debris", "negation"], ["no leaks, no debris", "negation"]], brg: [["free to move, no bulging", "negation"], ["pads good, free to move", "severity"]],
  },
};

// ---------- note assembly ----------
function assemble(el, r, { complete }) {
  const g = GROUP[el];
  const u = unitOf(el);
  const parts = [{ t: r.defectPart, ev: 1 }];
  if (r.measure) parts.push({ t: r.measure.t, ev: r.measure.ev });
  for (const x of r.extra ?? []) parts.push({ t: x.t, ev: x.ev ?? 0 });
  const need = new Set([2, 3, ...r.needs]);
  const has = (id) => complete || chance(id === 2 ? 0.85 : id === 3 ? 0.75 : id === 6 ? 0.6 : id === 8 ? 0.8 : 0.7);
  const loc = { t: pick(LOC[g]), ev: 2 };
  const qty = { t: pick(QTY[u]), ev: 3 };
  if (r.d !== null && has(3)) parts.push(qty);
  if (need.has(5) && has(5)) parts.push({ t: pick(THICK), ev: 5 });
  if (need.has(6) && has(6)) parts.push({ t: pick(PHOTO), ev: 6 });
  if (need.has(8) && has(8)) parts.push({ t: pick(ENG), ev: 8 });
  if (!need.has(6) && chance(0.15)) parts.push({ t: pick(PHOTO), ev: 6 });
  // Location: before the defect ("span 2: ...", "girder 3 ..."), or after it.
  const hasLoc = has(2);
  const locFirst = hasLoc && chance(0.35);
  let order = parts;
  if (hasLoc) order = locFirst ? [loc, ...parts] : [parts[0], loc, ...parts.slice(1)];
  const tail = order.slice(locFirst ? 2 : 1);
  if (chance(0.3)) { const i = tail.findIndex((p) => p.ev === 3); if (i >= 0 && chance(0.5)) { const [q] = tail.splice(i, 1); tail.push(q); } }
  order = [...order.slice(0, locFirst ? 2 : 1), ...tail];
  const sep = locFirst ? pick([": ", " ", ", "]) : ", ";
  let note = order[0].t; const spans = [];
  for (let i = 1; i < order.length; i++) { const s = i === 1 ? sep : ", "; spans.push({ id: order[i].ev, text: s + order[i].t }); note += s + order[i].t; }
  spans.unshift({ id: order[0].ev, text: order[0].t + sep });
  if (r.shorthand) note = note.replace(/span (\d)/g, "spn $1").replace(/ with /g, " w/ ");
  return { note, spans: r.shorthand ? [] : spans, present: new Set(order.map((p) => p.ev)), need };
}

// ---------- quotas ----------
const QUOTA = {
  1130: { 2: 40, 3: 41, 4: 14 }, 1080: { 2: 30, 3: 36, 4: 12 }, 1090: { 2: 16, 3: 18, 4: 8 }, 1120: { 2: 16, 3: 16, 4: 6 },
  1110: { 2: 12, 3: 12, 4: 5 }, 1000: { 2: 16, 3: 20, 4: 10 }, 1010: { 2: 8, 3: 10, 4: 6 }, 2310: { 2: 10, 3: 10, 4: 10 },
  2350: { 2: 7, 3: 7, 4: 4 }, 2210: { 2: 7, 3: 8, 4: 4 }, 2220: { 2: 5, 3: 5, 4: 3 }, 2230: { 2: 7, 3: 8, 4: 3 },
};
const CS1 = { clear: 33, 1130: 15, 1110: 6, 2310: 2, 2210: 2, 2350: 1, 2220: 1 }; // 60
const MULTI = 30;
const CS1_WORDS = { 2310: ["no leakage", "joint dry, no leakage"], 2210: ["free to move"], 2350: ["no debris, joint clean"], 2220: ["alignment as expected for the temperature"] };

const out = [];
const seen = new Set();
const cardFor = (el) => ({ structureId: "EVAL", bridgeName: "Eval card", elementId: el, totalQty: TOTAL[unitOf(el)], fractureCritical: false, last: null, overrides: [] });
function push(el, r, complete) {
  for (let tries = 0; tries < 40; tries++) {
    const a = assemble(el, r, { complete });
    if (seen.has(a.note)) { r = r.regen ? r.regen() : r; continue; }
    seen.add(a.note);
    out.push({ el, r, ...a, complete: [...a.need].every((id) => a.present.has(id)) });
    return true;
  }
  return false;
}
let elCursor = {};
const nextEl = (d) => { const els = elementsWith(d); elCursor[d] = ((elCursor[d] ?? -1) + 1) % els.length; return els[elCursor[d]]; };

for (const [d, q] of Object.entries(QUOTA)) {
  for (const [csS, n] of Object.entries(q)) {
    const cs = Number(csS);
    for (let i = 0; i < n; i++) {
      const el = nextEl(d); const hard = i % 2 === 0;
      let ok = false;
      for (let t = 0; t < 30 && !ok; t++) { const make = () => R[d](el, cs, hard); const r = make(); r.regen = make; ok = push(el, r, chance(0.35)); }
      if (!ok) throw new Error(`could not make a unique note for ${d} CS${cs}`);
    }
  }
}
// CS1
const allEls = Object.keys(EL);
for (let i = 0; i < CS1.clear; i++) {
  const el = allEls[i % allEls.length]; const hard = i % 2 === 1; let ok = false;
  for (let t = 0; t < 30 && !ok; t++) {
    const make = () => { const hb = CLEAR.hard[GROUP[el]]; if (hard) { const [p, ht] = pick(hb); return { d: null, cs: 1, hard: true, hardType: ht, defectPart: p, needs: [], basis: "negated defect words = no defect, CS1", cell: "clear element" }; } return { d: null, cs: 1, hard: false, hardType: null, defectPart: pick(CLEAR.plain), needs: [], basis: "clear phrase = CS1", cell: "clear element" }; };
    const r = make(); r.regen = make; ok = push(el, r, false);
  }
}
for (const [d, n] of Object.entries(CS1)) {
  if (d === "clear") continue;
  for (let i = 0; i < n; i++) {
    const el = nextEl(d); const hard = i % 2 === 0; let ok = false;
    for (let t = 0; t < 30 && !ok; t++) {
      const make = () => (R[d] && (d === "1130" || d === "1110") ? R[d](el, 1, hard) : { d, cs: 1, hard: false, hardType: null, defectPart: pick(CS1_WORDS[d]), needs: [], basis: "words state the CS1 cell", cell: cellTxt(d, 1) });
      const r = make(); r.regen = make; ok = push(el, r, false);
    }
  }
}
// Multi-defect: two defects of the same element in one note; gold = the worse state (the prompt: never go below a state the note supports).
const COMBOS = [["12", "1130", 2, "1080", 3], ["12", "1080", 2, "1120", 3], ["38", "1130", 3, "1120", 2], ["215", "1120", 2, "1080", 3], ["234", "1130", 2, "1090", 3], ["205", "1080", 3, "1090", 4],
  ["107", "1000", 3, "1010", 2], ["107", "1000", 2, "1010", 3], ["113", "1000", 3, "1010", 4], ["310", "2210", 3, "1000", 2], ["310", "2230", 2, "2210", 3], ["311", "2220", 2, "2210", 3],
  ["300", "2310", 2, "2350", 3], ["301", "2350", 2, "2310", 4], ["110", "1130", 2, "1120", 3], ["109", "1110", 2, "1080", 3], ["321", "1130", 3, "1080", 2], ["331", "1080", 2, "1130", 3]];
for (let i = 0; i < MULTI; i++) {
  const [el, d1, c1, d2, c2] = COMBOS[i % COMBOS.length]; let ok = false;
  for (let t = 0; t < 30 && !ok; t++) {
    const make = () => {
      const a = R[d1](el, c1, false); const b = R[d2](el, c2, false);
      const worse = c2 > c1 ? b : a; const other = worse === a ? b : a;
      const part = (x) => [x.defectPart, x.measure?.t].filter(Boolean).join(" ");
      return { d: worse.d, cs: worse.cs, hard: true, hardType: "multi", defectPart: `${part(a)}; ${part(b)}`, needs: worse.needs, basis: `two defects: ${other.d} CS${other.cs} and ${worse.d} CS${worse.cs}; the worse state governs`, cell: `${worse.d} CS${worse.cs} (+${other.d} CS${other.cs})`, other: { d: other.d, cs: other.cs } };
    };
    const r = make(); r.regen = make; ok = push(el, r, false);
  }
}

// ---------- D variants: 120 removals from notes whose evidence is complete for their state ----------
const D_QUOTA = { 2: 22, 3: 22, 4: 24, 6: 24, 7: 16, 8: 10, 5: 2 };
const dPool = shuffle(out.map((o, i) => i).filter((i) => out[i].complete && out[i].r.cs >= 2 && out[i].spans.length && out[i].r.hardType !== "multi"));
const removeOf = new Map();
for (const [idS, n] of Object.entries(D_QUOTA)) {
  const id = Number(idS); let k = 0;
  for (const i of dPool) {
    if (k >= n) break; if (removeOf.has(i)) continue;
    const o = out[i]; if (!o.need.has(id)) continue;
    const span = o.spans.find((sp) => sp.id === id); if (!span) continue;
    removeOf.set(i, { id, text: span.text }); k++;
  }
}

// ---------- split + write ----------
const strata = new Map();
out.forEach((o, i) => { const key = `${o.r.d}|${o.r.cs}|${o.r.hard}`; if (!strata.has(key)) strata.set(key, []); strata.get(key).push(i); });
// Exactly 1/3 dev, stratified: walk the strata in a fixed order and deal every third note to dev.
const split = new Array(out.length);
[...strata.keys()].sort().flatMap((k) => shuffle(strata.get(k))).forEach((i, k) => { split[i] = k % 3 === 0 ? "dev" : "test"; });
// Ids are assigned in a shuffled order so the id says nothing about the label.
const order = shuffle(out.map((_, i) => i));
const rows = order.map((i, k) => {
  const o = out[i];
  const rm = removeOf.get(i);
  return {
    id: `V${String(k + 1).padStart(3, "0")}`, pack: "bridge", card: cardFor(o.el), note: o.note, cs: o.r.cs, defect: o.r.d, cell: o.r.cell,
    hard: !!o.r.hard, hardType: o.r.hardType ?? null, split: split[i], ambiguous: !!(o.r.ambiguous || o.r.measure?.ambiguous),
    basis: o.r.basis, ...(o.r.other ? { also: o.r.other } : {}), remove: rm ? [rm] : [],
    origin: "synthetic: written by Claude from rule-pack cells (Caltrans BEIM 2017 paraphrase), v2 generator",
  };
});
const file = path.join(ROOT, "eval/notes/v2.jsonl");
fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const count = (f) => rows.reduce((m, r) => { const k = f(r); m[k] = (m[k] ?? 0) + 1; return m; }, {});
console.log(`wrote ${rows.length} notes to ${path.relative(ROOT, file)}`);
console.log("cs", count((r) => r.cs), "split", count((r) => r.split), "hard", count((r) => r.hard), "D", rows.filter((r) => r.remove.length).length, count((r) => r.remove[0]?.id ?? "-"), "ambiguous", rows.filter((r) => r.ambiguous).length);
