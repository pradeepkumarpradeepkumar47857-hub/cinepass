import express from "express";
import {
  getShows,
  getShowById,
  createShow,
  updateShow,
  deleteShow,
} from "../controllers/showController.js";
import {
  getShowSeatMap,
  lockSeats,
  releaseSeats,
} from "../controllers/seatController.js";
import { protect, optionalProtect } from "../middleware/authMiddleware.js";
import {
  verifyTheatreAccess,
  verifyShowAccess,
} from "../middleware/rbacMiddleware.js";

const router = express.Router();

router.get("/", getShows);

// Customer seat map & atomic hold routes
router.get("/:showId/seat-map", optionalProtect, getShowSeatMap);
router.post("/:showId/lock-seats", protect, lockSeats);
router.post("/:showId/release-seats", protect, releaseSeats);

router.get("/:id", getShowById);

// Admin / Theatre-Admin protected routes
router.post("/", protect, verifyTheatreAccess("theatre"), createShow);
router.put("/:id", protect, verifyShowAccess("id"), updateShow);
router.delete("/:id", protect, verifyShowAccess("id"), deleteShow);

export default router;
