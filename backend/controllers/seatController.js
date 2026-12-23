import Show from "../models/Show.js";
import SeatLayout from "../models/SeatLayout.js";
import SeatLayoutVersion from "../models/SeatLayoutVersion.js";
import SeatLock, {
  DEFAULT_LOCK_DURATION_MINUTES,
  MAX_SEATS_PER_BOOKING,
} from "../models/SeatLock.js";
import {
  runWithShowLock,
  ScheduleTransactionError,
} from "../utils/transactionUtils.js";
import { isValidObjectIdString } from "../middleware/rbacMiddleware.js";

/**
 * Resolve unit price for a row/seat from show.pricingTiers (by category)
 * or show.pricing (by priceTier), falling back to show.pricing.regular or 180.
 */
export const resolveSeatPrice = (show, row = {}, cell = {}) => {
  const category = (cell.category || row.category || "Regular").trim().toLowerCase();
  const tier = (row.priceTier || "regular").trim().toLowerCase();

  if (Array.isArray(show?.pricingTiers) && show.pricingTiers.length > 0) {
    const match = show.pricingTiers.find(
      (t) => t?.category && t.category.trim().toLowerCase() === category && Number(t.price) > 0
    );
    if (match) return Number(match.price);
  }

  const pricing = show?.pricing || {};
  if (tier === "recliner" && Number(pricing.recliner) > 0) return Number(pricing.recliner);
  if ((tier === "premium" || tier === "vip") && Number(pricing.premium) > 0) {
    return Number(pricing.premium);
  }
  if (Number(pricing.regular) > 0) return Number(pricing.regular);
  return 180;
};

/**
 * Synthesize a fallback grid for legacy shows that have screen: null or no layout.
 */
export const synthesizeLegacyRows = (totalSeats = 40) => {
  const safeTotal = Math.max(1, Math.min(Number(totalSeats) || 40, 200));
  const cols = 8;
  const rowCount = Math.ceil(safeTotal / cols);
  const rows = [];
  let created = 0;

  for (let r = 1; r <= rowCount; r++) {
    const label = String.fromCharCode(64 + ((r - 1) % 26) + 1);
    const seats = [];
    for (let c = 1; c <= cols && created < safeTotal; c++) {
      created++;
      seats.push({
        seatNumber: `${label}${c}`,
        rowIndex: r,
        colIndex: c,
        type: "seat",
        category: "Standard",
        status: "active",
        isAccessible: false,
      });
    }
    rows.push({
      rowLabel: label,
      rowIndex: r,
      category: "Standard",
      priceTier: "regular",
      seats,
    });
  }
  return { totalRows: rowCount, totalColumns: cols, totalSeats: safeTotal, rows };
};

/**
 * Resolve the immutable layout snapshot (or active SeatLayout) for a show.
 */
export const resolveShowLayout = async (show, session = null) => {
  const attachSession = (q) => (session ? q.session(session) : q);

  if (show?.layoutVersionId) {
    const snapshot = await attachSession(SeatLayoutVersion.findById(show.layoutVersionId));
    if (snapshot) {
      return {
        isLegacyFallback: false,
        layoutVersionId: snapshot._id,
        layoutVersion: snapshot.version,
        totalRows: snapshot.totalRows,
        totalColumns: snapshot.totalColumns,
        totalSeats: snapshot.totalSeats,
        rows: snapshot.rows || [],
      };
    }
  }

  if (show?.screen) {
    const screenId = show.screen._id || show.screen;
    const activeLayout = await attachSession(SeatLayout.findOne({ screen: screenId }));
    if (activeLayout) {
      return {
        isLegacyFallback: false,
        layoutVersionId: activeLayout.currentVersionId || null,
        layoutVersion: activeLayout.version || 1,
        totalRows: activeLayout.totalRows,
        totalColumns: activeLayout.totalColumns,
        totalSeats: activeLayout.totalSeats,
        rows: activeLayout.rows || [],
      };
    }
  }

  const fallback = synthesizeLegacyRows(show?.totalSeats || 40);
  return {
    isLegacyFallback: true,
    layoutVersionId: null,
    layoutVersion: null,
    ...fallback,
  };
};

/**
 * Normalize & validate an array of requested seat identifiers.
 */
export const normalizeRequestedSeats = (seatsInput) => {
  if (!Array.isArray(seatsInput) || seatsInput.length === 0) {
    return { valid: false, error: "Please select at least one seat." };
  }

  const normalized = [
    ...new Set(
      seatsInput
        .map((s) => String(s || "").trim().toUpperCase())
        .filter(Boolean)
    ),
  ];

  if (normalized.length === 0) {
    return { valid: false, error: "Please select at least one valid seat." };
  }

  if (normalized.length > MAX_SEATS_PER_BOOKING) {
    return {
      valid: false,
      error: `You can book at most ${MAX_SEATS_PER_BOOKING} seats per transaction.`,
    };
  }

  return { valid: true, seats: normalized };
};

/**
 * Build authoritative seat snapshot list and pricing totals from a resolved layout.
 */
export const buildAuthoritativePricing = (show, layout, requestedSeats) => {
  const seatLookup = new Map();
  for (const row of layout.rows || []) {
    for (const cell of row.seats || []) {
      const id = String(cell.seatNumber || "").trim().toUpperCase();
      if (id) {
        seatLookup.set(id, { row, cell });
      }
    }
  }

  const snapshots = [];
  let subtotal = 0;

  for (const seatId of requestedSeats) {
    const found = seatLookup.get(seatId);
    if (!found) {
      return {
        valid: false,
        status: 400,
        error: `Seat '${seatId}' does not exist in this show's seating layout.`,
      };
    }
    const { row, cell } = found;
    if ((cell.type || "seat") !== "seat") {
      return {
        valid: false,
        status: 400,
        error: `Cell '${seatId}' is not a bookable seat.`,
      };
    }
    if ((cell.status || "active") !== "active") {
      return {
        valid: false,
        status: 400,
        error: `Seat '${seatId}' is currently unavailable (${cell.status}).`,
      };
    }

    const unitPrice = resolveSeatPrice(show, row, cell);
    subtotal += unitPrice;
    snapshots.push({
      seatNumber: seatId,
      rowLabel: row.rowLabel || seatId.replace(/\d+$/, ""),
      rowIndex: cell.rowIndex ?? row.rowIndex,
      colIndex: cell.colIndex,
      category: cell.category || row.category || "Regular",
      priceTier: row.priceTier || "regular",
      unitPrice,
    });
  }

  const convenienceFee = 0;
  const totalAmount = subtotal + convenienceFee;

  return {
    valid: true,
    seatSnapshots: snapshots,
    subtotal,
    convenienceFee,
    totalAmount,
  };
};

// @desc    Get dynamic seat map for a show with live booked & locked seat states
// @route   GET /api/shows/:showId/seat-map
// @access  Public (optional auth highlights user's own held seats)
export const getShowSeatMap = async (req, res, next) => {
  try {
    const { showId } = req.params;
    if (!isValidObjectIdString(showId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show ID format.",
      });
    }

    const show = await Show.findById(showId)
      .populate("movie", "title slug image rating genre duration language price")
      .populate("theatre", "name slug location city amenities screenType")
      .populate("screen", "screenNumber screenName screenType soundFormat projectionType capacity");

    if (!show) {
      return res.status(404).json({
        success: false,
        message: "Showtime schedule not found.",
      });
    }

    const layout = await resolveShowLayout(show);
    const now = new Date();
    const activeLocks = await SeatLock.find({
      show: show._id,
      expiresAt: { $gt: now },
    });

    const bookedSet = new Set(
      (show.bookedSeats || []).map((s) => String(s).trim().toUpperCase())
    );
    const lockedByOtherSet = new Set();
    const lockedByMeSet = new Set();
    let myLockExpiresAt = null;
    const currentUserId = req.user?._id ? req.user._id.toString() : null;

    for (const lock of activeLocks) {
      const isMine = currentUserId && lock.user?.toString() === currentUserId;
      if (isMine && (!myLockExpiresAt || lock.expiresAt > myLockExpiresAt)) {
        myLockExpiresAt = lock.expiresAt;
      }
      for (const s of lock.seats || []) {
        const norm = String(s).trim().toUpperCase();
        if (isMine) lockedByMeSet.add(norm);
        else lockedByOtherSet.add(norm);
      }
    }

    let availableCount = 0;
    const enrichedRows = (layout.rows || []).map((row) => {
      const rowObj = typeof row.toObject === "function" ? row.toObject() : row;
      const samplePrice = resolveSeatPrice(show, rowObj, {});
      const enrichedSeats = (rowObj.seats || []).map((cell) => {
        const cellObj = typeof cell.toObject === "function" ? cell.toObject() : cell;
        const normId = String(cellObj.seatNumber || "").trim().toUpperCase();
        const type = cellObj.type || "seat";
        let seatStatus = "available";

        if (type !== "seat") {
          seatStatus = type;
        } else if (cellObj.status === "maintenance") {
          seatStatus = "maintenance";
        } else if (cellObj.status === "blocked") {
          seatStatus = "blocked";
        } else if (bookedSet.has(normId)) {
          seatStatus = "booked";
        } else if (lockedByMeSet.has(normId)) {
          seatStatus = "locked_by_me";
        } else if (lockedByOtherSet.has(normId)) {
          seatStatus = "locked";
        } else {
          seatStatus = "available";
          availableCount++;
        }

        return {
          ...cellObj,
          seatStatus,
          unitPrice: type === "seat" ? resolveSeatPrice(show, rowObj, cellObj) : 0,
        };
      });

      return {
        rowLabel: rowObj.rowLabel,
        rowIndex: rowObj.rowIndex,
        category: rowObj.category || "Regular",
        priceTier: rowObj.priceTier || "regular",
        price: samplePrice,
        seats: enrichedSeats,
      };
    });

    res.status(200).json({
      success: true,
      show: {
        _id: show._id,
        movie: show.movie,
        theatre: show.theatre,
        screen: show.screen,
        screenName: show.screenName,
        screenType: show.screenType,
        showDate: show.showDate,
        showTime: show.showTime,
        status: show.status,
        pricing: show.pricing,
        pricingTiers: show.pricingTiers || [],
        totalSeats: layout.totalSeats,
      },
      layout: {
        isLegacyFallback: layout.isLegacyFallback,
        layoutVersionId: layout.layoutVersionId,
        layoutVersion: layout.layoutVersion,
        totalRows: layout.totalRows,
        totalColumns: layout.totalColumns,
        totalSeats: layout.totalSeats,
        availableSeats: availableCount,
        rows: enrichedRows,
      },
      lockDurationMinutes: DEFAULT_LOCK_DURATION_MINUTES,
      maxSeatsPerBooking: MAX_SEATS_PER_BOOKING,
      myLockExpiresAt,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Atomically lock selected seats for a configurable hold window (default 8 mins)
// @route   POST /api/shows/:showId/lock-seats
// @access  Private (logged-in user)
export const lockSeats = async (req, res, next) => {
  try {
    const { showId } = req.params;
    if (!isValidObjectIdString(showId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show ID format.",
      });
    }

    const seatCheck = normalizeRequestedSeats(req.body?.seats);
    if (!seatCheck.valid) {
      return res.status(400).json({
        success: false,
        message: seatCheck.error,
      });
    }
    const requestedSeats = seatCheck.seats;
    const userId = req.user._id;

    const lockResult = await runWithShowLock({
      showId,
      operation: async ({ session, lockedShow }) => {
        if (lockedShow.status === "Cancelled") {
          throw new ScheduleTransactionError(
            409,
            "This show has been cancelled and is no longer accepting bookings."
          );
        }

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

        // Reject if already permanently booked
        const bookedSet = new Set(
          (lockedShow.bookedSeats || []).map((s) => String(s).trim().toUpperCase())
        );
        const alreadyBooked = requestedSeats.filter((s) => bookedSet.has(s));
        if (alreadyBooked.length > 0) {
          throw new ScheduleTransactionError(
            409,
            `Seats ${alreadyBooked.join(", ")} are already booked. Please choose other seats.`,
            { conflictingSeats: alreadyBooked }
          );
        }

        const now = new Date();
        // Purge expired locks for this show immediately (don't wait for TTL sweep)
        await SeatLock.deleteMany(
          { show: lockedShow._id, expiresAt: { $lte: now } },
          { session }
        );

        // Reject if locked by a different user
        const otherLocks = await SeatLock.find({
          show: lockedShow._id,
          user: { $ne: userId },
          expiresAt: { $gt: now },
        }).session(session);

        const heldByOthers = new Set();
        for (const lock of otherLocks) {
          for (const s of lock.seats || []) {
            heldByOthers.add(String(s).trim().toUpperCase());
          }
        }
        const conflicts = requestedSeats.filter((s) => heldByOthers.has(s));
        if (conflicts.length > 0) {
          throw new ScheduleTransactionError(
            409,
            `Seats ${conflicts.join(", ")} are temporarily held by another customer. Please choose available seats.`,
            { conflictingSeats: conflicts }
          );
        }

        // Replace any previous active hold by THIS user for this show
        await SeatLock.deleteMany(
          { show: lockedShow._id, user: userId },
          { session }
        );

        const expiresAt = new Date(
          now.getTime() + DEFAULT_LOCK_DURATION_MINUTES * 60 * 1000
        );
        const [createdLock] = await SeatLock.create(
          [
            {
              show: lockedShow._id,
              user: userId,
              seats: requestedSeats,
              lockedAt: now,
              expiresAt,
            },
          ],
          { session }
        );

        return {
          lockId: createdLock._id,
          seats: requestedSeats,
          lockedAt: createdLock.lockedAt,
          expiresAt: createdLock.expiresAt,
          lockDurationMinutes: DEFAULT_LOCK_DURATION_MINUTES,
          layoutVersionId: layout.layoutVersionId,
          layoutVersion: layout.layoutVersion,
          seatSnapshots: pricingResult.seatSnapshots,
          subtotal: pricingResult.subtotal,
          convenienceFee: pricingResult.convenienceFee,
          totalAmount: pricingResult.totalAmount,
        };
      },
    });

    res.status(200).json({
      success: true,
      message: `Seats held for ${DEFAULT_LOCK_DURATION_MINUTES} minutes.`,
      ...lockResult,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
        ...(error.conflictingSeats ? { conflictingSeats: error.conflictingSeats } : {}),
      });
    }
    next(error);
  }
};

// @desc    Explicitly release the current user's active seat hold for a show
// @route   POST /api/shows/:showId/release-seats
// @access  Private (logged-in user)
export const releaseSeats = async (req, res, next) => {
  try {
    const { showId } = req.params;
    if (!isValidObjectIdString(showId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show ID format.",
      });
    }

    const filter = { show: showId, user: req.user._id };
    const result = await SeatLock.deleteMany(filter);

    res.status(200).json({
      success: true,
      message:
        result.deletedCount > 0
          ? "Held seats released successfully."
          : "No active seat holds found to release.",
      releasedCount: result.deletedCount,
    });
  } catch (error) {
    next(error);
  }
};
