const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MENUS } = require("../config/menus");

const ROLES = ["Super Admin", "Brand Manager", "Reviewer", "Publisher", "Content Editor", "Agency Contributor", "Viewer"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false }, // never returned by default
    role: { type: String, enum: ROLES, default: "Content Editor" },
    type: { type: String, enum: ["Internal", "External"], default: "Internal" },
    org: { type: String, default: "Internal" },       // "Internal" or an agency name
    scope: { type: String, enum: ["own", "all"], default: "own" },
    menus: { type: [{ type: String, enum: MENUS }], default: null }, // sidebar menus given; null = all the role allows
    status: { type: String, enum: ["Active", "Invited", "Disabled"], default: "Active" },
    matchUuid: { type: String, default: null, index: true }, // PACE cross-app person key (identity-hub provisioning)
  },
  { timestamps: true }
);

// Hash the password whenever it is set/changed (Mongoose 9 async middleware — no next())
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  // Already a bcrypt hash (PACE edit-page provisioning sends a ready $2y$ hash)?
  // Store it as-is; only hash plaintext. bcryptjs verifies $2y$ hashes too, so
  // the person signs in to TrustMark with the same password as in PACE.
  if (/^\$2[aby]\$/.test(this.password)) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

// Strip sensitive/internal fields from JSON output
userSchema.set("toJSON", {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    delete ret.password;
    return ret;
  },
});

userSchema.statics.ROLES = ROLES;

module.exports = mongoose.model("User", userSchema);
