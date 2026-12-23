import {
  getAdminStats,
  getAllBookings as storeGetAllBookings,
  getAllCustomers as storeGetAllCustomers,
  cancelBooking as storeCancelBooking,
  getBookingById as storeGetBookingById,
} from "../services/storageService.js";

// @desc    Get comprehensive Admin Dashboard metrics and stats
// @route   GET /api/admin/stats
// @access  Private/Admin
export const getDashboardStats = async (req, res, next) => {
  try {
    const data = await getAdminStats();
    res.status(200).json({
      success: true,
      stats: data.stats,
      recentBookings: data.recentBookings,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all bookings with filters for Admin
// @route   GET /api/admin/bookings
// @access  Private/Admin
export const getAllBookings = async (req, res, next) => {
  try {
    const { movie, date, paymentStatus, bookingStatus, search } = req.query;
    const bookings = await storeGetAllBookings({
      movie,
      date,
      paymentStatus,
      bookingStatus,
      search,
    });

    res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all registered customers
// @route   GET /api/admin/customers
// @access  Private/Admin
export const getAllCustomers = async (req, res, next) => {
  try {
    const customers = await storeGetAllCustomers();
    res.status(200).json({
      success: true,
      count: customers.length,
      customers,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel booking by Admin
// @route   PUT /api/admin/bookings/:id/cancel
// @access  Private/Admin
export const adminCancelBooking = async (req, res, next) => {
  try {
    const booking = await storeGetBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking record not found." });
    }

    const updated = await storeCancelBooking(req.params.id);

    res.status(200).json({
      success: true,
      message: "Booking successfully cancelled by Admin. Seats liberated.",
      booking: updated,
    });
  } catch (error) {
    next(error);
  }
};
