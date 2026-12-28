const mongoose = require("mongoose");

// One row per automatic job. It is also the lock: several server processes may
// run, and only the one that takes the row does the work.
const syncStateSchema = new mongoose.Schema({
  _id: String,
  lockedUntil: { type: Date, default: null },
  nextAt: { type: Date, default: null },     // not before this
  startedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null }, // last run that worked
  deepAt: { type: Date, default: null },     // last time the older posts were read too
  error: { type: String, default: "" },      // "" | key | limit | other
});

module.exports = mongoose.model("SyncState", syncStateSchema);
