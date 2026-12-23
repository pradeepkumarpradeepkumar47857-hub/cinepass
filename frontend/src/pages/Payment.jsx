import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { confirmBooking, releaseSeats } from "../api/client";

function formatCountdown(seconds) {
  const safe = Math.max(0, seconds);
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function Payment() {
  const location = useLocation();
  const navigate = useNavigate();

  const order = location.state || null;
  const showId = order?.showId || "";

  const [paymentMethod, setPaymentMethod] = useState("test_mode");
  const [upiId, setUpiId] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [lockExpired, setLockExpired] = useState(false);

  const expiresAtMs = useMemo(() => {
    if (!order?.expiresAt) return 0;
    const ms = new Date(order.expiresAt).getTime();
    return isNaN(ms) ? 0 : ms;
  }, [order?.expiresAt]);

  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!expiresAtMs) return 0;
    return Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
  });

  const handleReleaseAndReturn = useCallback(async () => {
    if (showId) {
      try {
        await releaseSeats(showId);
      } catch {
        // Ignore release errors when navigating back
      }
    }
    navigate("/showtime", {
      state: { movie: order?.movie, theatre: order?.theatre },
    });
  }, [showId, navigate, order?.movie, order?.theatre]);

  useEffect(() => {
    if (!expiresAtMs) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        setLockExpired(true);
        if (showId) {
          releaseSeats(showId).catch(() => {});
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAtMs, showId]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map();
    for (const snap of order?.seatSnapshots || []) {
      const key = `${snap.category}-${snap.unitPrice}`;
      if (!map.has(key)) {
        map.set(key, {
          category: snap.category,
          unitPrice: snap.unitPrice,
          count: 0,
          subtotal: 0,
        });
      }
      const entry = map.get(key);
      entry.count += 1;
      entry.subtotal += snap.unitPrice;
    }
    return [...map.values()];
  }, [order?.seatSnapshots]);

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!order || !showId || lockExpired) return;
    setError("");
    setIsProcessing(true);

    try {
      const result = await confirmBooking({
        showId,
        seats: order.seats,
        paymentMethod: paymentMethod.toUpperCase(),
      });
      navigate("/summary", {
        state: {
          booking: result.booking,
        },
        replace: true,
      });
    } catch (err) {
      setError(err.message || "Payment confirmation failed. Please try again.");
      if (err.status === 409) {
        setLockExpired(true);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  if (!order || !showId) {
    return (
      <div className="app-container">
        <Navbar />
        <div className="container py-5 text-center">
          <div className="glass-card p-5">
            <h4 className="text-white mb-2">No Active Seat Reservation</h4>
            <p className="text-secondary mb-4">Please select a showtime and seats to continue.</p>
            <Link to="/showtime" className="btn btn-cinema px-4">
              Browse Showtimes
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
          <nav aria-label="breadcrumb">
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <Link to="/home" className="text-danger text-decoration-none">
                  Home
                </Link>
              </li>
              <li className="breadcrumb-item active text-light" aria-current="page">
                Payment
              </li>
            </ol>
          </nav>

          {expiresAtMs > 0 && (
            <div className={`countdown-pill ${secondsLeft <= 60 ? "urgent" : ""}`}>
              <i className="bi bi-stopwatch me-2"></i>
              {lockExpired ? "HOLD EXPIRED" : `Seats held: ${formatCountdown(secondsLeft)}`}
            </div>
          )}
        </div>

        {lockExpired && (
          <div className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
            <span>
              <i className="bi bi-hourglass-bottom me-2"></i>
              Your seat reservation has expired and the seats have been released.
            </span>
            <button onClick={handleReleaseAndReturn} className="btn btn-sm btn-light fw-semibold">
              Back to Showtimes
            </button>
          </div>
        )}

        {error && !lockExpired && (
          <div className="alert alert-danger mb-4">
            <i className="bi bi-exclamation-triangle me-2"></i>
            {error}
          </div>
        )}

        <div className="row g-4">
          <div className="col-12 col-lg-7">
            <div className="glass-card p-4 p-md-5">
              <h3 className="fw-bold text-white mb-4">
                <i className="bi bi-shield-lock me-2 text-danger"></i> Secure Payment
              </h3>

              <div className="btn-group w-100 mb-4" role="group">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("test_mode")}
                  className={`btn py-2.5 ${
                    paymentMethod === "test_mode" ? "btn-danger fw-semibold" : "btn-dark border-secondary"
                  }`}
                >
                  <i className="bi bi-patch-check me-2"></i> Test Mode
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("upi")}
                  className={`btn py-2.5 ${
                    paymentMethod === "upi" ? "btn-danger fw-semibold" : "btn-dark border-secondary"
                  }`}
                >
                  <i className="bi bi-qr-code me-2"></i> UPI / GPay
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("card")}
                  className={`btn py-2.5 ${
                    paymentMethod === "card" ? "btn-danger fw-semibold" : "btn-dark border-secondary"
                  }`}
                >
                  <i className="bi bi-credit-card-2-front me-2"></i> Card
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("netbanking")}
                  className={`btn py-2.5 ${
                    paymentMethod === "netbanking" ? "btn-danger fw-semibold" : "btn-dark border-secondary"
                  }`}
                >
                  <i className="bi bi-bank me-2"></i> Net Banking
                </button>
              </div>

              <form onSubmit={handlePaymentSubmit}>
                {paymentMethod === "test_mode" && (
                  <div className="alert alert-info py-3 small mb-4">
                    <i className="bi bi-info-circle me-2"></i>
                    <strong>Sandbox Test Mode:</strong> Simulates instant payment confirmation without charging a real card or UPI account.
                  </div>
                )}
                {paymentMethod === "upi" && (
                  <div className="mb-4">
                    <label className="form-label text-light small fw-medium">Enter UPI ID</label>
                    <div className="input-group">
                      <span className="input-group-text bg-dark border-secondary text-secondary">
                        <i className="bi bi-phone"></i>
                      </span>
                      <input
                        type="text"
                        className="form-control cinema-input"
                        placeholder="username@okaxis or Google Pay ID"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}

                {paymentMethod === "card" && (
                  <div>
                    <div className="mb-3">
                      <label className="form-label text-light small fw-medium">Card Number</label>
                      <input
                        type="text"
                        className="form-control cinema-input"
                        placeholder="1234 5678 9012 3456"
                        maxLength="19"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        required
                      />
                    </div>
                    <div className="row g-3 mb-4">
                      <div className="col-6">
                        <label className="form-label text-light small fw-medium">Expiry Date</label>
                        <input
                          type="text"
                          className="form-control cinema-input"
                          placeholder="MM/YY"
                          maxLength="5"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          required
                        />
                      </div>
                      <div className="col-6">
                        <label className="form-label text-light small fw-medium">CVV</label>
                        <input
                          type="password"
                          className="form-control cinema-input"
                          placeholder="123"
                          maxLength="4"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === "netbanking" && (
                  <div className="mb-4">
                    <label className="form-label text-light small fw-medium">Select Popular Bank</label>
                    <select className="form-select cinema-input py-2">
                      <option value="hdfc">HDFC Bank</option>
                      <option value="icici">ICICI Bank</option>
                      <option value="sbi">State Bank of India</option>
                      <option value="axis">Axis Bank</option>
                    </select>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isProcessing || lockExpired}
                  className="btn btn-cinema w-100 py-3 fs-6 mb-3"
                >
                  {isProcessing ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Confirming Booking...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check-circle me-2"></i> Pay ₹{order.totalPrice} Now
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleReleaseAndReturn}
                  className="btn btn-cinema-outline w-100 py-2 small"
                >
                  Cancel &amp; Release Seats
                </button>
              </form>
            </div>
          </div>

          <div className="col-12 col-lg-5">
            <div className="glass-card p-4">
              <h4 className="fw-bold text-white mb-4 border-bottom border-secondary border-opacity-25 pb-3">
                <i className="bi bi-film me-2 text-danger"></i> Order Summary
              </h4>

              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="text-secondary">Movie</span>
                <span className="fw-bold text-white">{order.movie?.title || order.movie?.name || "Movie"}</span>
              </div>

              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="text-secondary">Theatre</span>
                <span className="fw-semibold text-white">{order.theatre?.name || "Theatre"}</span>
              </div>

              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="text-secondary">Screen</span>
                <span className="fw-semibold text-info">{order.screenName || "Screen 1"}</span>
              </div>

              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="text-secondary">Show Date &amp; Time</span>
                <span className="fw-semibold text-warning">
                  {order.date} @ {order.showTime}
                </span>
              </div>

              <div className="d-flex justify-content-between align-items-center mb-3">
                <span className="text-secondary">Seats</span>
                <span className="badge bg-success fs-6 px-3 py-1">
                  {Array.isArray(order.seats) ? order.seats.join(", ") : order.seats}
                </span>
              </div>

              {categoryBreakdown.length > 0 && (
                <div className="border-top border-secondary border-opacity-25 pt-3 mt-3">
                  <small className="text-secondary d-block mb-2">Price Breakdown</small>
                  {categoryBreakdown.map((item) => (
                    <div
                      key={`${item.category}-${item.unitPrice}`}
                      className="d-flex justify-content-between small text-light mb-1"
                    >
                      <span>
                        {item.category} &times; {item.count} (₹{item.unitPrice})
                      </span>
                      <span>₹{item.subtotal}</span>
                    </div>
                  ))}
                </div>
              )}

              <hr className="border-secondary border-opacity-25 my-4" />

              <div className="d-flex justify-content-between align-items-center">
                <span className="fs-5 text-white fw-bold">Total Pay Amount</span>
                <span className="fs-3 text-danger fw-bold">₹{order.totalPrice}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Payment;
