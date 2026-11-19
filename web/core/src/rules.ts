import { RULEPACK } from "./spec";
import type { Cls, Comp, RuleLine } from "./types";

export const RULES: RuleLine[] = RULEPACK.rules as RuleLine[];
const BY_ID = new Map(RULES.map((r) => [r.id, r]));
export function ruleById(id: string): RuleLine | undefined { return BY_ID.get(id); }
export function compactRuleLine(r: RuleLine): string { return `${r.id}|${r.class}|${r.component}|${r.summary}`; }
export const SEVERITY: Record<Cls, number> = { observation: 0, noncritical: 1, critical: 2, impairment: 3 };
export function moreSevere(a: Cls, b: Cls): Cls { return SEVERITY[a] >= SEVERITY[b] ? a : b; }
export type { Comp };
