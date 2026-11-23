import { MOCK } from "../spec";
import { compileCard, type Card } from "../card";
import { callElement } from "../call";
import type { MaskedText } from "../mask";
import type { CloudKind, InferenceMode, InferenceProvider, InferenceResult } from "./types";

const line = (text: string, re: RegExp) => re.exec(text)?.[1] ?? null;

/** Rebuild the card the prompt carries (pack, element, unit, total, defects, fracture flag). */
export function cardFromPrompt(prompt: string): Card | null {
  const packName = line(prompt, /^PACK (\S+)/m);
  const el = /^ELEMENT (\S+) (.*?) \| unit (\S+) \| total ([0-9.]+) \| fracture critical: (yes|no)$/m.exec(prompt);
  if (!packName || !el) return null;
  const ids = [...prompt.matchAll(/^DEFECT (\S+) /gm)].map((m) => m[1]);
  const card = compileCard(packName, { structureId: "", bridgeName: "", elementId: el[1], totalQty: Number(el[4]), fractureCritical: el[5] === "yes", last: null, overrides: [] });
  return { ...card, defects: card.defects.filter((d) => ids.includes(d.id)) };
}

/** Code-only answer in the model's format. Labelled MOCK; never passes for a model. */
export function mockCall(prompt: string, note: string): { d: string; cs: number; q: number | null; m: number[] } {
  const card = cardFromPrompt(prompt);
  if (!card) return { d: "0", cs: 1, q: null, m: [] };
  const r = callElement(card, note, null);
  return { d: r.defect ?? "0", cs: r.cs ?? 1, q: r.q, m: r.checklist.filter((c) => !c.present).map((c) => c.id) };
}

const section = (text: string, start: string, end: string) => { const a = text.indexOf(start); if (a < 0) return ""; const b = text.indexOf(end, a + start.length); return text.slice(a + start.length, b < 0 ? undefined : b).trim(); };

/** Re-runs the code call on the note and disagrees only when words or numbers support a higher state than the field call. */
export function mockRecheck(payload: string) {
  let call: any = {};
  try { call = JSON.parse(section(payload, "FIELD CALL:\n", "\nNOTE (masked):")); } catch { /* keep empty */ }
  const note = section(payload, "NOTE (masked):\n", "\nFULL MANUAL TEXT:");
  if (!call.pack || !call.element) return { v: "UNSURE", d: null, cs: null, q: null, reason: "MOCK: field call not readable.", used: ["note"] };
  const card = compileCard(call.pack, { structureId: "", bridgeName: "", elementId: call.element, totalQty: 0, fractureCritical: false, last: null, overrides: [] });
  const r = callElement(card, note, null);
  const floor = Math.max(r.measured?.cs ?? 0, r.cue?.cs ?? 0);
  if (floor && call.cs !== null && floor > call.cs) return { v: "DISAGREE", d: r.defect, cs: floor, q: null, reason: `MOCK: the note supports ${[r.measured?.why, r.cue?.why].filter(Boolean).join("; ")}, above the field call.`, used: ["note", "manual"] };
  return { v: "AGREE", d: null, cs: null, q: null, reason: "MOCK: rule-based re-read of the note found nothing higher.", used: ["note", "manual"] };
}

export function mockCloud(payload: string, kind: CloudKind): unknown {
  if (kind === "RECHECK") return mockRecheck(payload);
  if (kind === "RECORD") return { issues: [], narrative: "MOCK: no model was called. Code record checks ran on the phone." };
  const a = payload.indexOf("{"), b = payload.indexOf("\nFULL MANUAL TEXT");
  try { return JSON.parse(payload.slice(a, b).trim()); } catch { return {}; }
}

export class MockProvider implements InferenceProvider {
  readonly name = "MOCK" as const;
  async call(prompt: string, note: string, _mode: InferenceMode): Promise<InferenceResult> {
    return { json: JSON.stringify(mockCall(prompt, note)), source: "MOCK", modelId: MOCK.modelId, latencyMs: 0, bytesSent: 0, providerName: "MOCK" };
  }
  async cloud(payload: MaskedText, kind: CloudKind): Promise<InferenceResult> {
    return { json: JSON.stringify(mockCloud(payload, kind)), source: "MOCK", modelId: MOCK.modelId, latencyMs: 0, bytesSent: 0, providerName: "MOCK" };
  }
}
