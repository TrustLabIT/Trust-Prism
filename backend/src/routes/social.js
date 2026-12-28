const express = require("express");
const { protect, menu } = require("../middleware/auth");
const ctrl = require("../controllers/socialController");

const router = express.Router();
router.use(protect);

// A Viewer reads; everyone else can also add and change what they can see
router.use((req, res, next) => (req.method !== "GET" && req.user.role === "Viewer"
  ? res.status(403).json({ error: "You have view-only access" }) : next()));

const posts = menu("social-posts");
const responses = menu("social-responses");

router.get("/options", menu("social-summary", "social-posts", "social-responses"), ctrl.options);
router.get("/summary", menu("social-summary"), ctrl.summary);
router.get("/waiting", posts, ctrl.waiting);

router.get("/sync", posts, ctrl.syncStatus);
router.post("/sync", posts, ctrl.syncNow);
router.get("/our-posts", posts, ctrl.ourPosts);
router.get("/match", posts, ctrl.matchStatus);
router.post("/match", posts, ctrl.matchStart);
router.post("/match/save", posts, ctrl.matchSave);

router.get("/posts", menu("social-posts", "social-responses"), ctrl.listPosts);
router.post("/posts", posts, ctrl.createPosts);
router.patch("/posts/:id", posts, ctrl.updatePost);
router.delete("/posts/:id", posts, ctrl.removePost);

router.get("/responses", responses, ctrl.listResponses);
router.post("/responses", responses, ctrl.createResponse);
router.patch("/responses/:id", responses, ctrl.updateResponse);
router.delete("/responses/:id", responses, ctrl.removeResponse);

module.exports = router;
