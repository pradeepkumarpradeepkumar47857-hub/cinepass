import mongoose from "mongoose";

let lastConnectionError = null;
let listenersAttached = false;

const sanitizeErrorMessage = (msg = "") =>
  String(msg).replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, "mongodb$1://<credentials>@");

const attachListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("connected", () => {
    lastConnectionError = null;
  });

  mongoose.connection.on("disconnected", () => {
    if (!lastConnectionError) {
      lastConnectionError = "MongoDB connection disconnected.";
    }
  });

  mongoose.connection.on("error", (err) => {
    lastConnectionError = sanitizeErrorMessage(err?.message || "MongoDB connection error");
  });
};

export const getDbStatus = () => {
  const readyState = mongoose.connection.readyState;
  const connected = readyState === 1;
  return {
    connected,
    readyState,
    mode: connected ? "mongodb" : "disconnected",
    host: connected ? mongoose.connection.host : null,
    name: connected ? mongoose.connection.name : null,
    lastError: connected ? null : lastConnectionError,
  };
};

export const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  attachListeners();

  const rawUri = process.env.MONGODB_URI || process.env.MONGO_URI || "";
  const uri = rawUri.trim() || "mongodb://127.0.0.1:27017/cinepass";

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
      family: 4,
    });
    lastConnectionError = null;
    console.log(`[MongoDB Connected]: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    lastConnectionError = sanitizeErrorMessage(err?.message || "Unknown MongoDB error");
    console.error(`[MongoDB Connection Error]: ${lastConnectionError}`);
    if (lastConnectionError.includes("ENOTFOUND") || lastConnectionError.includes("querySrv")) {
      console.warn(
        ">> Atlas DNS lookup failed. Verify that your cluster is active in MongoDB Atlas and copy the current MONGODB_URI into backend/.env."
      );
    } else {
      console.warn(
        ">> Notice: Please configure your MONGODB_URI in backend/.env for persistent cloud storage on MongoDB Atlas."
      );
    }
    return null;
  }
};

export default connectDB;
