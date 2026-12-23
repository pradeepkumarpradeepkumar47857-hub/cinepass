import express from "express";
import {
  getAllMovies,
  getMovieBySlugOrId,
  createMovie,
  updateMovie,
  deleteMovie,
} from "../controllers/movieController.js";
import { protect, authorizeAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", getAllMovies);
router.get("/:idOrSlug", getMovieBySlugOrId);

// Admin-protected routes
router.post("/", protect, authorizeAdmin, createMovie);
router.put("/:id", protect, authorizeAdmin, updateMovie);
router.delete("/:id", protect, authorizeAdmin, deleteMovie);

export default router;
