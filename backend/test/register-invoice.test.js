// Register invoice: what this server adds to a call to AIMS, who may use it, and what it says when AIMS refuses or is
// away. Real server, in-memory MongoDB; AIMS is a small stand-in server.
process.env.NODE_ENV = "test";

const http = require("node:http");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");
const app = require("../src/app");
const env = require("../src/config/env");
const User = require("../src/models/User");

let mongo, server, aims, base;
let answer;
const seen = [];
const tokens = {};

before(async () => {
  aims = http.createServer(async (q, s) => {
    const chunks = [];
    for await (const c of q) chunks.push(c);
    const form = q.method === "POST"
      ? await new Response(Buffer.concat(chunks), { headers: { "Content-Type": q.headers["content-type"] } }).formData() : null;
    seen.push({ url: q.url, key: q.headers["x-api-key"], form });
    s.writeHead(answer[0], { "Content-Type": answer[2] || "application/json" });
    s.end(answer[2] ? answer[1] : JSON.stringify(answer[1]));
  });
  await new Promise((r) => aims.listen(0, "127.0.0.1", r));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const people = { admin: ["Super Admin"], editor: ["Content Editor"], viewer: ["Viewer"], agency: ["Agency Contributor"], outside: ["Publisher", "External"] };
  for (const [k, [role, type = "Internal"]] of Object.entries(people)) {
    const u = await User.create({ name: `${k} person`, email: `${k}@example.com`, password: "secret-1", role, type });
    tokens[k] = jwt.sign({ id: u.id }, env.jwt.secret);
  }
  await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${server.address().port}/api/register-invoice`;
});
after(async () => { server?.close(); aims?.close(); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(() => {
  seen.length = 0;
  answer = [200, { ok: true }];
  Object.assign(env.registerInvoice, { url: `http://127.0.0.1:${aims.address().port}`, key: "the-key" });
});

const call = async (who, path, opts = {}) => {
  const r = await fetch(base + path, { ...opts, headers: { ...(who ? { Authorization: `Bearer ${tokens[who]}` } : {}), ...opts.headers } });
  return { status: r.status, body: await r.json() };
};
const send = (who, files = [["bill.pdf", "%PDF-1.4"]]) => {
  const f = new FormData();
  f.append("id", "abc123abc123"); f.append("data", '{"invNo":"A-1"}'); f.append("source", "other"); f.append("by", "Someone Else");
  for (const [name, text] of files) f.append("files[]", new Blob([text], { type: "application/pdf" }), name);
  return call(who, "/submit", { method: "POST", body: f });
};
const del = (who) => call(who, "/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ no: "SO/1", source: "other", by: "Someone Else" }) });

test("an invoice goes to AIMS with the key, the source and the signed-in name", async () => {
  answer = [200, { ok: true, no: "SO/26-27/00001" }];
  const r = await send("editor", [["bill.pdf", "%PDF-1.4"], ["job card.pdf", "%PDF-1.4 2"]]);
  assert.deepEqual([r.status, r.body.no], [200, "SO/26-27/00001"]);
  const { url, key, form } = seen[0];
  assert.deepEqual([url, key, form.get("source"), form.get("by"), form.get("id"), form.get("data")],
    ["/api/export/invoices/submit/", "the-key", "trust-prism", "editor person", "abc123abc123", '{"invNo":"A-1"}']);
  assert.deepEqual(form.getAll("files").map((f) => f.name), ["bill.pdf", "job card.pdf"]);
  assert.equal(await form.getAll("files")[1].text(), "%PDF-1.4 2");
});

test("the list is asked for this application only", async () => {
  await call("viewer", "/list?source=other&limit=9999&q=abc");
  assert.equal(seen[0].url, "/api/export/invoices/list/?source=trust-prism&offset=0&limit=200&q=abc");
});

test("only a Super Admin deletes, and in their own name", async () => {
  for (const who of ["editor", "viewer"]) assert.equal((await del(who)).status, 403);
  assert.equal(seen.length, 0);
  assert.equal((await del("admin")).status, 200);
  const { url, form } = seen[0];
  assert.deepEqual([url, form.get("no"), form.get("source"), form.get("by")], ["/api/export/invoices/delete/", "SO/1", "trust-prism", "admin person"]);
});

test("a viewer reads but does not register; an invoice needs its file", async () => {
  assert.equal((await call("viewer", "/masters")).status, 200);
  seen.length = 0;
  assert.equal((await send("viewer")).status, 403);
  assert.deepEqual([(await send("editor", [])).status, (await send("editor", [["empty.pdf", ""]])).status], [422, 422]);
  assert.equal(seen.length, 0);
});

test("agencies and signed-out visitors get nothing", async () => {
  for (const who of ["agency", "outside"]) {
    for (const p of ["/masters", "/pos?provider=1", "/list", "/file?key=x"]) assert.equal((await call(who, p)).status, 403);
    assert.equal((await send(who)).status, 403);
    assert.equal((await del(who)).status, 403);
  }
  assert.equal((await call(null, "/list")).status, 401);
  assert.equal(seen.length, 0);
});

test("AIMS's own words are passed on; a refused key and a missing key are explained", async () => {
  answer = [409, { ok: false, error: "Already in AIMS" }];
  assert.deepEqual(await send("editor"), { status: 409, body: { ok: false, error: "Already in AIMS" } });
  answer = [403, { detail: "no" }];
  assert.match((await call("admin", "/list")).body.error, /check its AIMS key/);
  answer = [500, "<html>", "text/html"];
  assert.equal((await call("admin", "/list")).status, 502);
  env.registerInvoice.key = "";
  assert.deepEqual([(await call("admin", "/masters")).status, (await call("admin", "/masters")).body.ok], [503, false]);
});

test("when AIMS is away a sent invoice is marked unsure", async () => {
  env.registerInvoice.url = "http://127.0.0.1:1";
  assert.deepEqual([(await send("editor")).body.unsure, (await call("editor", "/list")).status], [true, 504]);
});
