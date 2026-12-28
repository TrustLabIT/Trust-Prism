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
const sync = require("../src/services/socialSync");
const { postKey } = require("../src/utils/postLink");
const { guessCategory } = require("../src/config/social");

const realFetch = global.fetch;
let mongo, server, base, admin, viewer, M, calls;
const T0 = new Date("2026-12-28T06:00:00Z");
const later = (min) => new Date(+T0 + min * 60000);

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
function pretendMeta(url, opts) {
  const u = new URL(url); const path = u.pathname.replace("/v27.0/", "");
  assert.equal(opts.method ?? "GET", "GET");
  assert.ok(!url.includes("test-key") && !url.includes("page-key"), "a key was put in the address");
  calls.push(path);
  if (M.error) return reply({ error: { code: M.error, message: "no" } }, 400);
  if (path === "me/accounts") return reply({ data: [{ id: "PG", access_token: "page-key", instagram_business_account: { id: "IG", username: "trustlab_official" } }] });
  if (path === "IG/media") { const i = Number(u.searchParams.get("after") || 0); return reply({ data: M.ig[i] || [], paging: M.ig[i + 1] ? { next: "x", cursors: { after: String(i + 1) } } : {} }); }
  if (path === "PG/posts") return reply({ data: M.fb });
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
  M = { ig: [[media("m1", "AAA")]], fb: [], insights: { m1: { reach: 188, views: 246, saved: 2, shares: 1 } }, comments: {} };
  calls = [];
  await Promise.all([SocialPost, SocialResponse, SyncState].map((X) => X.deleteMany({})));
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
  await sync.run({ now: later(21) });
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
  await sync.run({ now: later(21) });
  all = await SocialResponse.find();
  assert.equal(all.length, 1);
  assert.equal(all[0].status, "Replied");
  assert.equal(all[0].firstReplyAt.toISOString(), "2026-12-21T06:10:00.000Z");

  calls = [];
  await sync.run({ now: later(42) }); // nothing changed: the comments are not asked for again
  assert.ok(!calls.includes("m1/comments") && !calls.includes("m1/insights"));
});

test("a comment deleted here does not come back", async () => {
  await mkPost();
  M.ig[0][0].comments_count = 1;
  M.comments.m1 = [{ id: "c1", text: "hello", username: "ravi", timestamp: "2026-12-21T06:00:00+0000" }];
  await sync.run({ now: T0 });
  const r = await SocialResponse.findOne();
  assert.equal((await call(admin, "DELETE", `/api/social/responses/${r.id}`)).status, 200);
  M.ig[0][0].comments_count = 2;
  await sync.run({ now: later(21) });
  assert.equal(await SocialResponse.countDocuments(), 0);
});

test("Facebook: likes, reach and comments without a name", async () => {
  const p = await mkPost({ platform: "Facebook", link: "https://www.facebook.com/PG/posts/222" });
  M.fb = [{ id: "PG_222", permalink_url: "https://www.facebook.com/100/posts/222", created_time: "2026-12-20T06:00:00+0000", reactions: { summary: { total_count: 4 } }, comments: { summary: { total_count: 2 } } }];
  M.insights.PG_222 = { post_media_view: 11, post_total_media_view_unique: 6, post_clicks: 1 };
  M.comments.PG_222 = [
    { id: "f1", message: "Book a slot", created_time: "2026-12-21T06:00:00+0000" },
    { id: "f2", message: "Done", created_time: "2026-12-21T06:05:00+0000", from: { id: "PG", name: "TrustLab" }, parent: { id: "f1" } }];
  await sync.run({ now: T0 });
  const n = (await SocialPost.findById(p.id)).readings[0];
  assert.deepEqual([n.likes, n.views, n.reach, n.clicks], [4, 11, 6, 1]);
  const all = await SocialResponse.find();
  assert.deepEqual(all.map((x) => [x.from, x.status, x.category]), [["", "Replied", "booking"]]);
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
  await sync.run({ now: later(21) });
  assert.equal(calls.filter((c) => c === "IG/media").length, 1);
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
  assert.equal(await sync.run({ now: later(121) }), true);
  assert.equal((await call(admin, "GET", "/api/social/sync")).json.error, "key");
  M.error = null;
  assert.equal(await sync.run({ now: later(130), byHand: true }), true);
  assert.equal((await call(admin, "GET", "/api/social/sync")).json.error, "");
});

test("changing the link matches the post again; a viewer can't start an update", async () => {
  M.ig = [[media("m1", "AAA"), media("m2", "BBB", { like_count: 70 })]];
  const p = await mkPost();
  await sync.run({ now: T0 });
  const r = await call(admin, "PATCH", `/api/social/posts/${p.id}`, { link: "https://www.instagram.com/p/BBB/" });
  assert.equal(r.json.post.auto, "soon");
  await sync.run({ now: later(21) });
  const x = await SocialPost.findById(p.id);
  assert.equal(x.sync.externalId, "m2"); assert.equal(x.readings.at(-1).likes, 70);
  assert.equal((await call(viewer, "POST", "/api/social/sync")).status, 403);
  const list = await call(viewer, "GET", "/api/social/our-posts?platform=Instagram");
  assert.deepEqual(list.json.items.map((i) => i.link), ["https://www.instagram.com/reel/AAA/", "https://www.instagram.com/reel/BBB/"]);
});
