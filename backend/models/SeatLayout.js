import mongoose from "mongoose";

const seatItemSchema = new mongoose.Schema(
  {
    seatNumber: {
      type: String,
      required: [true, "Seat number / identifier is required"],
      trim: true,
    },
    colIndex: {
      type: Number,
      required: [true, "Column index is required"],
      min: [1, "Column index must be at least 1"],
    },
    rowIndex: {
      type: Number,
      required: [true, "Row index is required"],
      min: [1, "Row index must be at least 1"],
    },
    type: {
      type: String,
      enum: ["seat", "aisle", "space", "pillar"],
      default: "seat",
    },
    category: {
      type: String,
      default: "Regular",
      trim: true,
    },
    status: {
      type: String,
      enum: ["active", "blocked", "maintenance"],
      default: "active",
    },
    isAccessible: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const rowSchema = new mongoose.Schema(
  {
    rowLabel: {
      type: String,
      required: [true, "Row label is required"],
      trim: true,
    },
    rowIndex: {
      type: Number,
      required: true,
      min: 1,
    },
    category: {
      type: String,
      default: "Regular",
      trim: true,
    },
    priceTier: {
      type: String,
      enum: ["regular", "premium", "recliner", "vip", "standard"],
      default: "regular",
    },
    seats: [seatItemSchema],
  },
  { _id: false }
);

const seatLayoutSchema = new mongoose.Schema(
  {
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      required: [true, "Screen reference is required"],
      unique: true,
      index: true,
    },
    totalRows: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalColumns: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalSeats: {
      type: Number,
      default: 0,
      min: 0,
    },
    rows: [rowSchema],
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    currentVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SeatLayoutVersion",
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for screenId getter/setter compatibility
seatLayoutSchema.virtual("screenId")
  .get(function () {
    return this.screen;
  })
  .set(function (val) {
    this.screen = val;
  });

const SeatLayout =
  mongoose.models.SeatLayout ||
  mongoose.model("SeatLayout", seatLayoutSchema);

export default SeatLayout;
