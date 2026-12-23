import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import jailer from "../assets/images/jailer.jpg";

function JailerDetails() {
  const navigate = useNavigate();

  const handleSelectTheatre = () => {
    navigate("/theatre", {
      state: {
        movie: {
          id: "jailer",
          name: "Jailer",
          image: jailer,
          rating: "8.8 / 10",
          genre: "Action Comedy",
          language: "Tamil",
          duration: "2h 48m",
          price: 180,
        },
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
              Jailer
            </li>
          </ol>
        </nav>

        <div className="glass-card p-4 p-md-5">
          <div className="row g-4 align-items-center">
            <div className="col-12 col-md-5 col-lg-4 text-center">
              <img
                src={jailer}
                alt="Jailer"
                className="img-fluid rounded-4 shadow-lg border border-secondary border-opacity-25"
                style={{ maxHeight: "450px", objectFit: "cover", width: "100%" }}
              />
            </div>

            <div className="col-12 col-md-7 col-lg-8">
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                <span className="badge bg-danger px-3 py-2 fs-6">Now Showing</span>
                <span className="badge bg-dark border border-warning text-warning px-3 py-2 fs-6">
                  <i className="bi bi-star-fill me-1"></i> 8.8 / 10
                </span>
                <span className="badge bg-secondary px-3 py-2 fs-6">2D / 4K Laser</span>
              </div>

              <h1 className="display-4 fw-bold text-white mb-2">Jailer</h1>
              <h5 className="text-danger mb-4 fw-normal">Hukum - Tiger Ka Hukum</h5>

              <div className="row g-3 mb-4">
                <div className="col-6 col-sm-4">
                  <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                    <small className="text-secondary d-block mb-1">Genre</small>
                    <span className="fw-semibold text-white">Action Comedy</span>
                  </div>
                </div>
                <div className="col-6 col-sm-4">
                  <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                    <small className="text-secondary d-block mb-1">Language</small>
                    <span className="fw-semibold text-white">Tamil</span>
                  </div>
                </div>
                <div className="col-6 col-sm-4">
                  <div className="bg-dark bg-opacity-50 p-3 rounded-3 border border-secondary border-opacity-25">
                    <small className="text-secondary d-block mb-1">Duration</small>
                    <span className="fw-semibold text-white">2h 48m</span>
                  </div>
                </div>
              </div>

              <h5 className="fw-bold text-white mb-2">Synopsis</h5>
              <p className="text-secondary mb-4 leading-relaxed">
                Muthuvel Pandian is a retired jailer living a quiet domestic life. When his police officer son vanishes while investigating an idol smuggling ring, Tiger Muthuvel Pandian steps back into action.
              </p>

              <div className="d-flex flex-wrap gap-3 align-items-center pt-2 border-top border-secondary border-opacity-25">
                <button onClick={handleSelectTheatre} className="btn btn-cinema btn-lg px-4">
                  <i className="bi bi-ticket-detailed me-2"></i> Select Theatre & Showtime
                </button>
                <Link to="/home" className="btn btn-cinema-outline btn-lg px-4">
                  Back to Movies
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default JailerDetails;