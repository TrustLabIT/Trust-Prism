import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { DateRange, PlatformSelect } from "../components/SocialParts";
import { num, inr, fmtWait, queryOf, useSocialOptions } from "../utils/social";

const Stat = ({ label, value, note, bad }) => (
  <div className={"so-stat" + (bad ? " bad" : "")}><span>{label}</span><b>{value}</b><em>{note}</em></div>
);

function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.some((r) => r.count)) return <p className="pathcell">{empty}</p>;
  return rows.map((r) => (
    <div className="so-bar" key={r.name}><span>{r.name}</span><i><u style={{ width: `${(r.count / max) * 100}%` }} /></i><b>{r.count}</b></div>
  ));
}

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
      <h2 className="h1">Social Media Summary</h2>
      <p className="sub">What our posts reached, what people said back, and how many booked. All figures come from what the team has entered.</p>
      <div className="fbar">
        <DateRange {...{ from, to, setFrom, setTo }} />
        <PlatformSelect value={platform} onChange={setPlatform} platforms={platforms} />
        {(from || to || platform !== "any") && <button className="btn sm" onClick={() => { setFrom(""); setTo(""); setPlatform("any"); }}>Clear filters</button>}
      </div>

      {error ? <div className="empty"><b>Could not load</b>{error}</div> : !d ? <div className="empty">Loading…</div> : (
        <>
          <div className="so-stats">
            <Stat label="Posts" value={num(d.posts)} note={d.noNumbers ? `${d.noNumbers} without numbers yet` : "all have numbers"} />
            <Stat label="People reached" value={num(d.reach)} note="added up over all posts" />
            <Stat label="Responses" value={num(d.responses)} note="spam not counted" />
            <Stat label="Waiting for reply" value={num(d.open)} note={d.openComplaints ? `${d.openComplaints} of them complaints` : "no open complaints"} bad={d.open > 0} />
            <Stat label="Usual first reply" value={fmtWait(d.medianReply)} note={`${d.late} late`} bad={d.late > 0} />
            <Stat label="Bookings" value={num(d.bookings)} note={`${inr(d.revenue)} in value`} />
            <Stat label="Ad spend" value={inr(d.spend)} note="on these posts" />
          </div>
          {d.open > 0 && <p><button className="btn sm" onClick={() => navigate("/social-responses?status=Open")}>See all responses waiting for a reply</button></p>}

          <div className="so-grid">
            <div className="so-card"><h3>What people ask about</h3><Bars rows={d.byCategory} empty="No responses yet." /></div>
            <div className="so-card"><h3>Responses by platform</h3><Bars rows={d.byPlatform} empty="No responses yet." /></div>
            <div className="so-card"><h3>Mood</h3><Bars rows={d.bySentiment} empty="No responses yet." /></div>
          </div>

          <h3 className="so-h3">Best posts</h3>
          {!d.top.length ? <div className="empty">Posts appear here once they bring in responses.</div> : (
            <div className="so-scroll"><table className="lst">
              <thead><tr><th>Post</th><th>Platform</th><th className="n">Responses</th><th className="n">Bookings</th><th className="n">Value</th></tr></thead>
              <tbody>{d.top.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/social-responses?post=${p.id}`)}>
                  <td><b>{p.title}</b></td><td>{p.platform}</td><td className="n">{p.responses}</td><td className="n">{p.bookings}</td><td className="n">{inr(p.revenue)}</td>
                </tr>
              ))}</tbody></table></div>
          )}
          <p className="pathcell">With dates chosen, posts are counted by the day they were posted, and responses by the day they were received.</p>
        </>
      )}
    </>
  );
}
