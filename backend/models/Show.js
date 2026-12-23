import mongoose from "mongoose";

const showSchema = new mongoose.Schema(
  {
    movie: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Movie",
      required: true,
    },
    theatre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theatre",
      required: true,
    },
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      default: null,
    },
    showDate: {
      type: String,
      required: true,
    },
    showTime: {
      type: String,
      required: true,
    },
    screenName: {
      type: String,
      default: "Audi 1 (Dolby Atmos)",
    },
    screenType: {
      type: String,
      default: "4K Laser",
    },
    pricing: {
      regular: { type: Number, default: 180 },
      premium: { type: Number, default: 220 },
      recliner: { type: Number, default: 350 },
    },
    pricingTiers: [
      {
        category: { type: String, trim: true },
        price: { type: Number },
      },
    ],
    bookedSeats: {
      type: [String],
      default: [],
    },
    totalSeats: {
      type: Number,
      default: 40,
    },
    status: {
      type: String,
      enum: ["Available", "Fast Filling", "Almost Full", "Sold Out", "Cancelled"],
      default: "Available",
    },
    startDateTime: {
      type: Date,
      default: null,
    },
    endDateTime: {
      type: Date,
      default: null,
    },
    durationMinutes: {
      type: Number,
      default: null,
    },
    bufferMinutes: {
      type: Number,
      default: 20,
    },
    layoutVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SeatLayoutVersion",
      default: null,
    },
    layoutVersion: {
      type: Number,
      default: null,
    },
    lockVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for screenId getter/setter compatibility
showSchema.virtual("screenId")
  .get(function () {
    return this.screen;
  })
  .set(function (val) {
    this.screen = val;
  });

// Existing compound index to quickly find shows for a movie in a theatre on a date
showSchema.index({ movie: 1, theatre: 1, showDate: 1 });

// Non-destructive sparse index for shows linked to screens
showSchema.index({ screen: 1, showDate: 1, showTime: 1 }, { sparse: true });
showSchema.index({ screen: 1, startDateTime: 1, endDateTime: 1 }, { sparse: true });

const Show = mongoose.models.Show || mongoose.model("Show", showSchema);

export default Show;
