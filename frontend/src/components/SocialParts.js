// Small pieces shared by the Social Media pages.
import { useCallback, useEffect, useRef, useState } from "react";
import InstagramIcon from "@mui/icons-material/Instagram";
import FacebookIcon from "@mui/icons-material/Facebook";
import YouTubeIcon from "@mui/icons-material/YouTube";
import LinkedInIcon from "@mui/icons-material/LinkedIn";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import GoogleIcon from "@mui/icons-material/Google";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import PublicIcon from "@mui/icons-material/Public";
import { previewMarkup } from "../utils/thumbs";
import { api } from "../api/client";
import { fmtTime, num, useDebounced } from "../utils/social";

const LOGOS = {
  Instagram: [InstagramIcon, "linear-gradient(45deg,#F58529,#DD2A7B 55%,#8134AF)"], Facebook: [FacebookIcon, "#1877F2"], YouTube: [YouTubeIcon, "#E62117"],
  LinkedIn: [LinkedInIcon, "#0A66C2"], WhatsApp: [WhatsAppIcon, "#128C7E"], "Google Business": [GoogleIcon, "#3B73D9"],
};
export function PlatformIcon({ name, size = 28 }) {
  const [Icon, background] = LOGOS[name] || [PublicIcon, "#5B6B78"];
  return <span className="sp-ic" aria-hidden="true" style={{ background, width: size, height: size }}><Icon sx={{ fontSize: Math.round(size * 0.64) }} /></span>;
}

// Takes a library asset, or anything with { name, preview, ext }
export const Thumb = ({ of: a }) => (
  <span className="sp-thumb" aria-hidden="true" dangerouslySetInnerHTML={{ __html: previewMarkup(a.master || !a.ext ? a : { ...a, master: { ext: a.ext } }) }} />
);

export function Modal({ title, onClose, children, foot }) {
  return (
    <div className="modal-scrim open" onClick={onClose}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="Close" style={{ fontSize: 22, color: "var(--muted)" }}>×</button>
        </div>
        <div className="modal-body so-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

export const Field = ({ label, hint, children }) => (
  <div className="field"><label>{label}{hint && <span className="hint"> · {hint}</span>}</label>{children}</div>
);

// The picture as a button that opens the preview
export const ThumbButton = ({ of: a, onClick }) => (
  <button type="button" className="sp-thumbbtn" onClick={onClick} aria-label={`Preview ${a.name}`} title="Preview">
    <Thumb of={a} /><span className="eye"><VisibilityOutlinedIcon sx={{ fontSize: 20 }} /></span>
  </button>
);

export function DateRange({ from, to, setFrom, setTo }) {
  return (
    <>
      <label className="dlab">From <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="dlab">To <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
    </>
  );
}

export const PlatformSelect = ({ value, onChange, platforms }) => (
  <select className="fbtn" aria-label="Platform" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="any">All platforms</option>
    {platforms.map((p) => <option key={p}>{p}</option>)}
  </select>
);

export const SearchBox = ({ value, onChange, placeholder }) => (
  <div className="search" style={{ maxWidth: 280, marginLeft: "auto" }}>
    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" /></svg>
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
  </div>
);

export function ListFoot({ list }) {
  return (
    <>
      {list.hasMore && (
        <div style={{ textAlign: "center", marginTop: 16 }}>
          <button className="btn" onClick={list.more} disabled={list.loading}>{list.loading ? "Loading…" : "Load more"}</button>
        </div>
      )}
      <div className="pathcell" style={{ textAlign: "center", marginTop: 10 }}>{list.items.length} of {list.total} shown</div>
    </>
  );
}

// The platforms whose likes and comments can come in by themselves
export const AUTO_PLATFORMS = ["Instagram", "Facebook"];

const SYNC_ERROR = {
  key: "Facebook and Instagram refused our key. Ask the admin to add a new one.",
  limit: "Meta asked us to wait. It will try again at 12 noon or 12 midnight.",
  other: "The last update did not finish. It will try again at 12 noon or 12 midnight.",
};
// When likes and comments last came in, and a button to ask for them now
export function SyncBar({ sync, canUpdate, toast, onDone }) {
  const [waiting, setWaiting] = useState(null); // the time of the update before this one
  const running = sync.running || !!waiting;

  // once asked, look every 4 seconds until it is over (2 minutes at most)
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(async () => {
      const s = await api.get("/social/sync").catch(() => null);
      const over = s && !s.running && (s.lastAt !== waiting.lastAt || s.error);
      if (over || Date.now() - waiting.at > 120000) { setWaiting(null); onDone(); }
    }, 4000);
    return () => clearInterval(t);
  }, [waiting, onDone]);

  const update = async () => {
    try { await api.post("/social/sync"); setWaiting({ lastAt: sync.lastAt, at: Date.now() }); }
    catch (e) { toast(e.message || "Could not update"); }
  };
  const justNow = sync.lastAt && Date.now() - new Date(sync.lastAt) < 120000;
  return (
    <div className={"sp-sync" + (sync.error && !running ? " bad" : "")} role="status">
      <PlatformIcon name="Instagram" size={24} /><PlatformIcon name="Facebook" size={24} />
      <span>
        <b>{running ? "Getting the latest likes and comments…" : sync.error ? SYNC_ERROR[sync.error] || SYNC_ERROR.other : "Likes and comments update at 12 noon and 12 midnight"}</b>
        {!running && sync.lastAt && <> Last update {fmtTime(sync.lastAt)}</>}
      </span>
      {canUpdate && <button className="btn sm" onClick={update} disabled={running || justNow || sync.error === "limit"}>{running ? "Updating…" : justNow ? "Up to date" : "Update now"}</button>}
    </div>
  );
}

// Our own posts on the platform, newest first, to take the link from
export function OurPosts({ platform, onPick, onClose }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q).trim();
  const [state, setState] = useState({ items: [], page: 1, total: 0, hasMore: false, filling: false, loading: true, error: "" });
  const turn = useRef(0);
  const load = useCallback(async (page, quiet) => {
    const mine = ++turn.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await api.get("/social/our-posts?" + new URLSearchParams({ platform, q: dq, page, limit: "30" }));
      if (mine !== turn.current) return;
      setState((s) => ({ items: page > 1 ? [...s.items, ...r.items] : r.items, page, total: r.total, hasMore: r.hasMore, filling: r.filling, loading: false, error: "" }));
    } catch (e) { if (mine === turn.current) setState((s) => ({ ...s, loading: false, filling: false, error: e.message || "Could not load" })); }
  }, [platform, dq]);
  useEffect(() => { load(1); return () => { turn.current += 1; }; }, [load]);
  // older posts are still being read: look again until they are all there
  useEffect(() => {
    if (!state.filling || state.loading || state.page > 1) return undefined;
    const t = setTimeout(() => load(1, true), 4000);
    return () => clearTimeout(t);
  }, [state, load]);

  return (
    <div className="op-box">
      <div className="op-head"><b>Choose the post on {platform}</b><button type="button" className="btn sm" onClick={onClose}>Close</button></div>
      <div className="op-find"><input className="ap-in" type="text" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search our ${platform} posts`} placeholder="Search by words in the caption, e.g. diabetes" autoFocus /></div>
      <div className="op-list">
        {state.items.map((p) => (
          <button type="button" key={p.link} onClick={() => onPick(p)}>
            <PostPicture post={p} platform={platform} />
            <span><b>{p.caption || "No caption"}</b><small>{fmtDay(p.at)}{p.likes != null && ` · ${num(p.likes)} likes`} · {num(p.comments)} comments</small></span>
          </button>
        ))}
        {state.error ? <p className="pathcell">{state.error}</p>
          : state.loading ? <p className="pathcell">Loading…</p>
          : !state.items.length ? <p className="pathcell">{state.filling ? "Still reading older posts…" : dq ? `No post has “${dq}” in its caption.` : "No posts found."}</p>
          : state.hasMore ? <button type="button" className="op-more" onClick={() => load(state.page + 1)}>Show older posts</button> : null}
      </div>
      {!state.loading && !state.error && state.items.length > 0 && <div className="op-foot">{num(state.total)} {state.total === 1 ? "post" : "posts"}{state.filling && " so far. Still reading older ones…"}</div>}
    </div>
  );
}

export const fmtDay = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Meta's picture addresses stop working after some days
export function PostPicture({ post, platform }) {
  const [failed, setFailed] = useState(false);
  return post.picture && !failed
    ? <img src={post.picture} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <PlatformIcon name={platform} size={48} />;
}

const MATCH_ERROR = { key: SYNC_ERROR.key, limit: "Meta asked us to wait. Try again in about 2 hours.", other: "Something went wrong while looking. Please try again." };
// Suggests which of our posts belongs to which asset; only what the person ticks is saved
export function MatchPosts({ toast, onClose, onSaved }) {
  const [state, setState] = useState(null);
  const [on, setOn] = useState({});
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const look = useCallback(async () => {
    setState({ running: true, items: [] });
    try {
      await api.post("/social/match");
      for (;;) {
        await new Promise((r) => { setTimeout(r, 2500); });
        if (!alive.current) return;
        const s = await api.get("/social/match");
        if (!alive.current) return;
        if (!s.running) {
          setState(s);
          setOn(Object.fromEntries(s.items.filter((x) => x.strong).map((x) => [idOf(x), true])));
          return;
        }
      }
    } catch (e) { if (alive.current) setState({ running: false, items: [], looked: 0, message: e.message || "Could not look for matches" }); }
  }, []);
  useEffect(() => { look(); }, [look]);

  const items = (state && state.items) || [];
  const chosen = items.filter((x) => on[idOf(x)]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post("/social/match/save", { items: chosen.map((x) => ({ asset: x.asset.id, feed: x.feed })) });
      toast(`${r.saved} ${r.saved === 1 ? "post" : "posts"} added${r.skipped ? `, ${r.skipped} skipped` : ""}`);
      onSaved();
    } catch (e) { toast(e.message || "Could not save"); setBusy(false); }
  };
  const group = (title, hint, list) => list.length > 0 && (
    <section className="ap-sec">
      <h3 className="mt-h">{title} <span>{list.length}</span></h3>
      <p className="pathcell">{hint}</p>
      <div className="mt-list">
        {list.map((x) => (
          <div key={idOf(x)} className={"mt-row" + (on[idOf(x)] ? " on" : "")}>
            <label>
              <input type="checkbox" checked={!!on[idOf(x)]} onChange={(e) => setOn({ ...on, [idOf(x)]: e.target.checked })} />
              <Thumb of={x.asset} /><span className="mt-txt"><b>{x.asset.name}</b><small>{x.asset.type}</small></span>
              <span className="mt-eq" aria-hidden="true">→</span>
              <span className="mt-pic"><PostPicture post={x.post} platform={x.platform} /><PlatformIcon name={x.platform} size={20} /></span>
              <span className="mt-txt"><b>{x.post.caption || "No caption"}</b><small>{x.platform} · {fmtDay(x.post.at)}</small><small className="mt-why">{x.why.join(" · ")}</small></span>
            </label>
            <a href={x.post.link} target="_blank" rel="noopener noreferrer">Open</a>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <Modal title="Match automatically" onClose={onClose} foot={state && !state.running && <>
      <span className="ap-foot">{items.length > 0 && `${chosen.length} of ${items.length} ticked`}</span>
      <button className="btn" onClick={onClose}>Cancel</button>
      {items.length > 0
        ? <button className="btn p" onClick={save} disabled={busy || !chosen.length}>{busy ? "Saving…" : "Save ticked"}</button>
        : <button className="btn p" onClick={look}>Look again</button>}
    </>}>
      {!state || state.running ? (
        <div className="empty" role="status"><b>Looking for your posts…</b>Comparing your assets with Instagram and Facebook. The first time can take a few minutes.</div>
      ) : state.message || state.error ? <div className="empty"><b>Could not finish</b>{state.message || MATCH_ERROR[state.error] || MATCH_ERROR.other}</div>
        : !items.length ? <div className="empty"><b>No new matches</b>{state.looked ? `${state.looked} assets were compared. Add the others by hand.` : "Every asset already has its posts."}</div>
        : <>
          {group("Same picture", "These are ticked for you. Untick any that is wrong.", items.filter((x) => x.strong))}
          {group("Please check", "These may be wrong. Tick only the correct ones.", items.filter((x) => !x.strong))}
        </>}
    </Modal>
  );
}
const idOf = (x) => `${x.asset.id}:${x.platform}`;
