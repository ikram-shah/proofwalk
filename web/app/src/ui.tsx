// Shared view pieces: one icon set, the logo, condition word + bar, chips, skeletons, toasts, menus and the confirm dialog.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { pack as getPack } from "@elementcall/core";

// One stroke icon set (24 px grid, 1.8 stroke), used on every web screen and drawn to match the iPhone's SF Symbols.
const P: Record<string, string> = {
  bridge: '<path d="M3 16h18M6 16v4M18 16v4M4 16c3-7 13-7 16 0"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  today: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  sent: '<path d="M4 12h3l2 3h6l2-3h3"/><path d="M6 5h12l2 7v6a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18v-6z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sign: '<path d="M4 20h16"/><path d="M14.5 4.5a2.1 2.1 0 0 1 3 3L8 17l-4 1 1-4z"/>',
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
  better: '<path d="M7 7l10 10M17 8v9H8"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  ext: '<path d="M7 17 17 7M9 7h8v8"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z"/>',
  sort: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  chart: '<path d="M4 4v16h16"/><path d="m7 14 4-4 3 3 5-6"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4M8 14h3"/>',
  wifi: '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.4a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
  checkc: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
  gauge: '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4M7.5 16.5h9M6 12h1M12 6v1M17.5 12h.5"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>',
  ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6 8v3M9 8v2M12 8v3M15 8v2M18 8v3"/>',
  updown: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>',
};

export function Icon({ n, className }: { n: string; className?: string }) {
  return <svg className={"ico" + (className ? " " + className : "")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] ?? "" }} />;
}

/** The ProofWalk mark: the arch bridge, navy on hi-vis yellow (same drawing as the app icon and favicon). */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true">
      <rect width="1024" height="1024" rx="230" fill="#FFCC00" />
      <g transform="translate(0 -62)" fill="none" stroke="#1B365D" strokeLinecap="round" strokeLinejoin="round">
        <path d="M232 650 C 352 300, 672 300, 792 650" strokeWidth="72" /><path d="M392 454V650M512 418V650M632 454V650" strokeWidth="44" />
        <path d="M160 650H864" strokeWidth="72" /><path d="M300 650V800M724 650V800" strokeWidth="72" />
      </g>
    </svg>
  );
}
export function Logo({ size = 28, word = true }: { size?: number; word?: boolean }) {
  return <span className="logo"><Mark size={size} />{word && <span className="lw">ProofWalk</span>}</span>;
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
/** Condition chip: tinted pill with a dot and the word. Colour carries urgency; the word carries meaning.
 *  One size everywhere (22px, 8px padding, 8px dot), so a word sits the same on every page. */
export function CondChip({ cs, packName = "bridge" }: { cs: number | null | undefined; packName?: string }) {
  return <span className={"cchip" + (cs ? " k" + cs : " k0")}><i />{condWord(cs, packName)}</span>;
}

/** Parts done out of the bridge's total. A full ring turns green with a check. */
export function Ring({ done, total, size = 32 }: { done: number; total: number; size?: number }) {
  const full = total > 0 && done >= total; const r = 13, c = 2 * Math.PI * r;
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 32 32" aria-label={`${done} of ${total} parts done`} role="img">
      <circle cx="16" cy="16" r={r} fill="none" style={{ stroke: "var(--track)" }} strokeWidth="3" />
      {done > 0 && <circle cx="16" cy="16" r={r} fill="none" style={{ stroke: full ? "var(--good)" : "var(--brand)", transition: "stroke-dasharray .5s" }} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(c * Math.min(done, total)) / Math.max(total, 1)} ${c}`} transform="rotate(-90 16 16)" />}
      {full ? <path d="M11 16.5l3.2 3 6-6.5" fill="none" style={{ stroke: "var(--good)" }} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        : <text x="16" y="20" textAnchor="middle" className="ringt">{done}/{total}</text>}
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

// Theme: system, light or dark. Kept in this browser; ?theme= wins for captures.
export type Theme = "system" | "light" | "dark";
const themeSubs = new Set<() => void>();
export function getTheme(): Theme { const t = document.documentElement.dataset.theme; return t === "light" || t === "dark" ? t : "system"; }
export function setTheme(t: Theme) {
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  try { localStorage.setItem("pw-theme", t); } catch { /* private mode */ }
  themeSubs.forEach((f) => f());
}
export function useTheme(): Theme { return useSyncExternalStore((f) => { themeSubs.add(f); return () => themeSubs.delete(f); }, getTheme); }
export const isDark = () => getTheme() === "dark" || (getTheme() === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

/** Light or dark in one tap (landing nav). The account menu offers System too. */
export function ThemeToggle() {
  const t = useTheme(); const dark = t === "dark" || (t === "system" && isDark());
  return <button className="iconbtn" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "Use light mode" : "Use dark mode"} title={dark ? "Light mode" : "Dark mode"}><Icon n={dark ? "sun" : "moon"} /></button>;
}

// Toasts: one line, an icon, an optional action; they leave on their own after 4 s.
type ToastT = { id: number; text: string; icon?: string; tone?: "ok" | "info" | "warn"; action?: { label: string; run: () => void } };
let toasts: ToastT[] = []; const toastSubs = new Set<() => void>(); let tid = 0;
export function toast(text: string, opts: Omit<ToastT, "id" | "text"> = {}) {
  const t = { id: ++tid, text, ...opts }; toasts = [...toasts, t]; toastSubs.forEach((f) => f());
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); toastSubs.forEach((f) => f()); }, 4200);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { toastSubs.add(f); return () => toastSubs.delete(f); }, () => toasts);
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => (
    <div key={t.id} className={"toast " + (t.tone ?? "info")}><Icon n={t.icon ?? (t.tone === "ok" ? "check" : "info")} /><span>{t.text}</span>
      {t.action && <button onClick={t.action.run}>{t.action.label}</button>}</div>))}</div>;
}

/** A dropdown menu anchored to its button. Closes on outside click and Escape; arrow keys move between items. */
export function Menu({ button, label, children, align = "end", className }: { button: ReactNode; label: string; children: (close: () => void) => ReactNode; align?: "start" | "end"; className?: string }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); (box.current?.querySelector("button") as HTMLElement | null)?.focus(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...(box.current?.querySelectorAll<HTMLElement>(".menu [role=menuitem], .menu [role=menuitemradio]") ?? [])]; if (!items.length) return;
        e.preventDefault(); const i = items.indexOf(document.activeElement as HTMLElement); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      }
    };
    addEventListener("mousedown", out); addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", out); removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className={"menuwrap" + (className ? " " + className : "")} ref={box}>
      <button className="menubtn" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)}>{button}</button>
      {open && <div className={"menu " + align} role="menu" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** Confirm dialog: a real modal (focus moves in, Escape cancels). */
export function Confirm({ title, body, ok, cancel = "Cancel", tone, onOk, onCancel }: { title: string; body: ReactNode; ok: string; cancel?: string; tone?: "danger"; onOk: () => void; onCancel: () => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { okRef.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onCancel]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t">
        <h2 id="dlg-t">{title}</h2>
        <div className="dlg-b">{body}</div>
        <div className="dlg-a"><button className="btn ghost" onClick={onCancel}>{cancel}</button><button ref={okRef} className={"btn " + (tone === "danger" ? "danger" : "primary")} onClick={onOk} data-testid="confirm-ok">{ok}</button></div>
      </div>
    </div>
  );
}

/** Grey placeholder blocks in the shape of what is loading. */
export function Skel({ w = "100%", h = 14, r = 6, style }: { w?: number | string; h?: number; r?: number; style?: React.CSSProperties }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}

/** The one disclaimer, word for word on every surface (README, Devpost, app, deck, video). Change it here and in docs/PUBLIC_LAUNCH.md together. */
export const DISCLAIMER = "ProofWalk is a demo. Bridge names and places are used for illustration, and every inspection, rating and report is sample data that does not reflect any real structure's condition; it is not for engineering or safety decisions and is not affiliated with or endorsed by any agency.";
/** What leaves the browser on /try, in plain words. */
export const PRIVACY_NOTE = "Notes you type or speak on this page may be sent to Google (Gemini through Firebase to rate them, Chrome's speech service to hear them). ProofWalk keeps your visits only in this browser. Please don't enter personal information.";
/** The footer every web page ends with. */
export function SiteFooter({ privacy = false }: { privacy?: boolean }) {
  return <footer className="legal" data-testid="disclaimer"><p>{DISCLAIMER}</p>{privacy && <p>{PRIVACY_NOTE}</p>}</footer>;
}
