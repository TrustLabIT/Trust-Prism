const express = require("express");
const multer = require("multer");
const { protect, menu } = require("../middleware/auth");
const ctrl = require("../controllers/assetController");

const router = express.Router();

// Small images go through the server so we can generate a preview + checksum.
// Anything larger uploads DIRECTLY to S3 via the presign/multipart routes below —
// those bytes never touch this server, so 50 GB masters don't lag or exhaust memory.
const smallUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

router.use(protect);

// Which menus need what. The asset window opens from FILES pages; Posts previews assets too.
const FILES = ["library", "approvals", "published", "versions", "expired"];
const file = menu(...FILES);
const read = menu(...FILES, "social-posts");
const send = menu("upload", "versions"); // a new asset, or a new version of one

router.get("/", menu("library", "shares", "social-posts"), ctrl.list);
router.get("/counts", ctrl.counts);
router.get("/approvals", menu("approvals"), ctrl.approvals);
router.get("/expired", menu("expired"), ctrl.expired);
router.get("/versions", menu("versions"), ctrl.versionsList);   // the Versions tracker (Draft assets)
router.get("/published", menu("published"), ctrl.published);     // published (Live) assets, with month + user filters

// upload — small (server-side preview) path
router.post("/", menu("upload"), smallUpload.single("file"), ctrl.create);

// upload — direct-to-S3 (large) path
router.post("/presign", send, ctrl.presign);
router.post("/presign-part", send, ctrl.signPart);
router.post("/presign-preview", send, ctrl.presignPreview);
router.post("/complete", send, ctrl.completeUpload);
router.post("/abort", send, ctrl.abortUpload);
router.post("/confirm", menu("upload"), ctrl.confirm);

router.get("/:id", read, ctrl.getOne);
router.get("/:id/url", read, ctrl.downloadUrl);
router.get("/:id/file-url", read, ctrl.versionUrl);          // download a specific version/revision file
router.get("/:id/zip", read, ctrl.zipList);                  // look inside a zip master (file listing)
router.get("/:id/zip/file", read, ctrl.zipFile);             // open one file from inside the zip
router.post("/:id/version", menu("versions"), ctrl.addVersion);         // add a new revision (file change)
router.post("/:id/comment", file, ctrl.addComment);          // leave feedback
router.patch("/:id", file, ctrl.update);
router.patch("/:id/status", file, ctrl.updateStatus);
router.delete("/:id", file, ctrl.remove);

module.exports = router;
