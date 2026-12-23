import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";

function Success() {
  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5 text-center">
        <div className="glass-card p-5 max-w-600 mx-auto col-12 col-md-8 col-lg-6 mx-auto">
          <div className="d-inline-flex align-items-center justify-content-center bg-success bg-opacity-25 text-success rounded-circle p-4 mb-3 fs-1">
            <i className="bi bi-ticket-perforated"></i>
          </div>
          <h1 className="fw-bold text-white mb-2">🎉 Booking Successful!</h1>
          <p className="text-secondary fs-5 mb-4">
            Your movie ticket has been confirmed. Get ready for an amazing cinematic experience!
          </p>
          <div className="d-flex justify-content-center gap-3">
            <Link to="/summary" className="btn btn-cinema px-4 py-2">
              <i className="bi bi-ticket me-2"></i> View Ticket
            </Link>
            <Link to="/home" className="btn btn-cinema-outline px-4 py-2">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Success;