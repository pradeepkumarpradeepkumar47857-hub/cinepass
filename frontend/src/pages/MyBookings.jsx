import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import { cancelBooking, getMyBookings } from "../api/client";

function MyBookings() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingId, setCancellingId] = useState("");

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMyBookings();
      setBookings(data?.bookings || []);
    } catch (err) {
      if (err.status === 401) {
        navigate("/", {
          state: { returnTo: "/my-bookings", notice: "Please sign in to view your bookings." },
        });
        return;
      }
      setError(err.message || "Failed to load your booking history.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleCancel = async (booking) => {
    const id = booking.bookingId || booking._id;
    if (!id) return;
    if (!window.confirm(`Cancel booking ${booking.bookingId} and release your seats?`)) return;
    setCancellingId(id);
    setError("");
    try {
      await cancelBooking(id);
      await loadBookings();
    } catch (err) {
      setError(err.message || "Unable to cancel booking.");
    } finally {
      setCancellingId("");
    }
  };

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
          <div>
            <h2 className="fw-bold text-white mb-1">
              <i className="bi bi-ticket-perforated text-danger me-2"></i>
              My Bookings
            </h2>
            <p className="text-secondary small mb-0">
              View your confirmed tickets, QR gate codes, and booking history.
            </p>
          </div>
          <button onClick={loadBookings} className="btn btn-cinema-outline btn-sm px-3">
            <i className="bi bi-arrow-clockwise me-1"></i> Refresh
          </button>
        </div>

        {error && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center mb-4">
            <span>
              <i className="bi bi-exclamation-triangle me-2"></i>
              {error}
            </span>
            <button onClick={loadBookings} className="btn btn-sm btn-outline-light">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-danger mb-3" role="status"></div>
            <p className="text-secondary">Loading your CinePass tickets...</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-ticket display-4 text-secondary d-block mb-3"></i>
            <h4 className="text-white mb-2">No Bookings Yet</h4>
            <p className="text-secondary mb-4">
              Your booked movie tickets will appear here once you confirm a reservation.
            </p>
            <Link to="/home" className="btn btn-cinema px-4">
              Browse Movies
            </Link>
          </div>
        ) : (
          <div className="row g-4">
            {bookings.map((b) => {
              const id = b.bookingId || b._id;
              const isConfirmed = String(b.bookingStatus || "").toLowerCase() === "confirmed";
              return (
                <div key={id} className="col-12 col-lg-6">
                  <div className="glass-card p-4 h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex justify-content-between align-items-start mb-3 gap-2">
                        <div>
                          <span className="badge bg-danger me-2">{b.bookingId}</span>
                          <span
                            className={`badge ${
                              isConfirmed ? "bg-success" : "bg-secondary"
                            }`}
                          >
                            {String(b.bookingStatus || "confirmed").toUpperCase()}
                          </span>
                        </div>
                        <span className="fw-bold fs-5 text-white">₹{b.totalAmount}</span>
                      </div>

                      <h5 className="fw-bold text-white mb-1">{b.movieTitle}</h5>
                      <p className="text-secondary small mb-2">
                        <i className="bi bi-geo-alt text-danger me-1"></i>
                        {b.theatreName} • {b.screenName || "Screen 1"}
                      </p>
                      <p className="text-warning small fw-semibold mb-2">
                        <i className="bi bi-calendar-event me-1"></i>
                        {b.showDate} @ {b.showTime}
                      </p>
                      <p className="text-info small mb-3">
                        <i className="bi bi-grid-3x3-gap me-1"></i>
                        Seats: {Array.isArray(b.seats) ? b.seats.join(", ") : "-"}
                      </p>
                    </div>

                    <div className="d-flex flex-wrap gap-2 pt-3 border-top border-secondary border-opacity-25">
                      <button
                        onClick={() => navigate("/summary", { state: { booking: b } })}
                        className="btn btn-cinema btn-sm px-3"
                      >
                        <i className="bi bi-qr-code me-1"></i> View Ticket
                      </button>
                      {isConfirmed && (
                        <button
                          onClick={() => handleCancel(b)}
                          disabled={cancellingId === id}
                          className="btn btn-outline-danger btn-sm px-3"
                        >
                          {cancellingId === id ? "Cancelling..." : "Cancel Booking"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default MyBookings;
