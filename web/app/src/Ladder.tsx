// The ladder: Poor or Severe parts each approach missed, of the held-out set, fewer is better. Same chart as the video.
// Every count comes from src/evalData.ts (summary.json and rescore-test.json); nothing is typed by hand.
import { EVAL, type Row } from "./evalData";
import MATRIX from "./evalMatrix.json";

const missed = (r: Row) => r.severe.n - r.severe.k;
const secs = (ms: number | null) => (ms ? `${(ms / 1000).toFixed(1)} s a part` : "");

export function ladderRows() {
  const { keyword, code, phone, cloud } = EVAL;
  return [
    { key: "keyword", label: "Keyword search", where: "Offline, instant", miss: missed(keyword), hi: false },
    { key: "code", label: "Rules alone", where: "Offline, instant", miss: missed(code), hi: false },
    { key: "phone", label: "Rules + phone model", where: `Offline, ${secs(phone.p50)}`, miss: missed(phone), hi: true },
    { key: "cloud", label: "Rules + Gemini", where: "Needs signal, a call per note", miss: missed(cloud), hi: false },
  ];
}

/** Horizontal bars, longest first. compact: the overview's proof strip (no "where" line). */
export function Ladder({ compact = false }: { compact?: boolean }) {
  const rows = ladderRows(); const of = EVAL.phone.severe.n;
  const max = Math.max(...rows.map((r) => r.miss), 1);
  return (
    <div className={"ladder" + (compact ? " compact" : "")} data-testid="ladder" role="img"
      aria-label={`Poor or Severe parts missed, of ${of}: ` + rows.map((r) => `${r.label} ${r.miss}`).join(", ")}>
      {rows.map((r) => (
        <div key={r.key} className={"lr" + (r.hi ? " hi" : "")} data-testid={`ladder-${r.key}`}>
          <span className="ll"><b>{r.label}</b>{!compact && <small>{r.where}</small>}</span>
          <span className="lt" aria-hidden="true"><i style={{ width: `${(r.miss / max) * 100}%` }} /></span>
          <b className="ln">{r.miss}</b>
        </div>
      ))}
    </div>
  );
}

const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => WORDS[n] ?? String(n);
/** The Poor or Severe parts the phone missed, by what it said instead (the Poor and Severe rows of the matrix). */
export function missSplit() {
  const m = MATRIX.m; const at = (p: number) => m[2][p] + m[3][p];
  return { good: at(0), fair: at(1), none: at(4), total: at(0) + at(1) + at(4) };
}
/** The one eval framing, word for word the same on the overview, /evals, README, DEVPOST and the video description. */
export function leadLine() {
  const { phone } = EVAL;
  return `Offline, the phone caught ${phone.severe.k} of ${phone.severe.n} Poor or Severe parts, ${((phone.p50 ?? 0) / 1000).toFixed(1)} s a part, on iPhone 17 in Airplane mode.`;
}
export function missLine() {
  const x = missSplit();
  return x.good > 0
    ? `Of the ${word(x.total)} missed, ${x.good} were marked Good, ${x.fair} still flagged as worn, and ${x.none} handed back to the inspector.`
    : `None of the other ${word(x.total)} was marked Good: ${x.fair} still flagged as worn, ${x.none} handed back to the inspector instead of guessed. When it's unsure, the inspector decides.`;
}
