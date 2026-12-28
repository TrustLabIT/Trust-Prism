const express = require("express");
const { protect, menu } = require("../middleware/auth");
const ctrl = require("../controllers/shareController");

const router = express.Router();

router.use(protect, menu("shares"));
router.get("/", ctrl.list);
router.post("/", ctrl.create);
router.patch("/:id", ctrl.update);
router.delete("/:id", ctrl.remove);

module.exports = router;
