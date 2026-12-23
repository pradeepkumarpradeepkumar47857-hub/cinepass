import "dotenv/config";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import connectDB, { getDbStatus } from "./config/db.js";
import seedDatabase from "./utils/seedData.js";
import { initLocalData } from "./services/storageService.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";

// Routes
import authRoutes from "./routes/authRoutes.js";
import movieRoutes from "./routes/movieRoutes.js";
import theatreRoutes from "./routes/theatreRoutes.js";
import showRoutes from "./routes/showRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import screenRoutes from "./routes/screenRoutes.js";

dotenv.config();

const app = express();

// Middleware
const normalizeOrigin = (value = "") =>
  String(value).trim().replace(/\/+$/, "").toLowerCase();

const DEFAULT_PRODUCTION_ORIGINS = [
  "https://cinepass-delta.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

const configuredOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = new Set([
  ...DEFAULT_PRODUCTION_ORIGINS.map(normalizeOrigin),
  ...configuredOrigins,
]);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow mobile apps / curl (no origin) and all origins in non-production
    if (!origin || process.env.NODE_ENV !== "production") {
      return callback(null, true);
    }
    const normalized = normalizeOrigin(origin);
    if (
      allowedOrigins.has(normalized) ||
      /^https:\/\/cinepass(-[a-z0-9-]+)?\.vercel\.app$/i.test(normalized)
    ) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Health Check API
app.get("/api/health", (req, res) => {
  const database = getDbStatus();
  res.status(200).json({
    status: database.connected ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    service: "CinePass Ticket Booking Platform API",
    database,
  });
});

// Mount Routes
app.use("/api/auth", authRoutes);
app.use("/api/movies", movieRoutes);
app.use("/api/theatres", theatreRoutes);
app.use("/api/shows", showRoutes);
app.use("/api/screens", screenRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/admin", adminRoutes);

// Error Handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

// Initialize Server with Dual MongoDB Atlas & Offline-Resilient Persistence
const startServer = async () => {
  try {
    // 1. Initialize local persistent store immediately so server is 100% operational in milliseconds
    await initLocalData();

    // 2. Attempt MongoDB Atlas / local connection asynchronously without blocking server start
    connectDB()
      .then(async (conn) => {
        if (conn) {
          await seedDatabase();
        }
      })
      .catch((err) => {
        console.warn(`[MongoDB Startup Notice]: ${err.message}`);
      });

    app.listen(PORT, () => {
      console.log(`===============================================`);
      console.log(`🚀 CinePass Backend Running on Port: ${PORT}`);
      console.log(`🌐 Health Check: http://localhost:${PORT}/api/health`);
      console.log(`===============================================`);
    });
  } catch (error) {
    console.error(`Failed to start server: ${error.message}`);
    process.exit(1);
  }
};

startServer();
