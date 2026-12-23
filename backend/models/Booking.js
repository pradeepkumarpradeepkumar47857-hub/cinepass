import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    bookingId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    customerName: {
      type: String,
      required: true,
    },
    customerEmail: {
      type: String,
      required: true,
    },
    customerPhone: {
      type: String,
      default: "",
    },
    movie: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Movie",
      required: true,
    },
    movieTitle: {
      type: String,
      required: true,
    },
    movieImage: {
      type: String,
      default: "",
    },
    theatre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theatre",
      required: true,
    },
    theatreName: {
      type: String,
      required: true,
    },
    theatreLocation: {
      type: String,
      default: "",
    },
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
    },
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      default: null,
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
    screenName: {
      type: String,
      default: "Audi 1",
    },
    showDate: {
      type: String,
      required: true,
    },
    showTime: {
      type: String,
      required: true,
    },
    seats: {
      type: [String],
      required: true,
      validate: [v => Array.isArray(v) && v.length > 0, "At least one seat must be selected"],
    },
    seatSnapshots: [
      {
        _id: false,
        seatNumber: { type: String },
        rowLabel: { type: String },
        rowIndex: { type: Number },
        colIndex: { type: Number },
        category: { type: String },
        priceTier: { type: String },
        unitPrice: { type: Number },
      },
    ],
    seatCategory: {
      type: String,
      default: "Premium / Regular",
    },
    ticketPrice: {
      type: Number,
      required: true,
    },
    subtotal: {
      type: Number,
      required: true,
    },
    convenienceFee: {
      type: Number,
      default: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
    },
    paymentMethod: {
      type: String,
      enum: ["UPI", "CARD", "NETBANKING", "TEST_MODE"],
      default: "UPI",
    },
    paymentStatus: {
      type: String,
      enum: ["completed", "pending", "failed"],
      default: "completed",
    },
    paymentTransactionId: {
      type: String,
      default: "",
    },
    bookingStatus: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
    },
    qrData: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const Booking = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);

export default Booking;
