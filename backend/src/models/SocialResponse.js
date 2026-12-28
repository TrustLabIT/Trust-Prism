const mongoose = require("mongoose");
const { PLATFORMS, CHANNELS, SENTIMENTS, RESPONSE_STATUSES, CATEGORIES, category } = require("../config/social");

const logSchema = new mongoose.Schema(
  { at: { type: Date, default: Date.now }, byName: { type: String, default: "" }, text: { type: String, required: true } },
  { _id: false }
);

// One comment, message or call that a post brought in.
const socialResponseSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: "SocialPost", required: true, index: true },
    postTitle: { type: String, default: "" },
    platform: { type: String, enum: PLATFORMS, required: true },
    externalId: { type: String },                // the comment's id at Meta, when it came by itself
    url: { type: String, default: "" },          // the comment itself, when the platform gives an address
    likes: { type: Number, default: 0 },         // likes on the comment
    replyTo: { type: String, default: "" },      // "name: words" of the comment it answers
    channel: { type: String, enum: CHANNELS, required: true },
    from: { type: String, default: "", maxlength: 120 },
    city: { type: String, default: "", maxlength: 80 },
    text: { type: String, required: true, maxlength: 2000 },
    category: { type: String, enum: CATEGORIES.map((c) => c.id), required: true },
    sentiment: { type: String, enum: SENTIMENTS, default: "Neutral" },
    receivedAt: { type: Date, required: true },
    dueAt: { type: Date, default: null },        // reply wanted by; null = no reply needed
    firstReplyAt: { type: Date, default: null },
    status: { type: String, enum: RESPONSE_STATUSES, default: "Open" },
    bookingNo: { type: String, default: "", maxlength: 60 },
    bookingAmount: { type: Number, default: 0, min: 0 },
    log: { type: [logSchema], default: [] },

    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // as on the post
    org: { type: String, default: "Internal" },
  },
  { timestamps: true }
);

socialResponseSchema.pre("validate", function () {
  const c = category(this.category);
  this.dueAt = c && c.replyIn && this.receivedAt ? new Date(this.receivedAt.getTime() + c.replyIn * 60000) : null;
});

// the same comment can never be added twice
socialResponseSchema.index({ externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: "string" } } });
socialResponseSchema.index({ status: 1, receivedAt: -1 });
socialResponseSchema.index({ receivedAt: -1 });

module.exports = mongoose.model("SocialResponse", socialResponseSchema);
