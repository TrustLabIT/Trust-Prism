import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { api } from "../api/client";
import { confirmDialog } from "../components/Dialogs";
import { Modal, Field, DateRange, PlatformSelect, SearchBox, ListFoot, PlatformIcon, PostPicture, fmtDay } from "../components/SocialParts";
import { fmtDate } from "../utils/tm";
import { inr, num, fmtTime, fmtFull, fmtWait, localNow, STATUS_CHIP, useSocialOptions, useDebounced, useList } from "../utils/social";

const waitOf = (r) => (r.firstReplyAt ? Math.max(0, new Date(r.firstReplyAt) - new Date(r.receivedAt)) / 60000 : null);

const CHIP_TEXT = { Open: "No reply yet" };
const count = (n, word) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;
const LINK = { target: "_blank", rel: "noopener noreferrer" };

// Who wrote it. Instagram gives the name, Facebook does not.
function Who({ r }) {
  if (!r.from) return <b>{r.auto ? `${r.platform} user` : "Name not noted"}</b>;
  const ig = r.auto && r.platform === "Instagram" && /^@[\w.]+$/.test(r.from);
  return ig ? <a className="sr-who" href={`https://www.instagram.com/${r.from.slice(1)}/`} {...LINK}>{r.from}</a> : <b>{r.from}</b>;
}

// The post as it looks on Instagram or Facebook
function PostBox({ r, on, children }) {
  const p = on || { title: r.postTitle, platform: r.platform, link: "", picture: "" };
  const facts = [p.likes != null && count(p.likes, "like"), p.comments != null && count(p.comments, "comment"), p.reach > 0 && `${num(p.reach)} reached`].filter(Boolean);
  return (
    <div className="sr-post">
      <span className="sr-pic"><PostPicture key={p.picture} post={p} platform={p.platform} /></span>
      <div>
        <b className="sr-title">{p.title}</b>
        {p.caption && p.caption !== p.title && <p className="sr-cap">{p.caption}</p>}
        <small>{[p.platform, p.type, p.date && `posted ${fmtDay(p.date)}`].filter(Boolean).join(" · ")}</small>
        {facts.length > 0 && <small>{facts.join(" · ")}</small>}
        <div className="sr-links">{p.link && <a href={p.link} {...LINK}>Open post</a>}{children}</div>
      </div>
    </div>
  );
}

function Answer({ r }) {
  if (r.reply) return <div className="sr-reply"><small>TrustLab replied {fmtFull(r.firstReplyAt)} · after {fmtWait(waitOf(r))}</small>{r.reply}</div>;
  if (r.firstReplyAt) return <p className="pathcell">Replied {fmtFull(r.firstReplyAt)}</p>;
  return null;
}

const Chips = ({ r }) => (
  <span className="sr-chips">
    <span className={"chip " + (r.status === "Open" && !r.dueAt ? "" : STATUS_CHIP[r.status] || "")}>{r.status === "Open" && !r.dueAt ? "No reply needed" : CHIP_TEXT[r.status] || r.status}</span>
    {r.late && <span className="chip r">Late</span>}
  </span>
);

function ResponseCard({ r, alone, onOpen, onPost }) {
  return (
    <article className={"sr-card" + (alone ? " alone" : "")}>
      <div className="sr-said">
        <div className="sr-top">
          <PlatformIcon name={r.platform} size={34} />
          <div><Who r={r} /><small>{[r.channel, r.city, fmtFull(r.receivedAt)].filter(Boolean).join(" · ")}</small></div>
          <Chips r={r} />
        </div>
        {r.replyTo && <p className="sr-to">In answer to {r.replyTo}</p>}
        <p className="sr-text">{r.text}</p>
        <Answer r={r} />
        <div className="sr-foot">
          <small>{[r.categoryName, r.sentiment !== "Neutral" && r.sentiment, r.likes > 0 && `${count(r.likes, "like")} on this comment`, r.bookingNo && `Booking ${r.bookingNo}`].filter(Boolean).join(" · ")}</small>
          <button className="btn sm" onClick={onOpen}>Full details</button>
        </div>
      </div>
      {!alone && <PostBox r={r} on={r.on}><button onClick={onPost}>All comments on this post</button></PostBox>}
    </article>
  );
}

export default function SocialResponses() {
  const { perms, toast, fetchCounts } = useApp();
  const opts = useSocialOptions();
  const [sp, setSp] = useSearchParams();
  const post = sp.get("post") || "";
  const [from, setFrom] = useState(sp.get("from") || "");
  const [to, setTo] = useState(sp.get("to") || "");
  const [platform, setPlatform] = useState(sp.get("platform") || "any");
  const [status, setStatus] = useState(sp.get("status") || "any");
  const [category, setCategory] = useState(sp.get("category") || "any");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const list = useList("/social/responses", { from, to, platform, status, category, q: dq, post });
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);

  const refresh = () => { list.reload(); fetchCounts(); };

  const onePost = (id) => {
    setFrom(""); setTo(""); setPlatform("any"); setStatus("any"); setCategory("any"); setQ("");
    setSp({ post: id });
    document.documentElement.scrollTop = 0;
  };

  return (
    <>
      <div className="so-head">
        <div>
          <h2 className="h1">Responses</h2>
          <p className="sub">Who said what, and on which post. Replies are given on Instagram or Facebook, not from here.</p>
        </div>
        {perms.canEditSocial && <button className="btn p" onClick={() => setAdding(true)}>+ Add response</button>}
      </div>

      <div className="fbar">
        <select className="fbtn" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="any">All statuses</option>
          {opts.statuses.map((s) => <option key={s} value={s}>{CHIP_TEXT[s] || s}</option>)}
          <option value="Late">Late reply</option>
        </select>
        <select className="fbtn" aria-label="About" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="any">All topics</option>
          {opts.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <PlatformSelect value={platform} onChange={setPlatform} platforms={opts.platforms} />
        <DateRange {...{ from, to, setFrom, setTo }} />
        {post && <button className="fbtn" onClick={() => setSp({})}>One post only ×</button>}
        <SearchBox value={q} onChange={setQ} placeholder="Search responses…" />
      </div>

      {post && list.post && <div className="sr-one"><PostBox on={list.post} /></div>}

      {list.error ? <div className="empty"><b>Could not load</b>{list.error}</div>
        : !list.items.length ? <div className="empty">{list.loading ? "Loading…" : <><b>No responses here</b>Comments on Facebook and Instagram posts come in by themselves once they are connected. Add messages and calls here.</>}</div>
        : (
          <>
            <div className="sr-list">
              {list.items.map((r) => <ResponseCard key={r.id} r={r} alone={!!post} onOpen={() => setOpen(r)} onPost={() => onePost(r.post)} />)}
            </div>
            <ListFoot list={list} />
          </>
        )}

      {adding && <AddResponse opts={opts} presetPost={post} toast={toast} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); refresh(); }} />}
      {open && <ResponseModal key={open.id} item={open} opts={opts} perms={perms} toast={toast} onClose={() => setOpen(null)} onChanged={(r) => { setOpen(r && { ...open, ...r }); refresh(); }} />}
    </>
  );
}

function AddResponse({ opts, presetPost, toast, onClose, onSaved }) {
  const [posts, setPosts] = useState(null);
  const [pq, setPq] = useState("");
  const dpq = useDebounced(pq);
  const [f, setF] = useState({ post: presetPost, channel: "Comment", from: "", city: "", text: "", category: "", sentiment: "Neutral", receivedAt: localNow() });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    if (presetPost) return undefined;
    let live = true;
    api.get("/social/posts?" + new URLSearchParams({ limit: "100", q: dpq.trim() })).then((r) => {
      if (!live) return;
      setPosts(r.items);
      // a choice the search no longer shows must not be saved unseen
      setF((x) => (r.items.some((p) => p.id === x.post) ? x : { ...x, post: "" }));
    }).catch((e) => live && toast(e.message || "Could not load posts"));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dpq, presetPost]);

  const save = async () => {
    if (!f.post) return toast("Choose the post this came from");
    if (!f.text.trim()) return toast("Enter what the person said");
    if (!f.category) return toast("Choose what it is about");
    if (!f.receivedAt) return toast("Enter when it was received");
    setBusy(true);
    try { await api.post("/social/responses", { ...f, receivedAt: new Date(f.receivedAt).toISOString() }); toast("Response added"); return onSaved(); }
    catch (e) { toast(e.message || "Could not save"); setBusy(false); return undefined; }
  };

  return (
    <Modal title="Add response" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      {presetPost ? <p className="pathcell" style={{ marginTop: 0 }}>This will be added to the post you are viewing.</p> : (
        <Field label="Which post?">
          <input type="text" value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search posts…" style={{ marginBottom: 8 }} />
          <select aria-label="Post" value={f.post} onChange={set("post")}>
            <option value="">{posts && !posts.length ? "No posts found. Add one on the Posts page" : "Choose…"}</option>
            {(posts || []).map((p) => <option key={p.id} value={p.id}>{p.title} · {p.platform} · {fmtDate(p.date)}</option>)}
          </select>
        </Field>
      )}
      <Field label="What did they say?" hint="do not write health or report details"><textarea aria-label="Message" value={f.text} onChange={set("text")} maxLength={2000} /></Field>
      <div className="two">
        <Field label="It is about"><select value={f.category} onChange={set("category")}><option value="">Choose…</option>{opts.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="How it came"><select value={f.channel} onChange={set("channel")}>{opts.channels.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Received at"><input type="datetime-local" value={f.receivedAt} onChange={set("receivedAt")} /></Field>
        <Field label="Mood"><select value={f.sentiment} onChange={set("sentiment")}>{opts.sentiments.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="From" hint="name or handle"><input type="text" value={f.from} onChange={set("from")} maxLength={120} /></Field>
        <Field label="City"><input type="text" value={f.city} onChange={set("city")} maxLength={80} /></Field>
      </div>
    </Modal>
  );
}

function ResponseModal({ item: r, opts, perms, toast, onClose, onChanged }) {
  const [text, setText] = useState("");
  const [repliedAt, setRepliedAt] = useState(localNow());
  const [bookingNo, setBookingNo] = useState(r.bookingNo);
  const [amount, setAmount] = useState(r.bookingAmount || "");
  const [busy, setBusy] = useState(false);
  const active = !["Closed", "Spam"].includes(r.status);
  const edit = perms.canEditSocial;
  const there = r.url || (r.on && r.on.link);

  const act = async (body, msg) => {
    setBusy(true);
    try { const x = await api.patch(`/social/responses/${r.id}`, body); toast(msg); onChanged(x.response); return true; }
    catch (e) { toast(e.message || "Could not save"); return false; }
    finally { setBusy(false); }
  };
  const reply = async () => {
    if (!text.trim()) return toast("Enter the reply you gave");
    if (!repliedAt) return toast("Enter when you replied");
    if (await act({ action: "reply", text, repliedAt: new Date(repliedAt).toISOString() }, "Reply recorded")) setText("");
    return undefined;
  };
  const del = async () => {
    const ok = await confirmDialog({ title: "Delete response", message: "Delete this response for good?", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try { await api.del(`/social/responses/${r.id}`); toast("Response deleted"); onChanged(null); }
    catch (e) { toast(e.message || "Could not delete"); }
  };

  const foot = (
    <>
      {perms.isSuperAdmin && <button className="btn dgr" style={{ marginRight: "auto" }} onClick={del} disabled={busy}>Delete</button>}
      {edit && active && r.status !== "Booked" && <button className="btn" disabled={busy} onClick={() => act({ action: "spam" }, "Marked as spam")}>Spam</button>}
      {edit && active && r.status !== "Booked" && <button className="btn" disabled={busy} onClick={() => act({ action: "close" }, "Closed")}>No more action needed</button>}
      {edit && !active && <button className="btn" disabled={busy} onClick={() => act({ action: "reopen" }, "Opened again")}>Open again</button>}
      <button className="btn" onClick={onClose}>Done</button>
    </>
  );

  return (
    <Modal title={`${r.channel} on ${r.platform}`} onClose={onClose} foot={foot}>
      <div className="sr-top">
        <PlatformIcon name={r.platform} size={34} />
        <div><Who r={r} /><small>{[r.city, fmtFull(r.receivedAt), r.likes > 0 && count(r.likes, "like")].filter(Boolean).join(" · ")}</small></div>
        <Chips r={r} />
      </div>
      {!r.from && r.auto && <p className="pathcell">{r.platform} does not tell us the name. Open the comment to see who wrote it.</p>}
      {r.replyTo && <p className="sr-to">In answer to {r.replyTo}</p>}
      <div className="so-quote">{r.text}</div>
      <Answer r={r} />
      <p className="pathcell">
        {[!r.firstReplyAt && r.dueAt && r.status === "Open" && `Reply by ${fmtFull(r.dueAt)}`, r.team && `Handled by: ${r.team}`].filter(Boolean).join(" · ")}
      </p>
      {r.auto && there && <p><a className="btn p" style={{ textDecoration: "none" }} href={there} {...LINK}>{r.url ? "Open comment" : "Open post"} on {r.platform}</a></p>}
      <h3 className="so-h3">On this post</h3>
      <div className="sr-one"><PostBox r={r} on={r.on} /></div>

      {edit && (
        <div className="two">
          <Field label="It is about"><select value={r.category} disabled={busy} onChange={(e) => act({ action: "edit", category: e.target.value }, "Updated")}>{opts.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Mood"><select value={r.sentiment} disabled={busy} onChange={(e) => act({ action: "edit", sentiment: e.target.value }, "Updated")}>{opts.sentiments.map((s) => <option key={s}>{s}</option>)}</select></Field>
        </div>
      )}

      {edit && active && (
        <>
          <details className="so-card" open={!r.auto}>
            <summary>{r.auto ? "Already replied? Note it here" : "Note the reply you gave"}</summary>
            <p className="pathcell">{r.auto ? `Replies on ${r.platform} are normally noticed by themselves. Use this only if yours is missing. ` : ""}This does not send a message.</p>
            <Field label="Reply given"><textarea aria-label="Reply given" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} /></Field>
            <div className="so-inline">
              <Field label="Replied at"><input type="datetime-local" value={repliedAt} onChange={(e) => setRepliedAt(e.target.value)} /></Field>
              <button className="btn p" disabled={busy} onClick={reply}>Save reply</button>
            </div>
          </details>
          <div className="so-card">
            <h3>Did they book?</h3>
            <div className="so-inline">
              <Field label="Booking number"><input type="text" value={bookingNo} onChange={(e) => setBookingNo(e.target.value)} maxLength={60} /></Field>
              <Field label="Value (₹)"><input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
              <button className="btn p" disabled={busy} onClick={() => (bookingNo.trim() ? act({ action: "book", bookingNo, bookingAmount: amount }, "Booking saved") : toast("Enter the booking number"))}>{r.status === "Booked" ? "Update booking" : "Save booking"}</button>
            </div>
          </div>
        </>
      )}
      {!edit && r.bookingNo && <p>Booking {r.bookingNo} · {inr(r.bookingAmount)}</p>}

      <h3 className="so-h3">History</h3>
      {[...r.log].reverse().map((l, i) => (
        <div className="so-log" key={i}><span className="pathcell">{fmtTime(l.at)} · {l.by}</span><div>{l.text}</div></div>
      ))}
    </Modal>
  );
}
