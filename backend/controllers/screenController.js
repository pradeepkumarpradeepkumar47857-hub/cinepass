import Screen from "../models/Screen.js";
import SeatLayout from "../models/SeatLayout.js";
import SeatLayoutVersion from "../models/SeatLayoutVersion.js";
import Theatre from "../models/Theatre.js";
import Show from "../models/Show.js";
import Booking from "../models/Booking.js";
import {
  runWithScreenScheduleLock,
  ScheduleTransactionError,
} from "../utils/transactionUtils.js";

// ==================== SCREEN CONTROLLER ====================

// @desc    List all screens belonging to a theatre
// @route   GET /api/theatres/:theatreId/screens
// @access  Public / Authenticated
export const getScreensByTheatre = async (req, res, next) => {
  try {
    const { theatreId } = req.params;

    let theatreDoc;
    if (theatreId.match(/^[0-9a-fA-F]{24}$/)) {
      theatreDoc = await Theatre.findById(theatreId);
    } else {
      theatreDoc = await Theatre.findOne({ slug: theatreId.toLowerCase() });
    }

    if (!theatreDoc) {
      return res.status(404).json({
        success: false,
        message: "Theatre not found.",
      });
    }

    const query = { theatre: theatreDoc._id };
    // Non-admin public requests only get active screens
    if (!req.user || !["super_admin", "admin", "city_admin", "theatre_admin"].includes(req.user.role)) {
      query.isActive = true;
    }

    const screens = await Screen.find(query).sort({ screenNumber: 1 });

    // Check which screens have an existing seat layout
    const screenIds = screens.map((s) => s._id);
    const existingLayouts = await SeatLayout.find({ screen: { $in: screenIds } }).select("screen version totalSeats");
    const layoutMap = new Map();
    existingLayouts.forEach((l) => layoutMap.set(l.screen.toString(), l));

    const enrichedScreens = screens.map((s) => {
      const layout = layoutMap.get(s._id.toString());
      return {
        ...s.toObject(),
        hasLayout: !!layout,
        layoutVersion: layout?.version || null,
        configuredSeats: layout?.totalSeats || s.capacity,
      };
    });

    res.status(200).json({
      success: true,
      theatre: {
        _id: theatreDoc._id,
        name: theatreDoc.name,
        slug: theatreDoc.slug,
        city: theatreDoc.city,
      },
      count: enrichedScreens.length,
      screens: enrichedScreens,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a screen under a theatre
// @route   POST /api/theatres/:theatreId/screens
// @access  Private (super_admin, city_admin, theatre_admin)
export const createScreen = async (req, res, next) => {
  try {
    const { theatreId } = req.params;
    const {
      screenNumber,
      screenName,
      screenType,
      soundFormat,
      projectionType,
      capacity,
      isActive,
    } = req.body;

    let theatreDoc;
    if (theatreId.match(/^[0-9a-fA-F]{24}$/)) {
      theatreDoc = await Theatre.findById(theatreId);
    } else {
      theatreDoc = await Theatre.findOne({ slug: theatreId.toLowerCase() });
    }

    if (!theatreDoc) {
      return res.status(404).json({
        success: false,
        message: "Theatre not found.",
      });
    }

    // Validation
    const parsedNumber = parseInt(screenNumber, 10);
    if (isNaN(parsedNumber) || parsedNumber < 1) {
      return res.status(400).json({
        success: false,
        message: "Screen number must be a positive integer greater than or equal to 1.",
      });
    }

    if (!screenName || typeof screenName !== "string" || !screenName.trim()) {
      return res.status(400).json({
        success: false,
        message: "Screen name is required.",
      });
    }

    const parsedCapacity = capacity !== undefined ? parseInt(capacity, 10) : 0;
    if (isNaN(parsedCapacity) || parsedCapacity < 0) {
      return res.status(400).json({
        success: false,
        message: "Capacity must be a non-negative number.",
      });
    }

    // Check for duplicate screen number within this theatre
    const existing = await Screen.findOne({
      theatre: theatreDoc._id,
      screenNumber: parsedNumber,
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Screen number ${parsedNumber} already exists in ${theatreDoc.name}.`,
      });
    }

    const screen = await Screen.create({
      theatre: theatreDoc._id,
      screenNumber: parsedNumber,
      screenName: screenName.trim(),
      screenType: screenType || "Standard",
      soundFormat: soundFormat || "Dolby 7.1",
      projectionType: projectionType || "2K Digital",
      capacity: parsedCapacity,
      isActive: isActive !== undefined ? !!isActive : true,
    });

    res.status(201).json({
      success: true,
      message: "Screen created successfully.",
      screen,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Duplicate screen number constraint violated for this theatre.",
      });
    }
    next(error);
  }
};

// @desc    Get screen details by ID
// @route   GET /api/screens/:screenId
// @access  Public / Authenticated
export const getScreenById = async (req, res, next) => {
  try {
    const { screenId } = req.params;

    if (!screenId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        success: false,
        message: "Invalid screen identifier.",
      });
    }

    const screen = await Screen.findById(screenId).populate(
      "theatre",
      "name slug location city amenities screenType"
    );

    if (!screen) {
      return res.status(404).json({
        success: false,
        message: "Screen not found.",
      });
    }

    const layout = await SeatLayout.findOne({ screen: screenId }).select(
      "version totalRows totalColumns totalSeats isActive updatedAt"
    );

    res.status(200).json({
      success: true,
      screen: {
        ...screen.toObject(),
        layout: layout || null,
        hasLayout: !!layout,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update screen information
// @route   PUT /api/screens/:screenId
// @access  Private (super_admin, city_admin, theatre_admin)
export const updateScreen = async (req, res, next) => {
  try {
    const { screenId } = req.params;
    const {
      screenName,
      screenType,
      soundFormat,
      projectionType,
      capacity,
      screenNumber,
      isActive,
      theatre,
      theatreId,
    } = req.body;

    const screen = await Screen.findById(screenId);
    if (!screen) {
      return res.status(404).json({
        success: false,
        message: "Screen not found.",
      });
    }

    // Guard: Prevent accidentally reassigning screen to a different theatre
    const attemptedTheatre = theatre || theatreId;
    if (attemptedTheatre && attemptedTheatre.toString() !== screen.theatre.toString()) {
      return res.status(400).json({
        success: false,
        message: "Reassigning a screen to a different theatre is not permitted.",
      });
    }

    // Screen number change validation
    if (screenNumber !== undefined) {
      const parsedNumber = parseInt(screenNumber, 10);
      if (isNaN(parsedNumber) || parsedNumber < 1) {
        return res.status(400).json({
          success: false,
          message: "Screen number must be a positive integer greater than or equal to 1.",
        });
      }

      if (parsedNumber !== screen.screenNumber) {
        const duplicate = await Screen.findOne({
          theatre: screen.theatre,
          screenNumber: parsedNumber,
          _id: { $ne: screen._id },
        });

        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: `Screen number ${parsedNumber} already exists in this theatre.`,
          });
        }
        screen.screenNumber = parsedNumber;
      }
    }

    if (screenName !== undefined) {
      if (typeof screenName !== "string" || !screenName.trim()) {
        return res.status(400).json({
          success: false,
          message: "Screen name cannot be empty.",
        });
      }
      screen.screenName = screenName.trim();
    }

    if (capacity !== undefined) {
      const parsedCapacity = parseInt(capacity, 10);
      if (isNaN(parsedCapacity) || parsedCapacity < 0) {
        return res.status(400).json({
          success: false,
          message: "Capacity must be a non-negative number.",
        });
      }
      screen.capacity = parsedCapacity;
    }

    if (screenType !== undefined) screen.screenType = screenType;
    if (soundFormat !== undefined) screen.soundFormat = soundFormat;
    if (projectionType !== undefined) screen.projectionType = projectionType;
    if (isActive !== undefined) screen.isActive = !!isActive;

    await screen.save();

    res.status(200).json({
      success: true,
      message: "Screen updated successfully.",
      screen,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Duplicate screen number constraint violated.",
      });
    }
    next(error);
  }
};

// @desc    Toggle screen active/inactive status
// @route   PATCH /api/screens/:screenId/status
// @access  Private (super_admin, city_admin, theatre_admin)
export const updateScreenStatus = async (req, res, next) => {
  try {
    const { screenId } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be a boolean (true or false).",
      });
    }

    const screen = await Screen.findByIdAndUpdate(
      screenId,
      { isActive },
      { new: true }
    );

    if (!screen) {
      return res.status(404).json({
        success: false,
        message: "Screen not found.",
      });
    }

    res.status(200).json({
      success: true,
      message: `Screen ${isActive ? "activated" : "deactivated"} successfully.`,
      screen,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a screen safely
// @route   DELETE /api/screens/:screenId
// @access  Private (super_admin, city_admin, theatre_admin)
export const deleteScreen = async (req, res, next) => {
  try {
    const { screenId } = req.params;

    const screen = await Screen.findById(screenId);
    if (!screen) {
      return res.status(404).json({
        success: false,
        message: "Screen not found.",
      });
    }

    // Safety Check 1: Check for shows assigned to this screen
    const activeShows = await Show.find({ screen: screenId });
    if (activeShows.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete screen. ${activeShows.length} show schedule(s) are assigned to this screen. Please delete or reschedule existing shows first, or deactivate the screen.`,
      });
    }

    // Safety Check 2: Check for bookings referencing this screen
    const bookings = await Booking.find({ screen: screenId });
    if (bookings.length > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete screen. Historical customer bookings reference this screen. Consider deactivating the screen instead.`,
      });
    }

    // Delete associated layout if exists
    await SeatLayout.deleteMany({ screen: screenId });
    await Screen.findByIdAndDelete(screenId);

    res.status(200).json({
      success: true,
      message: "Screen and its associated seating layout deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
};

// ==================== SEAT LAYOUT CONTROLLER ====================

// Helper validator for seating layout payloads
const validateSeatLayoutPayload = (rows, totalRows, totalColumns, configuredCapacity) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { valid: false, error: "Layout rows must be a non-empty array." };
  }

  const parsedTotalRows = parseInt(totalRows, 10);
  const parsedTotalCols = parseInt(totalColumns, 10);

  if (isNaN(parsedTotalRows) || parsedTotalRows < 1 || isNaN(parsedTotalCols) || parsedTotalCols < 1) {
    return { valid: false, error: "totalRows and totalColumns must be positive integers." };
  }

  if (rows.length > parsedTotalRows) {
    return {
      valid: false,
      error: `Number of row definitions (${rows.length}) exceeds totalRows dimension (${parsedTotalRows}).`,
    };
  }

  const seenSeatIds = new Set();
  const seenCoordinates = new Set();
  let physicalSeatCount = 0;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    if (!row.rowLabel || typeof row.rowLabel !== "string" || !row.rowLabel.trim()) {
      return { valid: false, error: `Row at index ${rIdx} is missing a valid rowLabel.` };
    }

    const rowNum = parseInt(row.rowIndex, 10);
    if (isNaN(rowNum) || rowNum < 1 || rowNum > parsedTotalRows) {
      return {
        valid: false,
        error: `Row '${row.rowLabel}' rowIndex (${row.rowIndex}) is invalid or exceeds totalRows (${parsedTotalRows}).`,
      };
    }

    if (!Array.isArray(row.seats) || row.seats.length === 0) {
      return { valid: false, error: `Row '${row.rowLabel}' must contain a non-empty seats array.` };
    }

    for (let sIdx = 0; sIdx < row.seats.length; sIdx++) {
      const seat = row.seats[sIdx];
      const colNum = parseInt(seat.colIndex, 10);

      if (isNaN(colNum) || colNum < 1 || colNum > parsedTotalCols) {
        return {
          valid: false,
          error: `Seat '${seat.seatNumber || sIdx}' in row '${row.rowLabel}' has colIndex (${seat.colIndex}) exceeding totalColumns (${parsedTotalCols}).`,
        };
      }

      if (seat.rowIndex !== undefined && parseInt(seat.rowIndex, 10) !== rowNum) {
        return {
          valid: false,
          error: `Seat '${seat.seatNumber || sIdx}' rowIndex (${seat.rowIndex}) does not match parent row '${row.rowLabel}' rowIndex (${rowNum}).`,
        };
      }

      // Check duplicate occupied coordinates
      const coordKey = `${rowNum}:${colNum}`;
      if (seenCoordinates.has(coordKey)) {
        return {
          valid: false,
          error: `Duplicate coordinate detected at row ${rowNum}, column ${colNum} in row '${row.rowLabel}'.`,
        };
      }
      seenCoordinates.add(coordKey);

      // Validate physical bookable seat identifiers
      const seatType = seat.type || "seat";
      if (seatType === "seat") {
        if (!seat.seatNumber || typeof seat.seatNumber !== "string" || !seat.seatNumber.trim()) {
          return {
            valid: false,
            error: `Bookable seat at row ${rowNum}, col ${colNum} requires a valid seatNumber.`,
          };
        }

        const normalizedSeatId = seat.seatNumber.trim().toUpperCase();
        if (seenSeatIds.has(normalizedSeatId)) {
          return {
            valid: false,
            error: `Duplicate seat identifier detected: '${normalizedSeatId}'. All physical seats must have unique identifiers within a screen layout.`,
          };
        }
        seenSeatIds.add(normalizedSeatId);
        physicalSeatCount++;
      }
    }
  }

  return {
    valid: true,
    physicalSeatCount,
    totalRows: parsedTotalRows,
    totalColumns: parsedTotalCols,
  };
};

// @desc    Get seating layout for a screen
// @route   GET /api/screens/:screenId/layout
// @access  Public / Authenticated
export const getSeatLayout = async (req, res, next) => {
  try {
    const { screenId } = req.params;

    if (!screenId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        success: false,
        message: "Invalid screen identifier.",
      });
    }

    const layout = await SeatLayout.findOne({ screen: screenId }).populate({
      path: "screen",
      select: "screenNumber screenName screenType soundFormat capacity theatre",
      populate: { path: "theatre", select: "name slug city" },
    });

    if (!layout) {
      return res.status(404).json({
        success: false,
        message: "No seating layout configured for this screen yet.",
      });
    }

    res.status(200).json({
      success: true,
      layout,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a seating layout for a screen
// @route   POST /api/screens/:screenId/layout
// @access  Private (super_admin, city_admin, theatre_admin)
export const createSeatLayout = async (req, res, next) => {
  try {
    const { screenId } = req.params;
    const { rows, totalRows, totalColumns, totalSeats } = req.body;

    const screen = await Screen.findById(screenId);
    if (!screen) {
      return res.status(404).json({
        success: false,
        message: "Screen not found.",
      });
    }

    // Check if layout already exists
    const existingLayout = await SeatLayout.findOne({ screen: screenId });
    if (existingLayout) {
      return res.status(409).json({
        success: false,
        message: "A seating layout already exists for this screen. Please use PUT to update the layout.",
        existingLayoutId: existingLayout._id,
        currentVersion: existingLayout.version,
      });
    }

    // Validation
    const validation = validateSeatLayoutPayload(rows, totalRows, totalColumns, totalSeats);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    // If totalSeats was provided, verify consistency
    const finalSeatCount = validation.physicalSeatCount;
    if (totalSeats !== undefined && parseInt(totalSeats, 10) !== finalSeatCount) {
      return res.status(400).json({
        success: false,
        message: `totalSeats specified (${totalSeats}) does not match actual count of bookable seats (${finalSeatCount}) in layout.`,
      });
    }

    const newLayout = await SeatLayout.create({
      screen: screen._id,
      totalRows: validation.totalRows,
      totalColumns: validation.totalColumns,
      totalSeats: finalSeatCount,
      rows,
      version: 1,
      isActive: true,
    });

    // Persist immutable historical snapshot v1
    const snapshotV1 = await SeatLayoutVersion.create({
      screen: screen._id,
      version: 1,
      totalRows: validation.totalRows,
      totalColumns: validation.totalColumns,
      totalSeats: finalSeatCount,
      rows,
      createdBy: req.user?._id || null,
    });
    newLayout.currentVersionId = snapshotV1._id;
    await newLayout.save();

    // Sync screen capacity with verified seat layout count
    if (screen.capacity !== finalSeatCount) {
      screen.capacity = finalSeatCount;
      await screen.save();
    }

    res.status(201).json({
      success: true,
      message: "Seating layout created successfully.",
      layout: newLayout,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Classify shows referencing a screen that block physical seat-layout changes.
 * Blocks if:
 *  - A show has any booked seats (even if past or cancelled), OR
 *  - A non-cancelled show is in-progress or scheduled in the future
 *    (even if bookedSeats is empty), OR
 *  - A non-cancelled show lacks endDateTime (fail-safe for legacy/incomplete schedules).
 */
export const findShowsBlockingLayoutUpdate = (shows = [], now = new Date()) => {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const bookedShows = [];
  const activeOrFutureShows = [];

  for (const show of shows) {
    const hasBookedSeats =
      Array.isArray(show.bookedSeats) && show.bookedSeats.length > 0;
    if (hasBookedSeats) {
      bookedShows.push(show);
      continue;
    }

    if (show.status === "Cancelled") {
      continue;
    }

    if (show.endDateTime) {
      const endMs = new Date(show.endDateTime).getTime();
      if (!isNaN(endMs)) {
        if (endMs > nowMs) {
          activeOrFutureShows.push(show);
        }
        continue;
      }
    }

    // Fail safe: non-cancelled show with unknown end time blocks layout changes
    activeOrFutureShows.push(show);
  }

  return {
    bookedShows,
    activeOrFutureShows,
    isBlocked: bookedShows.length > 0 || activeOrFutureShows.length > 0,
  };
};

// @desc    Update seating layout with active/future-show and booking protection
// @route   PUT /api/screens/:screenId/layout
// @access  Private (super_admin, admin, city_admin, theatre_admin)
export const updateSeatLayout = async (req, res, next) => {
  try {
    const { screenId } = req.params;
    const { rows, totalRows, totalColumns, totalSeats } = req.body;

    if (!screenId || !screenId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        success: false,
        message: "Invalid screen identifier.",
      });
    }

    // Validate payload before acquiring screen lock
    const validation = validateSeatLayoutPayload(rows, totalRows, totalColumns, totalSeats);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const finalSeatCount = validation.physicalSeatCount;
    if (totalSeats !== undefined && parseInt(totalSeats, 10) !== finalSeatCount) {
      return res.status(400).json({
        success: false,
        message: `totalSeats specified (${totalSeats}) does not match actual count of bookable seats (${finalSeatCount}) in layout.`,
      });
    }

    // Run affected-show check + layout update inside the per-screen concurrency
    // lock transaction so a concurrent createShow cannot race with layout updates.
    const updatedLayout = await runWithScreenScheduleLock({
      screenIds: [screenId],
      operation: async ({ session, lockedScreens }) => {
        const screen = lockedScreens.get(screenId);
        if (!screen) {
          throw new ScheduleTransactionError(404, "Screen not found.");
        }

        const existingLayout = await SeatLayout.findOne({ screen: screenId }).session(session);
        if (!existingLayout) {
          throw new ScheduleTransactionError(
            404,
            "Seating layout not found. Use POST to create the initial layout."
          );
        }

        // Safety Guard: Check ALL shows referencing this screen (including unbooked active/future shows)
        const screenShows = await Show.find({ screen: screenId })
          .select("_id status showDate showTime startDateTime endDateTime bookedSeats")
          .session(session);

        const blocking = findShowsBlockingLayoutUpdate(screenShows, new Date());
        if (blocking.isBlocked) {
          const reasons = [];
          if (blocking.bookedShows.length > 0) {
            reasons.push(`${blocking.bookedShows.length} show(s) with booked seats`);
          }
          if (blocking.activeOrFutureShows.length > 0) {
            reasons.push(`${blocking.activeOrFutureShows.length} active or future scheduled show(s)`);
          }
          throw new ScheduleTransactionError(
            409,
            `Cannot modify seat layout: this screen is referenced by ${reasons.join(" and ")}. Dimensions, seat identifiers, and seat categories cannot be altered while affected shows exist. Cancel or complete those shows before modifying the layout.`
          );
        }

        // Also block if any Booking document references any show on this screen
        const showIds = screenShows.map((s) => s._id);
        if (showIds.length > 0) {
          const existingBooking = await Booking.findOne({ show: { $in: showIds } })
            .select("_id")
            .session(session);
          if (existingBooking) {
            throw new ScheduleTransactionError(
              409,
              "Cannot modify seat layout: historical customer booking records reference shows on this screen. Preserve historical booking integrity by configuring a new layout version only after archiving (planned in future versioning phase)."
            );
          }
        }

        // Append immutable historical layout version snapshot inside the same transaction
        const nextVersion = (existingLayout.version || 1) + 1;
        const [newSnapshot] = await SeatLayoutVersion.create(
          [
            {
              screen: screen._id,
              version: nextVersion,
              totalRows: validation.totalRows,
              totalColumns: validation.totalColumns,
              totalSeats: finalSeatCount,
              rows,
              createdBy: req.user?._id || null,
            },
          ],
          { session }
        );

        existingLayout.totalRows = validation.totalRows;
        existingLayout.totalColumns = validation.totalColumns;
        existingLayout.totalSeats = finalSeatCount;
        existingLayout.rows = rows;
        existingLayout.version = nextVersion;
        existingLayout.currentVersionId = newSnapshot._id;
        await existingLayout.save({ session });

        // Sync screen capacity
        screen.capacity = finalSeatCount;
        await screen.save({ session });

        return existingLayout;
      },
    });

    res.status(200).json({
      success: true,
      message: `Seating layout updated successfully to version ${updatedLayout.version}.`,
      layout: updatedLayout,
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

