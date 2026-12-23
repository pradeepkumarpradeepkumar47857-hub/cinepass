import express from "express";
import {
  getScreenById,
  updateScreen,
  updateScreenStatus,
  deleteScreen,
  getSeatLayout,
  createSeatLayout,
  updateSeatLayout,
} from "../controllers/screenController.js";
import { protect } from "../middleware/authMiddleware.js";
import { verifyScreenAccess } from "../middleware/rbacMiddleware.js";

const router = express.Router();

// Screen detail and modification
router.get("/:screenId", getScreenById);
router.put("/:screenId", protect, verifyScreenAccess("screenId"), updateScreen);
router.patch("/:screenId/status", protect, verifyScreenAccess("screenId"), updateScreenStatus);
router.delete("/:screenId", protect, verifyScreenAccess("screenId"), deleteScreen);

// Seating layout endpoints
router.get("/:screenId/layout", getSeatLayout);
router.post("/:screenId/layout", protect, verifyScreenAccess("screenId"), createSeatLayout);
router.put("/:screenId/layout", protect, verifyScreenAccess("screenId"), updateSeatLayout);

export default router;

