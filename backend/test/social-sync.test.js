// Automatic likes and comments: real database, a pretend Meta. Nothing leaves this computer.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const env = require("../src/config/env");
env.meta.token = "test-key"; // never the real one from .env
const app = require("../src/app");
const User = require("../src/models/User");
const SocialPost = require("../src/models/SocialPost");
const SocialResponse = require("../src/models/SocialResponse");
const SyncState = require("../src/models/SyncState");
const Asset = require("../src/models/Asset");
const SocialAccount = require("../src/models/SocialAccount");
const FeedPost = require("../src/models/FeedPost");
const SocialMatch = require("../src/models/SocialMatch");
const s3 = require("../src/services/s3");
const sharp = require("sharp");
const sync = require("../src/services/socialSync");
const { suggest } = require("../src/services/socialMatch");
const { pictureHash, distance } = require("../src/utils/pictureHash");
const { postKey } = require("../src/utils/postLink");
const { guessCategory } = require("../src/config/social");

const realFetch = global.fetch;
let mongo, server, base, admin, viewer, M, calls;
const T0 = new Date("2026-12-28T06:00:00Z");
const later = (min) => new Date(+T0 + min * 60000);

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
function pretendMeta(url, opts) {
  if (url.startsWith("https://pic.test/")) return M.pics[url] ? new Response(M.pics[url]) : new Response("", { status: 404 });
  const u = new URL(url); const path = u.pathname.replace("/v27.0/", "");
  assert.equal(opts.method ?? "GET", "GET");
  assert.ok(!url.includes("test-key") && !url.includes("page-key"), "a key was put in the address");
  calls.push(path);
  if (M.error) return reply({ error: { code: M.error, message: "no" } }, 400);
  if (path === "me/accounts") return reply({ data: [{ id: "PG", access_token: "page-key", instagram_business_account: { id: "IG", username: "trustlab_official" } }] });
  if (path === "IG/media") { const i = Number(u.searchParams.get("after") || 0); return reply({ data: M.ig[i] || [], paging: M.ig[i + 1] ? { next: "x", cursors: { after: String(i + 1) } } : {} }); }
  if (path === "PG/posts") return reply({ data: M.fb });
  if (path === "IG") return reply({ id: "IG", followers_count: 5561 });
  if (path === "PG") return reply({ id: "PG", followers_count: 338 });
  if (path === "PG/insights") return reply({ data: [{ name: "page_views_total", values: [{ value: 20 }, { value: 9 }] }] });
  if (path === "IG/insights") {
    const by = u.searchParams.get("breakdown");
    if (!by) return reply({ data: [{ name: "profile_views", total_value: { value: 268 } }] });
    if (M.noPeople) return reply({ error: { code: 10 } }, 400);
    const r = by === "country" ? { IN: 59, BR: 41 } : { F: 10, M: 30, U: 60 };
    return reply({ data: [{ total_value: { breakdowns: [{ results: Object.entries(r).map(([k, value]) => ({ dimension_values: [k], value })) }] } }] });
  }
  if (path.endsWith("/insights")) return reply({ data: Object.entries(M.insights[path.split("/")[0]] || {}).map(([name, value]) => ({ name, period: "lifetime", values: [{ value }] })) });
  if (path.endsWith("/comments")) return reply({ data: M.comments[path.split("/")[0]] || [] });
  return reply({ error: { code: 100 } }, 400);
}

const call = async (who, method, path, body) => {
  const res = await realFetch(base + path, { method, headers: { "content-type": "application/json", authorization: `Bearer ${jwt.sign({ id: who.id }, env.jwt.secret)}` }, body: body && JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
const mkPost = (over = {}) => SocialPost.create({ asset: new mongoose.Types.ObjectId(), title: "Checkup", platform: "Instagram", date: "2026-12-20", link: "https://www.instagram.com/reel/AAA/?igsh=x", owner: admin._id, ...over });
const media = (id, code, over = {}) => ({ id, permalink: `https://www.instagram.com/reel/${code}/`, timestamp: "2026-12-20T06:00:00+0000", like_count: 11, comments_count: 0, ...over });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await SocialResponse.init();
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  admin = await User.create({ name: "admin", email: "a@example.test", password: "secret-1", role: "Super Admin" });
  viewer = await User.create({ name: "viewer", email: "v@example.test", password: "secret-1", role: "Viewer" });
  global.fetch = async (url, opts = {}) => pretendMeta(String(url), opts);
});
after(async () => { global.fetch = realFetch; server.close(); await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  M = { ig: [[media("m1", "AAA")]], fb: [], insights: { m1: { reach: 188, views: 246, saved: 2, shares: 1 } }, comments: {}, pics: {} };
  calls = [];
  await Promise.all([SocialPost, SocialResponse, SyncState, SocialAccount, Asset, FeedPost, SocialMatch].map((X) => X.deleteMany({})));
});

test("different ways of writing a link name the same post", () => {
  assert.equal(postKey("Instagram", "https://instagram.com/trustlab_official/reel/Ab-1_/?x=1"), "Ab-1_");
  assert.equal(postKey("Instagram", "https://www.instagram.com/p/Ab-1_"), "Ab-1_");
  assert.equal(postKey("Facebook", "https://www.facebook.com/100/posts/222"), "222");
  assert.equal(postKey("Facebook", "https://m.facebook.com/reel/333/"), "333");
  assert.equal(postKey("Facebook", "https://www.facebook.com/permalink.php?story_fbid=444&id=1"), "444");
  assert.equal(postKey("Facebook", "https://www.facebook.com/share/p/abc/"), null);
  assert.equal(postKey("Instagram", "https://evilinstagram.com/p/Ab"), null);
  assert.equal(postKey("Instagram", "nonsense"), null);
});

test("a comment gets a sensible first topic", () => {
  assert.deepEqual(["What is the price of full body checkup?", "Worst service, no response", "Any jobs for technicians?", "I want home collection", "Thank you 🙏", "Where are you located?", "ok"].map(guessCategory),
    ["price", "complaint", "careers", "booking", "appreciation", "info", "general"]);
});

test("numbers come in, keep what was typed, and make one reading a day", async () => {
  const p = await mkPost({ readings: [{ likes: 3, clicks: 9, byName: "admin", at: later(-60) }] });
  assert.equal(await sync.run({ now: T0 }), true);
  let r = (await SocialPost.findById(p.id)).readings;
  assert.equal(r.length, 2);
  assert.deepEqual([r[1].reach, r[1].views, r[1].likes, r[1].saves, r[1].shares, r[1].clicks], [188, 246, 11, 2, 1, 9]);
  M.ig[0][0].like_count = 15;
  await sync.run({ now: later(31) });
  r = (await SocialPost.findById(p.id)).readings;
  assert.equal(r.length, 2); assert.equal(r[1].likes, 15); assert.equal(r[0].likes, 3);
  M.ig[0][0].like_count = 20;
  await sync.run({ now: later(24 * 60) });
  assert.equal((await SocialPost.findById(p.id)).readings.length, 3);
});

test("comments come in once, and a reply given on Instagram is noticed", async () => {
  const p = await mkPost();
  M.ig[0][0].comments_count = 2;
  M.comments.m1 = [
    { id: "c1", text: "What is the price?", username: "ravi", timestamp: "2026-12-21T06:00:00+0000" },
    { id: "c2", text: "Thank you", username: "trustlab_official", timestamp: "2026-12-21T06:00:00+0000" }];
  await sync.run({ now: T0 });
  let all = await SocialResponse.find();
  assert.deepEqual(all.map((x) => [x.from, x.text, x.category, x.status, x.channel]), [["@ravi", "What is the price?", "price", "Open", "Comment"]]);
  assert.equal(String(all[0].post), p.id);

  M.ig[0][0].comments_count = 3;
  M.comments.m1[0].replies = { data: [{ id: "c3", text: "Rs 999", username: "trustlab_official", timestamp: "2026-12-21T06:10:00+0000" }] };
  await sync.run({ now: later(31) });
  all = await SocialResponse.find();
  assert.equal(all.length, 1);
  assert.equal(all[0].status, "Replied");
  assert.equal(all[0].firstReplyAt.toISOString(), "2026-12-21T06:10:00.000Z");

  calls = [];
  await sync.run({ now: later(42), byHand: true }); // nothing changed: the comments are not asked for again
  assert.ok(!calls.includes("m1/comments") && !calls.includes("m1/insights"));
});

test("a response shows its post, and an older one gets the new details", async () => {
  const p = await mkPost();
  await SocialResponse.create({ post: p._id, postTitle: p.title, platform: "Instagram", externalId: "c1", channel: "Comment", from: "@ravi", text: "Price?", category: "price", receivedAt: T0, owner: admin._id });
  await FeedPost.create({ platform: "Instagram", externalId: "m1", at: T0, caption: "Checkup at 249", picture: "https://cdn.example.test/a.jpg" });
  M.ig[0][0].comments_count = 2;
  M.comments.m1 = [{ id: "c1", text: "Price?", username: "ravi", timestamp: "2026-12-21T06:00:00+0000", like_count: 3,
    replies: { data: [{ id: "c4", text: "Same question", username: "sita", timestamp: "2026-12-21T06:20:00+0000" }] } }];
  await sync.run({ now: T0 });
  const r = (await call(admin, "GET", `/api/social/responses?post=${p.id}`)).json;
  const one = (from) => r.items.find((x) => x.from === from);
  assert.deepEqual([r.total, one("@ravi").likes, one("@ravi").replyTo, one("@sita").replyTo], [2, 3, "", "@ravi: Price?"]);
  assert.deepEqual(one("@sita").on, r.post);
  assert.deepEqual([r.post.title, r.post.caption, r.post.picture, r.post.likes, r.post.comments, r.post.link], ["Checkup", "Checkup at 249", "https://cdn.example.test/a.jpg", 11, 2, p.link]);
  // still there when the filters leave nothing
  assert.equal((await call(admin, "GET", `/api/social/responses?post=${p.id}&status=Booked`)).json.post.title, "Checkup");
});

test("a comment deleted here does not come back", async () => {
  await mkPost();
  M.ig[0][0].comments_count = 1;
  M.comments.m1 = [{ id: "c1", text: "hello", username: "ravi", timestamp: "2026-12-21T06:00:00+0000" }];
  await sync.run({ now: T0 });
  const r = await SocialResponse.findOne();
  assert.equal((await call(admin, "DELETE", `/api/social/responses/${r.id}`)).status, 200);
  M.ig[0][0].comments_count = 2;
  await sync.run({ now: later(31) });
  assert.equal(await SocialResponse.countDocuments(), 0);
});

test("Facebook: likes, reach and comments without a name", async () => {
  const p = await mkPost({ platform: "Facebook", link: "https://www.facebook.com/PG/posts/222" });
  M.fb = [{ id: "PG_222", permalink_url: "https://www.facebook.com/100/posts/222", created_time: "2026-12-20T06:00:00+0000", reactions: { summary: { total_count: 4 } }, comments: { summary: { total_count: 2 } } }];
  M.insights.PG_222 = { post_media_view: 11, post_total_media_view_unique: 6, post_clicks: 1 };
  M.comments.PG_222 = [
    { id: "f1", message: "Book a slot", created_time: "2026-12-21T06:00:00+0000", like_count: 2, permalink_url: "https://www.facebook.com/100/posts/222?comment_id=1" },
    { id: "f2", message: "Done", created_time: "2026-12-21T06:05:00+0000", from: { id: "PG", name: "TrustLab" }, parent: { id: "f1" } }];
  await sync.run({ now: T0 });
  const n = (await SocialPost.findById(p.id)).readings[0];
  assert.deepEqual([n.likes, n.views, n.reach, n.clicks], [4, 11, 6, 1]);
  const all = await SocialResponse.find();
  assert.deepEqual(all.map((x) => [x.from, x.status, x.category]), [["", "Replied", "booking"]]);
  const x = (await call(admin, "GET", "/api/social/responses")).json.items[0];
  assert.deepEqual([x.likes, x.url, x.reply], [2, "https://www.facebook.com/100/posts/222?comment_id=1", "Done"]);
});

test("older posts are found once, then read daily; an unknown link is reported", async () => {
  M.ig = [[media("m1", "AAA")], [media("m2", "OLD")]];
  await mkPost({ link: "https://www.instagram.com/p/OLD/" });
  await mkPost({ link: "https://www.instagram.com/p/NOTOURS/" });
  await mkPost({ link: "" });
  await mkPost({ platform: "Facebook", link: "https://www.facebook.com/share/p/abc/" });
  await sync.run({ now: T0 });
  const auto = (await call(admin, "GET", "/api/social/posts")).json.items.map((x) => x.auto).sort();
  assert.deepEqual(auto, ["badlink", "nolink", "notfound", "on"]);
  calls = [];
  await sync.run({ now: later(31) });
  assert.equal(calls.filter((c) => c === "IG/media").length, 1);
});

test("it runs by itself at 12 noon and 12 midnight in India, and at no other time", async () => {
  await mkPost();
  const start = new Date("2026-12-28T00:10:00Z"); // 5:40 in the morning
  await sync.run({ now: start });
  const ran = [];
  for (let m = 1; m <= 48 * 60; m += 1) {
    const now = new Date(+start + m * 60000);
    if (now >= (await SyncState.findById("meta").lean()).nextAt && await sync.run({ now })) ran.push(now.toISOString().slice(5, 16));
  }
  assert.deepEqual(ran, ["12-28T06:30", "12-28T18:30", "12-29T06:30", "12-29T18:30"]);
  assert.equal(sync.nextRun(new Date("2026-12-28T06:30:00Z")).toISOString(), "2026-12-28T18:30:00.000Z");
  assert.equal(await sync.run({ now: new Date("2026-12-30T06:29:00Z") }), false);
});

test("only one process works at a time, and not too often", async () => {
  await mkPost();
  const ran = await Promise.all([1, 2, 3, 4].map(() => sync.run({ now: T0 })));
  assert.equal(ran.filter(Boolean).length, 1);
  assert.equal(await sync.run({ now: later(5) }), false);
  assert.equal(await sync.run({ now: later(1), byHand: true }), false);
  assert.equal(await sync.run({ now: later(5), byHand: true }), true);
});

test("when Meta asks to wait we wait; a refused key is shown and can be retried", async () => {
  await mkPost();
  M.error = 4;
  await sync.run({ now: T0 });
  assert.equal((await call(admin, "GET", "/api/social/sync")).json.error, "limit");
  assert.equal(await sync.run({ now: later(30), byHand: true }), false);
  M.error = 190;
  assert.equal(await sync.run({ now: later(121) }), false);
  assert.equal(await sync.run({ now: later(751) }), true);
  assert.equal((await call(admin, "GET", "/api/social/sync")).json.error, "key");
  M.error = null;
  assert.equal(await sync.run({ now: later(760), byHand: true }), true);
  assert.equal((await call(admin, "GET", "/api/social/sync")).json.error, "");
});

test("changing the link matches the post again; a viewer can't start an update", async () => {
  M.ig = [[media("m1", "AAA"), media("m2", "BBB", { like_count: 70 })]];
  const p = await mkPost();
  await sync.run({ now: T0 });
  const r = await call(admin, "PATCH", `/api/social/posts/${p.id}`, { link: "https://www.instagram.com/p/BBB/" });
  assert.equal(r.json.post.auto, "soon");
  await sync.run({ now: later(31) });
  const x = await SocialPost.findById(p.id);
  assert.equal(x.sync.externalId, "m2"); assert.equal(x.readings.at(-1).likes, 70);
  assert.equal((await call(viewer, "POST", "/api/social/sync")).status, 403);
  const list = await call(viewer, "GET", "/api/social/our-posts?platform=Instagram");
  assert.deepEqual(list.json.items.map((i) => i.link).sort(), ["https://www.instagram.com/reel/AAA/", "https://www.instagram.com/reel/BBB/"]);
});

/* ---- search and matching ---- */

const until = async (fn) => { for (let i = 0; i < 100; i += 1) { const r = await fn(); if (r) return r; await new Promise((x) => { setTimeout(x, 50); }); } throw new Error("took too long"); };
// a picture with its own pattern of blocks; the same seed gives the same design
const drawing = async (seed, size = 400) => {
  const px = Buffer.alloc(64 * 3); let n = seed * 7919 + 13;
  for (let i = 0; i < px.length; i += 1) { n = (n * 1103515245 + 12345) % 2147483648; px[i] = (n >> 16) & 255; }
  return sharp(px, { raw: { width: 8, height: 8, channels: 3 } }).resize(size, size, { kernel: "cubic" }).jpeg({ quality: size > 300 ? 90 : 60 }).toBuffer();
};

test("the same design is recognised in another size; another design is not", async () => {
  const [a, small, other] = await Promise.all([drawing(1), drawing(1, 180), drawing(2)].map(async (b) => pictureHash(await b)));
  assert.ok(distance(a, small) <= 40); assert.ok(distance(a, other) > 70);
  const plain = await sharp({ create: { width: 90, height: 90, channels: 3, background: "#fff" } }).png().toBuffer();
  assert.equal(await pictureHash(plain), "");
  assert.equal(distance("", a), Infinity);
});

test("suggestions: a picture is sure, a name is only a maybe, nothing is used twice", () => {
  const day = (d) => new Date(`2026-12-${d}T06:00:00Z`);
  const H = "f0".repeat(32), H2 = "0f".repeat(32);
  const as = (id, name, over = {}) => ({ id, name, type: "Reel", dates: [day(20)], hash: "", needs: ["Instagram", "Facebook"], ...over });
  const po = (id, platform, caption, over = {}) => ({ id, platform, caption, at: day(21), hash: "", link: "https://x.test/reel/1/", ...over });
  const filler = Array.from({ length: 40 }, (_, i) => po(`z${i}`, "Instagram", "Book your health checkup package", { at: day(20) }));
  const got = suggest(
    [as("a1", "packages", { hash: H }), as("a2", "Pancreas"), as("a3", "Kidney", { needs: ["Facebook"] }), as("a4", "packages")],
    [po("p1", "Instagram", "anything", { hash: H }), po("p2", "Facebook", "Your pancreatic health"), po("p3", "Instagram", "kidney care"),
      po("p4", "Instagram", "pancreas", { at: new Date("2025-01-01") }), po("p5", "Facebook", "x", { hash: H2 }), ...filler]);
  assert.deepEqual(got.map((x) => [x.asset, x.feed, x.strong]).sort(), [["a1", "p1", true], ["a2", "p2", false]]);
});

test("search finds old posts by words of the caption", async () => {
  M.ig = [[media("m1", "AAA", { caption: "Monsoon fever" })], [media("m2", "BBB", { caption: "Know your Diabetes risk", timestamp: "2024-01-01T06:00:00+0000" })]];
  const get = (q) => call(viewer, "GET", `/api/social/our-posts?platform=Instagram&q=${encodeURIComponent(q)}`);
  await until(async () => { const r = await get(""); return !r.json.filling && r.json.total === 2; });
  assert.deepEqual((await get("risk diabetes")).json.items.map((p) => p.link), ["https://www.instagram.com/reel/BBB/"]);
  assert.equal((await get("(nothing")).json.total, 0);
  // deleted on Instagram: gone here after the next full reading
  M.ig = [[media("m1", "AAA", { caption: "Monsoon fever" })]];
  await SyncState.updateOne({ _id: "feed:Instagram" }, { $set: { finishedAt: new Date(0) } });
  await until(async () => { const r = await get(""); return !r.json.filling && r.json.total === 1; });
});

test("matching: suggests, saves only what was ticked, and never twice", async () => {
  const realSign = s3.presignDownload;
  s3.presignDownload = async (key) => `https://pic.test/${key}`;
  try {
    M.pics = { "https://pic.test/a1": await drawing(1), "https://pic.test/a2": await drawing(2), "https://pic.test/ig1": await drawing(1, 200), "https://pic.test/fb1": await drawing(1, 220) };
    M.ig = [[media("m1", "AAA", { thumbnail_url: "https://pic.test/ig1", timestamp: "2026-12-20T20:00:00+0000" })]];
    M.fb = [{ id: "PG_222", permalink_url: "https://www.facebook.com/100/posts/222", created_time: "2026-12-20T06:00:00+0000", full_picture: "https://pic.test/fb1" }];
    const mk = (name, key, over = {}) => Asset.create({ name, domain: "demand", sub: "digital", type: "Reel", status: "Live", org: "Internal", owner: admin._id, date: "2026-12-19", publishedAt: new Date("2026-12-27"), previewS3Key: key, ...over });
    const a1 = await mk("one", "a1"); await mk("two", "a2"); await mk("story", "a1", { type: "Social Story" }); await mk("draft", "a1", { status: "Approved" });
    const old = await SocialPost.create({ asset: a1._id, title: "one", platform: "Facebook", date: "2026-12-01", owner: admin._id }); // added earlier without a link

    assert.equal((await call(viewer, "POST", "/api/social/match")).status, 403);
    assert.equal((await call(admin, "POST", "/api/social/match")).status, 202);
    const r = await until(async () => { const x = (await call(admin, "GET", "/api/social/match")).json; return !x.running && x.finishedAt && x; });
    assert.equal(r.error, ""); assert.equal(r.looked, 2);
    assert.deepEqual(r.items.map((x) => [x.asset.name, x.platform, x.strong]).sort(), [["one", "Facebook", true], ["one", "Instagram", true]]);
    assert.equal(await SocialPost.countDocuments(), 1); // nothing is saved by looking
    assert.deepEqual((await call(viewer, "GET", "/api/social/match")).json.items, []);

    const items = r.items.map((x) => ({ asset: x.asset.id, feed: x.feed }));
    assert.deepEqual((await call(admin, "POST", "/api/social/match/save", { items })).json, { saved: 2, skipped: 0 });
    assert.deepEqual((await call(admin, "POST", "/api/social/match/save", { items })).json, { saved: 0, skipped: 2 });
    const all = await SocialPost.find().sort({ platform: 1 });
    assert.deepEqual(all.map((p) => [p.platform, p.link, p.date]), [
      ["Facebook", "https://www.facebook.com/100/posts/222", "2026-12-01"], ["Instagram", "https://www.instagram.com/reel/AAA/", "2026-12-21"]]);
    assert.equal(all[0].id, old.id);
    assert.equal((await call(admin, "GET", "/api/social/match")).json.items.length, 0);
    await until(async () => (await SocialPost.findOne({ platform: "Instagram" })).readings.length === 1); // its likes follow at once
  } finally { s3.presignDownload = realSign; }
});

test("the overview shows followers, visits and who they are, but not to an agency", async () => {
  await mkPost();
  await sync.run({ now: T0 });
  const get = async (who, qs = "") => (await call(who, "GET", "/api/social/summary" + qs)).json;
  const pick = (d) => d.accounts.map(({ platform, followers, visits, india, women }) => [platform, followers, visits, india, women]).sort();
  const all = await get(admin);
  assert.deepEqual(pick(all), [["Facebook", 338, 29, null, null], ["Instagram", 5561, 268, 59, 25]]);
  assert.deepEqual([all.reach, all.views, all.engagements], [188, 246, 14]);
  assert.equal(all.top.length, 1); // a post without responses still counts
  assert.deepEqual(pick(await get(admin, "?platform=Facebook")).map((x) => x[0]), ["Facebook"]);
  const agency = await User.create({ name: "agency", email: "ag@example.test", password: "secret-1", role: "Agency Contributor", type: "External", org: "A" });
  assert.deepEqual((await get(agency)).accounts, []);
  // a figure Meta stops giving keeps its last value, and the rest still comes
  M.noPeople = true;
  await sync.run({ now: later(7 * 60) });
  assert.equal((await SocialAccount.findById("Instagram")).india, 59);
  assert.equal((await SyncState.findById("meta")).error, "");
});
