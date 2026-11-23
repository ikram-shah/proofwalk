// Single source of truth: the JSON files in /spec. Every platform loads the same files.
import spec from "../../../spec/spec.json";
import evidence from "../../../spec/evidence.json";
import mask from "../../../spec/mask.json";
import confidence from "../../../spec/confidence.json";
import budget from "../../../spec/budget.json";
import mock from "../../../spec/mock.json";
import rcDefaults from "../../../spec/remoteconfig.defaults.json";
import schemaOnDevice from "../../../spec/schema.ondevice.json";
import schemaRecheck from "../../../spec/schema.recheck.json";
import schemaRecord from "../../../spec/schema.record.json";
import schemaCard from "../../../spec/schema.card.json";
import bridge from "../../../spec/rulepack.bridge.v1.json";
import nspire from "../../../spec/rulepack.nspire.v1.json";
import callTpl from "../../../spec/prompts/call.txt?raw";
import compileTpl from "../../../spec/prompts/compile_card.txt?raw";
import recheckTpl from "../../../spec/prompts/recheck.txt?raw";
import recordTpl from "../../../spec/prompts/record_check.txt?raw";
import type { Defect, ElementDef, RulePack } from "./types";

export const SPEC = spec;
export const EVIDENCE = evidence;
export const MASK = mask;
export const CONFIDENCE = confidence;
export const BUDGET = budget;
export const MOCK = mock;
export const RC_DEFAULTS = rcDefaults;
export const SCHEMA_ONDEVICE = schemaOnDevice;
const SCHEMA_RECHECK = schemaRecheck;
const SCHEMA_RECORD = schemaRecord;
export const SCHEMA_CARD = schemaCard;
/** Enum values the cloud parsers accept, read from the cloud output schemas. */
export const VERDICTS: string[] = SCHEMA_RECHECK.properties.v.enum;
export const USED: string[] = SCHEMA_RECHECK.properties.used.items.enum;
export const RECORD_KINDS: string[] = SCHEMA_RECORD.properties.issues.items.properties.kind.enum;
export const PROMPTS = { call: callTpl, compileCard: compileTpl, recheck: recheckTpl, recordCheck: recordTpl };

export const PACKS: Record<string, RulePack> = { bridge: bridge as unknown as RulePack, nspire: nspire as unknown as RulePack };
export function pack(name: string): RulePack {
  const p = PACKS[name];
  if (!p) throw new Error(`unknown rule pack ${name}`);
  return p;
}
export function defectOf(p: RulePack, id: string): Defect | undefined { return p.defects.find((d) => d.id === id); }
export function elementOf(p: RulePack, id: string): ElementDef | undefined { return p.elements.find((e) => e.id === id); }
/** "CS2" for bridges, "Moderate" for packs without a prefix. */
export function levelName(p: RulePack, cs: number): string { return p.levelPrefix ? `${p.levelPrefix}${cs}` : p.levels[String(cs)] ?? String(cs); }
export function levelLong(p: RulePack, cs: number): string { return p.levelPrefix ? `${p.levelPrefix}${cs} ${p.levels[String(cs)]}` : p.levels[String(cs)] ?? String(cs); }
