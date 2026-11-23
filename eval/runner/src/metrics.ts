export interface ARow { id: string; gold: number; pred: number | null; hard: boolean; source?: string; latencyMs?: number | null }
export interface DRow { id: string; removed: number; flagged: number[] }

const r3 = (x: number) => Math.round(x * 1000) / 1000;
export function metricsA(rows: ARow[]) {
  const sev = rows.filter((r) => r.gold >= 3);
  const ok = (f: (r: ARow) => boolean, rs = rows) => (rs.length ? r3(rs.filter(f).length / rs.length) : null);
  const hard = rows.filter((r) => r.hard);
  const lat = rows.map((r) => r.latencyMs).filter((x): x is number => typeof x === "number");
  return {
    n: rows.length, severe: sev.length,
    recall34: ok((r) => (r.pred ?? 0) >= 3, sev),
    exact: ok((r) => r.pred === r.gold),
    within1: ok((r) => r.pred !== null && Math.abs(r.pred - r.gold) <= 1),
    hardExact: ok((r) => r.pred === r.gold, hard), hardN: hard.length,
    overcall: ok((r) => (r.pred ?? 0) > r.gold), undercall: ok((r) => r.pred !== null && r.pred < r.gold),
    medianLatencyMs: lat.length ? lat.sort((a, b) => a - b)[Math.floor(lat.length / 2)] : null,
  };
}
export function metricsD(rows: DRow[]) {
  return { n: rows.length, missingRecall: rows.length ? r3(rows.filter((r) => r.flagged.includes(r.removed)).length / rows.length) : null, flagsPerNote: rows.length ? r3(rows.reduce((s, r) => s + r.flagged.length, 0) / rows.length) : null };
}
