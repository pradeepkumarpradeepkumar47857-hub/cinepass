import express from "express";
import {
  createBooking,
  confirmBooking,
  getMyBookings,
  getBookingById,
  cancelBooking,
} from "../controllers/bookingController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.post("/", createBooking);
router.post("/confirm", confirmBooking);
router.get("/my-bookings", getMyBookings);
router.get("/:id", getBookingById);
router.put("/:id/cancel", cancelBooking);

export default router;
