// Reads our own Facebook Page and Instagram account through Meta's Graph API.
// Read only: every call here is a GET. Nothing is posted, replied to, hidden or deleted.
const { meta } = require("../config/env");

const BASE = "https://graph.facebook.com/v27.0/";
const LIMIT_CODES = [4, 17, 32, 613, 80001, 80002, 80006];

// kind: "key" (the key was refused), "limit" (asked too often), "other"
function metaError(e = {}, status) {
  const kind = e.code === 190 ? "key" : LIMIT_CODES.includes(e.code) || status === 429 ? "limit" : "other";
  return Object.assign(new Error(`Meta error ${e.code || status}`), { kind, code: e.code });
}

async function get(path, params, key) {
  // the key goes in the header, never in the address, so it can't end up in a log
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw metaError(json.error, res.status);
  return json;
}

// { page: { id, key }, ig: { id, username } | null }
async function accounts() {
  const r = await get("me/accounts", { fields: "id,access_token,instagram_business_account{id,username}" }, meta.token);
  const p = (r.data || [])[0];
  if (!p) throw metaError({ code: 190 });
  return { page: { id: p.id, key: p.access_token || meta.token }, ig: p.instagram_business_account || null };
}

const total = (x) => (x && x.summary && x.summary.total_count) || 0;

// One page of our posts, newest first: { items, after }
async function posts(platform, acc, after) {
  const more = { limit: "50", ...(after ? { after } : {}) };
  let r; let items;
  if (platform === "Instagram") {
    if (!acc.ig) return { items: [], after: null };
    r = await get(`${acc.ig.id}/media`, { ...more, fields: "id,timestamp,permalink,caption,media_type,media_url,thumbnail_url,like_count,comments_count" }, meta.token);
    items = (r.data || []).map((m) => ({
      id: m.id, link: m.permalink || "", at: m.timestamp, caption: m.caption || "",
      picture: m.thumbnail_url || (m.media_type === "VIDEO" ? "" : m.media_url) || "",
      numbers: m.like_count === undefined ? {} : { likes: m.like_count }, comments: m.comments_count || 0,
    }));
  } else {
    r = await get(`${acc.page.id}/posts`, { ...more, fields: "id,created_time,permalink_url,message,full_picture,shares,reactions.limit(0).summary(true),comments.limit(0).summary(true)" }, acc.page.key);
    items = (r.data || []).map((m) => ({
      id: m.id, link: m.permalink_url || "", at: m.created_time, caption: m.message || "", picture: m.full_picture || "",
      numbers: { likes: total(m.reactions), shares: (m.shares && m.shares.count) || 0 }, comments: total(m.comments),
    }));
  }
  return { items, after: r.paging && r.paging.next && r.paging.cursors ? r.paging.cursors.after : null };
}

const INSIGHTS = {
  Instagram: { reach: "reach", views: "views", saved: "saves", shares: "shares" },
  Facebook: { post_total_media_view_unique: "reach", post_media_view: "views", post_clicks: "clicks" },
};
async function insights(platform, id, acc) {
  const names = INSIGHTS[platform];
  const r = await get(`${id}/insights`, { metric: Object.keys(names).join(",") }, platform === "Instagram" ? meta.token : acc.page.key);
  const out = {};
  for (const d of r.data || []) {
    const v = d.values && d.values[0] && d.values[0].value;
    if (names[d.name] && d.period === "lifetime" && Number.isFinite(v)) out[names[d.name]] = v;
  }
  return out;
}

// Every comment and reply on a post, each with the id of its thread:
// [{ id, thread, text, from, at, own }]
async function comments(platform, id, acc) {
  const ig = platform === "Instagram";
  const fields = ig ? "id,text,username,timestamp,replies.limit(50){id,text,username,timestamp}" : "id,message,created_time,from{id,name},parent{id}";
  const out = []; let after = null;
  for (let page = 0; page < 20; page += 1) {
    const r = await get(`${id}/comments`, { fields, limit: "50", ...(ig ? {} : { filter: "stream" }), ...(after ? { after } : {}) }, ig ? meta.token : acc.page.key);
    for (const c of r.data || []) {
      if (ig) {
        for (const x of [c, ...((c.replies && c.replies.data) || [])]) {
          out.push({ id: x.id, thread: c.id, text: x.text || "", from: x.username ? `@${x.username}` : "", at: new Date(x.timestamp), own: !!x.username && x.username === acc.ig.username });
        }
      } else {
        out.push({ id: c.id, thread: (c.parent && c.parent.id) || c.id, text: c.message || "", from: (c.from && c.from.name) || "", at: new Date(c.created_time), own: !!c.from && c.from.id === acc.page.id });
      }
    }
    after = r.paging && r.paging.next && r.paging.cursors && r.paging.cursors.after;
    if (!after) break;
  }
  return out;
}

module.exports = { accounts, posts, insights, comments };
