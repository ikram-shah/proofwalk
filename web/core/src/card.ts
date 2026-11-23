import { pack, defectOf, elementOf, levelLong, levelName } from "./spec";
import { fmt } from "./text";
import type { Band, RulePack } from "./types";

export interface LastCycle { year: number; cs: number; qty: number; defect: string | null; note: string }
export interface CardInput {
  structureId: string; bridgeName: string; elementId: string; totalQty: number; fractureCritical: boolean;
  last: LastCycle | null; overrides: string[];
}
export interface CardDefect { id: string; name: string; cells: Record<string, string>; bands: string; needs: Record<string, number[]> }
export interface Card {
  pack: string; structureId: string; bridgeName: string;
  element: { id: string; name: string; unit: string; totalQty: number; fractureCritical: boolean };
  last: LastCycle | null; defects: CardDefect[]; evidence: { id: number; label: string }[]; overrides: string[];
}

export function bandsText(p: RulePack, kind: string, bands: Band[]): string {
  const unit = UNITS[kind] ?? "";
  const parts: string[] = [];
  let prev: number | null = null;
  for (const b of bands) {
    const lv = levelName(p, b.cs);
    if (b.below !== undefined) { parts.push(`${lv} <${fmt(b.below)}`); prev = b.below; }
    else if (b.atMost !== undefined) { parts.push(`${lv} <=${fmt(b.atMost)}`); prev = b.atMost; }
    else parts.push(prev === null ? `${lv}` : `${lv} >${fmt(prev)}`);
  }
  return `${kind}${unit ? " " + unit : ""}: ${parts.join(", ")}`;
}
export const UNITS: Record<string, string> = { width: "in", thickness: "in", depth: "in", diameter: "in", area: "sf", length: "ft", count: "ea", pct: "%" };

/** Night-before card, compiled in code from the rule pack and last cycle. The cloud compile may rewrite cells and overrides. */
export function compileCard(packName: string, input: CardInput): Card {
  const p = pack(packName);
  const el = elementOf(p, input.elementId);
  if (!el) throw new Error(`element ${input.elementId} not in pack ${packName}`);
  const defects = el.defects.map((id) => {
    const d = defectOf(p, id)!;
    return { id: d.id, name: d.name, cells: { ...d.cells }, bands: d.measure.map((m) => bandsText(p, m.kind, m.bands)).join("; "), needs: { ...d.evidence } };
  });
  return {
    pack: packName, structureId: input.structureId, bridgeName: input.bridgeName,
    element: { id: el.id, name: el.name, unit: el.unit, totalQty: input.totalQty, fractureCritical: input.fractureCritical },
    last: input.last, defects, evidence: p.evidence.map((e) => ({ id: e.id, label: e.label })), overrides: [...input.overrides],
  };
}

/** The card as the on-device model sees it. */
export function cardText(card: Card): string {
  const p = pack(card.pack);
  const el = card.element;
  const L: string[] = [];
  L.push(`PACK ${card.pack} | STRUCTURE ${card.structureId} ${card.bridgeName}`);
  L.push(`ELEMENT ${el.id} ${el.name} | unit ${el.unit} | total ${fmt(el.totalQty)} | fracture critical: ${el.fractureCritical ? "yes" : "no"}`);
  if (card.last) L.push(`LAST ${card.last.year}: ${levelName(p, card.last.cs)} ${fmt(card.last.qty)} ${el.unit}, defect ${card.last.defect ?? "none"}. Note: ${card.last.note}`);
  else L.push("LAST none");
  L.push(`LEVELS ${["1", "2", "3", "4"].map((k) => levelLong(p, Number(k))).join(", ")}`);
  L.push(`EVIDENCE ${card.evidence.map((e) => `${e.id} ${e.label}`).join("; ")}`);
  for (const d of card.defects) {
    L.push(`DEFECT ${d.id} ${d.name}`);
    for (const k of ["1", "2", "3", "4"]) if (d.cells[k] !== undefined && d.cells[k] !== "-") L.push(` ${levelName(p, Number(k))}: ${d.cells[k]}`);
    if (d.bands) L.push(` bands ${d.bands}`);
    const needs = Object.keys(d.needs).sort().filter((k) => d.needs[k].length).map((k) => `${levelName(p, Number(k))}: ${d.needs[k].join(",")}`);
    if (needs.length) L.push(` needs ${needs.join("; ")}`);
  }
  for (const o of card.overrides) L.push(`RULE ${o}`);
  return L.join("\n");
}
