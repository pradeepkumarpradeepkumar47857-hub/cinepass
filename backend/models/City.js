import mongoose from "mongoose";

const citySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "City name is required"],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, "City slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    state: {
      type: String,
      default: "Tamil Nadu",
      trim: true,
    },
    tier: {
      type: Number,
      enum: [1, 2, 3],
      default: 2,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

citySchema.index({ state: 1, isActive: 1 });

const City = mongoose.models.City || mongoose.model("City", citySchema);

export default City;
