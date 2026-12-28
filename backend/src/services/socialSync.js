// Brings likes, reach and comments of our Facebook and Instagram posts into
// Social Media. A post is matched by the link saved with it.
const SocialPost = require("../models/SocialPost");
const SocialResponse = require("../models/SocialResponse");
const SocialAccount = require("../models/SocialAccount");
const SyncState = require("../models/SyncState");
const meta = require("./meta");
const env = require("../config/env");
const { postKey } = require("../utils/postLink");
const { NUMBERS, guessCategory } = require("../config/social");

const MIN = 60000; const HOUR = 60 * MIN;
const AUTO = "Automatic";
const PLATFORMS = ["Instagram", "Facebook"];
const DEEP = 23 * HOUR;  // older posts once a day; an hour less, so a run a little early still counts
const MAX_PAGES = 40;    // 2,000 posts

const connected = () => !!env.meta.token;
const indianDay = (d) => new Date(+new Date(d) + 5.5 * HOUR).toISOString().slice(0, 10);

// It runs twice a day, at 12 noon and 12 midnight in India: the first of these after `t`
const HALF = 12 * HOUR; const INDIA = 5.5 * HOUR;
const nextRun = (t) => new Date((Math.floor((+t + INDIA) / HALF) + 1) * HALF - INDIA);

// Take the lock, or null when another process has it or it is too soon
async function lock(now, byHand) {
  const free = { $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] };
  // "Update now" may come early, but never while Meta asked us to wait
  const due = byHand
    ? { $or: [{ error: { $ne: "limit" }, startedAt: { $not: { $gt: new Date(now - 2 * MIN) } } }, { nextAt: { $lte: now } }] }
    : { $or: [{ nextAt: null }, { nextAt: { $lte: now } }] };
  await SyncState.updateOne({ _id: "meta" }, { $setOnInsert: { error: "" } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  return SyncState.findOneAndUpdate({ _id: "meta", $and: [free, due] },
    { $set: { lockedUntil: new Date(+now + 15 * MIN), startedAt: now } }, { returnDocument: "after" });
}

// New figures become a reading. One automatic reading is kept per day, so the
// history stays readable; what Meta doesn't give keeps its last value.
async function saveNumbers(post, found, now) {
  const last = post.readings[post.readings.length - 1];
  const next = Object.fromEntries(NUMBERS.map((k) => [k, found[k] ?? (last ? last[k] : 0)]));
  if (last && NUMBERS.every((k) => last[k] === next[k])) return;
  const reading = { ...next, at: now, byName: AUTO };
  const n = post.readings.length;
  if (last && last.byName === AUTO && indianDay(last.at) === indianDay(now)) {
    // only if nobody added a reading meanwhile
    await SocialPost.updateOne({ _id: post._id, readings: { $size: n } }, { $set: { [`readings.${n - 1}`]: reading } });
  } else await SocialPost.updateOne({ _id: post._id }, { $push: { readings: reading } });
}

async function saveComments(post, list) {
  const skip = new Set((post.sync && post.sync.skip) || []);
  for (const c of list) {
    if (c.own || skip.has(c.id) || !c.text.trim()) continue;
    const answer = list.filter((x) => x.own && x.thread === c.thread && x.at >= c.at).sort((a, b) => a.at - b.at)[0];
    const reply = answer && { byName: AUTO, text: `Replied on ${post.platform}: ${answer.text.slice(0, 1900)}`, at: answer.at };
    const above = c.thread !== c.id && list.find((x) => x.id === c.thread);
    const more = {
      likes: c.likes, url: /^https:\/\//.test(c.url) ? c.url : "",
      replyTo: above ? `${above.own ? "TrustLab" : above.from || "Someone"}: ${above.text}`.slice(0, 300) : "",
    };
    const seen = await SocialResponse.findOne({ externalId: c.id }).select("firstReplyAt status likes url replyTo");
    if (seen && Object.keys(more).some((k) => seen[k] !== more[k])) await SocialResponse.updateOne({ _id: seen._id }, { $set: more });
    if (!seen) {
      try {
        await SocialResponse.create({
          post: post._id, postTitle: post.title, platform: post.platform, owner: post.owner, org: post.org,
          externalId: c.id, channel: "Comment", from: c.from.slice(0, 120), text: c.text.slice(0, 2000),
          category: guessCategory(c.text), receivedAt: c.at, ...more,
          status: reply ? "Replied" : "Open", firstReplyAt: reply ? answer.at : null,
          log: [{ byName: AUTO, text: `Came from ${post.platform}` }, ...(reply ? [reply] : [])],
        });
      } catch (e) { if (e.code !== 11000) throw e; }
    } else if (reply && !seen.firstReplyAt) {
      // someone answered on the platform itself
      await SocialResponse.updateOne({ _id: seen._id, firstReplyAt: null }, { $set: { firstReplyAt: answer.at }, $push: { log: reply } });
      await SocialResponse.updateOne({ _id: seen._id, status: "Open" }, { $set: { status: "Replied" } });
    }
  }
}

async function syncPost(post, item, acc, now) {
  const s = post.sync || {};
  const found = { ...item.numbers };
  const set = { "sync.externalId": item.id, "sync.at": now };
  // reach and views need a call per post: every 6 hours is enough
  if (!s.insightsAt || now - s.insightsAt >= 6 * HOUR) {
    try { Object.assign(found, await meta.insights(post.platform, item.id, acc)); set["sync.insightsAt"] = now; }
    catch (e) { if (e.kind !== "other") throw e; } // some old posts have none
  }
  await saveNumbers(post, found, now);
  // a call for the comments only when their count moved, or once a day
  if (s.comments !== item.comments || !s.commentsAt || now - s.commentsAt >= DEEP) {
    if (item.comments || s.comments) await saveComments(post, await meta.comments(post.platform, item.id, acc));
    set["sync.comments"] = item.comments; set["sync.commentsAt"] = now;
  }
  // the link may have been changed meanwhile: then this is no longer that post
  await SocialPost.updateOne({ _id: post._id, link: post.link }, { $set: set });
}

async function syncPlatform(platform, acc, deep, now) {
  const wanted = new Map(); // key in the link -> our posts
  let oldest = null;
  for (const p of await SocialPost.find({ platform, link: { $ne: "" } }).lean()) {
    const key = postKey(platform, p.link);
    if (!key) continue;
    wanted.set(key, [...(wanted.get(key) || []), p]);
    if (!p.sync || !p.sync.at) oldest = "new"; // never matched yet: look further back
  }
  let after = null; let failed = 0;
  for (let page = 0; wanted.size && page < (deep || oldest ? MAX_PAGES : 1); page += 1) {
    const r = await meta.posts(platform, acc, after);
    for (const item of r.items) {
      const key = postKey(platform, item.link);
      for (const p of wanted.get(key) || []) {
        try { await syncPost(p, item, acc, now); }
        catch (e) { if (e.kind === "key" || e.kind === "limit") throw e; failed += 1; console.error(`social sync: post ${p._id}: ${e.message}`); }
      }
      wanted.delete(key);
    }
    after = r.after;
    if (!after) break;
  }
  // a link that is not one of our posts is looked for once a day, not every time
  const missing = [...wanted.values()].flat().filter((p) => !p.sync || !p.sync.at).map((p) => p._id);
  if (missing.length && (deep || oldest)) await SocialPost.updateMany({ _id: { $in: missing } }, { $set: { "sync.at": now, "sync.externalId": "" } });
  return failed;
}

// Followers and visits of the whole account, every 6 hours
async function syncAccount(platform, acc, now) {
  const last = await SocialAccount.findById(platform).lean();
  if (last && now - last.at < 6 * HOUR) return 0;
  try {
    await SocialAccount.updateOne({ _id: platform }, { $set: { ...await meta.profile(platform, acc), at: now } }, { upsert: true });
    return 0;
  } catch (e) { if (e.kind === "key" || e.kind === "limit") throw e; console.error("social sync: account:", e.message); return 1; }
}

// Returns true when a run was made
async function run({ byHand = false, now = new Date() } = {}) {
  if (!connected()) return false;
  const state = await lock(now, byHand);
  if (!state) return false;
  const deep = !state.deepAt || now - state.deepAt >= DEEP;
  let set;
  try {
    const acc = await meta.accounts();
    let failed = 0;
    for (const p of PLATFORMS) failed += await syncAccount(p, acc, now);
    for (const p of PLATFORMS) failed += await syncPlatform(p, acc, deep, now);
    set = { finishedAt: new Date(), error: failed ? "other" : "", nextAt: nextRun(now), ...(deep ? { deepAt: now } : {}) };
  } catch (e) {
    const kind = e.kind || "other";
    console.error("social sync:", e.message);
    set = { error: kind, nextAt: nextRun(+now + (kind === "limit" ? 2 * HOUR : 0)) };
  }
  // give the lock back only if it is still ours
  await SyncState.updateOne({ _id: "meta", startedAt: now }, { $set: { ...set, lockedUntil: null } });
  return true;
}

function start() {
  if (!connected()) return;
  const tick = () => run().catch((e) => console.error("social sync:", e.message));
  setTimeout(tick, 10000).unref();
  setInterval(tick, MIN).unref(); // only looks at the clock; Meta is asked when a run is due
}

module.exports = { run, start, nextRun, connected, PLATFORMS, AUTO };
