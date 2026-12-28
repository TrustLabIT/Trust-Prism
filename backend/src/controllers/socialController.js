// Social Media: where each Live asset was posted, what people said back, and what came of it.
// Typed in by the team, plus the likes and comments services/socialSync.js reads from
// Facebook and Instagram. Nothing is ever sent to another system.
const mongoose = require("mongoose");
const Asset = require("../models/Asset");
const SocialPost = require("../models/SocialPost");
const SocialResponse = require("../models/SocialResponse");
const { accessFilter } = require("./assetController");
const { asyncHandler } = require("../middleware/error");
const { parsePage, paginate } = require("../utils/paginate");
const S = require("../config/social");
const s3 = require("../services/s3");
const feed = require("../services/socialFeed");
const matcher = require("../services/socialMatch");
const FeedPost = require("../models/FeedPost");
const SocialMatch = require("../models/SocialMatch");
const SocialAccount = require("../models/SocialAccount");
const socialSync = require("../services/socialSync");
const SyncState = require("../models/SyncState");
const { postKey } = require("../utils/postLink");

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v) => (v === undefined || v === null ? "" : String(v).trim());
const rxOf = (v) => new RegExp(str(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const isSuper = (u) => u.role === "Super Admin";

function amount(v, label) {
  const n = Number(v);
  if (str(v) === "" || !Number.isFinite(n) || n < 0) throw bad(`${label} must be a number, 0 or more`);
  return n;
}
function dayOf(v) {
  const d = str(v);
  const t = new Date(d + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(+t) || t.toISOString().slice(0, 10) !== d) throw bad("Enter a valid date");
  return d;
}
function linkOf(v) {
  const l = str(v);
  if (l && !/^https?:\/\/\S+$/i.test(l)) throw bad("The post link must start with http:// or https://");
  return l;
}
function timeOf(v, label) {
  const d = new Date(v);
  if (!v || Number.isNaN(+d)) throw bad(`Enter a valid ${label}`);
  if (d > Date.now() + 60000) throw bad(`The ${label} can't be in the future`);
  return d;
}

// Posts are filtered by their date; responses by the Indian day they were received
function postRange(q) {
  const r = {};
  if (q.from) r.$gte = dayOf(q.from);
  if (q.to) r.$lte = dayOf(q.to);
  return Object.keys(r).length ? { date: r } : {};
}
function receivedRange(q) {
  const r = {};
  if (q.from) r.$gte = new Date(dayOf(q.from) + "T00:00:00+05:30");
  if (q.to) r.$lt = new Date(+new Date(dayOf(q.to) + "T00:00:00+05:30") + 86400000);
  return Object.keys(r).length ? { receivedAt: r } : {};
}
const platformOf = (q) => (q.platform && q.platform !== "any" ? { platform: str(q.platform) } : {});

// Late = replied after the time allowed, or still waiting past it
const lateFilter = (now) => ({
  dueAt: { $ne: null },
  $or: [
    { firstReplyAt: null, status: "Open", dueAt: { $lt: now } },
    { firstReplyAt: { $ne: null }, $expr: { $gt: ["$firstReplyAt", "$dueAt"] } },
  ],
});
const isLate = (r, now = new Date()) => !!r.dueAt && (r.firstReplyAt ? r.firstReplyAt > r.dueAt : r.status === "Open" && r.dueAt < now);

async function findOwn(Model, req, label) {
  const doc = mongoose.isValidObjectId(req.params.id)
    ? await Model.findOne({ _id: req.params.id, ...accessFilter(req.user) }) : null;
  if (!doc) throw bad(`${label} not found`, 404);
  return doc;
}

/* ---------------- shapes ---------------- */

// What the page needs to draw an asset: a short-lived picture link, else its file type
const PICTURE_FIELDS = "previewS3Key master.mime master.ext master.s3Key";
async function pictureOf(a) {
  if (!a) return { preview: null, ext: "" };
  const m = a.master || {};
  const key = a.previewS3Key || (String(m.mime || "").startsWith("image/") ? m.s3Key : null);
  return { preview: key ? await s3.presignDownload(key, 6 * 3600).catch(() => null) : null, ext: m.ext || "" };
}

// How a post gets its figures: "on" by itself, "soon" at the next update,
// "nolink"/"badlink"/"notfound" when it can't, "" for platforms we don't read
function autoOf(p) {
  if (!socialSync.connected() || !socialSync.PLATFORMS.includes(p.platform)) return "";
  if (!p.link) return "nolink";
  if (!postKey(p.platform, p.link)) return "badlink";
  const s = p.sync || {};
  return !s.at ? "soon" : s.externalId ? "on" : "notfound";
}

function postCard(p, t = {}) {
  const last = p.readings[p.readings.length - 1];
  return {
    id: String(p._id), asset: String(p.asset), title: p.title, type: p.type, platform: p.platform,
    date: p.date, link: p.link, spend: p.spend, by: p.byName, auto: autoOf(p),
    numbers: last ? Object.fromEntries(S.NUMBERS.map((k) => [k, last[k]])) : null,
    readings: p.readings.map((r) => ({ ...Object.fromEntries(S.NUMBERS.map((k) => [k, r[k]])), at: r.at, by: r.byName })),
    responses: t.responses || 0, open: t.open || 0, bookings: t.bookings || 0, revenue: t.revenue || 0,
  };
}
const REPLIED = /^Replied(?: on [^:]+)?: /; // how a reply is written in the log
function responseCard(r) {
  const c = S.category(r.category);
  const reply = r.log.find((l) => REPLIED.test(l.text));
  return {
    id: String(r._id), post: String(r.post), postTitle: r.postTitle, platform: r.platform, channel: r.channel,
    from: r.from, city: r.city, text: r.text, category: r.category, categoryName: c ? c.name : r.category,
    team: c ? c.team : "", sentiment: r.sentiment, receivedAt: r.receivedAt, dueAt: r.dueAt,
    firstReplyAt: r.firstReplyAt, late: isLate(r), status: r.status, bookingNo: r.bookingNo, bookingAmount: r.bookingAmount,
    auto: !!r.externalId, url: r.url, likes: r.likes, replyTo: r.replyTo, reply: reply ? reply.text.replace(REPLIED, "") : "", log: r.log.map((l) => ({ at: l.at, by: l.byName, text: l.text })),
  };
}

// { postId: { responses, open, bookings, revenue } }; spam is never counted
async function totalsByPost(match) {
  const rows = await SocialResponse.aggregate([
    { $match: { ...match, status: { $ne: "Spam" } } },
    { $group: {
      _id: "$post",
      responses: { $sum: 1 },
      open: { $sum: { $cond: [{ $eq: ["$status", "Open"] }, 1, 0] } },
      bookings: { $sum: { $cond: [{ $eq: ["$status", "Booked"] }, 1, 0] } },
      revenue: { $sum: { $cond: [{ $eq: ["$status", "Booked"] }, "$bookingAmount", 0] } },
    } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}
const onePost = async (p) => postCard(p, (await totalsByPost({ post: p._id }))[String(p._id)]);

/* ---------------- posts ---------------- */

const options = (req, res) => res.json({
  platforms: S.PLATFORMS, channels: S.CHANNELS, sentiments: S.SENTIMENTS,
  statuses: S.RESPONSE_STATUSES, categories: S.CATEGORIES,
});

// GET /api/social/waiting: Live social creatives nobody has said where they were posted
const waiting = asyncHandler(async (req, res) => {
  const done = await SocialPost.distinct("asset");
  const filter = {
    ...accessFilter(req.user), status: "Live", domain: "demand",
    type: /social|story|reel|video|film|testimonial|explainer/i, _id: { $nin: done },
  };
  const [docs, total] = await Promise.all([
    Asset.find(filter).select(`name type publishedAt createdAt by ${PICTURE_FIELDS}`).sort({ publishedAt: -1, createdAt: -1 }).limit(100).lean(),
    Asset.countDocuments(filter),
  ]);
  res.json({ total, assets: await Promise.all(docs.map(async (a) => ({
    id: String(a._id), name: a.name, type: a.type, by: a.by, publishedAt: a.publishedAt || a.createdAt, ...(await pictureOf(a)),
  }))) });
});

const listPosts = asyncHandler(async (req, res) => {
  const q = req.query;
  const filter = { ...accessFilter(req.user), ...postRange(q), ...platformOf(q) };
  if (q.q) { const rx = rxOf(q.q); filter.$or = [{ title: rx }, { type: rx }, { platform: rx }, { link: rx }, { byName: rx }]; }
  const r = await paginate(SocialPost, filter, { ...parsePage(q), sort: { date: -1, _id: -1 }, map: (d) => d });
  const [totals, assets] = await Promise.all([
    totalsByPost({ post: { $in: r.items.map((p) => p._id) } }),
    Asset.find({ _id: { $in: r.items.map((p) => p.asset) } }).select(PICTURE_FIELDS).lean(),
  ]);
  const pictures = Object.fromEntries(await Promise.all(assets.map(async (a) => [String(a._id), await pictureOf(a)])));
  res.json({ ...r, items: r.items.map((p) => ({ ...postCard(p, totals[String(p._id)]), ...(pictures[String(p.asset)] || { preview: null, ext: "" }) })) });
});

// POST /api/social/posts { asset, date, posts: [{ platform, link, spend }] }
const createPosts = asyncHandler(async (req, res) => {
  const b = req.body || {};
  const asset = mongoose.isValidObjectId(b.asset)
    ? await Asset.findOne({ _id: String(b.asset), ...accessFilter(req.user) }) : null;
  if (!asset) throw bad("Asset not found", 404);
  if (asset.status !== "Live") throw bad("Only a published (Live) asset can be added here");
  const date = dayOf(b.date);
  const list = Array.isArray(b.posts) ? b.posts : [];
  if (!list.length) throw bad("Tick at least one platform");
  const seen = new Set();
  const docs = list.map((p) => {
    const platform = str(p && p.platform);
    if (!S.PLATFORMS.includes(platform)) throw bad("Unknown platform");
    if (seen.has(platform)) throw bad(`${platform} is listed twice`);
    seen.add(platform);
    return {
      asset: asset._id, title: asset.name, type: asset.type, platform, date,
      link: linkOf(p.link), spend: str(p.spend) === "" ? 0 : amount(p.spend, "Ad spend"),
      owner: asset.owner, org: asset.org, byName: req.user.name,
    };
  });
  const made = await SocialPost.insertMany(docs);
  res.status(201).json({ posts: made.map((p) => postCard(p)) });
});

// PATCH /api/social/posts/:id { date, link, spend, numbers }. Numbers left blank keep their last value.
const updatePost = asyncHandler(async (req, res) => {
  const p = await findOwn(SocialPost, req, "Post");
  const b = req.body || {};
  if (b.date !== undefined) p.date = dayOf(b.date);
  if (b.link !== undefined && linkOf(b.link) !== p.link) {
    p.link = linkOf(b.link);
    p.sync = { skip: p.sync ? p.sync.skip : [] }; // another post now: match it again
  }
  if (b.spend !== undefined) p.spend = str(b.spend) === "" ? 0 : amount(b.spend, "Ad spend");
  if (b.numbers && typeof b.numbers === "object") {
    const last = p.readings[p.readings.length - 1];
    const next = {};
    let changed = false;
    S.NUMBERS.forEach((k) => {
      const typed = str(b.numbers[k]) !== "";
      next[k] = typed ? Math.round(amount(b.numbers[k], k[0].toUpperCase() + k.slice(1))) : (last ? last[k] : 0);
      if (typed && (!last || last[k] !== next[k])) changed = true;
    });
    if (changed) p.readings.push({ ...next, byName: req.user.name });
  }
  await p.save();
  res.json({ post: await onePost(p) });
});

const removePost = asyncHandler(async (req, res) => {
  const p = await findOwn(SocialPost, req, "Post");
  if (!isSuper(req.user) && String(p.owner) !== String(req.user.id)) throw bad("Only the owner or a Super Admin can delete this post", 403);
  if (await SocialResponse.exists({ post: p._id })) throw bad("This post has responses, so it can't be deleted");
  await p.deleteOne();
  res.json({ ok: true, id: req.params.id });
});

/* ---------------- automatic update ---------------- */

const syncStatus = asyncHandler(async (req, res) => {
  const s = (await SyncState.findById("meta").lean()) || {};
  res.json({
    connected: socialSync.connected(), lastAt: s.finishedAt || null, error: s.error || "",
    running: !!s.lockedUntil && s.lockedUntil > new Date(),
  });
});

// Starts an update and answers at once; it can take a minute
const syncNow = asyncHandler(async (req, res) => {
  if (!socialSync.connected()) throw bad("Facebook and Instagram are not connected");
  socialSync.run({ byHand: true }).catch((e) => console.error("social sync:", e.message));
  res.status(202).json({ ok: true });
});

// GET /api/social/our-posts?platform=Instagram&q=&page=: our posts on the platform, to pick the link from.
// `filling`: older posts are still being read, so a search may miss some for a moment
const ourPosts = asyncHandler(async (req, res) => {
  const platform = str(req.query.platform);
  if (!socialSync.connected()) throw bad("Facebook and Instagram are not connected");
  if (!socialSync.PLATFORMS.includes(platform)) throw bad("Unknown platform");
  let filling;
  try { filling = await feed.ready(platform); }
  catch (e) { throw bad(e.kind === "limit" ? "Meta asked us to wait. Try again later" : `Could not read the posts from ${platform}`, 502); }
  const words = str(req.query.q).split(/\s+/).filter(Boolean).slice(0, 8);
  const filter = { platform, ...(words.length ? { $and: words.map((w) => ({ $or: [{ caption: rxOf(w) }, { link: rxOf(w) }] })) } : {}) };
  const r = await paginate(FeedPost, filter, {
    ...parsePage(req.query), sort: { at: -1, _id: -1 },
    map: (p) => ({ link: p.link, at: p.at, caption: p.caption.slice(0, 200), picture: p.picture, likes: p.likes, comments: p.comments }),
  });
  res.json({ ...r, filling });
});

/* ---------------- match assets with our posts ---------------- */

const matchStatus = asyncHandler(async (req, res) => {
  const m = await SocialMatch.findById(String(req.user.id)).lean();
  if (!m) return res.json({ running: false, finishedAt: null, error: "", looked: 0, items: [] });
  const [assets, posts] = await Promise.all([
    Asset.find({ _id: { $in: m.items.map((x) => x.asset) }, ...accessFilter(req.user) }).select(`name type ${PICTURE_FIELDS}`).lean(),
    FeedPost.find({ _id: { $in: m.items.map((x) => x.feed) } }).lean(),
  ]);
  const A = Object.fromEntries(await Promise.all(assets.map(async (a) => [String(a._id), { id: String(a._id), name: a.name, type: a.type, ...(await pictureOf(a)) }])));
  const P = Object.fromEntries(posts.map((p) => [String(p._id), p]));
  return res.json({
    running: !!m.lockedUntil && m.lockedUntil > new Date(), finishedAt: m.finishedAt, error: m.error, looked: m.looked,
    items: m.items.filter((x) => A[x.asset] && P[x.feed]).map((x) => {
      const p = P[x.feed];
      return { asset: A[x.asset], platform: x.platform, feed: String(x.feed), strong: x.strong, why: x.why,
        post: { link: p.link, at: p.at, caption: p.caption.slice(0, 200), picture: p.picture, likes: p.likes, comments: p.comments } };
    }),
  });
});

const matchStart = asyncHandler(async (req, res) => {
  if (!socialSync.connected()) throw bad("Facebook and Instagram are not connected");
  await matcher.start(String(req.user.id), accessFilter(req.user));
  res.status(202).json({ ok: true });
});

// POST /api/social/match/save { items: [{ asset, feed }] }: the ones the person ticked
const matchSave = asyncHandler(async (req, res) => {
  const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 1000) : [];
  if (!items.length) throw bad("Tick at least one match");
  let saved = 0; let skipped = 0;
  for (const x of items) {
    const ok = x && mongoose.isValidObjectId(x.asset) && mongoose.isValidObjectId(x.feed);
    const [asset, post] = ok ? await Promise.all([
      Asset.findOne({ _id: String(x.asset), status: "Live", ...accessFilter(req.user) }), FeedPost.findById(String(x.feed)),
    ]) : [];
    if (!asset || !post) { skipped += 1; continue; }
    const mine = await SocialPost.find({ asset: asset._id, platform: post.platform });
    if (mine.some(matcher.settled)) { skipped += 1; continue; } // somebody added it meanwhile
    if (mine.length) {
      mine[0].link = post.link;
      mine[0].sync = { skip: mine[0].sync ? mine[0].sync.skip : [] };
      await mine[0].save();
    } else {
      await SocialPost.create({
        asset: asset._id, title: asset.name, type: asset.type, platform: post.platform, link: post.link,
        date: new Date(+post.at + 5.5 * 3600000).toISOString().slice(0, 10), // the Indian day
        owner: asset.owner, org: asset.org, byName: req.user.name,
      });
    }
    saved += 1;
    await SocialMatch.updateOne({ _id: String(req.user.id) }, { $pull: { items: { asset: asset._id, platform: post.platform } } });
  }
  if (saved) socialSync.run({ byHand: true }).catch((e) => console.error("social sync:", e.message));
  res.json({ saved, skipped });
});

/* ---------------- responses ---------------- */

// The posts that responses came from, as people see them: { id: { title, caption, picture, ... } }
async function postsOf(ids, user) {
  const posts = await SocialPost.find({ _id: { $in: [...new Set(ids)] }, ...accessFilter(user) }).lean();
  const [assets, copies] = await Promise.all([
    Asset.find({ _id: { $in: posts.map((p) => p.asset) } }).select(PICTURE_FIELDS).lean(),
    FeedPost.find({ externalId: { $in: posts.map((p) => p.sync && p.sync.externalId).filter(Boolean) } }).select("platform externalId caption picture at").lean(),
  ]);
  return Object.fromEntries(await Promise.all(posts.map(async (p) => {
    const sync = p.sync || {};
    const copy = copies.find((c) => c.platform === p.platform && c.externalId === sync.externalId) || {};
    const last = (p.readings || [])[(p.readings || []).length - 1] || {};
    const { preview } = await pictureOf(assets.find((a) => String(a._id) === String(p.asset)));
    return [String(p._id), {
      title: p.title, type: p.type, platform: p.platform, date: p.date, link: p.link, caption: copy.caption || "",
      picture: preview || copy.picture || "", likes: last.likes ?? null, reach: last.reach ?? null, comments: sync.externalId ? sync.comments : null,
    }];
  })));
}

const listResponses = asyncHandler(async (req, res) => {
  const q = req.query;
  const base = { ...accessFilter(req.user), ...receivedRange(q), ...platformOf(q) };
  if (q.category && q.category !== "any") base.category = str(q.category);
  if (mongoose.isValidObjectId(q.post)) base.post = String(q.post);
  const and = [];
  if (q.q) { const rx = rxOf(q.q); and.push({ $or: [{ text: rx }, { from: rx }, { city: rx }, { postTitle: rx }, { bookingNo: rx }] }); }
  if (q.status === "Late") and.push(lateFilter(new Date()));
  else if (q.status && q.status !== "any") and.push({ status: str(q.status) });
  const filter = and.length ? { ...base, $and: and } : base;
  const r = await paginate(SocialResponse, filter, { ...parsePage(q), sort: { receivedAt: -1, _id: -1 }, map: responseCard });
  const posts = await postsOf([...r.items.map((x) => x.post), ...(base.post ? [base.post] : [])], req.user);
  r.items.forEach((x) => { x.on = posts[x.post] || null; });
  res.json({ ...r, post: posts[base.post] || null });
});

const createResponse = asyncHandler(async (req, res) => {
  const b = req.body || {};
  const post = mongoose.isValidObjectId(b.post)
    ? await SocialPost.findOne({ _id: String(b.post), ...accessFilter(req.user) }) : null;
  if (!post) throw bad("Choose the post this came from");
  if (!str(b.text)) throw bad("Enter what the person said");
  if (!S.category(str(b.category))) throw bad("Choose what it is about");
  const receivedAt = timeOf(b.receivedAt, "received time");
  const r = await SocialResponse.create({
    post: post._id, postTitle: post.title, platform: post.platform, owner: post.owner, org: post.org,
    channel: str(b.channel), from: str(b.from), city: str(b.city), text: str(b.text),
    category: str(b.category), sentiment: str(b.sentiment) || "Neutral", receivedAt,
    log: [{ byName: req.user.name, text: "Added" }],
  });
  res.status(201).json({ response: responseCard(r) });
});

// PATCH /api/social/responses/:id  { action, ... }
//   reply { text, repliedAt } · book { bookingNo, bookingAmount } · close · spam · reopen · edit { category, sentiment }
const updateResponse = asyncHandler(async (req, res) => {
  const r = await findOwn(SocialResponse, req, "Response");
  const b = req.body || {};
  let note;
  if (b.action === "reply") {
    if (["Closed", "Spam"].includes(r.status)) throw bad("Open this response again before replying");
    if (!str(b.text)) throw bad("Enter the reply you gave");
    const at = timeOf(b.repliedAt || Date.now(), "reply time");
    // the form's clock has no seconds, so the same minute is allowed
    if (at.getTime() + 60000 <= r.receivedAt.getTime()) throw bad("The reply time can't be before the message was received");
    if (!r.firstReplyAt || at < r.firstReplyAt) r.firstReplyAt = at;
    if (r.status === "Open") r.status = "Replied";
    note = `Replied: ${str(b.text).slice(0, 2000)}`;
  } else if (b.action === "book") {
    if (["Closed", "Spam"].includes(r.status)) throw bad("Open this response again before adding a booking");
    if (!str(b.bookingNo)) throw bad("Enter the booking number");
    r.bookingNo = str(b.bookingNo);
    r.bookingAmount = str(b.bookingAmount) === "" ? 0 : amount(b.bookingAmount, "Booking value");
    r.status = "Booked";
    note = `Booking ${r.bookingNo}${r.bookingAmount ? ` for ₹${r.bookingAmount.toLocaleString("en-IN")}` : ""}`;
  } else if (b.action === "close" || b.action === "spam") {
    if (r.status === "Booked") throw bad("This one is already booked");
    r.status = b.action === "close" ? "Closed" : "Spam";
    note = b.action === "close" ? "Closed" : "Marked as spam";
  } else if (b.action === "reopen") {
    if (!["Closed", "Spam"].includes(r.status)) throw bad("This response is not closed");
    r.status = r.firstReplyAt ? "Replied" : "Open";
    note = "Opened again";
  } else if (b.action === "edit") {
    if (b.category !== undefined) {
      if (!S.category(str(b.category))) throw bad("Choose what it is about");
      r.category = str(b.category);
    }
    if (b.sentiment !== undefined) r.sentiment = str(b.sentiment);
    if (!r.isModified()) return res.json({ response: responseCard(r) });
    note = `Changed to ${S.category(r.category).name}, ${r.sentiment}`;
  } else throw bad("Unknown action");
  r.log.push({ byName: req.user.name, text: note });
  await r.save();
  return res.json({ response: responseCard(r) });
});

const removeResponse = asyncHandler(async (req, res) => {
  if (!isSuper(req.user)) throw bad("Only a Super Admin can delete a response", 403);
  const r = await findOwn(SocialResponse, req, "Response");
  if (r.externalId) await SocialPost.updateOne({ _id: r.post }, { $addToSet: { "sync.skip": r.externalId } });
  await r.deleteOne();
  res.json({ ok: true, id: req.params.id });
});

/* ---------------- summary ---------------- */

const summary = asyncHandler(async (req, res) => {
  const q = req.query;
  const who = accessFilter(req.user);
  const inRange = { ...who, ...receivedRange(q), ...platformOf(q) };
  const [posts, responses, totals, accounts] = await Promise.all([
    SocialPost.find({ ...who, ...postRange(q), ...platformOf(q) }).select("platform spend readings date sync.comments").lean(),
    SocialResponse.find({ ...inRange, status: { $ne: "Spam" } })
      .select("post platform category sentiment status dueAt firstReplyAt receivedAt bookingAmount").lean(),
    // aggregate() does not cast, and accessFilter gives the owner as text
    totalsByPost(who.owner ? { ...inRange, owner: new mongoose.Types.ObjectId(String(who.owner)) } : inRange),
    // the whole account is not shown to agencies
    req.user.type === "External" ? [] : SocialAccount.find(platformOf(q).platform ? { _id: platformOf(q).platform } : {}).lean(),
  ]);

  const now = new Date();
  const count = (f) => responses.filter(f).length;
  const booked = responses.filter((r) => r.status === "Booked");
  const lastOf = (p) => (p.readings && p.readings[p.readings.length - 1]) || {};
  const sum = (key) => posts.reduce((n, p) => n + (lastOf(p)[key] || 0), 0);
  const waits = responses.filter((r) => r.firstReplyAt).map((r) => Math.max(0, r.firstReplyAt - r.receivedAt) / 60000).sort((a, b) => a - b);
  const mid = Math.floor(waits.length / 2);
  const median = !waits.length ? null : waits.length % 2 ? waits[mid] : (waits[mid - 1] + waits[mid]) / 2;

  const isLead = (r) => S.LEADS.includes(r.category) && (!!r.firstReplyAt || r.status === "Booked");
  const leadsOf = {};
  responses.filter(isLead).forEach((r) => { leadsOf[r.post] = (leadsOf[r.post] || 0) + 1; });
  // best first: bookings, then responses, then people reached
  const reachOf = Object.fromEntries(posts.map((p) => [String(p._id), lastOf(p).reach || 0]));
  const rank = (id) => [(totals[id] || {}).bookings || 0, (totals[id] || {}).responses || 0, reachOf[id] || 0];
  const ids = [...new Set([...Object.keys(totals), ...Object.keys(reachOf)])]
    .map((id) => [id, rank(id)]).filter(([, r]) => r.some(Boolean))
    .sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]).slice(0, 5).map(([id]) => id);
  const topDocs = await SocialPost.find({ _id: { $in: ids } });
  const byId = Object.fromEntries(topDocs.map((p) => [String(p._id), p]));

  res.json({
    posts: posts.length,
    noNumbers: posts.filter((p) => !(p.readings || []).length).length,
    reach: sum("reach"), views: sum("views"), likes: sum("likes"),
    engagements: ["likes", "shares", "saves", "clicks"].reduce((n, k) => n + sum(k), 0) + posts.reduce((n, p) => n + ((p.sync && p.sync.comments) || 0), 0),
    needReply: count((r) => !!r.dueAt),
    answered: count((r) => !!r.dueAt && !!r.firstReplyAt),
    inTime: count((r) => !!r.dueAt && !!r.firstReplyAt && r.firstReplyAt <= r.dueAt),
    enquiries: count((r) => S.ENQUIRIES.includes(r.category)),
    leads: count(isLead),
    openLeads: count((r) => r.status === "Open" && S.LEADS.includes(r.category)),
    accounts: accounts.map((a) => ({ platform: a._id, followers: a.followers, visits: a.visits, india: a.india, women: a.women, at: a.at })),
    spend: posts.reduce((n, p) => n + (p.spend || 0), 0),
    responses: responses.length,
    open: count((r) => r.status === "Open"),
    openComplaints: count((r) => r.status === "Open" && r.category === "complaint"),
    late: count((r) => isLate(r, now)),
    replied: waits.length,
    medianReply: median === null ? null : Math.round(median),
    bookings: booked.length,
    revenue: booked.reduce((n, r) => n + (r.bookingAmount || 0), 0),
    byCategory: S.CATEGORIES.map((c) => ({ name: c.name, count: count((r) => r.category === c.id) }))
      .filter((c) => c.count).sort((a, b) => b.count - a.count),
    byPlatform: S.PLATFORMS.map((name) => ({
      name, posts: posts.filter((p) => p.platform === name).length, count: count((r) => r.platform === name),
    })).filter((p) => p.posts || p.count),
    bySentiment: S.SENTIMENTS.map((name) => ({ name, count: count((r) => r.sentiment === name) })),
    top: ids.filter((id) => byId[id]).map((id) => ({ ...postCard(byId[id], totals[id]), leads: leadsOf[id] || 0 })),
  });
});

module.exports = {
  options, syncStatus, syncNow, ourPosts, matchStatus, matchStart, matchSave, waiting, listPosts, createPosts, updatePost, removePost,
  listResponses, createResponse, updateResponse, removeResponse, summary,
};
