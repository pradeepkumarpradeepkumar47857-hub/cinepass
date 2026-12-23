import Show from "../models/Show.js";
import Movie from "../models/Movie.js";
import Theatre from "../models/Theatre.js";
import Booking from "../models/Booking.js";
import SeatLock from "../models/SeatLock.js";
import {
  saveBooking,
  getBookingsByUser,
  getBookingById as storeGetBookingById,
  cancelBooking as storeCancelBooking,
  findMovieBySlugOrId,
  findTheatreByIdOrSlug,
} from "../services/storageService.js";
import {
  resolveShowLayout,
  normalizeRequestedSeats,
  buildAuthoritativePricing,
} from "./seatController.js";
import {
  runWithShowLock,
  ScheduleTransactionError,
} from "../utils/transactionUtils.js";
import { isValidObjectIdString } from "../middleware/rbacMiddleware.js";

// Helper to generate professional Cinema Booking ID
const generateBookingId = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let randomStr = "";
  for (let i = 0; i < 6; i++) {
    randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `CP-${randomStr}`;
};

// @desc    Create a new confirmed ticket booking with atomic double-booking prevention
// @route   POST /api/bookings
// @access  Private (Logged in customer/admin)
export const createBooking = async (req, res, next) => {
  try {
    const {
      showId,
      movieId,
      theatreId,
      showDate,
      showTime,
      seats,
      seatCategory,
      paymentMethod,
      paymentTransactionId,
    } = req.body;

    const seatCheck = normalizeRequestedSeats(seats);
    if (!seatCheck.valid) {
      return res.status(400).json({
        success: false,
        message: seatCheck.error,
      });
    }
    const normalizedSeats = seatCheck.seats;

    // Resolve snapshot movie title/image and authoritative server-side price
    let movieTitle = req.body.movieTitle;
    let movieImage = req.body.movieImage;
    let moviePrice = null;
    if (movieId) {
      const movie = await findMovieBySlugOrId(movieId);
      if (movie) {
        movieTitle = movieTitle || movie.title;
        movieImage = movieImage || movie.image;
        if (typeof movie.price === "number" && movie.price > 0) {
          moviePrice = movie.price;
        }
      }
    }

    let theatreName = req.body.theatreName;
    let theatreLocation = req.body.theatreLocation;
    if (theatreId && (!theatreName || !theatreLocation)) {
      const theatre = await findTheatreByIdOrSlug(theatreId);
      if (theatre) {
        theatreName = theatreName || theatre.name;
        theatreLocation = theatreLocation || theatre.location;
      }
    }

    // Never trust client-provided ticketPrice, convenienceFee, or totalAmount
    const calculatedTicketPrice = moviePrice || 180;
    const calculatedSubtotal = normalizedSeats.length * calculatedTicketPrice;
    const calculatedFee = 0;
    const calculatedTotal = calculatedSubtotal + calculatedFee;
    const bookingId = generateBookingId();

    const allowedMethods = ["UPI", "CARD", "NETBANKING", "TEST_MODE"];
    const normalizedMethod = String(paymentMethod || "TEST_MODE").toUpperCase();
    const finalMethod = allowedMethods.includes(normalizedMethod)
      ? normalizedMethod
      : "TEST_MODE";
    const isTestMode = finalMethod === "TEST_MODE";
    const finalPaymentStatus = isTestMode ? "completed" : "pending";
    const finalTxnId = isTestMode
      ? paymentTransactionId && String(paymentTransactionId).startsWith("TEST-")
        ? paymentTransactionId
        : `TEST-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`
      : paymentTransactionId || "";

    // Secure payload for QR verification
    const qrPayload = JSON.stringify({
      id: bookingId,
      customer: req.user.name,
      movie: movieTitle || "Leo",
      theatre: theatreName || "PVR Cinemas",
      show: `${showDate || "Today"} @ ${showTime || "06:00 PM"}`,
      seats: normalizedSeats,
      amount: calculatedTotal,
      status: "CONFIRMED",
      paymentMode: finalMethod,
      verifiedGate: "CinePass Smart Gate",
    });

    // Save with atomic double-booking check
    const booking = await saveBooking({
      bookingId,
      user: req.user._id,
      customerName: req.user.name,
      customerEmail: req.user.email,
      customerPhone: req.user.phone || "",
      movie: movieId || "mov_leo_001",
      movieTitle: movieTitle || "Leo",
      movieImage: movieImage || "",
      theatre: theatreId || "th_pvr_001",
      theatreName: theatreName || "PVR Cinemas - Grand Galaxia",
      theatreLocation: theatreLocation || "Anna Nagar, Chennai",
      show: showId || null,
      screenName: req.body.screenName || "Audi 1 (Dolby Atmos)",
      showDate: showDate || "Today",
      showTime: showTime || "06:00 PM",
      seats: normalizedSeats,
      seatCategory: seatCategory || "Premium Standard",
      ticketPrice: calculatedTicketPrice,
      subtotal: calculatedSubtotal,
      convenienceFee: calculatedFee,
      totalAmount: calculatedTotal,
      paymentMethod: finalMethod,
      paymentStatus: finalPaymentStatus,
      paymentTransactionId: finalTxnId,
      bookingStatus: "confirmed",
      qrData: qrPayload,
    });

    res.status(201).json({
      success: true,
      message: "Ticket booked successfully! Booking record saved to database.",
      booking,
    });
  } catch (error) {
    if (error.message.includes("already booked")) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// @desc    Atomically confirm a locked seat booking with server-side pricing & QR payload
// @route   POST /api/bookings/confirm
// @access  Private (Logged in customer/admin)
export const confirmBooking = async (req, res, next) => {
  try {
    const {
      showId,
      seats,
      paymentMethod,
      paymentTransactionId,
      paymentStatus,
    } = req.body;

    if (!showId || !isValidObjectIdString(String(showId))) {
      return res.status(400).json({
        success: false,
        message: "A valid showId is required to confirm booking.",
      });
    }

    const seatCheck = normalizeRequestedSeats(seats);
    if (!seatCheck.valid) {
      return res.status(400).json({
        success: false,
        message: seatCheck.error,
      });
    }
    const requestedSeats = seatCheck.seats;
    const userId = req.user._id;

    // Handle explicit payment failure by releasing the user's held seats immediately
    if (String(paymentStatus || "").toLowerCase() === "failed") {
      await SeatLock.deleteMany({ show: showId, user: userId });
      return res.status(402).json({
        success: false,
        message: "Payment failed. Your held seats have been released.",
      });
    }

    const booking = await runWithShowLock({
      showId,
      operation: async ({ session, lockedShow }) => {
        if (lockedShow.status === "Cancelled") {
          throw new ScheduleTransactionError(
            409,
            "This show has been cancelled and cannot be booked."
          );
        }

        const now = new Date();
        // Verify active non-expired lock owned by THIS user covers all requested seats
        const userLock = await SeatLock.findOne({
          show: lockedShow._id,
          user: userId,
          expiresAt: { $gt: now },
        }).session(session);

        if (!userLock) {
          throw new ScheduleTransactionError(
            409,
            "Your seat reservation has expired or was not found. Please select seats again."
          );
        }

        const lockedSet = new Set(
          (userLock.seats || []).map((s) => String(s).trim().toUpperCase())
        );
        const unlockedSeats = requestedSeats.filter((s) => !lockedSet.has(s));
        if (unlockedSeats.length > 0) {
          throw new ScheduleTransactionError(
            409,
            `Seats ${unlockedSeats.join(", ")} are not covered by your active reservation.`
          );
        }

        // Verify none are already permanently booked
        const bookedSet = new Set(
          (lockedShow.bookedSeats || []).map((s) => String(s).trim().toUpperCase())
        );
        const alreadyBooked = requestedSeats.filter((s) => bookedSet.has(s));
        if (alreadyBooked.length > 0) {
          throw new ScheduleTransactionError(
            409,
            `Seats ${alreadyBooked.join(", ")} are already booked. Please choose available seats.`
          );
        }

        // Authoritative server-side pricing from immutable layout snapshot
        const layout = await resolveShowLayout(lockedShow, session);
        const pricingResult = buildAuthoritativePricing(
          lockedShow,
          layout,
          requestedSeats
        );
        if (!pricingResult.valid) {
          throw new ScheduleTransactionError(
            pricingResult.status || 400,
            pricingResult.error
          );
        }

        const movieDoc = await Movie.findById(lockedShow.movie).session(session);
        const theatreDoc = await Theatre.findById(lockedShow.theatre).session(session);

        const updatedBookedSeats = [
          ...new Set([...bookedSet, ...requestedSeats]),
        ];
        const totalCap = layout.totalSeats || lockedShow.totalSeats || 40;
        let nextStatus = "Available";
        if (updatedBookedSeats.length >= totalCap) {
          nextStatus = "Sold Out";
        } else if (updatedBookedSeats.length >= totalCap * 0.85) {
          nextStatus = "Almost Full";
        } else if (updatedBookedSeats.length >= totalCap * 0.5) {
          nextStatus = "Fast Filling";
        }

        await Show.findByIdAndUpdate(
          lockedShow._id,
          {
            $addToSet: { bookedSeats: { $each: requestedSeats } },
            $set: { status: nextStatus },
          },
          { session }
        );

        await SeatLock.deleteMany(
          { show: lockedShow._id, user: userId },
          { session }
        );

        const bookingId = generateBookingId();
        const categories = [
          ...new Set(pricingResult.seatSnapshots.map((s) => s.category)),
        ].join(" / ");
        const avgUnitPrice = Math.round(
          pricingResult.subtotal / pricingResult.seatSnapshots.length
        );
        const movieTitle = movieDoc?.title || "Movie";
        const theatreName = theatreDoc?.name || "Theatre";

        const qrPayload = JSON.stringify({
          id: bookingId,
          customer: req.user.name,
          movie: movieTitle,
          theatre: theatreName,
          screen: lockedShow.screenName || "Screen 1",
          show: `${lockedShow.showDate} @ ${lockedShow.showTime}`,
          seats: requestedSeats,
          layoutVersion: layout.layoutVersion,
          amount: pricingResult.totalAmount,
          status: "CONFIRMED",
          verifiedGate: "CinePass Smart Gate",
        });

        const allowedMethods = ["UPI", "CARD", "NETBANKING", "TEST_MODE"];
        const normalizedMethod = String(paymentMethod || "UPI").toUpperCase();
        const finalMethod = allowedMethods.includes(normalizedMethod)
          ? normalizedMethod
          : "UPI";
        const isTestMode = finalMethod === "TEST_MODE";
        const finalTxnId = isTestMode
          ? paymentTransactionId && String(paymentTransactionId).startsWith("TEST-")
            ? paymentTransactionId
            : `TEST-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`
          : paymentTransactionId ||
            `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

        const [created] = await Booking.create(
          [
            {
              bookingId,
              user: userId,
              customerName: req.user.name,
              customerEmail: req.user.email,
              customerPhone: req.user.phone || "",
              movie: lockedShow.movie,
              movieTitle,
              movieImage: movieDoc?.image || "",
              theatre: lockedShow.theatre,
              theatreName,
              theatreLocation: theatreDoc?.location || "",
              show: lockedShow._id,
              screen: lockedShow.screen || null,
              layoutVersionId: layout.layoutVersionId,
              layoutVersion: layout.layoutVersion,
              screenName: lockedShow.screenName || "Audi 1",
              showDate: lockedShow.showDate,
              showTime: lockedShow.showTime,
              seats: requestedSeats,
              seatSnapshots: pricingResult.seatSnapshots,
              seatCategory: categories || "Standard",
              ticketPrice: avgUnitPrice,
              subtotal: pricingResult.subtotal,
              convenienceFee: pricingResult.convenienceFee,
              totalAmount: pricingResult.totalAmount,
              paymentMethod: finalMethod,
              paymentStatus: isTestMode ? "completed" : "pending",
              paymentTransactionId: finalTxnId,
              bookingStatus: "confirmed",
              qrData: qrPayload,
            },
          ],
          { session }
        );

        return created;
      },
    });

    res.status(201).json({
      success: true,
      message: "Booking confirmed successfully.",
      booking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// @desc    Get currently logged-in user's bookings
// @route   GET /api/bookings/my-bookings
// @access  Private
export const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await getBookingsByUser(req.user._id);

    res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single booking by bookingId or ID
// @route   GET /api/bookings/:id
// @access  Private
export const getBookingById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const booking = await storeGetBookingById(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking record not found.",
      });
    }

    // Verify ownership or admin access
    const isOwner =
      booking.user?.toString() === req.user._id.toString() ||
      booking.customerEmail?.toLowerCase() === req.user.email.toLowerCase();

    if (!isOwner && !["admin", "super_admin"].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized: You do not have access to view this booking.",
      });
    }

    res.status(200).json({
      success: true,
      booking,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel a booking
// @route   PUT /api/bookings/:id/cancel
// @access  Private
export const cancelBooking = async (req, res, next) => {
  try {
    const booking = await storeGetBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isOwner =
      booking.user?.toString() === req.user._id.toString() ||
      booking.customerEmail?.toLowerCase() === req.user.email.toLowerCase();

    if (!isOwner && !["admin", "super_admin"].includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized to cancel this booking.",
      });
    }

    if (booking.bookingStatus === "cancelled") {
      return res.status(400).json({
        success: false,
        message: "This booking is already cancelled.",
      });
    }

    const updated = await storeCancelBooking(req.params.id);

    res.status(200).json({
      success: true,
      message: "Booking cancelled successfully. Seats have been made available again.",
      booking: updated,
    });
  } catch (error) {
    next(error);
  }
};
