const mongoose = require("mongoose");
const { PLATFORMS, NUMBERS } = require("../config/social");

// One reading of a post's figures. Every reading is kept; the last one is current.
const readingSchema = new mongoose.Schema(
  {
    ...Object.fromEntries(NUMBERS.map((k) => [k, { type: Number, default: 0, min: 0 }])),
    at: { type: Date, default: Date.now },
    byName: { type: String, default: "" },
  },
  { _id: false }
);

// One Live asset posted once on one platform. The same asset on Instagram and
// Facebook is two of these, because each has its own link and figures.
const socialPostSchema = new mongoose.Schema(
  {
    asset: { type: mongoose.Schema.Types.ObjectId, ref: "Asset", required: true, index: true },
    title: { type: String, required: true },   // the asset's name when posted (survives the asset)
    type: { type: String, default: "" },
    platform: { type: String, enum: PLATFORMS, required: true },
    date: { type: String, required: true },    // YYYY-MM-DD
    link: { type: String, default: "" },
    spend: { type: Number, default: 0, min: 0 }, // advertising spend, rupees
    readings: { type: [readingSchema], default: [] },

    // automatic update (services/socialSync.js). `at` with no externalId: not found among our posts.
    sync: {
      externalId: { type: String, default: "" },
      at: { type: Date, default: null },
      insightsAt: { type: Date, default: null },
      comments: { type: Number, default: 0 },
      commentsAt: { type: Date, default: null },
      skip: { type: [String], default: [] }, // comments deleted here; not to be brought back
    },

    // copied from the asset, so the asset's own visibility rule works here too
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    org: { type: String, default: "Internal" },
    byName: { type: String, default: "" },
  },
  { timestamps: true }
);
socialPostSchema.index({ date: -1 });

module.exports = mongoose.model("SocialPost", socialPostSchema);
