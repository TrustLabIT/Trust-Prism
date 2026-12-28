// The part of a post's address that names the post, so two ways of writing the
// same link match. null when the link doesn't carry it (e.g. facebook.com/share/...).
function postKey(platform, link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (platform === "Instagram" && /(^|\.)instagram\.com$/.test(host)) {
    const m = u.pathname.match(/\/(?:p|reel|reels|tv)\/([\w-]+)/);
    return m ? m[1] : null;
  }
  if (platform === "Facebook" && /(^|\.)(facebook|fb)\.com$/.test(host)) {
    const m = u.pathname.match(/\/(?:posts|reel|videos)\/(?:[^/]+\/)?(\d+)/);
    const id = m ? m[1] : ["story_fbid", "fbid", "v"].map((k) => u.searchParams.get(k)).find((v) => /^\d+$/.test(v || ""));
    return id || null;
  }
  return null;
}
module.exports = { postKey };
