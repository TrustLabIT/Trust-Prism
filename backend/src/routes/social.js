const express = require("express");
const { protect } = require("../middleware/auth");
const ctrl = require("../controllers/socialController");

const router = express.Router();
router.use(protect);

// A Viewer reads; everyone else can also add and change what they can see
router.use((req, res, next) => (req.method !== "GET" && req.user.role === "Viewer"
  ? res.status(403).json({ error: "You have view-only access" }) : next()));

router.get("/options", ctrl.options);
router.get("/summary", ctrl.summary);
router.get("/waiting", ctrl.waiting);

router.get("/sync", ctrl.syncStatus);
router.post("/sync", ctrl.syncNow);
router.get("/our-posts", ctrl.ourPosts);
router.get("/match", ctrl.matchStatus);
router.post("/match", ctrl.matchStart);
router.post("/match/save", ctrl.matchSave);

router.get("/posts", ctrl.listPosts);
router.post("/posts", ctrl.createPosts);
router.patch("/posts/:id", ctrl.updatePost);
router.delete("/posts/:id", ctrl.removePost);

router.get("/responses", ctrl.listResponses);
router.post("/responses", ctrl.createResponse);
router.patch("/responses/:id", ctrl.updateResponse);
router.delete("/responses/:id", ctrl.removeResponse);

module.exports = router;
