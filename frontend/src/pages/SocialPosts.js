import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import { confirmDialog } from "../components/Dialogs";
import AssetPreview from "../components/AssetPreview";
import { Modal, Field, DateRange, ListFoot, PlatformIcon, Thumb, ThumbButton, SyncBar, OurPosts, MatchPosts, AUTO_PLATFORMS } from "../components/SocialParts";
import { fmtDate } from "../utils/tm";
import { num, inr, fmtTime, localToday, useSocialOptions, useDebounced, useList } from "../utils/social";

const NUMBERS = [["reach", "People reached"], ["views", "Views"], ["likes", "Likes"], ["shares", "Shares"], ["saves", "Saves"], ["clicks", "Link clicks"]];

// Why a post's likes and comments don't come in by themselves yet
const AUTO_NOTE = {
  nolink: "Add the post link to get likes and comments",
  badlink: "This link can't be matched. Choose the post again",
  notfound: "Not found on our account. Choose the post again",
};
const AutoNote = ({ post, canEdit, onFix }) => (post.auto === "on" ? <p className="sp-auto">Updates by itself</p>
  : post.auto === "soon" ? <p className="sp-auto">Likes and comments will come at the next update</p>
  : AUTO_NOTE[post.auto] ? <p className="sp-auto no">{canEdit ? <button className="sp-link" onClick={onFix}>{AUTO_NOTE[post.auto]}</button> : AUTO_NOTE[post.auto]}</p>
  : null);

export default function SocialPosts() {
  const { perms, toast } = useApp();
  const navigate = useNavigate();
  const { platforms } = useSocialOptions();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [platform, setPlatform] = useState("any");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const list = useList("/social/posts", { from, to, platform, q: dq });
  const [waiting, setWaiting] = useState({ total: 0, assets: [] });
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(null);  // null | {} | { asset }
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null); // { id, name } of the asset being previewed
  const closeView = useCallback(() => setViewing(null), []);

  const loadWaiting = useCallback(() => { api.get("/social/waiting").then(setWaiting).catch(() => {}); }, []);
  useEffect(() => { loadWaiting(); }, [loadWaiting]);
  const [matching, setMatching] = useState(false);
  const [sync, setSync] = useState(null); // null until known, or when Facebook and Instagram are not connected
  const loadSync = useCallback(() => { api.get("/social/sync").then((s) => setSync(s.connected ? s : null)).catch(() => {}); }, []);
  useEffect(() => { loadSync(); }, [loadSync]);
  const { reload } = list;
  const latest = useRef(reload);
  latest.current = reload;
  const synced = useCallback(() => { loadSync(); latest.current(); }, [loadSync]);
  const refresh = () => { list.reload(); loadWaiting(); };

  const del = async (p) => {
    const ok = await confirmDialog({ title: "Delete post", message: `Delete “${p.title}” on ${p.platform} from this list? The asset itself is not deleted.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try { await api.del(`/social/posts/${p.id}`); toast("Post deleted"); setEditing(null); refresh(); }
    catch (e) { toast(e.message || "Could not delete"); }
  };

  // the search covers the assets still waiting for details too
  const word = dq.trim().toLowerCase();
  const waitingHits = word ? waiting.assets.filter((a) => `${a.name} ${a.type} ${a.by || ""}`.toLowerCase().includes(word)) : waiting.assets;
  const shown = showAll || word ? waitingHits : waitingHits.slice(0, 3);
  const waitCount = word ? waitingHits.length : waiting.total;

  return (
    <>
      <div className="so-head">
        <div>
          <h2 className="h1">Social Media Posts</h2>
          <p className="sub">Where each published asset was posted, how many people saw it, and what it brought in.</p>
        </div>
        {perms.canEditSocial && <div className="so-btns">{sync && <button className="btn" onClick={() => setMatching(true)}>Match automatically</button>}<button className="btn p" onClick={() => setAdding({})}>+ Add post</button></div>}
      </div>

      {sync && <SyncBar sync={sync} canUpdate={perms.canEditSocial} toast={toast} onDone={synced} />}

      <div className="sp-search">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" /></svg>
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search posts" placeholder="Search posts by name, type, platform, link or person…" />
        {q && <button onClick={() => setQ("")} aria-label="Clear search">×</button>}
      </div>

      {perms.canEditSocial && waitCount > 0 && (
        <section className="sp-wait">
          <h3>{waitCount} published {waitCount === 1 ? "asset needs" : "assets need"} post details</h3>
          <p>Tell us where each one was posted{sync ? <>, or <button className="sp-link" onClick={() => setMatching(true)}>let TrustMark find the posts</button></> : ""}.</p>
          <div className="sp-wgrid">
            {shown.map((a) => (
              <div className="sp-wcard" key={a.id}>
                <ThumbButton of={a} onClick={() => setViewing(a)} />
                <div className="sp-name"><b title={a.name}>{a.name}</b><span className="pathcell">{a.type} · {fmtDate(String(a.publishedAt).slice(0, 10))}</span></div>
                <button className="btn sm" onClick={() => setAdding({ asset: a })}>Add details</button>
              </div>
            ))}
          </div>
          {!word && waiting.assets.length > 3 && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${waiting.assets.length}`}</button>}
        </section>
      )}

      <div className="sp-tabs" role="group" aria-label="Platform">
        <button className={"sp-tab all" + (platform === "any" ? " on" : "")} aria-pressed={platform === "any"} onClick={() => setPlatform("any")}>All platforms</button>
        {platforms.map((p) => (
          <button key={p} className={"sp-tab" + (platform === p ? " on" : "")} aria-pressed={platform === p} onClick={() => setPlatform(p)}><PlatformIcon name={p} size={24} />{p}</button>
        ))}
      </div>
      <div className="fbar">
        <DateRange {...{ from, to, setFrom, setTo }} />
        {(from || to) && <button className="btn sm" onClick={() => { setFrom(""); setTo(""); }}>Clear dates</button>}
      </div>

      {list.error ? <div className="empty"><b>Could not load</b>{list.error}</div>
        : !list.items.length ? <div className="empty">{list.loading ? "Loading…" : <>{word ? <b>No added posts match “{dq.trim()}”</b> : <><b>No posts here</b>Posts appear once you add where a published asset was posted.</>}</>}</div>
        : (
          <>
            <p className="pathcell sp-hint"><b>People reached</b>: how many different people saw the post. <b>Total views</b>: how many times it was seen; one person can see it many times.</p>
            <div className="sp-list">
              {list.items.map((p) => (
                <article className="sp-post" key={p.id}>
                  <div className="sp-pic"><ThumbButton of={{ ...p, name: p.title }} onClick={() => setViewing({ id: p.asset, name: p.title })} /><PlatformIcon name={p.platform} /></div>
                  <div className="sp-info">
                    <h3 title={p.title}>{p.title}</h3>
                    <p>{p.platform} · {fmtDate(p.date)}</p>
                    <p>{p.type} · <button className="sp-link" onClick={() => setViewing({ id: p.asset, name: p.title })}>Preview</button>{p.link && <> · <a href={p.link} target="_blank" rel="noopener noreferrer">Open post</a></>}</p>
                    <AutoNote post={p} canEdit={perms.canEditSocial} onFix={() => setEditing(p)} />
                  </div>
                  <div className="sp-nums">
                    <div><b>{p.numbers ? num(p.numbers.reach) : "—"}</b><span>People reached</span></div>
                    <div><b>{p.numbers && (p.numbers.views || !p.numbers.reach) ? num(p.numbers.views) : "—"}</b><span>Total views</span></div>
                    <div><b>{p.numbers ? num(p.numbers.likes) : "—"}</b><span>Likes</span></div>
                    <div><b>{p.responses}</b><span>Responses</span>{p.open > 0 && <em>{p.open} waiting</em>}</div>
                    <div><b>{p.bookings}</b><span>Bookings</span>{p.revenue > 0 && <em className="g">{inr(p.revenue)}</em>}</div>
                    <div><b>{p.spend ? inr(p.spend) : "—"}</b><span>Ad spend</span></div>
                  </div>
                  <div className="sp-acts">
                    {perms.sees("social-responses") && <button className="btn sm" onClick={() => navigate(`/social-responses?post=${p.id}`)}>Responses</button>}
                    <button className={"btn sm" + (perms.canEditSocial && !p.numbers ? " p" : "")} onClick={() => setEditing(p)}>{!perms.canEditSocial ? "View" : p.numbers ? "Update" : "Add numbers"}</button>
                  </div>
                </article>
              ))}
            </div>
            <ListFoot list={list} />
          </>
        )}

      {matching && <MatchPosts toast={toast} onClose={() => setMatching(false)} onSaved={() => { setMatching(false); refresh(); }} />}
      {adding && <AddPost connected={!!sync} onPreview={setViewing} asset={adding.asset} platforms={platforms} toast={toast} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); refresh(); }} />}
      {editing && (
        <EditPost connected={!!sync} post={editing} toast={toast} canEdit={perms.canEditSocial}
          onDelete={perms.canEditSocial ? () => del(editing) : null}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}
      {viewing && <AssetPreview key={viewing.id} asset={viewing} onClose={closeView} />}
    </>
  );
}

const Step = ({ n, hint, children }) => <h3 className="ap-step"><i>{n}</i>{children}{hint && <span className="hint">{hint}</span>}</h3>;

function AddPost({ connected, onPreview, asset: preset, platforms, toast, onClose, onSaved }) {
  const [asset, setAsset] = useState(preset || null);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [found, setFound] = useState(null);
  const [date, setDate] = useState(localToday());
  const [picking, setPicking] = useState(""); // the platform whose posts are shown
  const [on, setOn] = useState({}); // { platform: { link, spend } }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (asset) return undefined;
    let live = true;
    api.get("/assets?" + new URLSearchParams({ status: "Live", limit: "20", q: dq.trim() }))
      .then((r) => live && setFound(r.assets || [])).catch((e) => live && toast(e.message || "Search failed"));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, asset]);

  const tick = (p) => setOn((o) => { const n = { ...o }; if (n[p]) delete n[p]; else n[p] = { link: "", spend: "" }; return n; });
  const set = (p, k, v) => setOn((o) => ({ ...o, [p]: { ...o[p], [k]: v } }));

  const save = async () => {
    if (!asset) return toast("Choose the asset");
    const posts = Object.entries(on).map(([platform, v]) => ({ platform, ...v }));
    if (!posts.length) return toast("Tick at least one platform");
    setBusy(true);
    try { await api.post("/social/posts", { asset: asset.id, date, posts }); toast("Post added"); return onSaved(); }
    catch (e) { toast(e.message || "Could not save"); setBusy(false); return undefined; }
  };

  const chosen = platforms.filter((p) => on[p]);

  return (
    <Modal title="Add post" onClose={onClose} foot={<>
      <span className="ap-foot">{chosen.length ? `Will be added for ${chosen.length} platform${chosen.length === 1 ? "" : "s"}` : ""}</span>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn p" onClick={save} disabled={busy || !asset || !chosen.length}>{busy ? "Saving…" : "Save post"}</button>
    </>}>
      <section className="ap-sec">
        <Step n={1} hint={asset ? "" : "Only published assets are shown"}>What was posted?</Step>
        {asset ? (
          <div className="ap-chosen">
            <ThumbButton of={asset} onClick={() => onPreview(asset)} />
            <div className="sp-name"><b title={asset.name}>{asset.name}</b><span className="pathcell">{asset.type}</span></div>
            <button className="btn sm" onClick={() => onPreview(asset)}>Preview</button>
            {!preset && <button className="btn sm" onClick={() => setAsset(null)}>Change</button>}
          </div>
        ) : (
          <>
            <input className="ap-in" type="text" aria-label="Search assets" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" autoFocus />
            <div className="ap-pick">
              {(found || []).map((a) => (
                <button key={a.id} onClick={() => setAsset(a)}><Thumb of={a} /><span className="sp-name" style={{ display: "block" }}><b title={a.name}>{a.name}</b><span>{a.type}</span></span></button>
              ))}
            </div>
            {!found ? <p className="pathcell">Loading…</p> : !found.length && <p className="pathcell">No published asset matches.</p>}
          </>
        )}
      </section>

      <section className="ap-sec">
        <Step n={2} hint="Choose one or more">Where was it posted?</Step>
        <div className="ap-tiles">
          {platforms.map((p) => (
            <button key={p} className={"ap-tile" + (on[p] ? " on" : "")} aria-pressed={!!on[p]} onClick={() => tick(p)}>
              <PlatformIcon name={p} />{p}{on[p] && <span className="tick"><CheckCircleIcon sx={{ fontSize: 19 }} /></span>}
            </button>
          ))}
        </div>
      </section>

      <section className="ap-sec">
        <Step n={3}>Post details</Step>
        <Field label="Date posted"><input type="date" aria-label="Date posted" value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 220 }} /></Field>
        {!chosen.length ? <p className="pathcell" style={{ margin: 0 }}>Choose a platform above to add its link and ad spend.</p> : (
          <div className="ap-rows">
            <div className="ap-row cap"><span>Platform</span><span>Post link (optional)</span><span>Ad spend ₹ (optional)</span></div>
            {chosen.map((p) => (
              <div key={p}>
                <div className="ap-row">
                  <span><PlatformIcon name={p} size={24} />{p}</span>
                  <input className="ap-in" type="text" aria-label={`${p} post link`} value={on[p].link} onChange={(e) => set(p, "link", e.target.value)} placeholder="https://…" />
                  <input className="ap-in" type="number" min="0" aria-label={`${p} ad spend`} value={on[p].spend} onChange={(e) => set(p, "spend", e.target.value)} placeholder="0" />
                </div>
                {connected && AUTO_PLATFORMS.includes(p) && (picking === p
                  ? <OurPosts platform={p} onClose={() => setPicking("")} onPick={(x) => { set(p, "link", x.link); setPicking(""); }} />
                  : <button type="button" className="sp-link op-open" onClick={() => setPicking(p)}>{on[p].link ? "Choose another post" : `Choose from our ${p} posts`}</button>)}
              </div>
            ))}
          </div>
        )}
      </section>
    </Modal>
  );
}

function EditPost({ connected, post, canEdit, toast, onClose, onSaved, onDelete }) {
  const [date, setDate] = useState(post.date);
  const [link, setLink] = useState(post.link);
  const [spend, setSpend] = useState(post.spend || "");
  const [numbers, setNumbers] = useState(post.numbers || {});
  const [picking, setPicking] = useState(false);
  const canPick = connected && canEdit && AUTO_PLATFORMS.includes(post.platform);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try { await api.patch(`/social/posts/${post.id}`, { date, link, spend, numbers }); toast("Post updated"); onSaved(); }
    catch (e) { toast(e.message || "Could not save"); setBusy(false); }
  };

  return (
    <Modal title={`${post.title} · ${post.platform}`} onClose={onClose} foot={canEdit
      ? <>{onDelete && <button className="btn dgr" style={{ marginRight: "auto" }} onClick={onDelete}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn p" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>
      : <button className="btn" onClick={onClose}>Close</button>}>
      <fieldset className="so-set" disabled={!canEdit}>
        <div className="two">
          <Field label="Date posted"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Ad spend (₹)"><input type="number" min="0" value={spend} onChange={(e) => setSpend(e.target.value)} /></Field>
        </div>
        <Field label="Post link"><input type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
          {canPick && !picking && <button type="button" className="sp-link op-open" onClick={() => setPicking(true)}>{link ? "Choose another post" : `Choose from our ${post.platform} posts`}</button>}
        </Field>
        {picking && <OurPosts platform={post.platform} onClose={() => setPicking(false)} onPick={(x) => { setLink(x.link); setPicking(false); }} />}
        <h3 className="so-h3">Numbers so far</h3>
        <p className="pathcell" style={{ margin: "0 0 10px" }}>{post.auto === "on" ? `These come from ${post.platform} by themselves. Numbers it doesn't give can be typed in.` : `Copy the current totals from ${post.platform}. Older numbers are kept below.`}</p>
        <div className="so-three">
          {NUMBERS.map(([k, label]) => (
            <Field key={k} label={label}><input type="number" min="0" value={numbers[k] ?? ""} onChange={(e) => setNumbers({ ...numbers, [k]: e.target.value })} /></Field>
          ))}
        </div>
      </fieldset>
      {post.readings.length > 0 && (
        <div className="so-scroll">
          <table className="lst"><thead><tr><th>Added</th>{NUMBERS.map(([k, l]) => <th key={k} className="n">{l}</th>)}</tr></thead>
            <tbody>{[...post.readings].reverse().map((r, i) => (
              <tr key={i} style={{ cursor: "default" }}><td className="pathcell">{fmtTime(r.at)}<br />{r.by}</td>{NUMBERS.map(([k]) => <td key={k} className="n">{num(r[k])}</td>)}</tr>
            ))}</tbody></table>
        </div>
      )}
    </Modal>
  );
}
