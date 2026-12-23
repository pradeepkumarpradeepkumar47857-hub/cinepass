import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getTheatres } from "../api/client";

function Theatre() {
  const location = useLocation();
  const navigate = useNavigate();

  const selectedMovie = location.state?.movie || null;

  const [theatres, setTheatres] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTheatres = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getTheatres();
      setTheatres(data?.theatres || []);
    } catch (err) {
      setError(err.message || "Unable to load theatres from CinePass server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTheatres();
  }, [loadTheatres]);

  const handleSelectTheatre = (theatre) => {
    navigate("/showtime", {
      state: {
        movie: selectedMovie,
        theatre,
      },
    });
  };

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
          <div>
            <nav aria-label="breadcrumb">
              <ol className="breadcrumb mb-1">
                <li className="breadcrumb-item">
                  <Link to="/home" className="text-danger text-decoration-none">
                    Home
                  </Link>
                </li>
                <li className="breadcrumb-item active text-light" aria-current="page">
                  Select Theatre
                </li>
              </ol>
            </nav>
            <h2 className="fw-bold text-white mb-0">
              <i className="bi bi-building me-2 text-danger"></i> Select Theatre
            </h2>
            <p className="text-secondary small mb-0">
              {selectedMovie
                ? `Showing cinemas for ${selectedMovie.title || selectedMovie.name}`
                : "Browse all active CinePass cinema venues"}
            </p>
          </div>
          {selectedMovie && (
            <span className="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50 px-3 py-2 fs-6">
              Movie: {selectedMovie.title || selectedMovie.name}
            </span>
          )}
        </div>

        {loading ? (
          <div className="glass-card p-5 text-center">
            <div className="spinner-border text-danger mb-3" role="status"></div>
            <p className="text-secondary mb-0">Loading live theatres...</p>
          </div>
        ) : error ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-exclamation-triangle text-warning fs-1 mb-2 d-block"></i>
            <h5 className="text-white">Could Not Load Theatres</h5>
            <p className="text-secondary small mb-3">{error}</p>
            <button onClick={loadTheatres} className="btn btn-cinema px-4">
              <i className="bi bi-arrow-clockwise me-2"></i> Retry
            </button>
          </div>
        ) : theatres.length === 0 ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-building text-secondary fs-1 mb-2 d-block"></i>
            <h5 className="text-white">No Theatres Available</h5>
            <p className="text-secondary small mb-0">No active theatres found in this city.</p>
          </div>
        ) : (
          <div className="row g-4">
            {theatres.map((theatre) => (
              <div className="col-12" key={theatre._id || theatre.slug}>
                <div className="glass-card p-4 hover-shadow transition-all border-0">
                  <div className="row align-items-center g-3">
                    <div className="col-12 col-md-7">
                      <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                        <h4 className="fw-bold text-white mb-0">{theatre.name}</h4>
                        <span className="badge bg-secondary text-light small">
                          {theatre.screenType || "4K Dolby Atmos"}
                        </span>
                      </div>
                      <p className="text-secondary small mb-2">
                        <i className="bi bi-geo-alt text-danger me-1"></i>
                        {theatre.location}
                        {theatre.city ? `, ${theatre.city}` : ""}
                        {theatre.distance ? (
                          <>
                            {" "}&bull; <span className="text-info">{theatre.distance}</span>
                          </>
                        ) : null}
                      </p>
                      <div className="d-flex flex-wrap gap-2">
                        {(theatre.amenities || []).map((amenity, i) => (
                          <span key={i} className="badge bg-dark border border-secondary text-secondary font-normal">
                            <i className="bi bi-check2 me-1 text-success"></i>
                            {amenity}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="col-12 col-md-5 text-md-end">
                      <button
                        onClick={() => handleSelectTheatre(theatre)}
                        className="btn btn-cinema px-4 py-2"
                      >
                        <i className="bi bi-clock me-2"></i> Select Showtimes
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Theatre;
