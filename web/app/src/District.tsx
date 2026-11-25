// /district: the manager's view. Bridges grouped by what they need from the manager; one page per bridge visit.
import { pack as getPack } from "@elementcall/core";
import { districtName, nav } from "./App";
import { csvFor, notifyEngineer, partName, pastCycles, rows, signOff, useStore, type Row, type Stage } from "./store";
import { Cond, Icon, plain } from "./ui";

const PHOTO = 6; // "Photo with scale": kept in the rule pack for eval comparability; the voice-only app never asks for it.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function topLine(r: Row): string {
  const rep = r.visit?.report;
  if (r.stage === "FIELD") return `${r.calls.length} of ${r.bridge.elements.length} parts rated so far.`;
  if (r.stage === "WAITING") return "Done on site. The report comes once the phone has signal.";
  if (r.stage === "SCHEDULED") return "Not visited yet this cycle.";
  const now = rep?.repairs.find((x) => x.when === "NOW");
  const worse = rep?.changes.find((c) => c.dir === "WORSE");
  return now ? now.action + "." : worse ? worse.text : "No change since the last inspection.";
}

function Tags({ r }: { r: Row }) {
  if (r.stage === "SIGNED") return <span className="tag ok"><Icon n="check" />Signed</span>;
  if (r.stage === "FIELD") return <span className="tag">In the field</span>;
  if (r.stage === "WAITING") return <span className="tag">Waiting for signal</span>;
  if (r.stage === "SCHEDULED") return <span className="tag">Scheduled</span>;
  return <>
    {r.now > 0 && <span className="tag now">{r.now} now</span>}
    {r.soon > 0 && <span className="tag soon">{r.soon} soon</span>}
    {r.now + r.soon === 0 && <span className="tag">Nothing urgent</span>}
  </>;
}

function BridgeRow({ r }: { r: Row }) {
  const b = r.bridge;
  return (
    <a className="br-row" href={`/district/${b.id}`} onClick={nav(`/district/${b.id}`)} data-testid={`row-${b.id}`}>
      <span className="nm"><b>{b.name}</b><span className="id">{b.id}</span></span>
      {r.worst ? <Cond cs={r.worst} packName={b.pack} /> : <span className="quiet">Not rated yet</span>}
      <span className="what">{topLine(r)}</span>
      <span className="st"><Tags r={r} /></span>
      <Icon n="chev" className="chev" />
    </a>
  );
}

const SECTIONS: { stage: Stage; title: string; why: string }[] = [
  { stage: "SIGN", title: "Needs your sign-off", why: "Most urgent first" },
  { stage: "FIELD", title: "In the field today", why: "" },
  { stage: "WAITING", title: "Waiting for signal", why: "Done on site, not sent yet" },
  { stage: "SIGNED", title: "Signed off", why: "" },
  { stage: "SCHEDULED", title: "Coming up", why: "" },
];

export function DistrictList() {
  const s = useStore((x) => x);
  const rs = rows(s);
  const urgency = (a: Row, b: Row) => b.now - a.now || b.soon - a.soon || (b.worst ?? 0) - (a.worst ?? 0) || b.worse - a.worse;
  const sign = rs.filter((r) => r.stage === "SIGN");
  return (
    <div className="page" data-testid="district">
      <h1 className="h1">{districtName(s.orgId)}</h1>
      <p className="sub">{plural(rs.length, "bridge")} this cycle. Real South Bay places; the structures, notes and ratings are invented.</p>
      <div className="kp">
        <div className="hvk"><b>{sign.length}</b><span>Waiting for your sign-off</span></div>
        <div><b>{sign.filter((r) => r.worse > 0).length}</b><span>Getting worse since last time</span></div>
        <div><b>{sign.reduce((n, r) => n + r.now, 0)}</b><span>Repairs due now</span></div>
        <div><b>{rs.filter((r) => r.stage === "SIGNED").length}</b><span>Signed off</span></div>
      </div>
      {SECTIONS.map(({ stage, title, why }) => {
        const list = rs.filter((r) => r.stage === stage).sort(stage === "SIGN" ? urgency : () => 0);
        if (!list.length) return null;
        return (
          <section key={stage} className="sec" data-testid={`sec-${stage}`}>
            <h2 className="sec-h">{title}<span className="c">{list.length}</span>{why && <span className="why">{why}</span>}</h2>
            {list.map((r) => <BridgeRow key={r.bridge.id} r={r} />)}
          </section>
        );
      })}
    </div>
  );
}

const WHEN: Record<string, [string, string]> = { NOW: ["now", "Now"], SOON: ["soon", "Soon"], PLAN: ["", "Plan"] };

export function BridgeReport({ id }: { id: string }) {
  const s = useStore((x) => x);
  const r = rows(s).find((x) => x.bridge.id === id);
  if (!r) return <div className="page"><div className="crumbs"><a href="/district" onClick={nav("/district")}>District</a></div><h1 className="h1">No bridge {id}</h1></div>;
  const b = r.bridge; const p = getPack(b.pack); const rep = r.visit?.report ?? null;
  const signed = r.stage === "SIGNED" ? s.signoffs.filter((x) => x.structureId === id).pop() : null;
  const needEngineer = r.worst === 4 || r.now > 0;
  const notified = s.notified.includes(id);
  const label = (ev: number) => p.evidence.find((e) => e.id === ev)?.label ?? String(ev);
  const by = r.visit?.reportBy;
  const csv = "data:text/csv;charset=utf-8," + encodeURIComponent(csvFor(s, id));
  return (
    <div className="page" data-testid="report">
      <div className="crumbs"><a href="/district" onClick={nav("/district")}>{districtName(s.orgId)}</a> / {b.id}</div>
      <h1 className="h1">{b.name}</h1>
      <p className="sub">{b.id} · {b.owner}{r.visit ? ` · inspected ${day(r.visit.doneAt)}` : ""}</p>
      {r.stage === "FIELD" && <div className="wait" style={{ marginTop: 24 }}>Still in the field: {r.calls.length} of {b.elements.length} parts rated. The report appears here once the inspector is done with this bridge.</div>}
      {r.stage === "WAITING" && <div className="wait" style={{ marginTop: 24 }}>Done on site {day(r.visit!.doneAt)}. The phone sends the visit when it has signal, and the report follows.</div>}
      {r.stage === "SCHEDULED" && <div className="wait" style={{ marginTop: 24 }}>Not visited yet this cycle. The parts below show past inspections.</div>}
      <div className="rep">
        <div className="pn" data-testid="parts">
          <h3>Parts<span className="r">{r.calls.length} of {b.elements.length} rated</span></h3>
          {b.elements.map((e) => {
            const c = r.calls.find((x) => x.elementId === e.id);
            const past = pastCycles(s, id, e.id);
            const miss = (c?.missing ?? []).filter((m) => m !== PHOTO);
            return (
              <div className="part" key={e.id}>
                <div className="pt"><b>{partName(b.pack, e.id)}</b>
                  <div className="hist">
                    {past.map((h) => <span className="y" key={h.year}><i className={"sq k" + h.cs} />{h.year}</span>)}
                    {c && <><span className="ar">→</span><span className="y"><i className={"sq k" + c.cs} />Today</span></>}
                  </div>
                </div>
                <div className="c">{c ? <Cond cs={c.cs} packName={b.pack} /> : <span className="quiet">Not rated</span>}</div>
                {c?.note && <div className="note">“{c.note}”</div>}
                {miss.length > 0 && <div className="miss"><span className="hv">Missing</span>{miss.map(label).join(", ")}</div>}
              </div>
            );
          })}
        </div>
        <div>
          {rep ? <>
            <div className="pn cloud" data-testid="changes">
              <h3><Icon n="cloud" />What's changing</h3>
              {rep.changes.length === 0 && rep.links.length === 0 && <div className="quiet">No change since the last inspection.</div>}
              {rep.changes.map((c) => (
                <div className="line-i" key={c.elementId}>
                  <Icon n={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "down" : "flat"} className={c.dir === "WORSE" ? "up" : c.dir === "BETTER" ? "down" : "flat"} /><span>{words(c.text, b.pack)}</span>
                </div>
              ))}
              {rep.links.map((l) => <div className="line-i" key={l.elements.join()}><Icon n="link" className="flat" /><span>{words(l.text, b.pack)}</span></div>)}
            </div>
            <div className="pn cloud" data-testid="repairs">
              <h3><Icon n="wrench" />Repairs, most urgent first</h3>
              {rep.repairs.length === 0 && <div className="quiet">No repairs due.</div>}
              {rep.repairs.map((x, i) => (
                <div className="rk" key={x.elementId + i}>
                  <span className="n">{i + 1}</span>
                  <span><b>{words(x.action, b.pack)}</b><span className="quiet">{words(x.why, b.pack)}</span></span>
                  <span className={"tag " + WHEN[x.when][0]}>{WHEN[x.when][1]}</span>
                </div>
              ))}
            </div>
            {rep.issues.length > 0 && (
              <div className="pn" data-testid="issues">
                <h3><Icon n="alert" />Check before you sign</h3>
                {rep.issues.map((x, i) => <div className="line-i" key={i}><span>{issueText(x, b.pack)}</span></div>)}
              </div>
            )}
            <div className="by">{!by || by.source === "MOCK" || by.source === "RULES" ? "This demo works the report out in code. Live, one Gemini Flash-Lite call writes it for the whole visit." : `Written in one call for this visit by ${by.modelId}, ${day(by.at)}.`}</div>
          </> : r.stage !== "SCHEDULED" && <div className="wait">The report on what changed and what to fix comes once the visit is sent.</div>}
        </div>
      </div>
      {rep && (
        <div className="signbar" data-testid="signbar">
          <span className="msg">{signed ? `Signed off ${day(signed.at)}.` : needEngineer ? "A part is Severe or needs a repair now. The engineer should hear today." : "Read what changed and the repairs, then sign."}</span>
          {needEngineer && (notified ? <span className="okb"><Icon n="check" />Engineer notified</span> : <button className="b warn" onClick={() => notifyEngineer(id)}><Icon n="bell" />Notify engineer</button>)}
          <a className="b line" href={csv} download={`${id}.csv`}><Icon n="download" />CSV</a>
          {signed ? <span className="okb"><Icon n="check" />Signed off</span> : <button className="b p" onClick={() => signOff(id)} data-testid="sign">Sign off</button>}
        </div>
      )}
    </div>
  );
}

/** Report text in the manager's words: part names, not element numbers, and Good/Fair/Poor/Severe, not CS codes. */
function words(text: string, packName: string): string {
  return plain(text.replace(/\bElement (\d+)\b/g, (_, id) => partName(packName, id)), packName);
}
function issueText(x: { kind: string; elementId: string | null; text: string }, packName: string): string {
  if (x.kind === "NOT_INSPECTED" && x.elementId) return `${partName(packName, x.elementId)} was not rated on this visit.`;
  return words(x.text, packName);
}
