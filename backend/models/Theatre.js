import mongoose from "mongoose";

const theatreSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Theatre name is required"],
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    location: {
      type: String,
      required: true,
    },
    city: {
      type: String,
      default: "Chennai",
    },
    cityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
    },
    distance: {
      type: String,
      default: "2.5 km away",
    },
    amenities: {
      type: [String],
      default: ["4K Dolby Atmos", "Air Conditioned", "Snack Bar"],
    },
    screenType: {
      type: String,
      default: "IMAX 3D & 4K Laser",
    },
  },
  {
    timestamps: true,
  }
);

theatreSchema.index({ city: 1 });
theatreSchema.index({ cityId: 1 }, { sparse: true });

const Theatre = mongoose.models.Theatre || mongoose.model("Theatre", theatreSchema);

export default Theatre;
