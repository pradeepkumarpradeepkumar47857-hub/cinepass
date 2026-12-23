import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters long"],
    },
    role: {
      type: String,
      enum: ["customer", "admin", "super_admin", "city_admin", "theatre_admin"],
      default: "customer",
    },
    city: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
    },
    theatre: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theatre",
      default: null,
    },
    phone: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual getters/setters for cityId and theatreId
userSchema.virtual("cityId")
  .get(function () {
    return this.city;
  })
  .set(function (val) {
    this.city = val;
  });

userSchema.virtual("theatreId")
  .get(function () {
    return this.theatre;
  })
  .set(function (val) {
    this.theatre = val;
  });

// Safe indexes for role-based scoping
userSchema.index({ role: 1 });
userSchema.index({ theatre: 1 }, { sparse: true });
userSchema.index({ city: 1 }, { sparse: true });

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
