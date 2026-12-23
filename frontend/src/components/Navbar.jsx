import { Link, useNavigate, useLocation } from "react-router-dom";
import { clearSession, getStoredUser } from "../api/client";

function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const isLoggedIn = localStorage.getItem("isLoggedIn") === "true" && !!localStorage.getItem("token");
  const user = getStoredUser();

  const handleLogout = () => {
    clearSession();
    navigate("/");
  };

  return (
    <nav className="navbar navbar-expand-lg navbar-dark glass-nav sticky-top py-3">
      <div className="container">
        <Link className="navbar-brand d-flex align-items-center gap-2 fw-bold text-danger fs-3" to="/home">
          <i className="bi bi-film fs-2 text-danger"></i>
          <span>CINE<span className="text-light">PASS</span></span>
        </Link>
        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarContent"
          aria-controls="navbarContent"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarContent">
          <ul className="navbar-nav me-auto mb-2 mb-lg-0 ms-lg-4 gap-2">
            <li className="nav-item">
              <Link className={`nav-link px-3 ${location.pathname === "/home" ? "active text-danger fw-bold" : ""}`} to="/home">
                <i className="bi bi-house-door me-1"></i> Home
              </Link>
            </li>
            <li className="nav-item">
              <Link className={`nav-link px-3 ${location.pathname.includes("/leo") || location.pathname.includes("/vikram") ? "active text-danger fw-bold" : ""}`} to="/home#now-showing">
                <i className="bi bi-play-circle me-1"></i> Movies
              </Link>
            </li>
            <li className="nav-item">
              <Link className={`nav-link px-3 ${location.pathname === "/theatre" ? "active text-danger fw-bold" : ""}`} to="/theatre">
                <i className="bi bi-building me-1"></i> Theatres
              </Link>
            </li>
            {isLoggedIn && (
              <li className="nav-item">
                <Link className={`nav-link px-3 ${location.pathname === "/my-bookings" ? "active text-danger fw-bold" : ""}`} to="/my-bookings">
                  <i className="bi bi-ticket-perforated me-1"></i> My Bookings
                </Link>
              </li>
            )}
          </ul>

          <div className="d-flex align-items-center gap-3">
            {isLoggedIn ? (
              <>
                {user?.name && (
                  <span className="text-secondary small d-none d-md-inline">
                    Hi, <span className="text-light fw-semibold">{user.name}</span>
                  </span>
                )}
                <button onClick={handleLogout} className="btn btn-outline-danger btn-sm rounded-pill px-3">
                  <i className="bi bi-box-arrow-right me-1"></i> Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/" className="btn btn-cinema-outline btn-sm px-3">
                  Login
                </Link>
                <Link to="/register" className="btn btn-cinema btn-sm px-3">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
