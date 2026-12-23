import jwt from "jsonwebtoken";
import { findUserById } from "../services/storageService.js";

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Access denied. Authentication token missing.",
    });
  }

  try {
    const secret =
      process.env.JWT_SECRET ||
      "cinepass_super_secure_jwt_token_secret_key_2026_final_year_project";
    const decoded = jwt.verify(token, secret);

    const user = await findUserById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User session not found or account no longer exists.",
      });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message:
        error.name === "TokenExpiredError"
          ? "Session expired. Please log in again."
          : "Invalid authentication token.",
    });
  }
};

/**
 * Optional auth middleware for public endpoints (e.g. seat map) that personalize
 * responses when a valid Bearer token is provided without blocking guests.
 */
export const optionalProtect = async (req, res, next) => {
  try {
    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      const token = req.headers.authorization.split(" ")[1];
      if (token) {
        const secret =
          process.env.JWT_SECRET ||
          "cinepass_super_secure_jwt_token_secret_key_2026_final_year_project";
        const decoded = jwt.verify(token, secret);
        const user = await findUserById(decoded.id);
        if (user) {
          req.user = user;
        }
      }
    }
  } catch {
    // Ignore invalid/expired token for optional auth endpoints
  }
  next();
};

export const authorizeAdmin = (req, res, next) => {
  if (!req.user || !["admin", "super_admin"].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Admin privileges required to access this resource.",
    });
  }
  next();
};

export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Role '${req.user?.role}' is not authorized to access this resource.`,
      });
    }
    next();
  };
};
