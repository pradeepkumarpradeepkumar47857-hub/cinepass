import express from "express";
import {
  getAllTheatres,
  getTheatreByIdOrSlug,
  createTheatre,
  updateTheatre,
  deleteTheatre,
} from "../controllers/theatreController.js";
import {
  getScreensByTheatre,
  createScreen,
} from "../controllers/screenController.js";
import { protect, authorizeAdmin } from "../middleware/authMiddleware.js";
import { verifyTheatreAccess } from "../middleware/rbacMiddleware.js";

const router = express.Router();

router.get("/", getAllTheatres);
router.get("/:idOrSlug", getTheatreByIdOrSlug);

// Nested Screen routes for a theatre
router.get("/:theatreId/screens", getScreensByTheatre);
router.post("/:theatreId/screens", protect, verifyTheatreAccess("theatreId"), createScreen);

// Admin routes
router.post("/", protect, authorizeAdmin, createTheatre);
router.put("/:id", protect, verifyTheatreAccess("id"), updateTheatre);
router.delete("/:id", protect, authorizeAdmin, deleteTheatre);

export default router;
