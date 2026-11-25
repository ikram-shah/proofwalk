// Shared view pieces: icons, the condition bar and word, the progress ring.
import { useState } from "react";
import { pack as getPack } from "@elementcall/core";

const P: Record<string, string> = {
  bridge: '<path d="M3 16h18M6 16v4M18 16v4M4 16c3-7 13-7 16 0"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  today: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  sent: '<path d="M4 12h3l2 3h6l2-3h3"/><path d="M6 5h12l2 7v6a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18v-6z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  deck: '<path d="M3 9h18M3 13h18M6 13v6M18 13v6"/>',
  girder: '<path d="M3 6h18M3 18h18M12 6v12M8 6v12M16 6v12"/>',
  bearing: '<rect x="5" y="9" width="14" height="6" rx="1.5"/><path d="M3 6h18M3 18h18"/>',
  joint: '<path d="M3 10h7M14 10h7M10 7v6M14 7v6M3 14h18"/>',
  pier: '<path d="M4 6h16M8 6v14M16 6v14M5 20h14"/>',
  rail: '<path d="M3 8h18M3 14h18M6 8v10M12 8v10M18 8v10"/>',
  nosig: '<path d="M3 20h.01M8 20v-4M13 20v-8M18 20V8M3 3l18 18"/>',
  sig: '<path d="M3 20h.01M8 20v-4M13 20v-8M18 20V8"/>',
  kb: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3ZM12 9v4M12 17h.01"/>',
  up: '<path d="M7 17 17 7M8 7h9v9"/>',
  flat: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  down: '<path d="M7 7l10 10M17 8v9H8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  ext: '<path d="M7 17 17 7M9 7h8v8"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  house: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
};

export function Icon({ n, className }: { n: string; className?: string }) {
  return <svg className={"ico" + (className ? " " + className : "")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] ?? "" }} />;
}

/** "Good", "Fair", "Poor", "Severe" for bridges; the pack's own words elsewhere. Never the code. */
export function condWord(cs: number | null | undefined, packName = "bridge"): string { return cs ? getPack(packName).levels[String(cs)] ?? String(cs) : "Not rated"; }

/** Pack text in plain words: "CS2" becomes "Fair". */
export function plain(text: string, packName = "bridge"): string { return text.replace(/\bCS([1-4])\b/g, (_, k) => getPack(packName).levels[k] ?? k); }

/** Four segments filled to the condition. The word always sits beside it. */
export function CondBar({ cs }: { cs: number | null | undefined }) {
  return <span className={"cb" + (cs ? " k" + cs : "")} aria-hidden="true"><i /><i /><i /><i /></span>;
}
export function Cond({ cs, packName = "bridge" }: { cs: number | null | undefined; packName?: string }) {
  return <span className="cond"><span className={"cw" + (cs ? " k" + cs : "")}>{condWord(cs, packName)}</span><CondBar cs={cs} /></span>;
}

/** Parts done out of the bridge's total. A full ring turns green with a check. */
export function Ring({ done, total }: { done: number; total: number }) {
  const full = total > 0 && done >= total; const r = 13, c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 32 32" aria-label={`${done} of ${total} parts done`} role="img">
      <circle cx="16" cy="16" r={r} fill="none" style={{ stroke: "var(--hair)" }} strokeWidth="3" />
      {done > 0 && <circle cx="16" cy="16" r={r} fill="none" style={{ stroke: full ? "var(--good)" : "var(--link)" }} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(c * Math.min(done, total)) / Math.max(total, 1)} ${c}`} transform="rotate(-90 16 16)" />}
      {full && <path d="M11 16.5l3.2 3 6-6.5" fill="none" style={{ stroke: "var(--good)" }} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** Icon for a part, by its name. */
export function partIcon(name: string): string {
  const n = name.toLowerCase();
  if (/deck|slab|approach/.test(n)) return "deck";
  if (/girder|beam|stringer/.test(n)) return "girder";
  if (/bearing/.test(n)) return "bearing";
  if (/joint/.test(n)) return "joint";
  if (/rail/.test(n)) return "rail";
  return "pier";
}

/** Light or dark: follows the device until the person picks one; the pick is kept in this browser. */
export function ThemeToggle() {
  const cur = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const [t, setT] = useState(cur);
  const flip = () => { const n = t === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = n; try { localStorage.setItem("pw-theme", n); } catch { /* private mode */ } setT(n); };
  return <button className="thm" onClick={flip} aria-label={t === "dark" ? "Use light mode" : "Use dark mode"} title={t === "dark" ? "Light mode" : "Dark mode"}><Icon n={t === "dark" ? "sun" : "moon"} /></button>;
}
