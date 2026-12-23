import mongoose from "mongoose";

/**
 * Append-only immutable historical snapshot of a screen's seating layout.
 * Enables historical bookings to always reconstruct the exact seat map,
 * categories, coordinates, and accessibility flags active at booking time.
 */
const seatLayoutVersionSchema = new mongoose.Schema(
  {
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      required: true,
      index: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
    },
    totalRows: {
      type: Number,
      required: true,
      min: 0,
    },
    totalColumns: {
      type: Number,
      required: true,
      min: 0,
    },
    totalSeats: {
      type: Number,
      required: true,
      min: 0,
    },
    rows: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

seatLayoutVersionSchema.index({ screen: 1, version: 1 }, { unique: true });

const SeatLayoutVersion =
  mongoose.models.SeatLayoutVersion ||
  mongoose.model("SeatLayoutVersion", seatLayoutVersionSchema);

export default SeatLayoutVersion;
