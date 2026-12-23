import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getSeatMap, lockSeats } from "../api/client";

function SeatSelection() {
  const location = useLocation();
  const navigate = useNavigate();

  const stateShow = location.state?.show || null;
  const showId = location.state?.showId || stateShow?._id || "";
  const fallbackMovie = location.state?.movie || { title: "Movie", name: "Movie" };
  const fallbackTheatre = location.state?.theatre || { name: "Theatre" };

  const [seatMapData, setSeatMapData] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocking, setIsLocking] = useState(false);
  const [error, setError] = useState("");
  const [conflictAlert, setConflictAlert] = useState("");

  const fetchMap = useCallback(async () => {
    if (!showId) {
      setError("No show selected. Please choose a showtime first.");
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const data = await getSeatMap(showId);
      setSeatMapData(data);
    } catch (err) {
      setError(err.message || "Unable to load live seat map.");
    } finally {
      setIsLoading(false);
    }
  }, [showId]);

  useEffect(() => {
    fetchMap();
  }, [fetchMap]);

  const maxSeats = seatMapData?.maxSeatsPerBooking || 10;
  const showInfo = seatMapData?.show || stateShow;
  const layout = seatMapData?.layout || null;
  const rows = layout?.rows || [];

  const seatPriceMap = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      for (const cell of row.seats || []) {
        if (cell.type === "seat") {
          map.set(cell.seatNumber, {
            price: Number(cell.unitPrice || row.price || 180),
            category: cell.category || row.category || "Standard",
          });
        }
      }
    }
    return map;
  }, [rows]);

  const handleSeatToggle = (cell) => {
    if (!cell || cell.type !== "seat") return;
    if (["booked", "locked", "maintenance", "blocked"].includes(cell.seatStatus)) return;
    setConflictAlert("");

    const seatId = cell.seatNumber;
    if (selectedSeats.includes(seatId)) {
      setSelectedSeats((prev) => prev.filter((s) => s !== seatId));
    } else {
      if (selectedSeats.length >= maxSeats) {
        setConflictAlert(`You can select at most ${maxSeats} seats per booking.`);
        return;
      }
      setSelectedSeats((prev) => [...prev, seatId]);
    }
  };

  const totalPrice = useMemo(() => {
    return selectedSeats.reduce(
      (sum, seatId) => sum + (seatPriceMap.get(seatId)?.price || 180),
      0
    );
  }, [selectedSeats, seatPriceMap]);

  const handleProceedToPayment = async () => {
    if (selectedSeats.length === 0) return;

    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/", {
        state: {
          returnTo: "/seat",
          returnState: location.state,
          notice: "Please sign in to hold your seats and complete payment.",
        },
      });
      return;
    }

    setIsLocking(true);
    setConflictAlert("");
    try {
      const lockRes = await lockSeats(showId, selectedSeats);
      navigate("/payment", {
        state: {
          showId,
          show: showInfo,
          movie: showInfo?.movie || fallbackMovie,
          theatre: showInfo?.theatre || fallbackTheatre,
          screenName: showInfo?.screen?.screenName || showInfo?.screenName || "Screen 1",
          date: showInfo?.showDate || location.state?.date || "Today",
          showTime: showInfo?.showTime || location.state?.showTime || "",
          seats: lockRes.seats,
          seatSnapshots: lockRes.seatSnapshots,
          subtotal: lockRes.subtotal,
          convenienceFee: lockRes.convenienceFee || 0,
          totalPrice: lockRes.totalAmount,
          expiresAt: lockRes.expiresAt,
          lockDurationMinutes: lockRes.lockDurationMinutes,
        },
      });
    } catch (err) {
      if (err.status === 401) {
        navigate("/", {
          state: {
            returnTo: "/seat",
            returnState: location.state,
            notice: "Your session expired. Please sign in again.",
          },
        });
        return;
      }
      setConflictAlert(err.message || "Could not lock selected seats. Please try again.");
      setSelectedSeats([]);
      await fetchMap();
    } finally {
      setIsLocking(false);
    }
  };

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <nav aria-label="breadcrumb" className="mb-3">
          <ol className="breadcrumb mb-1">
            <li className="breadcrumb-item">
              <Link to="/home" className="text-danger text-decoration-none">
                Home
              </Link>
            </li>
            <li className="breadcrumb-item">
              <Link to="/showtime" className="text-danger text-decoration-none">
                Showtimes
              </Link>
            </li>
            <li className="breadcrumb-item active text-light" aria-current="page">
              Select Seats
            </li>
          </ol>
        </nav>

        <div className="glass-card p-4 mb-4">
          <div className="row align-items-center">
            <div className="col-12 col-md-8">
              <h3 className="fw-bold text-white mb-1">
                {showInfo?.movie?.title || fallbackMovie.title || fallbackMovie.name}
              </h3>
              <p className="text-secondary mb-0">
                <span className="text-danger me-3">
                  <i className="bi bi-building me-1"></i>
                  {showInfo?.theatre?.name || fallbackTheatre.name}
                </span>
                <span className="text-light me-3">
                  <i className="bi bi-display me-1"></i>
                  {showInfo?.screen?.screenName || showInfo?.screenName || "Standard"}
                </span>
                <span className="text-info me-3">
                  <i className="bi bi-calendar-event me-1"></i>
                  {showInfo?.showDate || location.state?.date || ""}
                </span>
                <span className="text-warning">
                  <i className="bi bi-clock me-1"></i>
                  {showInfo?.showTime || location.state?.showTime || ""}
                </span>
              </p>
            </div>
            <div className="col-12 col-md-4 text-md-end mt-3 mt-md-0">
              <span className="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50 px-3 py-2">
                Step 3 of 4: Pick Seats
              </span>
            </div>
          </div>
        </div>

        {conflictAlert && (
          <div className="alert alert-warning d-flex align-items-center justify-content-between">
            <span>
              <i className="bi bi-exclamation-triangle me-2"></i>
              {conflictAlert}
            </span>
            <button
              type="button"
              className="btn-close btn-close-white"
              onClick={() => setConflictAlert("")}
            ></button>
          </div>
        )}

        {isLoading ? (
          <div className="glass-card p-5 text-center">
            <div className="spinner-border text-danger mb-3" role="status"></div>
            <p className="text-secondary mb-0">Loading live seating map...</p>
          </div>
        ) : error ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-exclamation-circle text-danger fs-1 mb-2 d-block"></i>
            <h5 className="text-white">Seat Map Unavailable</h5>
            <p className="text-secondary small">{error}</p>
            <Link to="/showtime" className="btn btn-cinema-outline px-4">
              Back to Showtimes
            </Link>
          </div>
        ) : (
          <div className="row g-4">
            <div className="col-12 col-lg-8">
              <div className="glass-card p-4 p-md-5 text-center">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <small className="text-secondary">
                    {layout?.availableSeats ?? 0} of {layout?.totalSeats ?? 0} seats available
                  </small>
                  <button
                    type="button"
                    onClick={fetchMap}
                    className="btn btn-sm btn-outline-secondary text-light"
                  >
                    <i className="bi bi-arrow-clockwise me-1"></i> Refresh
                  </button>
                </div>

                <div className="mb-5 px-3">
                  <div className="cinema-screen mb-2"></div>
                  <small className="text-secondary text-uppercase tracking-widest fw-bold">
                    All Eyes This Way &bull; SCREEN
                  </small>
                </div>

                <div className="w-100 overflow-x-auto mb-5 py-2">
                  <div className="d-flex flex-column gap-2 align-items-center mx-auto" style={{ minWidth: "max-content" }}>
                  {rows.map((row, rIdx) => {
                    const prevCat = rIdx > 0 ? rows[rIdx - 1].category : null;
                    const showHeader = row.category !== prevCat;
                    return (
                      <div key={`${row.rowLabel}-${row.rowIndex}`} className="w-100 d-flex flex-column align-items-center">
                        {showHeader && (
                          <div className="text-uppercase small fw-semibold text-info mt-3 mb-2 border-bottom border-secondary border-opacity-25 px-4 pb-1">
                            {row.category} &bull; ₹{row.price || 180}
                          </div>
                        )}
                        <div className="d-flex align-items-center gap-2">
                          <span className="fw-bold text-secondary me-2" style={{ width: "24px" }}>
                            {row.rowLabel}
                          </span>
                          {(row.seats || []).map((cell) => {
                            if (cell.type === "aisle" || cell.type === "space") {
                              return <div key={`${row.rowIndex}-${cell.colIndex}`} className="seat-cell-aisle"></div>;
                            }
                            if (cell.type === "pillar") {
                              return (
                                <div key={`${row.rowIndex}-${cell.colIndex}`} className="seat-cell-pillar" title="Pillar">
                                  P
                                </div>
                              );
                            }

                            const isSelected = selectedSeats.includes(cell.seatNumber);
                            const isDisabled = ["booked", "locked", "maintenance", "blocked"].includes(
                              cell.seatStatus
                            );

                            let seatClass = "seat-btn available";
                            if (cell.seatStatus === "booked") seatClass = "seat-btn booked";
                            else if (cell.seatStatus === "locked") seatClass = "seat-btn locked";
                            else if (cell.seatStatus === "maintenance") seatClass = "seat-btn maintenance";
                            else if (cell.seatStatus === "blocked") seatClass = "seat-btn blocked";
                            else if (isSelected) seatClass = "seat-btn selected";
                            else if (cell.seatStatus === "locked_by_me") seatClass = "seat-btn locked-me";

                            if (cell.isAccessible && !isSelected) {
                              seatClass += " accessible";
                            }

                            const shortNum = cell.seatNumber.replace(/^[A-Za-z]+/, "") || cell.seatNumber;

                            return (
                              <button
                                key={cell.seatNumber}
                                disabled={isDisabled}
                                title={`${cell.seatNumber} • ${cell.category || row.category} • ₹${cell.unitPrice || row.price} (${cell.seatStatus})`}
                                onClick={() => handleSeatToggle(cell)}
                                className={seatClass}
                              >
                                {cell.isAccessible ? (
                                  <i className="bi bi-person-wheelchair"></i>
                                ) : (
                                  shortNum
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-center gap-3 pt-4 border-top border-secondary border-opacity-25">
                  <div className="d-flex align-items-center gap-2">
                    <div className="seat-btn available" style={{ width: "22px", height: "22px" }}></div>
                    <small className="text-secondary">Available</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div className="seat-btn selected" style={{ width: "22px", height: "22px" }}></div>
                    <small className="text-secondary">Selected</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div className="seat-btn locked" style={{ width: "22px", height: "22px" }}></div>
                    <small className="text-secondary">Held</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div className="seat-btn booked" style={{ width: "22px", height: "22px" }}></div>
                    <small className="text-secondary">Booked</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div className="seat-btn maintenance" style={{ width: "22px", height: "22px" }}></div>
                    <small className="text-secondary">Unavailable</small>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-12 col-lg-4">
              <div className="glass-card p-4 h-100 d-flex flex-column justify-content-between">
                <div>
                  <h4 className="fw-bold text-white mb-4 border-bottom border-secondary border-opacity-25 pb-3">
                    <i className="bi bi-receipt me-2 text-danger"></i> Booking Summary
                  </h4>

                  <div className="mb-3">
                    <small className="text-secondary d-block mb-1">
                      Selected Seats ({selectedSeats.length}/{maxSeats})
                    </small>
                    {selectedSeats.length > 0 ? (
                      <div className="d-flex flex-wrap gap-2">
                        {selectedSeats.map((seat) => {
                          const info = seatPriceMap.get(seat);
                          return (
                            <span key={seat} className="badge bg-success fs-6 px-3 py-2">
                              {seat} <small className="fw-normal">(₹{info?.price || 180})</small>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-secondary fst-italic mb-0 small">No seats selected yet</p>
                    )}
                  </div>

                  <div className="mb-3">
                    <small className="text-secondary d-block mb-1">Seat Hold Window</small>
                    <span className="text-warning small fw-semibold">
                      <i className="bi bi-hourglass-split me-1"></i>
                      {seatMapData?.lockDurationMinutes || 8} minutes after locking
                    </span>
                  </div>

                  <div className="mb-4">
                    <small className="text-secondary d-block mb-1">Convenience Fee</small>
                    <span className="text-light fw-medium">₹0 (Free Booking)</span>
                  </div>

                  <hr className="border-secondary border-opacity-25" />

                  <div className="d-flex justify-content-between align-items-center mb-4">
                    <span className="fs-5 text-white fw-bold">Total Amount</span>
                    <span className="fs-3 text-danger fw-bold">₹{totalPrice}</span>
                  </div>
                </div>

                <button
                  onClick={handleProceedToPayment}
                  disabled={selectedSeats.length === 0 || isLocking}
                  className="btn btn-cinema py-3 fs-6 w-100 mt-3"
                >
                  {isLocking ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                      Holding Seats...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-lock me-2"></i> Hold Seats &amp; Pay
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SeatSelection;
