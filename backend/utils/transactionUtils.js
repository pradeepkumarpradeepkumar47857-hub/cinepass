import mongoose from "mongoose";
import Screen from "../models/Screen.js";
import Show from "../models/Show.js";

export const DEFAULT_MAX_TX_RETRIES = 5;

export class ScheduleTransactionError extends Error {
  constructor(statusCode, message, extra = {}) {
    super(message);
    this.name = "ScheduleTransactionError";
    this.statusCode = statusCode;
    Object.assign(this, extra);
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const hasErrorLabel = (error, label) => {
  if (!error) return false;
  if (typeof error.hasErrorLabel === "function") {
    return error.hasErrorLabel(label);
  }
  return Array.isArray(error.errorLabels) && error.errorLabels.includes(label);
};

export const isTransientTransactionError = (error) => {
  if (!error) return false;
  return (
    hasErrorLabel(error, "TransientTransactionError") ||
    error.code === 112 || // WriteConflict
    error.codeName === "WriteConflict"
  );
};

export const isUnknownCommitResultError = (error) => {
  if (!error) return false;
  return hasErrorLabel(error, "UnknownTransactionCommitResult");
};

export const isTransactionUnsupportedError = (error) => {
  if (!error) return false;
  const msg = String(error.message || "");
  return (
    error.code === 20 || // IllegalOperation
    /Transaction numbers are only allowed|replica set member or mongos|does not support retryable writes|transactions are not supported/i.test(
      msg
    )
  );
};

const commitTransactionWithBoundedRetry = async (
  session,
  { maxRetries, sleepFn }
) => {
  for (let commitAttempt = 1; commitAttempt <= maxRetries; commitAttempt++) {
    try {
      await session.commitTransaction();
      return;
    } catch (error) {
      if (isUnknownCommitResultError(error) && commitAttempt < maxRetries) {
        await sleepFn(25 * commitAttempt + Math.floor(Math.random() * 25));
        continue;
      }
      throw error;
    }
  }
};

/**
 * Execute an operation inside a MongoDB multi-document transaction while
 * holding an exclusive per-screen write lock via atomic scheduleVersion bump.
 *
 * Locking Strategy:
 * - Screen IDs are deduplicated and sorted lexicographically to prevent
 *   AB-BA deadlocks when moving a show between two screens.
 * - Updating the Screen document forces a WiredTiger write-write conflict
 *   between concurrent transactions targeting the same screen, eliminating
 *   snapshot-isolation phantom reads on overlapping showtime inserts/updates.
 * - Different screens lock distinct documents and proceed in full parallel.
 * - NEVER falls back to an unprotected write if transactions are unavailable.
 */
export const runWithScreenScheduleLock = async ({
  screenIds = [],
  operation,
  maxRetries = DEFAULT_MAX_TX_RETRIES,
  mongooseLib = mongoose,
  ScreenModel = Screen,
  sleepFn = defaultSleep,
}) => {
  if (mongooseLib.connection.readyState !== 1) {
    throw new ScheduleTransactionError(
      503,
      "Database unavailable. Concurrency-safe scheduling requires an active MongoDB replica-set connection. No changes were saved."
    );
  }

  const normalizedIds = [
    ...new Set(
      screenIds
        .filter(Boolean)
        .map((id) => id.toString().trim())
    ),
  ].sort();

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const session = await mongooseLib.startSession();
    try {
      session.startTransaction({
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      });

      const lockedScreens = new Map();
      for (const screenId of normalizedIds) {
        const lockedScreen = await ScreenModel.findByIdAndUpdate(
          screenId,
          { $inc: { scheduleVersion: 1 } },
          { new: true, session }
        );

        if (!lockedScreen) {
          throw new ScheduleTransactionError(404, "Screen not found.");
        }

        lockedScreens.set(screenId, lockedScreen);
      }

      const result = await operation({ session, lockedScreens });

      await commitTransactionWithBoundedRetry(session, { maxRetries, sleepFn });
      return result;
    } catch (error) {
      if (typeof session.inTransaction === "function" && session.inTransaction()) {
        try {
          await session.abortTransaction();
        } catch {
          // Preserve original error
        }
      }

      // Application errors (400, 404, 409, 503) abort cleanly and are never retried
      if (error.statusCode) {
        throw error;
      }

      // Fail closed if MongoDB deployment cannot execute ACID transactions
      if (isTransactionUnsupportedError(error)) {
        throw new ScheduleTransactionError(
          503,
          "Concurrency-safe scheduling cannot be guaranteed because the connected MongoDB deployment does not support multi-document transactions. No changes were saved."
        );
      }

      // Retry only transient write conflicts up to bounded maxRetries
      if (isTransientTransactionError(error)) {
        if (attempt < maxRetries) {
          await sleepFn(25 * attempt + Math.floor(Math.random() * 25));
          continue;
        }
        throw new ScheduleTransactionError(
          409,
          "Unable to complete scheduling due to concurrent updates on this screen. Please retry."
        );
      }

      throw error;
    } finally {
      await session.endSession();
    }
  }
};

/**
 * Execute a seat-lock or booking-confirmation operation inside a MongoDB
 * transaction while holding an exclusive per-show write lock via atomic
 * lockVersion increment. Eliminates concurrent double-lock and double-book
 * phantom reads. NEVER falls back to an unprotected write.
 */
export const runWithShowLock = async ({
  showId,
  operation,
  maxRetries = DEFAULT_MAX_TX_RETRIES,
  mongooseLib = mongoose,
  ShowModel = Show,
  sleepFn = defaultSleep,
}) => {
  if (mongooseLib.connection.readyState !== 1) {
    throw new ScheduleTransactionError(
      503,
      "Database unavailable. Seat reservation requires an active MongoDB replica-set connection."
    );
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const session = await mongooseLib.startSession();
    try {
      session.startTransaction({
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      });

      const lockedShow = await ShowModel.findByIdAndUpdate(
        showId,
        { $inc: { lockVersion: 1 } },
        { new: true, session }
      );

      if (!lockedShow) {
        throw new ScheduleTransactionError(404, "Showtime schedule not found.");
      }

      const result = await operation({ session, lockedShow });

      await commitTransactionWithBoundedRetry(session, { maxRetries, sleepFn });
      return result;
    } catch (error) {
      if (typeof session.inTransaction === "function" && session.inTransaction()) {
        try {
          await session.abortTransaction();
        } catch {
          // Preserve original error
        }
      }

      if (error.statusCode) {
        throw error;
      }

      if (isTransactionUnsupportedError(error)) {
        throw new ScheduleTransactionError(
          503,
          "Safe seat reservation cannot be guaranteed because the connected MongoDB deployment does not support multi-document transactions."
        );
      }

      if (isTransientTransactionError(error)) {
        if (attempt < maxRetries) {
          await sleepFn(25 * attempt + Math.floor(Math.random() * 25));
          continue;
        }
        throw new ScheduleTransactionError(
          409,
          "High traffic on this show. Please try selecting your seats again."
        );
      }

      throw error;
    } finally {
      await session.endSession();
    }
  }
};
