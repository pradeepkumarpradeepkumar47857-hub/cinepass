import mongoose from "mongoose";
import Show from "../models/Show.js";
import Screen from "../models/Screen.js";
import Theatre from "../models/Theatre.js";
import Movie from "../models/Movie.js";
import Booking from "../models/Booking.js";
import SeatLayout from "../models/SeatLayout.js";
import {
  getShows as storeGetShows,
  findShowById,
} from "../services/storageService.js";
import {
  parseDurationMinutes,
  parseShowDateTimeInterval,
} from "../utils/timeUtils.js";
import {
  runWithScreenScheduleLock,
  ScheduleTransactionError,
} from "../utils/transactionUtils.js";
import { extractIdString, isValidObjectIdString } from "../middleware/rbacMiddleware.js";

const VALID_SHOW_STATUSES = [
  "Available",
  "Fast Filling",
  "Almost Full",
  "Sold Out",
  "Cancelled",
];

const parseBufferMinutes = (bufferInput, fallback = 20) => {
  if (bufferInput === undefined || bufferInput === null) {
    return { valid: true, value: fallback };
  }
  const num = Number(bufferInput);
  if (!Number.isInteger(num) || num < 0 || num > 240) {
    return {
      valid: false,
      message: "bufferMinutes must be an integer between 0 and 240.",
    };
  }
  return { valid: true, value: num };
};

// @desc    Get shows with optional filters (movieId, theatreId, screenId, showDate)
// @route   GET /api/shows
// @access  Public
export const getShows = async (req, res, next) => {
  try {
    const { movieId, theatreId, screenId, showDate, movieSlug } = req.query;

    const query = {};
    if (movieId) {
      query.movie = movieId;
    } else if (movieSlug) {
      const m = await Movie.findOne({ slug: String(movieSlug).trim().toLowerCase() });
      if (!m) {
        return res.status(200).json({
          success: true,
          count: 0,
          shows: [],
        });
      }
      query.movie = m._id;
    }
    if (theatreId) query.theatre = theatreId;
    if (screenId) query.screen = screenId;
    if (showDate) query.showDate = showDate;

    // Use Mongoose if active for full population, fallback to storageService
    if (mongoose.connection.readyState === 1) {
      const shows = await Show.find(query)
        .populate("movie", "title slug image rating genre duration language price")
        .populate("theatre", "name slug location distance amenities screenType city")
        .populate("screen", "screenNumber screenName screenType soundFormat projectionType capacity")
        .sort({ showDate: 1, showTime: 1 });

      return res.status(200).json({
        success: true,
        count: shows.length,
        shows,
      });
    }

    const shows = await storeGetShows({ movieId, theatreId, showDate, movieSlug });
    res.status(200).json({
      success: true,
      count: shows.length,
      shows,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single show with booked seats and populated references
// @route   GET /api/shows/:id
// @access  Public
export const getShowById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (mongoose.connection.readyState === 1 && isValidObjectIdString(id)) {
      const show = await Show.findById(id)
        .populate("movie", "title slug image rating genre duration price")
        .populate("theatre", "name slug location amenities screenType city")
        .populate("screen", "screenNumber screenName screenType soundFormat projectionType capacity");

      if (!show) {
        return res.status(404).json({
          success: false,
          message: "Showtime schedule not found.",
        });
      }

      return res.status(200).json({
        success: true,
        show,
      });
    }

    const show = await findShowById(id);
    if (!show) {
      return res.status(404).json({
        success: false,
        message: "Showtime schedule not found.",
      });
    }

    res.status(200).json({
      success: true,
      show,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new show schedule with per-screen concurrency-safe conflict prevention
// @route   POST /api/shows
// @access  Private (super_admin, admin, city_admin, theatre_admin)
export const createShow = async (req, res, next) => {
  try {
    const {
      movie,
      theatre,
      theatreId,
      screen,
      screenId,
      showDate,
      showTime,
      screenName,
      screenType,
      pricing,
      pricingTiers,
      totalSeats,
      status,
      bufferMinutes,
    } = req.body;

    if (
      theatre !== undefined &&
      theatreId !== undefined &&
      extractIdString(theatre) !== extractIdString(theatreId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Conflicting theatre and theatreId values in request body.",
      });
    }

    const requestedTheatre = theatre ?? theatreId;
    if (!movie || !requestedTheatre || !showDate || !showTime) {
      return res.status(400).json({
        success: false,
        message: "Movie, theatre, showDate, and showTime are required.",
      });
    }

    if (status !== undefined && !VALID_SHOW_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid show status '${status}'. Allowed values: ${VALID_SHOW_STATUSES.join(", ")}.`,
      });
    }

    const bufferCheck = parseBufferMinutes(bufferMinutes, 20);
    if (!bufferCheck.valid) {
      return res.status(400).json({
        success: false,
        message: bufferCheck.message,
      });
    }
    const cleaningBuffer = bufferCheck.value;
    const targetStatus = status || "Available";

    // 1. Resolve Movie
    let movieDoc;
    if (typeof movie === "string" && isValidObjectIdString(movie)) {
      movieDoc = await Movie.findById(movie);
    } else {
      movieDoc = await Movie.findOne({ slug: String(movie).toLowerCase() });
    }
    if (!movieDoc) {
      return res.status(404).json({ success: false, message: "Movie not found." });
    }

    // 2. Resolve Theatre (prefer authoritative RBAC-verified req.targetTheatre)
    let theatreDoc = req.targetTheatre || null;
    if (!theatreDoc) {
      const reqTheatreStr = extractIdString(requestedTheatre);
      if (isValidObjectIdString(reqTheatreStr)) {
        theatreDoc = await Theatre.findById(reqTheatreStr);
      } else {
        theatreDoc = await Theatre.findOne({ slug: String(requestedTheatre).toLowerCase() });
      }
    }
    if (!theatreDoc) {
      return res.status(404).json({ success: false, message: "Theatre not found." });
    }

    const targetScreenId = extractIdString(screen ?? screenId);
    const durationMinutes = parseDurationMinutes(movieDoc.duration);

    // 3. Screen-assigned show: strictly transactional with per-screen atomic write lock.
    //    NEVER falls back to an unprotected insert if transactions fail.
    if (targetScreenId) {
      if (!isValidObjectIdString(targetScreenId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid screen ID format.",
        });
      }

      const interval = parseShowDateTimeInterval(
        showDate,
        showTime,
        durationMinutes,
        cleaningBuffer
      );
      const { startDateTime, endDateTime } = interval;

      if (
        !(startDateTime instanceof Date) ||
        isNaN(startDateTime.getTime()) ||
        !(endDateTime instanceof Date) ||
        isNaN(endDateTime.getTime()) ||
        endDateTime <= startDateTime
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid showDate or showTime interval.",
        });
      }

      const newShow = await runWithScreenScheduleLock({
        screenIds: [targetScreenId],
        operation: async ({ session, lockedScreens }) => {
          const lockedScreen = lockedScreens.get(targetScreenId);

          // Ensure screen belongs to the specified theatre
          if (lockedScreen.theatre.toString() !== theatreDoc._id.toString()) {
            throw new ScheduleTransactionError(
              400,
              `Screen mismatch: '${lockedScreen.screenName}' belongs to a different theatre, not '${theatreDoc.name}'.`
            );
          }

          // Check interval overlap inside the SAME transaction AFTER acquiring screen lock
          if (targetStatus !== "Cancelled") {
            const conflict = await Show.findOne({
              screen: lockedScreen._id,
              status: { $ne: "Cancelled" },
              startDateTime: { $lt: endDateTime },
              endDateTime: { $gt: startDateTime },
            })
              .populate("movie", "title")
              .session(session);

            if (conflict) {
              throw new ScheduleTransactionError(
                409,
                `Schedule conflict: Screen '${lockedScreen.screenName}' is already occupied during this time window by '${conflict.movie?.title || "another show"}' (${conflict.showTime}).`,
                {
                  conflict: {
                    existingShowId: conflict._id,
                    movieTitle: conflict.movie?.title,
                    showDate: conflict.showDate,
                    showTime: conflict.showTime,
                    startDateTime: conflict.startDateTime,
                    endDateTime: conflict.endDateTime,
                  },
                }
              );
            }
          }

          // Capture active seat-layout version snapshot at show creation time
          const activeLayout = await SeatLayout.findOne({ screen: lockedScreen._id })
            .select("version currentVersionId totalSeats")
            .session(session);

          const showPayload = {
            movie: movieDoc._id,
            theatre: theatreDoc._id,
            screen: lockedScreen._id,
            showDate,
            showTime,
            screenName: screenName || lockedScreen.screenName,
            screenType: screenType || lockedScreen.screenType,
            pricing: pricing || {
              regular: movieDoc.price || 180,
              premium: (movieDoc.price || 180) + 40,
              recliner: 350,
            },
            pricingTiers: pricingTiers || null,
            totalSeats: totalSeats || activeLayout?.totalSeats || lockedScreen.capacity || 40,
            status: targetStatus,
            bookedSeats: [],
            startDateTime,
            endDateTime,
            durationMinutes,
            bufferMinutes: cleaningBuffer,
            layoutVersionId: activeLayout?.currentVersionId || null,
            layoutVersion: activeLayout?.version || null,
          };

          const [created] = await Show.create([showPayload], { session });
          return created;
        },
      });

      return res.status(201).json({
        success: true,
        message: "Showtime schedule created successfully.",
        show: newShow,
      });
    }

    // 4. Legacy show creation (screen: null) preserved for backward compatibility
    const legacyShow = await Show.create({
      movie: movieDoc._id,
      theatre: theatreDoc._id,
      screen: null,
      showDate,
      showTime,
      screenName: screenName || "Audi 1 (Dolby Atmos)",
      screenType: screenType || "4K Laser",
      pricing: pricing || {
        regular: movieDoc.price || 180,
        premium: (movieDoc.price || 180) + 40,
        recliner: 350,
      },
      pricingTiers: pricingTiers || null,
      totalSeats: totalSeats || 40,
      status: targetStatus,
      bookedSeats: [],
      startDateTime: null,
      endDateTime: null,
      durationMinutes,
      bufferMinutes: cleaningBuffer,
    });

    return res.status(201).json({
      success: true,
      message: "Showtime schedule created successfully.",
      show: legacyShow,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        ...(error.conflict ? { conflict: error.conflict } : {}),
      });
    }
    next(error);
  }
};

// @desc    Update show with per-screen concurrency-safe interval re-calculation and conflict validation
// @route   PUT /api/shows/:id
// @access  Private (super_admin, admin, city_admin, theatre_admin)
export const updateShow = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectIdString(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show schedule ID.",
      });
    }

    const {
      movie,
      theatre,
      theatreId,
      screen,
      screenId,
      showDate,
      showTime,
      pricing,
      pricingTiers,
      totalSeats,
      status,
      bufferMinutes,
    } = req.body;

    if (
      theatre !== undefined &&
      theatreId !== undefined &&
      extractIdString(theatre) !== extractIdString(theatreId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Conflicting theatre and theatreId values in request body.",
      });
    }

    if (status !== undefined && !VALID_SHOW_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid show status '${status}'. Allowed values: ${VALID_SHOW_STATUSES.join(", ")}.`,
      });
    }

    const existingPreview = await Show.findById(id);
    if (!existingPreview) {
      return res.status(404).json({ success: false, message: "Show not found." });
    }

    // Disallow moving a show to a different theatre via updateShow
    const requestedTheatre = theatre ?? theatreId;
    if (
      requestedTheatre !== undefined &&
      extractIdString(requestedTheatre) !== existingPreview.theatre.toString()
    ) {
      return res.status(400).json({
        success: false,
        message: "Reassigning a show to a different theatre is not permitted.",
      });
    }

    const bufferCheck = parseBufferMinutes(
      bufferMinutes,
      existingPreview.bufferMinutes ?? 20
    );
    if (!bufferCheck.valid) {
      return res.status(400).json({
        success: false,
        message: bufferCheck.message,
      });
    }

    const hasScreenParam = screen !== undefined || screenId !== undefined;
    const requestedScreenId = hasScreenParam
      ? extractIdString(screen !== undefined ? screen : screenId)
      : extractIdString(existingPreview.screen);

    if (requestedScreenId && !isValidObjectIdString(requestedScreenId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid screen ID format.",
      });
    }

    const lockScreenIds = [
      extractIdString(existingPreview.screen),
      requestedScreenId,
    ].filter(Boolean);

    // If any screen is involved (existing or target), run strictly inside the
    // per-screen concurrency lock transaction (deadlock-free sorted screen IDs).
    if (lockScreenIds.length > 0) {
      const updatedShow = await runWithScreenScheduleLock({
        screenIds: lockScreenIds,
        operation: async ({ session, lockedScreens }) => {
          const currentShow = await Show.findById(id).session(session);
          if (!currentShow) {
            throw new ScheduleTransactionError(404, "Show not found.");
          }

          // Guard against a concurrent update moving this show onto an unlocked screen
          const currentScreenIdStr = extractIdString(currentShow.screen);
          if (currentScreenIdStr && !lockedScreens.has(currentScreenIdStr)) {
            throw new ScheduleTransactionError(
              409,
              "Show screen assignment changed concurrently. Please retry."
            );
          }

          const targetMovieId = movie || currentShow.movie;
          const targetShowDate = showDate || currentShow.showDate;
          const targetShowTime = showTime || currentShow.showTime;
          const targetBuffer = bufferCheck.value;
          const nextStatus = status !== undefined ? status : currentShow.status;

          if (requestedScreenId) {
            const targetScreenDoc = lockedScreens.get(requestedScreenId);
            if (!targetScreenDoc) {
              throw new ScheduleTransactionError(404, "Screen not found.");
            }

            if (targetScreenDoc.theatre.toString() !== currentShow.theatre.toString()) {
              throw new ScheduleTransactionError(
                400,
                "Screen does not belong to the show's theatre."
              );
            }

            const movieDoc = await Movie.findById(targetMovieId).session(session);
            if (!movieDoc) {
              throw new ScheduleTransactionError(404, "Movie not found.");
            }

            const durationMinutes = parseDurationMinutes(movieDoc.duration);
            const interval = parseShowDateTimeInterval(
              targetShowDate,
              targetShowTime,
              durationMinutes,
              targetBuffer
            );
            const { startDateTime, endDateTime } = interval;

            // Cancelling a show releases its time interval (no overlap block)
            if (nextStatus !== "Cancelled") {
              const conflict = await Show.findOne({
                _id: { $ne: currentShow._id },
                screen: targetScreenDoc._id,
                status: { $ne: "Cancelled" },
                startDateTime: { $lt: endDateTime },
                endDateTime: { $gt: startDateTime },
              })
                .populate("movie", "title")
                .session(session);

              if (conflict) {
                throw new ScheduleTransactionError(
                  409,
                  `Schedule conflict: Screen '${targetScreenDoc.screenName}' is already occupied during this time window by '${conflict.movie?.title || "another show"}'.`,
                  {
                    conflict: {
                      existingShowId: conflict._id,
                      movieTitle: conflict.movie?.title,
                      showDate: conflict.showDate,
                      showTime: conflict.showTime,
                      startDateTime: conflict.startDateTime,
                      endDateTime: conflict.endDateTime,
                    },
                  }
                );
              }
            }

            currentShow.screen = targetScreenDoc._id;
            currentShow.screenName = targetScreenDoc.screenName;
            currentShow.screenType = targetScreenDoc.screenType;
            currentShow.startDateTime = startDateTime;
            currentShow.endDateTime = endDateTime;
            currentShow.durationMinutes = durationMinutes;
          } else {
            // Attempting to unassign screen: block if show has bookings
            const hasBookedSeats =
              Array.isArray(currentShow.bookedSeats) &&
              currentShow.bookedSeats.length > 0;
            const hasBookingDoc = await Booking.findOne({ show: currentShow._id })
              .select("_id")
              .session(session);
            if (hasBookedSeats || hasBookingDoc) {
              throw new ScheduleTransactionError(
                409,
                "Cannot unassign screen from a show that already has customer bookings."
              );
            }
            currentShow.screen = null;
            currentShow.startDateTime = null;
            currentShow.endDateTime = null;
          }

          if (movie) currentShow.movie = targetMovieId;
          if (showDate) currentShow.showDate = targetShowDate;
          if (showTime) currentShow.showTime = targetShowTime;
          if (pricing) currentShow.pricing = pricing;
          if (pricingTiers) currentShow.pricingTiers = pricingTiers;
          if (totalSeats) currentShow.totalSeats = totalSeats;
          if (status !== undefined) currentShow.status = nextStatus;
          currentShow.bufferMinutes = targetBuffer;

          await currentShow.save({ session });
          return currentShow;
        },
      });

      return res.status(200).json({
        success: true,
        message: "Show schedule updated successfully.",
        show: updatedShow,
      });
    }

    // Legacy show update (neither old nor new show references a screen)
    if (movie) existingPreview.movie = movie;
    if (showDate) existingPreview.showDate = showDate;
    if (showTime) existingPreview.showTime = showTime;
    if (pricing) existingPreview.pricing = pricing;
    if (pricingTiers) existingPreview.pricingTiers = pricingTiers;
    if (totalSeats) existingPreview.totalSeats = totalSeats;
    if (status !== undefined) existingPreview.status = status;
    existingPreview.bufferMinutes = bufferCheck.value;

    await existingPreview.save();

    res.status(200).json({
      success: true,
      message: "Show schedule updated successfully.",
      show: existingPreview,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        ...(error.conflict ? { conflict: error.conflict } : {}),
      });
    }
    next(error);
  }
};

// @desc    Delete show schedule safely (blocks if bookings or bookedSeats exist)
// @route   DELETE /api/shows/:id
// @access  Private (super_admin, admin, city_admin, theatre_admin)
export const deleteShow = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectIdString(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show schedule ID.",
      });
    }

    const existingPreview = await Show.findById(id);
    if (!existingPreview) {
      return res.status(404).json({ success: false, message: "Show schedule not found." });
    }

    const performSafetyCheckAndDelete = async (session = null) => {
      const showQuery = Show.findById(id);
      const show = session ? await showQuery.session(session) : await showQuery;
      if (!show) {
        throw new ScheduleTransactionError(404, "Show schedule not found.");
      }

      if (Array.isArray(show.bookedSeats) && show.bookedSeats.length > 0) {
        throw new ScheduleTransactionError(
          409,
          `Cannot delete show: ${show.bookedSeats.length} seat(s) have already been booked by customers. Cancel the individual bookings or mark the show status as 'Cancelled' instead.`
        );
      }

      const bookingQuery = Booking.findOne({ show: show._id }).select("_id");
      const existingBooking = session
        ? await bookingQuery.session(session)
        : await bookingQuery;
      if (existingBooking) {
        throw new ScheduleTransactionError(
          409,
          "Cannot delete show: Customer booking records reference this show. Mark the show status as 'Cancelled' instead to preserve booking history."
        );
      }

      const delQuery = Show.findByIdAndDelete(id);
      if (session) {
        await delQuery.session(session);
      } else {
        await delQuery;
      }
    };

    const screenIdStr = extractIdString(existingPreview.screen);
    if (screenIdStr) {
      await runWithScreenScheduleLock({
        screenIds: [screenIdStr],
        operation: async ({ session }) => {
          await performSafetyCheckAndDelete(session);
        },
      });
    } else {
      await performSafetyCheckAndDelete(null);
    }

    res.status(200).json({
      success: true,
      message: "Show schedule deleted successfully.",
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
