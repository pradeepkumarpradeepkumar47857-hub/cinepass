import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getMovies } from "../api/client";
import { heroBannerImage, resolveMovieImage } from "../utils/movieAssets";

function Home() {
  const [search, setSearch] = useState("");
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadMovies = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMovies();
      setMovies(data?.movies || []);
    } catch (err) {
      setError(err.message || "Unable to load movies from CinePass server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMovies();
  }, [loadMovies]);

  const nowShowing = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies
      .filter((m) => (m.status || "now_showing") === "now_showing")
      .filter(
        (m) =>
          !q ||
          (m.title || "").toLowerCase().includes(q) ||
          (m.genre || "").toLowerCase().includes(q) ||
          (m.language || "").toLowerCase().includes(q)
      );
  }, [movies, search]);

  const comingSoon = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies
      .filter((m) => m.status === "coming_soon")
      .filter(
        (m) =>
          !q ||
          (m.title || "").toLowerCase().includes(q) ||
          (m.genre || "").toLowerCase().includes(q)
      );
  }, [movies, search]);

  const featuredMovie = useMemo(
    () =>
      movies.find((m) => (m.status || "now_showing") === "now_showing") ||
      movies[0] ||
      null,
    [movies]
  );
  const featuredSlug = featuredMovie?.slug || featuredMovie?._id || "leo";

  return (
    <div className="app-container">
      <Navbar />

      <main className="main-content pb-5">
        {/* HERO BANNER SECTION */}
        <div className="container mt-4 mb-5">
          <div className="position-relative overflow-hidden rounded-4 shadow-lg border border-secondary border-opacity-25">
            <img
              src={
                featuredMovie
                  ? resolveMovieImage(featuredMovie.backdrop, featuredMovie.slug, heroBannerImage)
                  : heroBannerImage
              }
              alt="Hero Banner"
              className="w-100 object-fit-cover"
              style={{ height: "420px", filter: "brightness(0.7)" }}
            />
            <div
              className="position-absolute bottom-0 start-0 w-100 p-4 p-md-5 bg-gradient-to-t"
              style={{ background: "linear-gradient(to top, rgba(11,15,25,0.95), transparent)" }}
            >
              <span className="badge bg-danger mb-2 px-3 py-2 fs-6">Blockbuster of the Week</span>
              <h1 className="display-4 fw-bold text-white mb-2">
                {featuredMovie ? `${featuredMovie.title}${featuredMovie.tagline ? `: ${featuredMovie.tagline}` : ""}` : "CINEPASS: Book Tickets Live"}
              </h1>
              <p className="lead text-light text-opacity-75 mb-3 d-none d-md-block">
                {featuredMovie?.description ||
                  "Experience IMAX 4K Laser & Dolby Atmos sound at your nearest screen."}
              </p>
              <div className="d-flex gap-3">
                <Link to={`/movies/${featuredSlug}`} className="btn btn-cinema py-2 px-4 fs-6">
                  <i className="bi bi-ticket-perforated me-2"></i> Book Tickets Now
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* SEARCH BAR */}
        <div className="container mb-5">
          <div className="row justify-content-center">
            <div className="col-12 col-md-8 col-lg-6">
              <div className="input-group input-group-lg shadow-sm">
                <span className="input-group-text bg-dark border-secondary text-secondary ps-4">
                  <i className="bi bi-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control cinema-input py-3"
                  placeholder="Search movies by title, genre, or language..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* NOW SHOWING SECTION */}
        <div className="container mb-5" id="now-showing">
          <div className="d-flex align-items-center justify-content-between mb-4">
            <div>
              <h2 className="fw-bold text-white mb-0">
                <i className="bi bi-film me-2 text-danger"></i> Now Showing
              </h2>
              <p className="text-secondary small mb-0">Select a movie to pick showtimes and seats</p>
            </div>
            <span className="badge bg-dark border border-secondary text-light px-3 py-2">
              {nowShowing.length} Movies Available
            </span>
          </div>

          {loading ? (
            <div className="glass-card p-5 text-center">
              <div className="spinner-border text-danger mb-3" role="status"></div>
              <p className="text-secondary mb-0">Loading live movies from CinePass...</p>
            </div>
          ) : error ? (
            <div className="glass-card p-5 text-center">
              <i className="bi bi-exclamation-triangle text-warning fs-1 mb-2 d-block"></i>
              <h5 className="text-white">Unable to Load Movies</h5>
              <p className="text-secondary small mb-3">{error}</p>
              <button onClick={loadMovies} className="btn btn-cinema px-4">
                <i className="bi bi-arrow-clockwise me-2"></i> Retry
              </button>
            </div>
          ) : nowShowing.length === 0 ? (
            <div className="glass-card p-5 text-center">
              <i className="bi bi-film text-secondary fs-1 mb-2 d-block"></i>
              <h5 className="text-white">No Movies Found</h5>
              <p className="text-secondary small mb-0">
                No now-showing movies match your search.
              </p>
            </div>
          ) : (
            <div className="row g-4">
              {nowShowing.map((movie) => {
                const detailLink = `/movies/${movie.slug || movie._id}`;
                return (
                  <div className="col-12 col-sm-6 col-md-4 col-lg-3" key={movie._id || movie.slug}>
                    <div className="glass-card movie-card-poster h-100 d-flex flex-column">
                      <div className="position-relative">
                        <img
                          src={resolveMovieImage(movie.image, movie.slug)}
                          alt={movie.title}
                          className="w-100 movie-card-img"
                        />
                        <span className="position-absolute top-0 end-0 m-3 badge bg-dark bg-opacity-75 text-warning backdrop-blur border border-warning border-opacity-25 px-2 py-1 fs-6">
                          <i className="bi bi-star-fill me-1"></i> {movie.rating || "8.5 / 10"}
                        </span>
                        <span className="position-absolute bottom-0 start-0 m-3 badge bg-danger px-2 py-1">
                          {movie.language || "Tamil"}
                        </span>
                      </div>
                      <div className="p-3 d-flex flex-column flex-grow-1 justify-content-between text-center">
                        <div>
                          <h4 className="fw-bold text-white mb-1">{movie.title}</h4>
                          <p className="text-secondary small mb-3">{movie.genre || "Action"}</p>
                        </div>
                        <Link to={detailLink} state={{ movie }} className="btn btn-cinema w-100 mt-auto">
                          <i className="bi bi-calendar-event me-2"></i> Book Tickets
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* COMING SOON SECTION */}
        {comingSoon.length > 0 && (
          <div className="container mb-5">
            <div className="d-flex align-items-center justify-content-between mb-4">
              <div>
                <h2 className="fw-bold text-white mb-0">
                  <i className="bi bi-hourglass-split me-2 text-warning"></i> Coming Soon
                </h2>
                <p className="text-secondary small mb-0">Get ready for upcoming blockbuster releases</p>
              </div>
            </div>

            <div className="row g-4">
              {comingSoon.map((movie) => (
                <div className="col-12 col-sm-6 col-md-4" key={movie._id || movie.slug}>
                  <Link
                    to={`/movies/${movie.slug || movie._id}`}
                    state={{ movie }}
                    className="text-decoration-none"
                  >
                    <div className="glass-card overflow-hidden h-100 d-flex flex-column border-0">
                      <div className="position-relative">
                        <img
                          src={resolveMovieImage(movie.image, movie.slug)}
                          alt={movie.title}
                          className="w-100"
                          style={{ height: "260px", objectFit: "cover", opacity: "0.85" }}
                        />
                        <span className="position-absolute top-0 start-0 m-3 badge bg-warning text-dark font-monospace px-3 py-2">
                          <i className="bi bi-clock me-1"></i> {movie.releaseDate || "Coming Soon"}
                        </span>
                      </div>
                      <div className="p-3 text-center bg-dark bg-opacity-50">
                        <h5 className="fw-bold text-white mb-0">{movie.title}</h5>
                      </div>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* FOOTER */}
      <footer className="glass-nav py-4 border-top border-secondary border-opacity-25 mt-auto">
        <div className="container text-center text-md-start">
          <div className="row align-items-center">
            <div className="col-md-6 mb-3 mb-md-0">
              <h5 className="fw-bold text-danger mb-1">
                <i className="bi bi-film me-2"></i> CINEPASS
              </h5>
              <p className="text-secondary small mb-0">
                Fast &amp; secure online movie ticket booking platform with real-time seat mapping.
              </p>
            </div>
            <div className="col-md-6 text-md-end">
              <p className="text-secondary small mb-1">
                &copy; {new Date().getFullYear()} CinePass Entertainment. All rights reserved.
              </p>
              <div className="d-flex justify-content-center justify-content-md-end gap-3 text-secondary">
                <a href="#privacy" className="text-secondary text-decoration-none small">Privacy Policy</a>
                <a href="#terms" className="text-secondary text-decoration-none small">Terms of Service</a>
                <a href="#support" className="text-secondary text-decoration-none small">Support</a>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default Home;
