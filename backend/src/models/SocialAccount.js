const mongoose = require("mongoose");

// The latest figures of our whole account on one platform (not of single posts). _id = platform.
const socialAccountSchema = new mongoose.Schema({
  _id: String,
  at: { type: Date, default: null },
  followers: { type: Number, default: null },
  visits: { type: Number, default: null },   // profile or Page visits, last 28 days
  india: { type: Number, default: null },    // % of followers; null = not given
  women: { type: Number, default: null },    // % of the followers whose gender is known
});

module.exports = mongoose.model("SocialAccount", socialAccountSchema);
