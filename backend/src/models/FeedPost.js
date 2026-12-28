const mongoose = require("mongoose");

// A copy of what is on our own Instagram and Facebook, so posts can be searched
// (Meta has no search) and compared with assets. Can be emptied; it fills again.
const feedPostSchema = new mongoose.Schema({
  platform: { type: String, required: true },
  externalId: { type: String, required: true },
  key: { type: String, default: null },     // see utils/postLink.js
  link: { type: String, default: "" },
  at: { type: Date, required: true },
  caption: { type: String, default: "" },
  picture: { type: String, default: "" },   // Meta's address for it; works for some days
  hash: { type: String, default: "" },      // what the picture looks like, see utils/pictureHash.js
  likes: { type: Number, default: null },
  comments: { type: Number, default: 0 },
  seenAt: { type: Date, default: null },    // the full reading that last met it
});
feedPostSchema.index({ platform: 1, externalId: 1 }, { unique: true });
feedPostSchema.index({ platform: 1, at: -1 });

module.exports = mongoose.model("FeedPost", feedPostSchema);
