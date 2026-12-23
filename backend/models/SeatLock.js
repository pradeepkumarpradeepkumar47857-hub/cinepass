import mongoose from "mongoose";

export const DEFAULT_LOCK_DURATION_MINUTES = (() => {
  const configured = Number(process.env.SEAT_LOCK_MINUTES);
  return Number.isFinite(configured) && configured >= 1 && configured <= 30
    ? Math.round(configured)
    : 8;
})();

export const MAX_SEATS_PER_BOOKING = 10;

const seatLockSchema = new mongoose.Schema(
  {
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    seats: {
      type: [String],
      required: true,
      validate: [
        (v) => Array.isArray(v) && v.length > 0 && v.length <= MAX_SEATS_PER_BOOKING,
        `You can lock between 1 and ${MAX_SEATS_PER_BOOKING} seats at a time.`,
      ],
    },
    lockedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// MongoDB native TTL index: automatically purges expired holds
seatLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
seatLockSchema.index({ show: 1, expiresAt: 1 });
seatLockSchema.index({ show: 1, user: 1 });

const SeatLock =
  mongoose.models.SeatLock || mongoose.model("SeatLock", seatLockSchema);

export default SeatLock;
