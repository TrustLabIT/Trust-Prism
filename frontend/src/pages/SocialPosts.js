import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import { confirmDialog } from "../components/Dialogs";
import { Modal, Field, DateRange, PlatformSelect, SearchBox, ListFoot } from "../components/SocialParts";
import { fmtDate } from "../utils/tm";
import { num, inr, fmtTime, localToday, useSocialOptions, useDebounced, useList } from "../utils/social";

const NUMBERS = [["reach", "People reached"], ["views", "Views"], ["likes", "Likes"], ["shares", "Shares"], ["saves", "Saves"], ["clicks", "Link clicks"]];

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

  const loadWaiting = useCallback(() => { api.get("/social/waiting").then(setWaiting).catch(() => {}); }, []);
  useEffect(() => { loadWaiting(); }, [loadWaiting]);
  const refresh = () => { list.reload(); loadWaiting(); };

  const del = async (p) => {
    const ok = await confirmDialog({ title: "Delete post", message: `Delete “${p.title}” on ${p.platform} from this list? The asset itself is not deleted.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try { await api.del(`/social/posts/${p.id}`); toast("Post deleted"); setEditing(null); refresh(); }
    catch (e) { toast(e.message || "Could not delete"); }
  };

  const shown = showAll ? waiting.assets : waiting.assets.slice(0, 5);

  return (
    <>
      <div className="so-head">
        <div>
          <h2 className="h1">Social Media Posts</h2>
          <p className="sub">Where each published asset was posted, how many people saw it, and what it brought in.</p>
        </div>
        {perms.canEditSocial && <button className="btn p" onClick={() => setAdding({})}>+ Add post</button>}
      </div>

      {perms.canEditSocial && waiting.total > 0 && (
        <div className="so-card so-wait">
          <h3>Published, but post details not added <span className="chip y">{waiting.total}</span></h3>
          {shown.map((a) => (
            <div className="so-row" key={a.id}>
              <span><b>{a.name}</b> <span className="pathcell">{a.type} · published {fmtDate(String(a.publishedAt).slice(0, 10))}</span></span>
              <button className="btn sm" onClick={() => setAdding({ asset: a })}>Add details</button>
            </div>
          ))}
          {waiting.assets.length > 5 && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${waiting.assets.length}`}</button>}
        </div>
      )}

      <div className="fbar">
        <DateRange {...{ from, to, setFrom, setTo }} />
        <PlatformSelect value={platform} onChange={setPlatform} platforms={platforms} />
        <SearchBox value={q} onChange={setQ} placeholder="Search posts…" />
      </div>

      {list.error ? <div className="empty"><b>Could not load</b>{list.error}</div>
        : !list.items.length ? <div className="empty">{list.loading ? "Loading…" : <><b>No posts here</b>Posts appear once you add where a published asset was posted.</>}</div>
        : (
          <>
            <div className="so-scroll">
              <table className="lst">
                <thead><tr><th>Date</th><th>Post</th><th>Platform</th><th className="n">Reached</th><th className="n">Likes</th><th className="n">Responses</th><th className="n">Bookings</th><th className="n">Ad spend</th><th></th></tr></thead>
                <tbody>
                  {list.items.map((p) => (
                    <tr key={p.id} style={{ cursor: "default" }}>
                      <td className="pathcell" style={{ whiteSpace: "nowrap" }}>{fmtDate(p.date)}</td>
                      <td><b>{p.title}</b><div className="pathcell">{p.type}{p.link && <> · <a href={p.link} target="_blank" rel="noopener noreferrer">Open post</a></>}</div></td>
                      <td>{p.platform}</td>
                      <td className="n">{p.numbers ? num(p.numbers.reach) : <span className="pathcell">Not added</span>}</td>
                      <td className="n">{p.numbers ? num(p.numbers.likes) : "—"}</td>
                      <td className="n">{p.responses}{p.open > 0 && <> <span className="chip r">{p.open} open</span></>}</td>
                      <td className="n">{p.bookings}{p.revenue > 0 && <div className="pathcell">{inr(p.revenue)}</div>}</td>
                      <td className="n">{p.spend ? inr(p.spend) : "—"}</td>
                      <td><div className="so-acts">
                        <button className="btn sm" onClick={() => navigate(`/social-responses?post=${p.id}`)}>Responses</button>
                        <button className="btn sm" onClick={() => setEditing(p)}>{perms.canEditSocial ? "Update" : "View"}</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ListFoot list={list} />
          </>
        )}

      {adding && <AddPost asset={adding.asset} platforms={platforms} toast={toast} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); refresh(); }} />}
      {editing && (
        <EditPost post={editing} toast={toast} canEdit={perms.canEditSocial}
          onDelete={perms.canEditSocial ? () => del(editing) : null}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </>
  );
}

function AddPost({ asset: preset, platforms, toast, onClose, onSaved }) {
  const [asset, setAsset] = useState(preset || null);
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [found, setFound] = useState(null);
  const [date, setDate] = useState(localToday());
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

  return (
    <Modal title="Add post" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <Field label="Asset" hint="only published assets">
        {asset ? (
          <div className="so-row"><b>{asset.name}</b>{!preset && <button className="btn sm" onClick={() => setAsset(null)}>Change</button>}</div>
        ) : (
          <>
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" autoFocus />
            <div className="so-pick">
              {(found || []).map((a) => <button key={a.id} onClick={() => setAsset(a)}><b>{a.name}</b> <span className="pathcell">{a.type}</span></button>)}
              {found && !found.length && <div className="pathcell" style={{ padding: 10 }}>No published asset matches.</div>}
            </div>
          </>
        )}
      </Field>
      <Field label="Date posted"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Posted on">
        {platforms.map((p) => (
          <div key={p} className="so-plat">
            <label className="so-tick"><input type="checkbox" checked={!!on[p]} onChange={() => tick(p)} /> {p}</label>
            {on[p] && <>
              <input type="text" aria-label={`${p} post link`} value={on[p].link} onChange={(e) => set(p, "link", e.target.value)} placeholder="Post link (optional)" />
              <input type="number" min="0" aria-label={`${p} ad spend`} value={on[p].spend} onChange={(e) => set(p, "spend", e.target.value)} placeholder="Ad spend ₹" />
            </>}
          </div>
        ))}
      </Field>
    </Modal>
  );
}

function EditPost({ post, canEdit, toast, onClose, onSaved, onDelete }) {
  const [date, setDate] = useState(post.date);
  const [link, setLink] = useState(post.link);
  const [spend, setSpend] = useState(post.spend || "");
  const [numbers, setNumbers] = useState(post.numbers || {});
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
        <Field label="Post link"><input type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" /></Field>
        <h3 className="so-h3">Numbers so far</h3>
        <p className="pathcell" style={{ margin: "0 0 10px" }}>Copy the current totals from {post.platform}. Older numbers are kept below.</p>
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
