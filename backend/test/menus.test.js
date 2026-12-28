// Sidebar menus given to a user: real server, in-memory MongoDB.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../src/app");
const env = require("../src/config/env");
const User = require("../src/models/User");
const { MENUS } = require("../src/config/menus");

let mongo, server, base, admin, n = 0;
const call = async (who, method, path, body) => {
  const res = await fetch(base + path, { method, headers: { "content-type": "application/json", authorization: `Bearer ${jwt.sign({ id: who.id }, env.jwt.secret)}` }, body: body && JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
const mk = (over) => { n += 1; return User.create({ name: "u", email: `u${n}@example.test`, password: "secret-1", role: "Brand Manager", ...over }); };
const ID = String(new mongoose.Types.ObjectId());

// one address of each menu, and every other menu that may also use it
const GATES = [
  ["GET", "/api/assets/approvals", ["approvals"]], ["GET", "/api/assets/expired", ["expired"]],
  ["GET", "/api/assets/versions", ["versions"]], ["GET", "/api/assets/published", ["published"]],
  ["GET", "/api/assets", ["library", "shares", "social-posts"]], ["POST", "/api/assets/confirm", ["upload"]], ["POST", "/api/assets", ["upload"]],
  ["POST", "/api/assets/presign", ["upload", "versions"]], ["POST", `/api/assets/${ID}/version`, ["versions"]],
  ["GET", `/api/assets/${ID}`, ["library", "approvals", "published", "versions", "expired", "social-posts"]],
  ["GET", `/api/assets/${ID}/url`, ["library", "approvals", "published", "versions", "expired", "social-posts"]],
  ["PATCH", `/api/assets/${ID}`, ["library", "approvals", "published", "versions", "expired"]],
  ["DELETE", `/api/assets/${ID}`, ["library", "approvals", "published", "versions", "expired"]],
  ["GET", "/api/shares", ["shares"]], ["GET", "/api/register-invoice/masters", ["register-invoice"]],
  ["GET", "/api/social/summary", ["social-summary"]], ["GET", "/api/social/responses", ["social-responses"]],
  ["POST", "/api/social/responses", ["social-responses"]], ["GET", "/api/social/posts", ["social-posts", "social-responses"]],
  ["POST", "/api/social/posts", ["social-posts"]], ["DELETE", `/api/social/posts/${ID}`, ["social-posts"]],
  ["GET", "/api/social/sync", ["social-posts"]], ["GET", "/api/social/options", ["social-summary", "social-posts", "social-responses"]],
];
const REFUSED = "You don't have access to this page. Ask a Super Admin.";

before(async () => {
  env.registerInvoice.key = ""; // never call AIMS from a test
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await mk({ role: "Super Admin" });
});
after(async () => { server.close(); await mongoose.disconnect(); await mongo.stop(); });

test("each menu opens its own data and nothing else", async () => {
  for (const m of MENUS) {
    const u = await mk({ menus: [m] });
    for (const [method, path, ok] of GATES) {
      const r = await call(u, method, path, method === "GET" ? undefined : {});
      assert.equal(r.json.error === REFUSED && r.status === 403, !ok.includes(m), `${m}: ${method} ${path} gave ${r.status}`);
    }
    assert.equal((await call(u, "GET", "/api/taxonomy")).status, 200);
    assert.equal((await call(u, "GET", "/api/assets/counts")).status, 200);
  }
});

test("someone without a list, also from before this existed, and a Super Admin have everything", async () => {
  const old = await mk({});
  await User.collection.updateOne({ _id: old._id }, { $unset: { menus: "" } });
  assert.equal((await call(old, "GET", "/api/auth/me")).json.user.menus, null);
  const boss = await mk({ role: "Super Admin", menus: ["library"] });
  for (const u of [old, boss]) for (const [method, path] of GATES) {
    assert.notEqual((await call(u, method, path, method === "GET" ? undefined : {})).json.error, REFUSED, path);
  }
});

test("a Super Admin gives and takes menus; it works at once, and only for real menus", async () => {
  const made = await call(admin, "POST", "/api/users", { name: "Sam", email: "sam@example.test", role: "Viewer", menus: ["social-responses", "social-posts"] });
  assert.equal(made.status, 201);
  assert.deepEqual(made.json.user.menus, ["social-posts", "social-responses"]);
  const sam = { id: made.json.user.id }; const url = `/api/users/${sam.id}`;
  assert.equal((await call(sam, "GET", "/api/social/summary")).status, 403);
  assert.equal((await call(sam, "GET", "/api/social/posts")).status, 200);
  assert.equal((await call(sam, "POST", "/api/social/posts", {})).status, 403); // still a Viewer

  assert.equal((await call(admin, "PATCH", url, { menus: ["social-summary"] })).status, 200);
  assert.equal((await call(sam, "GET", "/api/social/summary")).status, 200);
  assert.equal((await call(sam, "GET", "/api/social/posts")).status, 403);

  for (const menus of [[], ["users"], "library", [{ a: 1 }]]) assert.equal((await call(admin, "PATCH", url, { menus })).status, 400);
  assert.deepEqual((await call(admin, "PATCH", url, { name: "Sam B" })).json.user.menus, ["social-summary"]); // left alone
  assert.equal((await call(sam, "PATCH", url, { menus: null })).status, 403);
  assert.equal((await call(admin, "PATCH", url, { menus: null })).json.user.menus, null);
  assert.equal((await call(sam, "GET", "/api/social/posts")).status, 200);
});
