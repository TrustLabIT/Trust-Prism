// Finds which of our Instagram and Facebook posts belongs to which published
// asset. It only suggests: a person says yes before anything is saved.
const Asset = require("../models/Asset");
const SocialPost = require("../models/SocialPost");
const SocialMatch = require("../models/SocialMatch");
const FeedPost = require("../models/FeedPost");
const feed = require("./socialFeed");
const s3 = require("./s3");
const { postKey } = require("../utils/postLink");
const { pictureHash, distance, SAME, ALIKE } = require("../utils/pictureHash");

const DAY = 86400000;
const PLATFORMS = ["Instagram", "Facebook"];
const MAX_ASSETS = 400;
const MAX_BYTES = 25 * 1024 * 1024;
// stories are gone after a day, and Meta doesn't list them
const TYPES = { $regex: /social|reel|video|film|testimonial|explainer/i, $not: /story/i };

async function inTurns(list, atOnce, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => { while (i < list.length) { const x = list[i]; i += 1; await fn(x); } }));
}
async function hashOf(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok || Number(r.headers.get("content-length")) > MAX_BYTES) return "";
    return await pictureHash(Buffer.from(await r.arrayBuffer()));
  } catch { return ""; }
}
async function assetHash(a) {
  const m = a.master || {};
  const key = a.previewS3Key || (String(m.mime || "").startsWith("image/") && m.size <= MAX_BYTES ? m.s3Key : null);
  if (!key) return "";
  const url = await s3.presignDownload(key).catch(() => null);
  return url ? hashOf(url) : "";
}

const COMMON = new Set("trustlab diagnostics diagnostic social media post posts reel reels video image creative final copy version test tests health with your from this that english telugu hindi instagram facebook".split(" "));
const wordsOf = (t) => String(t).toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || [];
// "Pancreas" also finds "pancreatic"
const stemsOf = (name) => [...new Set(wordsOf(name).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, Math.max(5, w.length - 2))))];

// assets: [{ id, name, type, dates, hash, needs: [platform] }], posts: [{ id, platform, at, caption, hash, link }]
// -> [{ asset, platform, feed, strong, why }]; an asset or a post is used once per platform
function suggest(assets, posts) {
  const list = posts.map((p) => ({ ...p, words: new Set(wordsOf(p.caption)), reel: /\/reel\//.test(p.link) }));
  const has = (p, stem) => { for (const w of p.words) if (w.startsWith(stem)) return true; return false; };
  const pairs = [];
  for (const a of assets) {
    // a word in many captions says nothing
    const stems = stemsOf(a.name).filter((s) => list.filter((p) => has(p, s)).length <= Math.max(3, list.length * 0.05));
    const isReel = /reel|video|film/i.test(a.type);
    for (const p of list) {
      if (!a.needs.includes(p.platform)) continue;
      const d = distance(a.hash, p.hash);
      const named = stems.filter((s) => has(p, s)).length;
      const days = Math.min(...a.dates.map((x) => Math.abs(x - p.at) / DAY));
      const same = d <= SAME; const alike = !same && d <= ALIKE;
      if (!same && !alike && !(named && (days <= 10 || named > 1))) continue;
      const why = [];
      if (same) why.push("Same picture"); else if (alike) why.push("Similar picture");
      if (named) why.push("Name is in the caption");
      if (days <= 10) why.push("Posted around the same days");
      pairs.push({
        asset: a.id, platform: p.platform, feed: p.id, strong: same, why,
        score: (same ? 1000 - d : alike ? 300 - d : 0) + named * 40 + Math.max(0, 30 - days) + (isReel === p.reel ? 15 : 0),
      });
    }
  }
  const used = new Set(); const out = [];
  for (const { score, ...x } of pairs.sort((m, n) => n.score - m.score)) {
    const mine = `${x.asset}:${x.platform}`;
    if (used.has(mine) || used.has(String(x.feed))) continue;
    used.add(mine); used.add(String(x.feed)); out.push(x);
  }
  return out;
}

// A post that already gets its likes needs no other link
const settled = (p) => !!p.link && !!postKey(p.platform, p.link) && !(p.sync && p.sync.at && !p.sync.externalId);

async function find(visible) {
  for (const p of PLATFORMS) await feed.ensureAll(p);
  const done = {}; const taken = new Set();
  for (const p of await SocialPost.find({ platform: { $in: PLATFORMS } }).select("asset platform link sync").lean()) {
    if (settled(p)) { (done[p.asset] ||= []).push(p.platform); taken.add(`${p.platform}:${postKey(p.platform, p.link)}`); }
  }
  const docs = await Asset.find({ ...visible, status: "Live", domain: "demand", type: TYPES })
    .select("name type date createdAt publishedAt previewS3Key master.mime master.size master.s3Key").sort({ createdAt: -1 }).limit(MAX_ASSETS).lean();
  const assets = docs.map((a) => ({
    id: a._id, doc: a, name: a.name, type: a.type, needs: PLATFORMS.filter((p) => !(done[a._id] || []).includes(p)),
    dates: [a.publishedAt, a.createdAt, a.date].filter(Boolean).map((x) => new Date(x)).filter((x) => !Number.isNaN(+x)),
  })).filter((a) => a.needs.length && a.dates.length);
  if (!assets.length) return { looked: 0, items: [] };

  // posts from long before the oldest of these assets can't be theirs
  const since = new Date(Math.min(...assets.flatMap((a) => a.dates)) - 60 * DAY);
  const posts = (await FeedPost.find({ at: { $gte: since }, key: { $ne: null } }).lean()).filter((p) => !taken.has(`${p.platform}:${p.key}`));
  await Promise.all([
    inTurns(posts.filter((p) => !p.hash && p.picture), 6, async (p) => {
      p.hash = await hashOf(p.picture);
      if (p.hash) await FeedPost.updateOne({ _id: p._id }, { $set: { hash: p.hash } });
    }),
    inTurns(assets, 3, async (a) => { a.hash = await assetHash(a.doc); }),
  ]);
  return { looked: assets.length, items: suggest(assets, posts.map((p) => ({ ...p, id: p._id }))) };
}

// Starts looking for one person. false = already looking.
async function start(userId, visible) {
  const now = new Date();
  await SocialMatch.updateOne({ _id: userId }, { $setOnInsert: { error: "" } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  const mine = await SocialMatch.findOneAndUpdate(
    { _id: userId, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { $set: { lockedUntil: new Date(+now + 10 * 60000), startedAt: now, error: "", items: [], looked: 0 } }
  );
  if (!mine) return false;
  const end = (set) => SocialMatch.updateOne({ _id: userId, startedAt: now }, { $set: { ...set, lockedUntil: null } });
  find(visible).then((r) => end({ ...r, finishedAt: new Date() }))
    .catch((e) => { console.error("social match:", e.message); return end({ error: e.kind || "other" }); })
    .catch((e) => console.error("social match:", e.message));
  return true;
}

module.exports = { start, suggest, settled, PLATFORMS };
