import mongoose from "mongoose";

const screenSchema = new mongoose.Schema(
  {
    theatre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theatre",
      required: [true, "Theatre reference is required"],
      index: true,
    },
    screenNumber: {
      type: Number,
      required: [true, "Screen number is required"],
      min: [1, "Screen number must be at least 1"],
    },
    screenName: {
      type: String,
      required: [true, "Screen name is required"],
      trim: true,
    },
    screenType: {
      type: String,
      default: "Standard",
      trim: true,
    },
    soundFormat: {
      type: String,
      default: "Dolby 7.1",
      trim: true,
    },
    projectionType: {
      type: String,
      default: "2K Digital",
      trim: true,
    },
    capacity: {
      type: Number,
      default: 0,
      min: [0, "Capacity cannot be negative"],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    scheduleVersion: {
      type: Number,
      default: 0,
      min: [0, "Schedule version cannot be negative"],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for theatreId getter/setter compatibility
screenSchema.virtual("theatreId")
  .get(function () {
    return this.theatre;
  })
  .set(function (val) {
    this.theatre = val;
  });

// Compound unique index: Each screen number must be unique within a theatre
screenSchema.index({ theatre: 1, screenNumber: 1 }, { unique: true });
screenSchema.index({ theatre: 1, isActive: 1 });

const Screen = mongoose.models.Screen || mongoose.model("Screen", screenSchema);

export default Screen;

