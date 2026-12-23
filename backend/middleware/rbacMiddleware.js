import City from "../models/City.js";
import Theatre from "../models/Theatre.js";
import Screen from "../models/Screen.js";
import Show from "../models/Show.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const isValidObjectIdString = (val) =>
  typeof val === "string" && OBJECT_ID_REGEX.test(val.trim());

/**
 * Safely extract a string ID from an ObjectId, string, or populated document.
 */
export const extractIdString = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val === "object" && val._id !== undefined && val._id !== val) {
    return String(val._id).trim();
  }
  const str = String(val).trim();
  return str.length > 0 ? str : null;
};

const isPopulatedCityDoc = (val) =>
  Boolean(
    val &&
      typeof val === "object" &&
      val._id !== undefined &&
      (typeof val.name === "string" || typeof val.slug === "string")
  );

const resolveTheatreDoc = async (theatreIdentifier) => {
  const idStr = extractIdString(theatreIdentifier);
  if (!idStr) return null;
  if (isValidObjectIdString(idStr)) {
    return await Theatre.findById(idStr);
  }
  return await Theatre.findOne({ slug: idStr.toLowerCase() });
};

/**
 * Check whether an authenticated city_admin user is authorized for theatreDoc.
 * - Handles normalized ObjectId cityId references strictly.
 * - Handles legacy Theatre records that only have string `city` by resolving
 *   the City document assigned to the authenticated user (never trusting body IDs).
 * - Fails closed (403) if assigned city is missing or cannot be resolved.
 */
export const checkCityAdminAccess = async (
  user,
  theatreDoc,
  resourceLabel = "theatre",
  { CityModel = City } = {}
) => {
  if (!user || !user.city) {
    return {
      allowed: false,
      status: 403,
      message: "Forbidden: City administrator has no assigned city.",
    };
  }

  const userCityPopulated = isPopulatedCityDoc(user.city) ? user.city : null;
  const userCityId = extractIdString(user.city);
  const userCityIsObjectId = isValidObjectIdString(userCityId);
  const theatreCityId = extractIdString(theatreDoc.cityId);
  const theatreCityName =
    typeof theatreDoc.city === "string" ? theatreDoc.city.trim().toLowerCase() : "";

  // Case A: Theatre has a normalized cityId ObjectId reference.
  if (theatreCityId && isValidObjectIdString(theatreCityId)) {
    if (userCityIsObjectId) {
      if (theatreCityId === userCityId) {
        return { allowed: true };
      }
      return {
        allowed: false,
        status: 403,
        message: `Forbidden: ${resourceLabel} belongs to a theatre outside your assigned city.`,
      };
    }

    // Legacy string stored on user.city compared against the theatre's City doc
    const targetCityDoc = await CityModel.findById(theatreCityId).select("name slug");
    if (!targetCityDoc) {
      return {
        allowed: false,
        status: 403,
        message: `Forbidden: Unable to verify assigned city for this ${resourceLabel}.`,
      };
    }
    const assignedLower = userCityId.toLowerCase();
    const matches =
      targetCityDoc.name?.trim().toLowerCase() === assignedLower ||
      targetCityDoc.slug?.trim().toLowerCase() === assignedLower;
    if (matches) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 403,
      message: `Forbidden: ${resourceLabel} belongs to a theatre outside your assigned city.`,
    };
  }

  // Case B: Legacy theatre record without cityId (string `city` only).
  if (!theatreCityName) {
    return {
      allowed: false,
      status: 403,
      message: `Forbidden: ${resourceLabel} theatre has no verifiable city assignment.`,
    };
  }

  if (userCityPopulated) {
    const matches =
      userCityPopulated.name?.trim().toLowerCase() === theatreCityName ||
      userCityPopulated.slug?.trim().toLowerCase() === theatreCityName;
    if (matches) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 403,
      message: `Forbidden: ${resourceLabel} belongs to a theatre outside your assigned city.`,
    };
  }

  if (userCityIsObjectId) {
    const assignedCityDoc = await CityModel.findById(userCityId).select("name slug");
    if (!assignedCityDoc) {
      return {
        allowed: false,
        status: 403,
        message: "Forbidden: City administrator's assigned city record was not found.",
      };
    }
    const matches =
      assignedCityDoc.name?.trim().toLowerCase() === theatreCityName ||
      assignedCityDoc.slug?.trim().toLowerCase() === theatreCityName;
    if (matches) {
      return { allowed: true };
    }
    return {
      allowed: false,
      status: 403,
      message: `Forbidden: ${resourceLabel} belongs to a theatre outside your assigned city.`,
    };
  }

  // Legacy string user.city vs legacy string theatre.city
  if (theatreCityName === userCityId.toLowerCase()) {
    return { allowed: true };
  }

  return {
    allowed: false,
    status: 403,
    message: `Forbidden: ${resourceLabel} belongs to a theatre outside your assigned city.`,
  };
};

/**
 * Check whether an authenticated theatre_admin user is authorized for theatreDoc.
 */
export const checkTheatreAdminAccess = (
  user,
  theatreDoc,
  resourceLabel = "theatre"
) => {
  const userTheatreId = extractIdString(user?.theatre);
  if (!userTheatreId || !isValidObjectIdString(userTheatreId)) {
    return {
      allowed: false,
      status: 403,
      message: "Forbidden: Theatre administrator has no valid assigned theatre.",
    };
  }

  const targetTheatreId = extractIdString(theatreDoc?._id);
  if (targetTheatreId && targetTheatreId === userTheatreId) {
    return { allowed: true };
  }

  return {
    allowed: false,
    status: 403,
    message: `Forbidden: ${resourceLabel} belongs to a theatre other than your assigned venue.`,
  };
};

/**
 * Unified authorization check against a resolved Theatre document using only
 * the authenticated database user (req.user).
 */
export const authorizeTheatreDoc = async (
  user,
  theatreDoc,
  resourceLabel = "theatre",
  deps = {}
) => {
  if (!user) {
    return {
      allowed: false,
      status: 401,
      message: "Authentication required.",
    };
  }

  const role = user.role;

  // Super Admin and legacy Admin retain global access intentionally
  if (role === "super_admin" || role === "admin") {
    return { allowed: true };
  }

  if (role === "city_admin") {
    return await checkCityAdminAccess(user, theatreDoc, resourceLabel, deps);
  }

  if (role === "theatre_admin") {
    return checkTheatreAdminAccess(user, theatreDoc, resourceLabel);
  }

  return {
    allowed: false,
    status: 403,
    message: "Forbidden: Administrative access required.",
  };
};

/**
 * Verify role-based permissions to manage a specific Theatre.
 * - Prefers route param over body identifiers.
 * - Rejects conflicting theatre / theatreId values in request body.
 * - Attaches req.targetTheatre for downstream controllers.
 */
export const verifyTheatreAccess = (theatreParamName = "theatreId") => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const role = req.user.role;
      const bodyTheatre = req.body?.theatre;
      const bodyTheatreId = req.body?.theatreId;

      if (
        bodyTheatre !== undefined &&
        bodyTheatreId !== undefined &&
        extractIdString(bodyTheatre) !== extractIdString(bodyTheatreId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Conflicting theatre and theatreId values in request body.",
        });
      }

      // Super Admin and legacy Admin have global access
      if (role === "super_admin" || role === "admin") {
        return next();
      }

      // Reject unauthorized roles immediately before querying DB
      if (!["city_admin", "theatre_admin"].includes(role)) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Administrative access required.",
        });
      }

      const theatreIdentifier =
        req.params?.[theatreParamName] ?? bodyTheatreId ?? bodyTheatre;

      if (!theatreIdentifier) {
        return res.status(400).json({
          success: false,
          message: "Missing theatre identifier in request.",
        });
      }

      const theatreDoc = await resolveTheatreDoc(theatreIdentifier);
      if (!theatreDoc) {
        return res.status(404).json({
          success: false,
          message: "Theatre not found.",
        });
      }

      const decision = await authorizeTheatreDoc(req.user, theatreDoc, "Theatre");
      if (!decision.allowed) {
        return res.status(decision.status).json({
          success: false,
          message: decision.message,
        });
      }

      req.targetTheatre = theatreDoc;
      return next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Verify role-based permissions to manage a specific Screen.
 * Always derives the owning theatre from the database Screen document,
 * never from untrusted request body fields.
 */
export const verifyScreenAccess = (screenParamName = "screenId") => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const role = req.user.role;
      if (role === "super_admin" || role === "admin") {
        return next();
      }

      if (!["city_admin", "theatre_admin"].includes(role)) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Administrative access required.",
        });
      }

      const screenId = extractIdString(
        req.params?.[screenParamName] ?? req.body?.screenId ?? req.body?.screen
      );
      if (!screenId || !isValidObjectIdString(screenId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid or missing screen ID.",
        });
      }

      const screenDoc = await Screen.findById(screenId).populate("theatre");
      if (!screenDoc) {
        return res.status(404).json({
          success: false,
          message: "Screen not found.",
        });
      }

      const theatreDoc = screenDoc.theatre;
      if (!theatreDoc) {
        return res.status(404).json({
          success: false,
          message: "Associated theatre for screen not found.",
        });
      }

      const decision = await authorizeTheatreDoc(req.user, theatreDoc, "Screen");
      if (!decision.allowed) {
        return res.status(decision.status).json({
          success: false,
          message: decision.message,
        });
      }

      req.targetScreen = screenDoc;
      req.targetTheatre = theatreDoc;
      return next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Verify role-based permissions to manage a specific Show.
 * Always derives the owning theatre from the database Show document.
 */
export const verifyShowAccess = (showParamName = "id") => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const role = req.user.role;
      if (role === "super_admin" || role === "admin") {
        return next();
      }

      if (!["city_admin", "theatre_admin"].includes(role)) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Administrative access required.",
        });
      }

      const showId = extractIdString(req.params?.[showParamName]);
      if (!showId || !isValidObjectIdString(showId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid or missing show schedule ID.",
        });
      }

      const showDoc = await Show.findById(showId).populate("theatre");
      if (!showDoc) {
        return res.status(404).json({
          success: false,
          message: "Showtime schedule not found.",
        });
      }

      const theatreDoc = showDoc.theatre;
      if (!theatreDoc) {
        return res.status(404).json({
          success: false,
          message: "Associated theatre for show not found.",
        });
      }

      const decision = await authorizeTheatreDoc(req.user, theatreDoc, "Show");
      if (!decision.allowed) {
        return res.status(decision.status).json({
          success: false,
          message: decision.message,
        });
      }

      req.targetShow = showDoc;
      req.targetTheatre = theatreDoc;
      return next();
    } catch (error) {
      next(error);
    }
  };
};
