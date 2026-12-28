import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { DateRange, PlatformSelect } from "../components/SocialParts";
import { fmtDate } from "../utils/tm";
import { num, inr, fmtWait, queryOf, useSocialOptions } from "../utils/social";

const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "0%");
const many = (n, one, more) => `${num(n)} ${n === 1 ? one : more}`;

// kind: "" from the platforms, "reg" from TrustMark, "al" needs attention
const Kpi = ({ label, value, note, kind = "" }) => (
  <div className={`sv-kpi ${kind}`}><small>{label}</small><b>{value}</b><em>{note}</em></div>
);

function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.some((r) => r.count)) return <p className="pathcell" style={{ margin: 0 }}>{empty}</p>;
  return <div className="sv-bars">{rows.map((r) => (
    <div className="sv-bar" key={r.name}><span>{r.name}</span><i><u className={r.color} style={{ width: `${(r.count / max) * 100}%` }} /></i><b>{num(r.count)}</b></div>
  ))}</div>;
}
const MOOD = { Neutral: "y", Negative: "r" };

export default function SocialSummary() {
  const navigate = useNavigate();
  const { platforms } = useSocialOptions();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [platform, setPlatform] = useState("any");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");

  const qs = queryOf({ from, to, platform });
  useEffect(() => {
    let live = true;
    setError("");
    api.get("/social/summary?" + qs).then((r) => live && setD(r)).catch((e) => live && setError(e.message || "Could not load"));
    return () => { live = false; };
  }, [qs]);

  return (
    <>
      <div className="so-head">
        <div>
          <h2 className="h1">Social Media Overview</h2>
          <p className="sub">What every post reached, what people said back, and what became a booking.</p>
        </div>
      </div>
      <div className="fbar">
        <DateRange {...{ from, to, setFrom, setTo }} />
        <PlatformSelect value={platform} onChange={setPlatform} platforms={platforms} />
        {(from || to || platform !== "any") && <button className="btn sm" onClick={() => { setFrom(""); setTo(""); setPlatform("any"); }}>Clear filters</button>}
      </div>
      {error ? <div className="empty"><b>Could not load</b>{error}</div> : !d ? <div className="empty">Loading…</div> : <Overview d={d} navigate={navigate} filters={{ from, to, platform }} />}
    </>
  );
}

function Overview({ d, navigate, filters }) {
  const { perms } = useApp();
  const toResponses = perms.sees("social-responses");
  // the list opens with the same dates and platform, so it shows the same responses
  const list = (more) => "/social-responses?" + queryOf({ ...filters, ...more });
  const have = (key) => d.accounts.filter((a) => a[key] != null);
  const add = (key) => have(key).reduce((n, a) => n + a[key], 0);
  const split = (key) => have(key).map((a) => `${a.platform} ${num(a[key])}`).join(" · ");
  const ig = d.accounts.find((a) => a.platform === "Instagram") || {};

  const steps = [
    ["Reached", d.reach, ""],
    ["Engagements", d.engagements, `${pct(d.engagements, d.reach)} of reached`],
    ["Responses", d.responses, `${pct(d.responses, d.engagements)} of engagements`],
    ["Enquiries", d.enquiries, `${pct(d.enquiries, d.responses)} of responses`],
    ["Leads", d.leads, `${pct(d.leads, d.enquiries)} of enquiries`],
    ["Bookings", d.bookings, `${pct(d.bookings, d.leads)} of leads`],
  ];

  const notes = [
    d.open > 0 && ["r", `${many(d.open, "response has", "responses have")} no reply.`, d.openLeads > 0 ? `${d.openLeads} about booking, price or business.` : "", list({ status: "Open" })],
    d.openComplaints > 0 && ["r", `${many(d.openComplaints, "complaint is", "complaints are")} still open.`, "", list({ status: "Open", category: "complaint" })],
    d.late > 0 && ["", `${many(d.late, "response", "responses")} missed the reply time.`, "", list({ status: "Late" })],
    d.noNumbers > 0 && ["", `${many(d.noNumbers, "post has", "posts have")} no numbers yet.`, "Add the post link so they come by themselves.", "/social-posts"],
    ig.india != null && ig.india < 75 && ["", `Only ${ig.india}% of Instagram followers are in India.`, "People outside India can't book."],
    ig.women != null && ig.women < 35 && ["", `Only ${ig.women}% of Instagram followers are women.`, "Counted among followers whose gender is known."],
  ].filter(Boolean);

  return (
    <div className="sv">
      <div className="sv-k">
        <Kpi label="Reach" value={num(d.reach)} note={`${many(d.posts, "post", "posts")}, added up`} />
        <Kpi label="Views" value={num(d.views)} note={d.reach ? `${(d.views / d.reach).toFixed(2)} times per person` : "No reach yet"} />
        {have("visits").length > 0 && <Kpi label="Profile visits" value={num(add("visits"))} note="Whole account, last 28 days" />}
        {have("followers").length > 0 && <Kpi label="Followers" value={num(add("followers"))} note={`${split("followers")}, today`} />}
        <Kpi label="Ad spend" value={inr(d.spend)} note="On these posts" />
      </div>
      <div className="sv-k">
        <Kpi kind="reg" label="Responses" value={num(d.responses)} note={`${num(d.needReply)} needed a reply`} />
        <Kpi kind={d.open ? "al" : "reg"} label="Answered" value={d.needReply ? pct(d.answered, d.needReply) : "—"} note={`${num(d.open)} still open`} />
        <Kpi kind="reg" label="Usual first reply" value={fmtWait(d.medianReply)} note={d.needReply ? `${pct(d.inTime, d.needReply)} replied in time` : "No reply needed yet"} />
        <Kpi kind="reg" label="Leads" value={num(d.leads)} note="Enquiries we replied to" />
        <Kpi kind="reg" label="Bookings" value={num(d.bookings)} note={`${inr(d.revenue)} in value`} />
        <Kpi kind="reg" label="Cost per booking" value={d.bookings ? inr(d.spend / d.bookings) : "—"} note={d.bookings ? "Ad spend ÷ bookings" : "No bookings yet"} />
      </div>
      <div className="sv-key"><span>From Instagram, Facebook and typed numbers</span><span className="reg">From TrustMark responses</span><span className="al">Needs attention</span></div>

      <div className="sv-2">
        <div className="sv-card">
          <h3>From reach to booking</h3>
          <div className="sv-fun">{steps.map(([name, n, note], i) => <div key={name} style={{ width: `${100 - i * 9}%` }}>{name}<span>{note}</span><b>{num(n)}</b></div>)}</div>
        </div>
        <div className="sv-card">
          <h3>Needs attention</h3>
          <ul className="sv-att">
            {notes.map(([kind, title, text, to]) => <li key={title} className={kind}><b>{title}</b> {text} {to && perms.sees(to.slice(1).split("?")[0]) && <button onClick={() => navigate(to)}>See them</button>}</li>)}
            {!notes.length && <li className="ok"><b>Nothing needs attention.</b></li>}
          </ul>
        </div>
      </div>

      <div className="sv-2">
        <div className="sv-card"><h3>What people responded with</h3><Bars rows={d.byCategory} empty="No responses yet." /></div>
        <div className="sv-card">
          <h3>By platform and mood</h3>
          <Bars rows={d.byPlatform.map((r) => ({ ...r, color: "b" }))} empty="No responses yet." />
          {d.responses > 0 && <Bars rows={d.bySentiment.map((r) => ({ ...r, color: MOOD[r.name] || "" }))} />}
        </div>
      </div>

      {!d.top.length ? <div className="empty"><b>No top posts yet</b>Posts appear here once they have numbers or responses.</div> : (
        <div className="so-scroll"><table className="lst">
          <thead><tr><th>Top posts</th><th className="n">Reach</th><th className="n">Responses</th><th className="n">Leads</th><th className="n">Bookings</th><th className="n">Value</th></tr></thead>
          <tbody>{d.top.map((p) => (
            <tr key={p.id} style={toResponses ? undefined : { cursor: "default" }} onClick={toResponses ? () => navigate(`/social-responses?post=${p.id}`) : undefined}>
              <td><div className="sv-ttl">{p.title}</div><span className="pathcell">{p.platform} · {p.type} · {fmtDate(p.date)}</span></td>
              <td className="n">{p.numbers ? num(p.numbers.reach) : "—"}</td><td className="n">{num(p.responses)}</td><td className="n">{num(p.leads)}</td><td className="n">{num(p.bookings)}</td><td className="n">{inr(p.revenue)}</td>
            </tr>
          ))}</tbody></table></div>
      )}
      <p className="pathcell" style={{ margin: 0 }}>With dates chosen, posts are counted by the day they were posted, and responses by the day they were received. Followers and profile visits don't change with the dates.</p>
    </div>
  );
}
