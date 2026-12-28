const mongoose = require("mongoose");

// The posts found for one person's assets, waiting for that person to say yes. _id = the user.
const socialMatchSchema = new mongoose.Schema({
  _id: String,
  lockedUntil: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
  error: { type: String, default: "" },   // "" | key | limit | other
  looked: { type: Number, default: 0 },   // assets compared
  items: {
    type: [new mongoose.Schema({
      asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset" },
      platform: String,
      feed: { type: mongoose.Schema.Types.ObjectId, ref: "FeedPost" },
      strong: Boolean,
      why: [String],
    }, { _id: false })],
    default: [],
  },
});

module.exports = mongoose.model("SocialMatch", socialMatchSchema);
