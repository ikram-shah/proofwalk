// Sandbox state and loop logic. Mirrors android MainViewModel / ios AppModel on the same core.
import {
  capture, deadlines, escalate, splitNote, contextLine, mask, toCsv, notice, secondOpinionPayload, closeCheckPayload, parseReview, proposalsFrom, acceptProposal, greenTagAllowed,
  type Cls, type ContextHeader, type CompanyRule, type FollowUp, type TechGuardAnswer, type HistoryItem, type ReviewFinding, type Deadlines, type InferenceProvider,
} from "@riserscribe/core";

export interface Building { id: string; alias: string; systemType: string; occupancy: string; sprinklered: "full" | "partial"; jurisdiction: string; routeOrder: number }
export interface Provenance { source: string; model: string; latencyMs: number; bytesSent: number; masked: boolean; provider: string }
export interface FindingRec {
  id: string; inspectionId: string; captureId: string; note: string; comp: string; loc: string; cls: Cls; modelClass: Cls | null; rule: string; text: string; ask: string | null;
  guardState: string; guardRaised: boolean; fromGuard: boolean; guardTrigger: string | null; techConfirmed: boolean; label: string; rev: number; provenance: Provenance;
  foundAt: string; deadlines: Deadlines; repeatOf: string | null; escalations: { from: Cls; to: Cls; at: string; by: string }[];
}
export interface Inspection { id: string; buildingId: string; ctx: ContextHeader; startedAt: string; signedOffAt: string | null; greenTagAllowed: boolean | null; closeCheckSummary: string | null }
export interface Job { id: string; inspectionId: string; kind: "SECOND_OPINION" | "CLOSE_CHECK"; findingId: string | null; baseRev: number; maskedPayload: string; approved: boolean; status: "QUEUED" | "RUNNING" | "DONE"; error: string | null }
export interface ProposalRec { id: string; findingId: string; type: string; from: string | null; to: string | null; escalation: boolean; adviceOnly: boolean; stale: boolean; cite: string | null; reason: string; label: string; status: string; baseRev: number }
export interface State {
  buildings: Building[]; history: (HistoryItem & { buildingId: string })[]; companyRules: CompanyRule[]; inspections: Inspection[]; findings: FindingRec[]; jobs: Job[]; proposals: ProposalRec[];
  role: "tech" | "senior"; counters: Record<string, number>; lastProvenance: Provenance | null; followUp: { captureId: string; inspectionId: string; note: string; f: FollowUp } | null; busy: boolean; message: string | null;
}

const uid = () => { const t = Date.now().toString(16).padStart(12, "0"); const r = crypto.getRandomValues(new Uint8Array(10)); const h = [...r].map((b) => b.toString(16).padStart(2, "0")).join(""); return `${t.slice(0, 8)}-${t.slice(8, 12)}-7${h.slice(0, 3)}-${((parseInt(h[3], 16) & 3) | 8).toString(16)}${h.slice(4, 7)}-${h.slice(7, 19)}`; };
const now = () => new Date().toISOString();

export function seedState(seed: { docs: Record<string, any> }): State {
  const s: State = { buildings: [], history: [], companyRules: [], inspections: [], findings: [], jobs: [], proposals: [], role: "tech", counters: {}, lastProvenance: null, followUp: null, busy: false, message: null };
  for (const [path, d] of Object.entries(seed.docs)) {
    const p = path.split("/");
    if (p.length === 4 && p[2] === "buildings") s.buildings.push({ id: p[3], alias: d.alias, systemType: d.systemType, occupancy: d.occupancy, sprinklered: d.sprinklered, jurisdiction: d.jurisdiction, routeOrder: d.routeOrder });
    if (p.length === 6 && p[4] === "history") s.history.push({ id: p[5], buildingId: p[3], inspectionDate: d.inspectionDate, rule: d.rule, class: d.class, component: d.component, location: d.location, text: d.text, status: d.status });
    if (p.length === 4 && p[2] === "companyRules") s.companyRules.push({ id: p[3], component: d.component, pattern: d.pattern, correctedClass: d.correctedClass, ruleId: d.ruleId, reason: d.reason });
  }
  s.buildings.sort((a, b) => a.routeOrder - b.routeOrder);
  return s;
}

type Set = (fn: (s: State) => State) => void;
type Get = () => State;

export function actions(get: Get, set: Set, provider: () => Promise<InferenceProvider>, online: () => boolean) {
  const rf = (f: FindingRec): ReviewFinding => ({ id: f.id, comp: f.comp, loc: f.loc, cls: f.cls, rule: f.rule, text: f.text, note: f.note, rev: f.rev, guardState: f.guardState });
  const hist = (bId: string) => get().history.filter((h) => h.buildingId === bId);
  const insp = (id: string) => get().inspections.find((i) => i.id === id)!;
  const bump = (src: string) => set((s) => ({ ...s, counters: { ...s.counters, [src]: (s.counters[src] ?? 0) + 1 } }));

  const queueSecond = (f: FindingRec, i: Inspection) => {
    const payload = secondOpinionPayload(rf(f), contextLine(i.ctx), get().companyRules);
    set((s) => ({ ...s, jobs: [...s.jobs, { id: uid(), inspectionId: i.id, kind: "SECOND_OPINION", findingId: f.id, baseRev: f.rev, maskedPayload: payload, approved: false, status: "QUEUED", error: null }] }));
  };

  const a = {
    start(b: Building, ctx: ContextHeader) {
      const i: Inspection = { id: uid(), buildingId: b.id, ctx, startedAt: now(), signedOffAt: null, greenTagAllowed: null, closeCheckSummary: null };
      set((s) => ({ ...s, inspections: [...s.inspections, i] })); return i.id;
    },
    async capture(inspectionId: string, note: string, opts: { techAnswer?: TechGuardAnswer; followUpAnswer?: string; replace?: string } = {}) {
      const i = insp(inspectionId); const p = await provider();
      set((s) => ({ ...s, busy: true, followUp: null }));
      let results = [await capture({ note, context: i.ctx, provider: p, company: get().companyRules, techAnswer: opts.techAnswer, followUpAnswer: opts.followUpAnswer })];
      if (results[0].status === "SPLIT_NOTE") results = await Promise.all(splitNote(note).map((n) => capture({ note: n, context: i.ctx, provider: p, company: get().companyRules })));
      const captureId = opts.replace ?? uid();
      if (opts.replace) set((s) => { const old = new Set(s.findings.filter((f) => f.captureId === opts.replace).map((f) => f.id)); return { ...s, findings: s.findings.filter((f) => !old.has(f.id)), jobs: s.jobs.filter((j) => !old.has(j.findingId ?? "")), proposals: s.proposals.filter((x) => !old.has(x.findingId)) }; });
      let follow: State["followUp"] = null;
      for (const r of results) {
        const prov: Provenance = r.inference ? { source: r.inference.source, model: r.inference.modelId, latencyMs: r.inference.latencyMs, bytesSent: r.inference.bytesSent, masked: false, provider: r.inference.providerName }
          : { source: "GUARD", model: "deterministic guard", latencyMs: 0, bytesSent: 0, masked: false, provider: r.status === "ERROR" ? `ERROR: ${r.error}` : "GUARD" };
        bump(prov.source);
        const t = now(); const b = get().buildings.find((x) => x.id === i.buildingId)!;
        const recs: FindingRec[] = r.findings.map((d) => ({
          id: uid(), inspectionId, captureId, note: r.note, comp: d.comp, loc: d.loc, cls: d.finalClass, modelClass: d.modelClass, rule: d.rule, text: d.text, ask: d.ask,
          guardState: d.guardState, guardRaised: d.guardRaised, fromGuard: d.fromGuard, guardTrigger: d.guardSpan ? `${d.guardSpan.subject} ${d.guardSpan.trigger}` : null, techConfirmed: !!opts.techAnswer,
          label: d.confidence.label, rev: 0, provenance: prov, foundAt: t, deadlines: deadlines(d.finalClass, b.jurisdiction, t), repeatOf: null, escalations: [],
        }));
        set((s) => ({ ...s, lastProvenance: prov, findings: [...s.findings, ...recs] }));
        recs.forEach((rec, k) => { if (r.findings[k].confidence.secondOpinion) queueSecond(rec, i); });
        if (!follow && r.followUp && recs[r.followUp.findingIndex]) follow = { captureId, inspectionId, note, f: r.followUp };
      }
      set((s) => ({ ...s, busy: false, followUp: follow }));
    },
    answer(ans: string) {
      const f = get().followUp; if (!f) return;
      if (f.f.kind === "GUARD_CONFIRM") {
        const t = ({ "Still closed": "STILL_CLOSED", Restored: "RESTORED", "Closed for test": "CLOSED_FOR_TEST" } as Record<string, TechGuardAnswer>)[ans];
        return a.capture(f.inspectionId, f.note, { techAnswer: t, replace: f.captureId });
      }
      return a.capture(f.inspectionId, f.note, { followUpAnswer: ans, replace: f.captureId });
    },
    dismissFollowUp() { set((s) => ({ ...s, followUp: null })); },
    editText(id: string, text: string) { set((s) => ({ ...s, findings: s.findings.map((f) => (f.id === id ? { ...f, text, rev: f.rev + 1 } : f)) })); },
    closeCheck(inspectionId: string) {
      const i = insp(inspectionId);
      const payload = closeCheckPayload(get().findings.filter((f) => f.inspectionId === inspectionId).map(rf), hist(i.buildingId), contextLine(i.ctx), get().companyRules);
      set((s) => ({ ...s, jobs: [...s.jobs.filter((j) => !(j.inspectionId === inspectionId && j.kind === "CLOSE_CHECK" && j.status === "QUEUED")), { id: uid(), inspectionId, kind: "CLOSE_CHECK", findingId: null, baseRev: 0, maskedPayload: payload, approved: false, status: "QUEUED", error: null }] }));
    },
    approve(jobId: string) { set((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, approved: true } : j)) })); return a.runJobs(); },
    async runJobs() {
      if (!online() || !get()) return;
      const p = await provider();
      for (const job of get().jobs.filter((j) => j.approved && j.status === "QUEUED")) {
        set((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === job.id ? { ...j, status: "RUNNING" } : j)) }));
        try {
          const r = await p.review(mask(job.maskedPayload).text, job.kind);
          bump(r.source);
          set((s) => ({ ...s, lastProvenance: { source: r.source, model: r.modelId, latencyMs: r.latencyMs, bytesSent: r.bytesSent, masked: true, provider: r.providerName } }));
          const parsed = parseReview(r.json); if (!parsed.doc) throw new Error("review output invalid: " + parsed.errors.join(", "));
          const fs = get().findings.filter((f) => f.inspectionId === job.inspectionId);
          const refs = Object.fromEntries(fs.map((f) => [f.id, { rev: f.rev, cls: f.cls, rule: f.rule }]));
          const base = job.findingId ? { [job.findingId]: job.baseRev } : Object.fromEntries(fs.map((f) => [f.id, f.rev]));
          const props = proposalsFrom(parsed.doc, refs, base).map((x) => ({ ...x, id: uid(), status: "PENDING", baseRev: base[x.findingId] ?? 0 }));
          set((s) => ({ ...s, proposals: [...s.proposals, ...props] }));
          if (job.kind === "CLOSE_CHECK") {
            const i = insp(job.inspectionId);
            const green = greenTagAllowed(hist(i.buildingId), fs.map((f) => f.cls));
            set((s) => ({ ...s, inspections: s.inspections.map((x) => (x.id === i.id ? { ...x, greenTagAllowed: green, closeCheckSummary: parsed.doc!.summary } : x)) }));
          }
          set((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === job.id ? { ...j, status: "DONE" } : j)) }));
        } catch (e) {
          set((s) => ({ ...s, message: `Cloud review failed: ${(e as Error).message}`, jobs: s.jobs.map((j) => (j.id === job.id ? { ...j, status: "QUEUED", error: (e as Error).message } : j)) }));
        }
      }
    },
    accept(pid: string) {
      const p = get().proposals.find((x) => x.id === pid)!; const f = get().findings.find((x) => x.id === p.findingId)!;
      const stale = p.stale || f.rev !== p.baseRev;
      const r = acceptProposal({ cls: f.cls, rule: f.rule, rev: f.rev, deadlines: f.deadlines, foundAt: f.foundAt, repeatOf: f.repeatOf, escalations: [] }, { ...p, type: p.type as any, stale }, now());
      if (!r.ok) { set((s) => ({ ...s, message: r.reason ?? null, proposals: s.proposals.map((x) => (x.id === pid ? { ...x, status: stale ? "STALE" : "REJECTED" } : x)) })); return; }
      set((s) => ({ ...s, findings: s.findings.map((x) => (x.id === f.id ? { ...x, cls: r.state.cls, rule: r.state.rule, rev: r.state.rev, deadlines: r.state.deadlines, repeatOf: r.state.repeatOf, escalations: [...x.escalations, ...r.state.escalations] } : x)),
        proposals: s.proposals.map((x) => (x.id === pid ? { ...x, status: "ACCEPTED" } : x)) }));
    },
    reject(pid: string) { set((s) => ({ ...s, proposals: s.proposals.map((x) => (x.id === pid ? { ...x, status: "REJECTED" } : x)) })); },
    correct(findingId: string, ruleId: string, reason: string, ruleClass: Cls, component: string) {
      if (get().role !== "senior") { set((s) => ({ ...s, message: "Only a senior can set company rules." })); return; }
      const f = get().findings.find((x) => x.id === findingId)!;
      const cls: Cls = f.guardState === "ACTIVE" && ruleClass !== "impairment" ? "impairment" : ruleClass;
      const cr: CompanyRule = { id: uid(), component: component as any, pattern: mask(f.note.split(/\s+/).slice(0, 8).join(" ")).text, correctedClass: ruleClass, ruleId, reason: reason || "Senior correction" };
      set((s) => ({ ...s, companyRules: [...s.companyRules, cr], message: "Company rule saved. Next capture uses it.", findings: s.findings.map((x) => (x.id === findingId ? { ...x, rule: ruleId, cls, comp: component, rev: x.rev + 1 } : x)) }));
    },
    signOff(id: string) { set((s) => ({ ...s, inspections: s.inspections.map((i) => (i.id === id ? { ...i, signedOffAt: now() } : i)) })); },
    setRole(role: "tech" | "senior") { set((s) => ({ ...s, role })); },
    msg(m: string | null) { set((s) => ({ ...s, message: m })); },
  };
  return a;
}

export const classLabel = (c: string) => ({ impairment: "Impairment", critical: "Critical deficiency", noncritical: "Noncritical deficiency" } as Record<string, string>)[c] ?? "Observation";

export function exportPack(s: State, inspectionId: string) {
  const i = s.inspections.find((x) => x.id === inspectionId)!; const b = s.buildings.find((x) => x.id === i.buildingId)!;
  const fs = s.findings.filter((f) => f.inspectionId === inspectionId);
  const csv = toCsv(fs.map((f) => ({ finding_id: f.id, building: b.alias, component: f.comp, location: f.loc, class: f.cls, tag: f.deadlines.tag, rule: f.rule, cite: f.deadlines.cite ?? "", text: f.text, original_note: f.note, label: f.label, guard_state: f.guardState, owner_due: f.deadlines.owner?.dueAt ?? "", ahj_due: f.deadlines.ahj?.dueAt ?? "", source: f.provenance.source, model: f.provenance.model, signed_off: i.signedOffAt ? "yes" : "no" })));
  const summary = [`RiserScribe closeout: ${b.alias}`, `Inspection started ${i.startedAt}; signed off ${i.signedOffAt ?? "not yet"}`, `Context: ${contextLine(i.ctx)}`,
    ...(i.greenTagAllowed == null ? [] : [i.greenTagAllowed ? "GREEN tag allowed." : "No GREEN tag: deficiencies remain (69A-46.041(4)(a))."]),
    ...fs.map((f) => `- [${f.cls.toUpperCase()} / ${f.deadlines.tag}] ${f.text} (${f.loc || "location n/a"}; ${f.rule}${f.repeatOf ? `; repeat of ${f.repeatOf}` : ""})`),
    "", "Drafted by RiserScribe; reviewed and signed by the licensed technician."].join("\n");
  const notices = fs.filter((f) => f.cls !== "observation").flatMap((f) => {
    const slots = { buildingAlias: b.alias, inspectionDate: i.startedAt.slice(0, 10), findingText: f.text, classLabel: classLabel(f.cls), tag: f.deadlines.tag, ownerDue: f.deadlines.owner?.dueAt, ahjDue: f.deadlines.ahj?.dueAt, cite: f.deadlines.cite ?? "", ruleId: f.rule, contractorName: "Demo Fire Protection" };
    return [notice("owner", slots), notice("ahj", slots)];
  });
  return { csv, summary, notices };
}
export { escalate };
