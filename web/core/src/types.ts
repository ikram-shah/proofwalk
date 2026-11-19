export type Comp = "sprinkler_head" | "control_valve" | "flow_switch" | "tamper_switch" | "fdc" | "gauge" | "piping" | "hanger" | "drain" | "spare_cabinet" | "pump" | "other";
export type Cls = "impairment" | "critical" | "noncritical" | "observation";
export type GuardState = "ACTIVE" | "AMBIGUOUS" | "RESTORED_OR_TEST" | "NONE";
export type Label = "READY" | "CHECK" | "NEEDS_CALL";
export type Source = "ON_DEVICE" | "IN_CLOUD" | "MOCK" | "FIXTURE";

export interface Finding { comp: Comp; loc: string; cls: Cls; rule: string; text: string; ask: string | null }
export interface FindingsDoc { f: Finding[] }

export interface RuleLine { id: string; class: Cls; component: Comp; summary: string; jurisdictionSensitive: boolean; cite: string; reviewStatus: string }

export interface ContextHeader { systemType: string; occupancyHazard: string; sprinklered: "full" | "partial" }
