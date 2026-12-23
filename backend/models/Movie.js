import mongoose from "mongoose";

const movieSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Movie title is required"],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, "Movie slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    image: {
      type: String,
      required: true,
    },
    backdrop: {
      type: String,
      default: "",
    },
    tagline: {
      type: String,
      default: "",
    },
    rating: {
      type: String,
      default: "8.5 / 10",
    },
    genre: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      default: "Tamil",
    },
    duration: {
      type: String,
      default: "2h 30m",
    },
    price: {
      type: Number,
      default: 180,
    },
    description: {
      type: String,
      required: true,
    },
    cast: [
      {
        name: String,
        role: String,
      },
    ],
    status: {
      type: String,
      enum: ["now_showing", "coming_soon"],
      default: "now_showing",
    },
    releaseDate: {
      type: String,
      default: "Now Showing",
    },
    isTrending: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const Movie = mongoose.models.Movie || mongoose.model("Movie", movieSchema);

export default Movie;
