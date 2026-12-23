import { useLocation, Link } from "react-router-dom";
import Navbar from "../components/Navbar";

function TicketSummary() {
  const location = useLocation();
  const booking = location.state?.booking || null;

  const ticket = booking || {
    bookingId: "PENDING",
    movieTitle: "No booking loaded",
    theatreName: "-",
    screenName: "-",
    showDate: "-",
    showTime: "-",
    seats: [],
    seatSnapshots: [],
    totalAmount: 0,
    paymentMethod: "-",
    paymentTransactionId: "-",
    layoutVersion: null,
    bookingStatus: "pending",
    qrData: "",
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <div className="text-center mb-4">
          <div className="d-inline-flex align-items-center justify-content-center bg-success bg-opacity-25 text-success rounded-circle p-3 mb-2 fs-1">
            <i className="bi bi-check-circle-fill"></i>
          </div>
          <h2 className="fw-bold text-white mb-1">
            {booking ? "Booking Confirmed!" : "Ticket Summary"}
          </h2>
          <p className="text-secondary">
            {booking
              ? "Present your Booking ID and verification code at the CinePass Smart Gate."
              : "No recent booking found in this session."}
          </p>
        </div>

        <div className="row justify-content-center mb-4">
          <div className="col-12 col-md-8 col-lg-6">
            <div className="ticket-stub p-4 p-md-5 text-light shadow-lg">
              <div className="d-flex align-items-center justify-content-between mb-4 border-bottom border-secondary border-opacity-25 pb-3">
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-film fs-3 text-danger"></i>
                  <span className="fw-bold fs-4 tracking-wider">CINEPASS</span>
                </div>
                <span className="badge bg-danger px-3 py-2">
                  ID: {ticket.bookingId}
                </span>
              </div>

              <div className="row g-3 mb-4">
                <div className="col-12">
                  <small className="text-secondary text-uppercase d-block mb-1">Movie</small>
                  <h3 className="fw-bold text-white mb-0">{ticket.movieTitle}</h3>
                </div>

                <div className="col-12">
                  <small className="text-secondary text-uppercase d-block mb-1">Theatre &amp; Screen</small>
                  <p className="fw-semibold text-light mb-0">
                    <i className="bi bi-geo-alt text-danger me-1"></i>
                    {ticket.theatreName}
                  </p>
                  <small className="text-info">
                    {ticket.screenName}
                    {ticket.layoutVersion ? ` • Layout v${ticket.layoutVersion}` : ""}
                  </small>
                </div>

                <div className="col-6">
                  <small className="text-secondary text-uppercase d-block mb-1">Show Date &amp; Time</small>
                  <p className="fw-bold text-warning mb-0">
                    {ticket.showDate} @ {ticket.showTime}
                  </p>
                </div>

                <div className="col-6">
                  <small className="text-secondary text-uppercase d-block mb-1">Seats</small>
                  <span className="badge bg-success fs-6 px-3 py-1">
                    {Array.isArray(ticket.seats) && ticket.seats.length > 0
                      ? ticket.seats.join(", ")
                      : "-"}
                  </span>
                </div>

                <div className="col-6">
                  <small className="text-secondary text-uppercase d-block mb-1">Amount Paid</small>
                  <p className="fw-bold text-white mb-0">₹{ticket.totalAmount}</p>
                </div>

                <div className="col-6">
                  <small className="text-secondary text-uppercase d-block mb-1">Payment Method</small>
                  <p className="fw-medium text-light mb-0">{ticket.paymentMethod}</p>
                </div>

                {ticket.paymentTransactionId && ticket.paymentTransactionId !== "-" && (
                  <div className="col-12">
                    <small className="text-secondary text-uppercase d-block mb-1">Transaction Reference</small>
                    <small className="font-monospace text-light">{ticket.paymentTransactionId}</small>
                  </div>
                )}
              </div>

              <div className="text-center pt-3 border-top border-secondary border-opacity-25">
                <div className="bg-white p-3 rounded-3 d-inline-block mb-2 text-dark">
                  <i className="bi bi-qr-code-scan display-4 d-block"></i>
                  <small className="font-monospace fw-bold">{ticket.bookingId}</small>
                </div>
                <small className="d-block text-secondary font-monospace">
                  Scan QR at entrance gate &bull; Status: {String(ticket.bookingStatus || "").toUpperCase()}
                </small>
              </div>
            </div>
          </div>
        </div>

        <div className="d-flex flex-wrap justify-content-center gap-3">
          <button onClick={handlePrint} className="btn btn-cinema px-4 py-2">
            <i className="bi bi-printer me-2"></i> Print / Download Ticket
          </button>
          <Link to="/home" className="btn btn-cinema-outline px-4 py-2">
            <i className="bi bi-house me-2"></i> Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default TicketSummary;
