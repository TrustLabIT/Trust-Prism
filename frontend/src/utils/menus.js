// The sidebar menus a Super Admin can give a user: [address, name]. The server has
// the same addresses in backend/src/config/menus.js. Admin pages are only for a Super Admin.
export const MENU_GROUPS = [
  ["Workspace", [["library", "Asset Library"], ["approvals", "Approvals"], ["shares", "Shared Links"], ["published", "Published"]]],
  ["Social Media", [["social-summary", "Summary"], ["social-posts", "Posts"], ["social-responses", "Responses"]]],
  ["Create", [["upload", "New asset"], ["versions", "Version Tracker"]]],
  ["Governance", [["expired", "Expired"], ["model", "Taxonomy Model"]]],
  ["Payment", [["register-invoice", "Register Invoice"]]],
];
const IDS = MENU_GROUPS.flatMap(([, items]) => items.map(([id]) => id));

// Some menus are never shown to some roles
export function roleAllows(user, id) {
  if (id === "upload" || id === "versions") return !!user.role && user.role !== "Viewer";
  if (id === "register-invoice") return !!user.role && user.type !== "External" && user.role !== "Agency Contributor";
  return true;
}
// No list = every menu
export const given = (user, id) => user.role === "Super Admin" || !Array.isArray(user.menus) || user.menus.includes(id);
export const canSee = (user, id) => given(user, id) && roleAllows(user, id);
// The page to open after signing in; "" when there is none
export const firstPage = (user) => IDS.find((id) => canSee(user, id)) || "";
