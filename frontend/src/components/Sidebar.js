import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import PhotoLibraryOutlinedIcon from "@mui/icons-material/PhotoLibraryOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import RocketLaunchOutlinedIcon from "@mui/icons-material/RocketLaunchOutlined";
import AddIcon from "@mui/icons-material/Add";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import EventBusyOutlinedIcon from "@mui/icons-material/EventBusyOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import FolderCopyOutlinedIcon from "@mui/icons-material/FolderCopyOutlined";
import GavelOutlinedIcon from "@mui/icons-material/GavelOutlined";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import { useApp } from "../context/AppContext";
import { canLeave } from "../utils/navGuard";

// Every menu item gets its own icon colour (AIMS rail).
const C = {
  library: "#12C48B", approvals: "#FF8C1A", shares: "#2288EE", published: "#33CC55",
  versions: "#976BFF", expired: "#FF5D5D", model: "#5FD3F3", invoice: "#F2B705", users: "#93A8B8", settings: "#FFC400",
  workspace: "#FFC81F", social: "#FF8FC4", governance: "#C9B6FF", admin: "#8FD3FF",
  socialSummary: "#FF6FB1", socialPosts: "#4FC3F7", socialResponses: "#FFA94D",
};

const PIN_KEY = "tm.rail.pinned";
const NARROW = "(max-width:960px)";
// Remembered pin; without one, the menu starts open on wide screens and as icons below 1200 px.
function readPinned() {
  const wide = window.innerWidth >= 1200;
  try { const v = localStorage.getItem(PIN_KEY); return v === null ? wide : v === "1"; }
  catch { return wide; }
}

const Count = ({ count, tone = "ok", showZero = false }) => (count > 0 || (showZero && count != null)
  ? <span className={"rl-ct " + tone + (count > 0 ? " has" : "")}>{count}</span> : null);

// A main row: coloured icon + uppercase label + count. Collapsed: the icon only.
function RailLink({ open, on, onClick, icon, label, color, count, tone = "ok", chevron, expanded }) {
  return (
    <button className={"rl" + (on ? " on" : "")} style={{ "--ic": color }} onClick={onClick}
      aria-label={open ? undefined : label} title={open ? undefined : label} aria-expanded={chevron ? expanded : undefined}>
      <span className="rl-ic">
        {icon}
        {!open && count > 0 && <span className={"rl-dot " + tone} />}
      </span>
      {open && <span className="rl-lb">{label}</span>}
      {open && <Count count={count} tone={tone} />}
      {open && chevron && <KeyboardArrowDownIcon className={"rl-chev" + (expanded ? " open" : "")} sx={{ fontSize: 19 }} />}
    </button>
  );
}

const GROUP_KEY = "tm.rail.groups";
function readGroups() {
  try { return JSON.parse(localStorage.getItem(GROUP_KEY)) || {}; } catch { return {}; }
}

/**
 * Sidebar (AIMS rail, as in TruSentinel): dark green gradient, 258px. Unpinned it collapses to 66px of icons
 * and opens over the page while hovered. The pin is remembered on this browser. On small screens it is
 * always the icon rail.
 * Related pages sit in a group that opens and closes (as in AIMS). The group of the page you are on
 * opens by itself; the others stay as you left them.
 */
export default function Sidebar() {
  const { counts, libDomain, setLibDomain, perms, tax } = useApp();
  const navigate = useNavigate();
  const loc = useLocation();
  const view = loc.pathname.replace("/", "") || "library";
  const onLib = view === "library";

  const [pinnedPref, setPinnedPref] = useState(readPinned);
  const [hover, setHover] = useState(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = (e) => setNarrow(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const pinned = pinnedPref && !narrow;
  const open = pinned || hover;

  const togglePin = () => {
    const next = !pinnedPref;
    try { localStorage.setItem(PIN_KEY, next ? "1" : "0"); } catch { /* storage blocked: this visit only */ }
    setPinnedPref(next);
    setHover(false);
  };

  // Guarded navigation: pages with unsaved changes can block/confirm the move.
  const nav = async (path) => { if (await canLeave()) { navigate(path); if (narrow) setHover(false); } };
  const goDomain = async (id) => { if (await canLeave()) { setLibDomain(id); navigate("/library"); if (narrow) setHover(false); } };

  const domItems = [{ id: "all", name: "All domains", color: "#8FB3A8" }].concat(tax.domains);
  const domCount = (id) => (id === "all" ? counts.total : counts.byDomain?.[id] || 0);
  const ic = { fontSize: 21 };
  const sm = { fontSize: 18 };

  const groups = [
    { id: "workspace", label: "Workspace", icon: <FolderCopyOutlinedIcon sx={ic} />, color: C.workspace, items: [
      { to: "library", label: "Asset Library", icon: <PhotoLibraryOutlinedIcon sx={sm} />, color: C.library, count: counts.total || 0, showZero: true },
      { to: "approvals", label: "Approvals", icon: <TaskAltOutlinedIcon sx={sm} />, color: C.approvals, count: counts.inReview || 0, tone: "warn" },
      { to: "shares", label: "Shared Links", icon: <LinkOutlinedIcon sx={sm} />, color: C.shares },
      { to: "published", label: "Published", icon: <RocketLaunchOutlinedIcon sx={sm} />, color: C.published, count: counts.published || 0 },
    ] },
    { id: "social", label: "Social Media", icon: <ShareOutlinedIcon sx={ic} />, color: C.social, items: [
      { to: "social-summary", label: "Summary", icon: <InsightsOutlinedIcon sx={sm} />, color: C.socialSummary },
      { to: "social-posts", label: "Posts", icon: <CampaignOutlinedIcon sx={sm} />, color: C.socialPosts },
      { to: "social-responses", label: "Responses", icon: <ForumOutlinedIcon sx={sm} />, color: C.socialResponses, count: counts.socialOpen || 0, tone: "warn" },
    ] },
    { to: "versions", label: "Version Tracker", icon: <HistoryOutlinedIcon sx={ic} />, color: C.versions, count: counts.drafts || 0, tone: "warn" },
    { id: "governance", label: "Governance", icon: <GavelOutlinedIcon sx={ic} />, color: C.governance, items: [
      { to: "expired", label: "Expired", icon: <EventBusyOutlinedIcon sx={sm} />, color: C.expired, count: counts.expired || 0, tone: "bad" },
      { to: "model", label: "Taxonomy Model", icon: <AccountTreeOutlinedIcon sx={sm} />, color: C.model },
    ] },
    { to: "register-invoice", label: "Register Invoice", icon: <ReceiptLongOutlinedIcon sx={ic} />, color: C.invoice },
    perms.canManageUsers && { id: "admin", label: "Admin", icon: <AdminPanelSettingsOutlinedIcon sx={ic} />, color: C.admin, items: [
      { to: "users", label: "Settings & Users", icon: <GroupOutlinedIcon sx={sm} />, color: C.users },
      { to: "settings", label: "Taxonomy & Dropdowns", icon: <TuneOutlinedIcon sx={sm} />, color: C.settings },
    ] },
  ].filter(Boolean)
    .map((g) => (g.items && g.id !== "admin" ? { ...g, items: g.items.filter((i) => perms.sees(i.to)) } : g))
    .filter((g) => (g.items ? g.items.length : perms.sees(g.to)));

  const [opened, setOpened] = useState(readGroups);
  const keepGroups = (next) => {
    try { localStorage.setItem(GROUP_KEY, JSON.stringify(next)); } catch { /* storage blocked: this visit only */ }
    return next;
  };
  const here = groups.find((g) => g.items && g.items.some((i) => i.to === view))?.id;
  useEffect(() => { if (here) setOpened((o) => keepGroups({ ...o, [here]: true })); }, [here, view]);
  const toggleGroup = (id) => {
    // from the icon rail (keyboard), the first press opens the menu at this group
    if (!open) { setHover(true); setOpened((o) => keepGroups({ ...o, [id]: true })); return; }
    setOpened((o) => keepGroups({ ...o, [id]: !o[id] }));
  };
  const onBlur = (e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setHover(false); };

  return (
    <div className={"railwrap" + (pinned ? " pinned" : "")}>
      <nav
        className={"sidebar" + (open ? " open" : "") + (hover && !pinned ? " float" : "")}
        aria-label="Main menu"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onBlur={onBlur}
      >
        <div className="rail-head">
          <div className="brand">
            <div className="mk"><img src={`${process.env.PUBLIC_URL}/favicon.png`} alt="" /></div>
            {open && <div><h1>TrustMark</h1><span className="tag">Brand &amp; Comms</span></div>}
          </div>
          {open && !narrow && (
            <button
              className={"rail-pin" + (pinnedPref ? " on" : "")}
              onClick={togglePin}
              aria-pressed={pinnedPref}
              aria-label={pinnedPref ? "Unpin menu (collapse to icons)" : "Pin menu open"}
              title={pinnedPref ? "Collapse menu" : "Keep menu open"}
            >
              <PushPinOutlinedIcon sx={{ fontSize: 18 }} />
            </button>
          )}
        </div>

        <div className="rail-body">
          {perms.sees("upload") && (
            <button className={"rail-cta" + (view === "upload" ? " on" : "")} onClick={() => nav("/upload")} aria-label="New asset" title={open ? undefined : "New asset"}>
              <AddIcon sx={{ fontSize: 20 }} />{open && "New asset"}
            </button>
          )}

          {groups.map((g) => {
            if (!g.items) return <RailLink key={g.to} {...g} open={open} on={view === g.to} onClick={() => nav("/" + g.to)} />;
            const expanded = !!opened[g.id];
            // a closed group still says that something inside is waiting
            const alerts = g.items.filter((i) => i.count > 0 && (i.tone === "warn" || i.tone === "bad"));
            const waiting = expanded && open ? 0 : alerts.reduce((n, i) => n + i.count, 0);
            return (
              <div className="rgrp" key={g.id}>
                <RailLink open={open} on={here === g.id} onClick={() => toggleGroup(g.id)} icon={g.icon} label={g.label} color={g.color}
                  count={waiting} tone={alerts.some((i) => i.tone === "bad") ? "bad" : "warn"} chevron expanded={expanded} />
                {open && expanded && (
                  <div className="rsub">
                    {g.items.map((i) => (
                      <div key={i.to}>
                        <button className={"rs" + (view === i.to ? " on" : "")} style={{ "--ic": i.color }} aria-current={view === i.to ? "page" : undefined} onClick={() => nav("/" + i.to)}>
                          <span className="rs-ic">{i.icon}</span><span className="rs-lb">{i.label}</span><Count {...i} />
                        </button>
                        {i.to === "library" && onLib && (
                          <div className="subnav">
                            {domItems.map((d) => (
                              <button key={d.id} className={"dnav" + (libDomain === d.id ? " on" : "")} onClick={() => goDomain(d.id)}>
                                <span className="dot" style={{ background: d.id === "all" ? "#8FB3A8" : d.color === "#16624C" ? "#3FBF9A" : d.color }} />
                                <span className="dn">{d.name}</span>
                                <span className="ct2">{domCount(d.id)}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="side-foot">
          <VerifiedUserOutlinedIcon sx={{ fontSize: 15 }} />
          {open && <span>TrustMark · TrustLab Diagnostics</span>}
        </div>
      </nav>
    </div>
  );
}
