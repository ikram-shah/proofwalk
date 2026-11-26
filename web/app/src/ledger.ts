// Where a visit ran, counted from the saved records: "4 rated on this phone · 1 cloud call".
// Code that runs in the browser or on the phone (RULES, MOCK) counts as on the phone; a recorded answer is labelled as one.
export interface Ledger { phone: number; cloud: number; replay: number; reportInCode: boolean }

export function ledger(calls: { source: string }[], reportBy: { source: string; modelId?: string } | null | undefined): Ledger {
  const l: Ledger = { phone: 0, cloud: 0, replay: 0, reportInCode: false };
  for (const c of calls) {
    if (c.source === "IN_CLOUD") l.cloud++;
    else if (c.source === "FIXTURE") l.replay++;
    else l.phone++;
  }
  if (reportBy?.source === "IN_CLOUD") l.cloud++;
  else if (reportBy?.source === "FIXTURE") l.replay++;
  else if (reportBy) { l.reportInCode = true; if (/the cloud report/.test(reportBy.modelId ?? "")) l.cloud++; } // asked, but its report was not used
  return l;
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
export function ledgerText(l: Ledger, phone = "this phone"): string {
  return [
    `${l.phone} rated on ${phone}`,
    n(l.cloud, "cloud call", "cloud calls"),
    ...(l.replay ? [n(l.replay, "recorded answer", "recorded answers")] : []),
    ...(l.reportInCode ? ["report drafted without the cloud"] : []),
  ].join(" · ");
}
