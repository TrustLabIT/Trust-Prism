// Social Media (/api/social/*): real server, in-memory MongoDB.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../src/app");
const env = require("../src/config/env");
const Asset = require("../src/models/Asset");
const User = require("../src/models/User");
const SocialPost = require("../src/models/SocialPost");
const SocialResponse = require("../src/models/SocialResponse");

let mongo, server, base;
const people = {};

const call = async (who, method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${jwt.sign({ id: people[who].id }, env.jwt.secret)}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
};
const asset = (over = {}) => Asset.create({
  name: "Health Checkup at 249", domain: "demand", sub: "digital", type: "Social Post", status: "Live",
  org: "Internal", owner: people.editor.id, publishedAt: new Date(), ...over,
});
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const post = async (over = {}, platform = "Instagram") => {
  const a = await asset(over);
  const r = await call("admin", "POST", "/api/social/posts", { asset: a.id, date: "2026-09-19", posts: [{ platform, spend: 100 }] });
  assert.equal(r.status, 201);
  return r.json.posts[0];
};
const respond = (p, over = {}, who = "admin") => call(who, "POST", "/api/social/responses", {
  post: p.id, channel: "Comment", text: "How do I book?", category: "booking", receivedAt: ago(60), ...over,
});

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const mk = async (key, over) => { people[key] = await User.create({ name: key, email: `${key}@example.test`, password: "secret-1", ...over }); };
  await mk("admin", { role: "Super Admin" });
  await mk("editor", { role: "Content Editor" });
  await mk("viewer", { role: "Viewer" });
  await mk("agency", { role: "Agency Contributor", type: "External", org: "Agency A" });
});
after(async () => { server.close(); await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => { await Promise.all([Asset, SocialPost, SocialResponse].map((M) => M.deleteMany({}))); });

test("signing in is required, and a viewer can only read", async () => {
  assert.equal((await call(null, "GET", "/api/social/posts")).status, 401);
  assert.equal((await call("viewer", "GET", "/api/social/posts")).status, 200);
  assert.equal((await call("viewer", "POST", "/api/social/posts", {})).status, 403);
});

test("a Live social asset waits until its post is added; other assets do not", async () => {
  const a = await asset();
  await asset({ name: "Logo", domain: "foundation", sub: "logo", type: "2D Primary" });
  await asset({ name: "Not live", status: "Approved" });
  let w = await call("admin", "GET", "/api/social/waiting");
  assert.deepEqual(w.json.assets.map((x) => x.name), ["Health Checkup at 249"]);
  const made = await call("editor", "POST", "/api/social/posts", { asset: a.id, date: "2026-09-19", posts: [{ platform: "Instagram" }, { platform: "Facebook" }] });
  assert.equal(made.json.posts.length, 2);
  w = await call("admin", "GET", "/api/social/waiting");
  assert.equal(w.json.total, 0);
});

test("search looks in the name, type, platform and link, and stays inside your own work", async () => {
  await post();
  await post({ name: "Fever tests", type: "Reel" }, "YouTube");
  const find = async (q, who = "admin") => (await call(who, "GET", `/api/social/posts?q=${encodeURIComponent(q)}`)).json.items.map((p) => p.title);
  assert.deepEqual(await find("checkup"), ["Health Checkup at 249"]);
  assert.deepEqual(await find("reel"), ["Fever tests"]);
  assert.deepEqual(await find("youtube"), ["Fever tests"]);
  assert.deepEqual(await find("(nothing"), []);
  assert.deepEqual(await find("fever", "agency"), []);
});

test("posts and waiting assets carry a picture, never the storage key", async () => {
  const s3 = require("../src/services/s3");
  const real = s3.presignDownload;
  s3.presignDownload = async () => "https://files.test/signed";
  try {
    const master = { fname: "a.png", mime: "image/png", ext: "PNG", s3Key: "masters/secret-key.png" };
    await post({ master });
    await asset({ name: "Waiting one", master });
    const list = await call("admin", "GET", "/api/social/posts");
    const wait = await call("admin", "GET", "/api/social/waiting");
    assert.equal(list.json.items[0].preview, "https://files.test/signed");
    assert.equal(wait.json.assets[0].preview, "https://files.test/signed");
    assert.ok(!JSON.stringify([list.json, wait.json]).includes("secret-key"));
  } finally { s3.presignDownload = real; }
});

test("unapproved assets, bad links, dates and platforms are refused", async () => {
  const draft = await asset({ status: "Approved" });
  const live = await asset();
  const add = (id, over) => call("admin", "POST", "/api/social/posts", { asset: id, date: "2026-09-19", posts: [{ platform: "Instagram" }], ...over });
  assert.equal((await add(draft.id)).status, 400);
  assert.equal((await add(live.id, { posts: [{ platform: "Instagram", link: "javascript:alert(1)" }] })).status, 400);
  assert.equal((await add(live.id, { posts: [{ platform: "Orkut" }] })).status, 400);
  assert.equal((await add(live.id, { posts: [] })).status, 400);
  assert.equal((await add(live.id, { date: "2026-02-31" })).status, 400);
  assert.equal(await SocialPost.countDocuments(), 0);
});

test("numbers keep their history, and a blank keeps the last value", async () => {
  const p = await post();
  await call("admin", "PATCH", `/api/social/posts/${p.id}`, { numbers: { reach: "1000", likes: "20" } });
  const r = await call("admin", "PATCH", `/api/social/posts/${p.id}`, { numbers: { reach: "1500", likes: "" } });
  assert.equal(r.json.post.numbers.reach, 1500);
  assert.equal(r.json.post.numbers.likes, 20);
  assert.equal(r.json.post.readings.length, 2);
  const same = await call("admin", "PATCH", `/api/social/posts/${p.id}`, { spend: 50, numbers: { reach: 1500 } });
  assert.equal(same.json.post.readings.length, 2);
  assert.equal((await call("admin", "PATCH", `/api/social/posts/${p.id}`, { numbers: { reach: -1 } })).status, 400);
});

test("reply, booking, and late replies", async () => {
  const p = await post();
  const slow = (await respond(p)).json.response;          // booking: 15 minutes allowed, 60 gone
  assert.equal(slow.status, "Open");
  assert.equal(slow.late, true);
  const inTime = (await respond(p)).json.response;
  const patch = (id, body) => call("admin", "PATCH", `/api/social/responses/${id}`, body);
  assert.equal((await patch(inTime.id, { action: "reply", text: "Hi", repliedAt: ago(90) })).status, 400);
  const replied = (await patch(inTime.id, { action: "reply", text: "Please call us", repliedAt: ago(50) })).json.response;
  assert.equal(replied.status, "Replied");
  assert.equal(replied.late, false);
  assert.equal((await patch(inTime.id, { action: "book" })).status, 400);
  const booked = (await patch(inTime.id, { action: "book", bookingNo: "TC-1", bookingAmount: 249 })).json.response;
  assert.equal(booked.status, "Booked");
  const late = await call("admin", "GET", "/api/social/responses?status=Late");
  assert.deepEqual(late.json.items.map((x) => x.id), [slow.id]);
  await patch(slow.id, { action: "reply", text: "Sorry", repliedAt: ago(10) });
  assert.equal((await call("admin", "GET", "/api/social/responses?status=Late")).json.total, 1);
});

test("the summary adds up, without spam", async () => {
  const p = await post();
  await call("admin", "PATCH", `/api/social/posts/${p.id}`, { numbers: { reach: 1000 } });
  const a = (await respond(p)).json.response;
  await respond(p, { category: "complaint", sentiment: "Negative", text: "Late visit" });
  const s = (await respond(p, { text: "Earn from home" })).json.response;
  await call("admin", "PATCH", `/api/social/responses/${s.id}`, { action: "spam" });
  await call("admin", "PATCH", `/api/social/responses/${a.id}`, { action: "reply", text: "Hi", repliedAt: ago(40) });
  await call("admin", "PATCH", `/api/social/responses/${a.id}`, { action: "book", bookingNo: "TC-1", bookingAmount: 249 });
  const { json } = await call("admin", "GET", "/api/social/summary");
  const { posts, reach, spend, responses, open, openComplaints, late, medianReply, bookings, revenue } = json;
  assert.deepEqual({ posts, reach, spend, responses, open, openComplaints, late, medianReply, bookings, revenue },
    { posts: 1, reach: 1000, spend: 100, responses: 2, open: 1, openComplaints: 1, late: 2, medianReply: 20, bookings: 1, revenue: 249 });
  const { engagements, needReply, answered, inTime, enquiries, leads, openLeads, accounts } = json;
  assert.deepEqual({ engagements, needReply, answered, inTime, enquiries, leads, openLeads, accounts },
    { engagements: 0, needReply: 2, answered: 1, inTime: 0, enquiries: 1, leads: 1, openLeads: 0, accounts: [] });
  assert.equal(json.top[0].bookings, 1);
  assert.equal(json.top[0].leads, 1);
  assert.equal((await call("admin", "GET", "/api/social/summary?platform=Facebook")).json.responses, 0);
  assert.equal((await call("admin", "GET", "/api/assets/counts")).json.socialOpen, 1);
});

test("days are Indian days", async () => {
  const p = await post();
  await respond(p, { receivedAt: "2026-09-19T19:00:00Z" }); // 00:30 on the 20th in India
  const on = async (d) => (await call("admin", "GET", `/api/social/responses?from=${d}&to=${d}`)).json.total;
  assert.equal(await on("2026-09-19"), 0);
  assert.equal(await on("2026-09-20"), 1);
});

test("an agency sees and changes only its own work", async () => {
  const inside = await post();
  const own = await post({ name: "Agency reel", owner: people.agency.id, org: "Agency A" });
  const r = (await respond(inside)).json.response;
  await respond(own, {}, "agency");
  assert.deepEqual((await call("agency", "GET", "/api/social/posts")).json.items.map((x) => x.title), ["Agency reel"]);
  assert.equal((await call("agency", "GET", "/api/social/responses")).json.total, 1);
  const s = (await call("agency", "GET", "/api/social/summary")).json;
  assert.equal(s.responses, 1);
  assert.deepEqual(s.top.map((x) => x.title), ["Agency reel"]);
  assert.equal((await respond(inside, {}, "agency")).status, 400);
  assert.equal((await call("agency", "PATCH", `/api/social/responses/${r.id}`, { action: "close" })).status, 404);
  assert.equal((await call("agency", "PATCH", `/api/social/posts/${inside.id}`, { spend: 1 })).status, 404);
});

test("a post with responses stays; only a Super Admin deletes a response", async () => {
  const p = await post();
  const r = (await respond(p)).json.response;
  assert.equal((await call("admin", "DELETE", `/api/social/posts/${p.id}`)).status, 400);
  assert.equal((await call("editor", "DELETE", `/api/social/responses/${r.id}`)).status, 403);
  assert.equal((await call("admin", "DELETE", `/api/social/responses/${r.id}`)).status, 200);
  assert.equal((await call("admin", "DELETE", `/api/social/posts/${p.id}`)).status, 200);
});
