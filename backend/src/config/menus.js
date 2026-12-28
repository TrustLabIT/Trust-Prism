// The sidebar menus a Super Admin can give a user, by the address of their page
// (frontend/src/utils/menus.js has the same list with names). The Admin pages are
// not here: only a Super Admin has them.
const MENUS = [
  "library", "approvals", "shares", "published",
  "social-summary", "social-posts", "social-responses",
  "upload", "versions", "expired", "model", "register-invoice",
];

// A user without a list has every menu their role allows
const hasMenu = (user, ids) => user.role === "Super Admin" || !Array.isArray(user.menus) || ids.some((id) => user.menus.includes(id));

module.exports = { MENUS, hasMenu };
