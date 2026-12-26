// Small pieces shared by the Social Media pages.
import InstagramIcon from "@mui/icons-material/Instagram";
import FacebookIcon from "@mui/icons-material/Facebook";
import YouTubeIcon from "@mui/icons-material/YouTube";
import LinkedInIcon from "@mui/icons-material/LinkedIn";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import GoogleIcon from "@mui/icons-material/Google";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import PublicIcon from "@mui/icons-material/Public";
import { previewMarkup } from "../utils/thumbs";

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
