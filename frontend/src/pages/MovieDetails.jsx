import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getMovieByIdOrSlug } from "../api/client";
import { resolveMovieImage } from "../utils/movieAssets";

function MovieDetails({ propSlug = "" }) {
  const { idOrSlug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const targetKey = idOrSlug || propSlug || "leo";
  const initialMovie = location.state?.movie || null;

  const [movie, setMovie] = useState(initialMovie);
  const [loading, setLoading] = useState(!initialMovie);
  const [error, setError] = useState("");

  const loadMovie = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMovieByIdOrSlug(targetKey);
      if (data?.movie) {
        setMovie(data.movie);
      } else {
        setError("Movie not found.");
      }
    } catch (err) {
      if (!initialMovie) {
        setError(err.message || "Unable to load movie details.");
      }
    } finally {
      setLoading(false);
    }
  }, [targetKey, initialMovie]);

  useEffect(() => {
    loadMovie();
  }, [loadMovie]);

  const handleSelectTheatre = () => {
    if (!movie) return;
    navigate("/theatre", {
      state: {
        movie,
      },
    });
  };

  return (
    <div className="app-container">
      <Navbar />

      <div className="container py-5">
        <nav aria-label="breadcrumb" className="mb-4">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              <Link to="/home" className="text-danger text-decoration-none">
                <i className="bi bi-house me-1"></i> Home
              </Link>
            </li>
            <li className="breadcrumb-item active text-light" aria-current="page">
              {movie?.title || "Movie Details"}
            </li>
          </ol>
        </nav>

        {loading ? (
          <div className="glass-card p-5 text-center">
            <div className="spinner-border text-danger mb-3" role="status"></div>
            <p className="text-secondary mb-0">Loading movie details...</p>
          </div>
        ) : error || !movie ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-exclamation-circle text-danger fs-1 mb-2 d-block"></i>
            <h4 className="text-white mb-2">Movie Unavailable</h4>
            <p className="text-secondary small mb-4">{error || "Could not find this movie."}</p>
            <div className="d-flex justify-content-center gap-2">
              <button onClick={loadMovie} className="btn btn-cinema px-4">
                Retry
              </button>
              <Link to="/home" className="btn btn-cinema-outline px-4">
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="glass-card p-4 p-md-5">
            <div className="row g-4 align-items-center">
              <div className="col-12 col-md-5 col-lg-4 text-center">
                <img
                  src={resolveMovieImage(movie.image, movie.slug)}
                  alt={movie.title}
                  className="img-fluid rounded-4 shadow-lg border border-secondary border-opacity-25"
                  style={{ maxHeight: "450px", objectFit: "cover", width: "100%" }}
                />
              </div>

              <div className="col-12 col-md-7 col-lg-8">
                <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                  <span className="badge bg-danger px-3 py-2 fs-6">
                    {movie.status === "coming_soon" ? "Coming Soon" : "Now Showing"}
                  </span>
                  <span className="badge bg-dark border border-warning text-warning px-3 py-2 fs-6">
                    <i className="bi bi-star-fill me-1"></i> {movie.rating || "8.5 / 10"}
                  </span>
                  <span className="badge bg-secondary px-3 py-2 fs-6">2D / Dolby Atmos</span>
                </div>

                <h1 className="display-4 fw-bold text-white mb-2">{movie.title}</h1>
                {movie.tagline && <h5 className="text-danger mb-4 fw-normal">{movie.tagline}</h5>}

                <div className="row g-3 mb-4">
                  <div className="col-6 col-sm-4">
                    <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                      <small className="text-secondary d-block mb-1">Genre</small>
                      <span className="fw-semibold text-white">{movie.genre || "Action"}</span>
                    </div>
                  </div>
                  <div className="col-6 col-sm-4">
                    <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                      <small className="text-secondary d-block mb-1">Language</small>
                      <span className="fw-semibold text-white">{movie.language || "Tamil"}</span>
                    </div>
                  </div>
                  <div className="col-6 col-sm-4">
                    <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                      <small className="text-secondary d-block mb-1">Duration</small>
                      <span className="fw-semibold text-white">{movie.duration || "2h 30m"}</span>
                    </div>
                  </div>
                </div>

                <h5 className="fw-bold text-white mb-2">Synopsis</h5>
                <p className="text-secondary mb-4 leading-relaxed">{movie.description}</p>

                <div className="d-flex flex-wrap gap-3 align-items-center pt-2 border-top border-secondary border-opacity-25">
                  {movie.status !== "coming_soon" && (
                    <button onClick={handleSelectTheatre} className="btn btn-cinema btn-lg px-4">
                      <i className="bi bi-ticket-detailed me-2"></i> Select Theatre &amp; Showtime
                    </button>
                  )}
                  <Link to="/home" className="btn btn-cinema-outline btn-lg px-4">
                    Back to Movies
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default MovieDetails;
