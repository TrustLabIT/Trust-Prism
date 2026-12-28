// Keeps the copy of our Instagram and Facebook posts (models/FeedPost.js) fresh.
const FeedPost = require("../models/FeedPost");
const SyncState = require("../models/SyncState");
const meta = require("./meta");
const { postKey } = require("../utils/postLink");

const MIN = 60000;
const FULL = 24 * 60 * MIN; // everything, once a day
const NEWEST = 5 * MIN;     // the newest 50
const MAX_PAGES = 60;
const idOf = (platform) => `feed:${platform}`;

async function store(platform, items, seenAt) {
  if (!items.length) return;
  await FeedPost.bulkWrite(items.map((p) => ({
    updateOne: {
      filter: { platform, externalId: p.id },
      update: { $set: {
        key: postKey(platform, p.link), link: p.link, at: new Date(p.at), caption: p.caption, picture: p.picture,
        likes: p.numbers.likes ?? null, comments: p.comments, ...(seenAt ? { seenAt } : {}),
      } },
      upsert: true,
    },
  })), { ordered: false });
}

async function stateOf(platform) {
  const s = (await SyncState.findById(idOf(platform)).lean()) || {};
  const now = Date.now();
  return { filling: !!s.lockedUntil && +s.lockedUntil > now, full: !!s.finishedAt && now - s.finishedAt < FULL, fresh: !!s.startedAt && now - s.startedAt < NEWEST };
}

// Read every post of a platform. false = another process is already doing it.
async function readAll(platform) {
  const now = new Date();
  await SyncState.updateOne({ _id: idOf(platform) }, { $setOnInsert: { error: "" } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  const mine = await SyncState.findOneAndUpdate(
    { _id: idOf(platform), $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
    { $set: { lockedUntil: new Date(+now + 5 * MIN), startedAt: now } }
  );
  if (!mine) return false;
  const done = {};
  try {
    const acc = await meta.accounts();
    let after = null; let page = 0;
    do {
      const r = await meta.posts(platform, acc, after);
      await store(platform, r.items, now);
      after = r.after; page += 1;
    } while (after && page < MAX_PAGES);
    // what was not met any more has been deleted there
    if (!after) await FeedPost.deleteMany({ platform, $or: [{ seenAt: null }, { seenAt: { $lt: now } }], at: { $lt: now } });
    done.finishedAt = now;
  } finally {
    await SyncState.updateOne({ _id: idOf(platform), startedAt: now }, { $set: { ...done, lockedUntil: null } });
  }
  return true;
}

async function readNewest(platform) {
  const r = await meta.posts(platform, await meta.accounts(), null);
  await store(platform, r.items);
  await SyncState.updateOne({ _id: idOf(platform), lockedUntil: null }, { $set: { startedAt: new Date() } });
}

// Everything is there and at most a day old; waits when another process is reading it
async function ensureAll(platform) {
  for (let i = 0; i < 90; i += 1) {
    const s = await stateOf(platform);
    if (s.full && !s.filling) return;
    if (!s.filling && await readAll(platform)) return;
    await new Promise((r) => { setTimeout(r, 2000); });
  }
}

// For the search: the newest posts now, the rest in the background.
// Returns whether older posts are still on their way.
async function ready(platform) {
  const s = await stateOf(platform);
  if (!s.full && !s.filling) {
    readAll(platform).catch((e) => console.error("social feed:", e.message));
    if (!(await FeedPost.exists({ platform }))) await readNewest(platform);
    return true;
  }
  if (s.full && !s.fresh && !s.filling) await readNewest(platform).catch((e) => console.error("social feed:", e.message));
  return s.filling;
}

module.exports = { ensureAll, ready };
