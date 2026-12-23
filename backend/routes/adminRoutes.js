import express from "express";
import {
  getDashboardStats,
  getAllBookings,
  getAllCustomers,
  adminCancelBooking,
} from "../controllers/adminController.js";
import { uploadMoviePoster } from "../controllers/uploadController.js";
import { uploadPosterMiddleware } from "../middleware/uploadMiddleware.js";
import { protect, authorizeAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);
router.use(authorizeAdmin);

router.get("/stats", getDashboardStats);
router.get("/bookings", getAllBookings);
router.get("/customers", getAllCustomers);
router.put("/bookings/:id/cancel", adminCancelBooking);
router.post("/upload/poster", uploadPosterMiddleware, uploadMoviePoster);

export default router;
