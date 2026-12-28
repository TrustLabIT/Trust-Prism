// Small pieces shared by the Social Media pages.
import { useCallback, useEffect, useState } from "react";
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
import { fmtTime, num } from "../utils/social";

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
  limit: "Meta asked us to wait. It will continue by itself in about 2 hours.",
  other: "The last update did not finish. It will try again by itself.",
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
        <b>{running ? "Getting the latest likes and comments…" : sync.error ? SYNC_ERROR[sync.error] || SYNC_ERROR.other : "Likes and comments update by themselves"}</b>
        {!running && sync.lastAt && <> Last update {fmtTime(sync.lastAt)}</>}
      </span>
      {canUpdate && <button className="btn sm" onClick={update} disabled={running || justNow || sync.error === "limit"}>{running ? "Updating…" : justNow ? "Up to date" : "Update now"}</button>}
    </div>
  );
}

// Our own posts on the platform, newest first, to take the link from
export function OurPosts({ platform, onPick, onClose }) {
  const [state, setState] = useState({ items: [], after: "", loading: true, error: "" });
  const load = useCallback(async (after) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await api.get("/social/our-posts?" + new URLSearchParams({ platform, ...(after ? { after } : {}) }));
      setState((s) => ({ items: after ? [...s.items, ...r.items] : r.items, after: r.after || "", loading: false, error: "" }));
    } catch (e) { setState((s) => ({ ...s, loading: false, error: e.message || "Could not load" })); }
  }, [platform]);
  useEffect(() => { load(""); }, [load]);

  return (
    <div className="op-box">
      <div className="op-head"><b>Choose the post on {platform}</b><button type="button" className="btn sm" onClick={onClose}>Close</button></div>
      <div className="op-list">
        {state.items.map((p) => (
          <button type="button" key={p.link} onClick={() => onPick(p)}>
            {p.picture ? <img src={p.picture} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <PlatformIcon name={platform} size={48} />}
            <span><b>{p.caption || "No caption"}</b><small>{fmtTime(p.at)}{p.likes != null && ` · ${num(p.likes)} likes`} · {num(p.comments)} comments</small></span>
          </button>
        ))}
        {state.error && <p className="pathcell">{state.error}</p>}
        {state.loading ? <p className="pathcell">Loading…</p> : state.after ? <button type="button" className="op-more" onClick={() => load(state.after)}>Show older posts</button>
          : !state.items.length && !state.error && <p className="pathcell">No posts found.</p>}
      </div>
    </div>
  );
}
