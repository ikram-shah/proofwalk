export type Label = "READY" | "CHECK" | "NEEDS_CALL";
export type Source = "ON_DEVICE" | "IN_CLOUD" | "MOCK" | "FIXTURE" | "RULES";

export interface Band { cs: number; below?: number; atMost?: number }
export interface MeasureRule { kind: string; bands: Band[] }
export interface Cue { phrase: string; cs: number }
export interface Defect {
  id: string; name: string; keywords: string[]; cells: Record<string, string>; measure: MeasureRule[]; cues: Cue[];
  evidence: Record<string, number[]>; verified: boolean; cite: string;
}
export interface ElementDef { id: string; name: string; unit: string; defects: string[] }
export interface Detect { defect?: boolean; location?: boolean; measure?: string[]; any?: string[]; attachment?: string; requireAny?: string[]; requireAttachment?: string }
export interface EvidenceItem { id: number; key: string; label: string; why: string; detect: Detect }
export interface RecordItem { id: string; label: string }
export interface RulePack {
  pack: string; version: string; title: string; levelPrefix: string; levels: Record<string, string>; note: string; source: string;
  evidence: EvidenceItem[]; clearPhrases: string[]; always: number[]; changeEvidence: number[]; priority: number[]; cues: Cue[]; criticalCues: string[];
  recordItems: RecordItem[]; elements: ElementDef[]; defects: Defect[];
}

/** The ~20-token on-device answer: defect id, condition state, quantity, missing evidence ids. */
/** cut: the answer was cut off and only d/cs were salvaged; it fails the schemaValid confidence check. */
export interface ModelCall { d: string; cs: number; q: number | null; m: number[]; v?: string; loc?: string; cut?: true }
