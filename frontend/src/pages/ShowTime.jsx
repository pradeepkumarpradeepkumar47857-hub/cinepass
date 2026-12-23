import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { getShows } from "../api/client";

function ShowTime() {
  const location = useLocation();
  const navigate = useNavigate();

  const selectedMovie = location.state?.movie || null;
  const selectedTheatre = location.state?.theatre || null;

  const [shows, setShows] = useState([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError("");
      try {
        const movieId = selectedMovie?._id || undefined;
        const movieSlug = !movieId && selectedMovie?.slug ? selectedMovie.slug : undefined;
        const theatreId = selectedTheatre?._id || undefined;
        const data = await getShows({ movieId, movieSlug, theatreId });
        if (!active) return;
        const list = (data?.shows || []).filter((s) => s.status !== "Cancelled");
        setShows(list);
        if (list.length > 0) {
          setSelectedDate((prev) => prev || list[0].showDate);
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load showtimes from server.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [selectedMovie?._id, selectedMovie?.slug, selectedTheatre?._id]);

  const availableDates = useMemo(() => {
    const unique = [...new Set(shows.map((s) => s.showDate).filter(Boolean))];
    return unique;
  }, [shows]);

  const filteredShows = useMemo(() => {
    if (!selectedDate) return shows;
    return shows.filter((s) => s.showDate === selectedDate);
  }, [shows, selectedDate]);

  // Group shows by Theatre -> Screen Name & Sound Format
  const groupedByTheatre = useMemo(() => {
    const map = new Map();
    for (const s of filteredShows) {
      const thObj = typeof s.theatre === "object" && s.theatre ? s.theatre : null;
      const thKey = thObj?._id || String(s.theatre || "unknown");
      const thName = thObj?.name || selectedTheatre?.name || "Theatre";
      const thLoc = thObj?.location || selectedTheatre?.location || "";

      if (!map.has(thKey)) {
        map.set(thKey, { key: thKey, name: thName, location: thLoc, screens: new Map() });
      }
      const scrObj = typeof s.screen === "object" && s.screen ? s.screen : null;
      const scrName = scrObj?.screenName || s.screenName || "Standard Screen";
      const sound = scrObj?.soundFormat ? ` • ${scrObj.soundFormat}` : "";
      const scrType = scrObj?.screenType || s.screenType || "";
      const scrKey = `${scrObj?._id || scrName}`;

      const thGroup = map.get(thKey);
      if (!thGroup.screens.has(scrKey)) {
        thGroup.screens.set(scrKey, {
          key: scrKey,
          label: scrName,
          meta: `${scrType}${sound}`.trim(),
          slots: [],
        });
      }
      thGroup.screens.get(scrKey).slots.push(s);
    }

    return [...map.values()].map((t) => ({
      ...t,
      screens: [...t.screens.values()],
    }));
  }, [filteredShows, selectedTheatre?.name, selectedTheatre?.location]);

  const handleSelectSlot = (show) => {
    const movieObj = typeof show.movie === "object" && show.movie ? show.movie : selectedMovie;
    const theatreObj = typeof show.theatre === "object" && show.theatre ? show.theatre : selectedTheatre;
    navigate("/seat", {
      state: {
        show,
        showId: show._id,
        movie: movieObj || { title: "Movie", name: "Movie" },
        theatre: theatreObj || { name: "Theatre" },
        date: show.showDate,
        showTime: show.showTime,
      },
    });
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
              <Link to="/theatre" className="text-danger text-decoration-none">
                Theatres
              </Link>
            </li>
            <li className="breadcrumb-item active text-light" aria-current="page">
              Showtimes
            </li>
          </ol>
        </nav>

        <div className="glass-card p-4 mb-4">
          <div className="row align-items-center">
            <div className="col-12 col-md-8">
              <h3 className="fw-bold text-white mb-1">
                {selectedMovie?.title || selectedMovie?.name || "All Running Shows"}
              </h3>
              <p className="text-danger mb-0 fw-medium">
                <i className="bi bi-building me-2"></i>
                {selectedTheatre?.name || "All Cinemas"}
              </p>
            </div>
            <div className="col-12 col-md-4 text-md-end mt-3 mt-md-0">
              <span className="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50 px-3 py-2">
                Step 2 of 4: Select Time
              </span>
            </div>
          </div>
        </div>

        {availableDates.length > 0 && (
          <div className="mb-4">
            <h5 className="fw-bold text-white mb-3">
              <i className="bi bi-calendar3 me-2 text-danger"></i> Select Date
            </h5>
            <div className="d-flex gap-3 overflow-x-auto pb-2">
              {availableDates.map((d) => (
                <button
                  key={d}
                  onClick={() => setSelectedDate(d)}
                  className={`btn p-3 text-center border rounded-3 transition-all ${
                    selectedDate === d
                      ? "btn-danger fw-bold border-danger shadow-lg"
                      : "btn-dark border-secondary border-opacity-50 text-light"
                  }`}
                  style={{ minWidth: "120px" }}
                >
                  <div className="fw-bold">{d}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="glass-card p-5 text-center">
            <div className="spinner-border text-danger mb-3" role="status"></div>
            <p className="text-secondary mb-0">Loading live showtimes...</p>
          </div>
        ) : error ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-exclamation-triangle text-warning fs-1 mb-2 d-block"></i>
            <h5 className="text-white">Could not load showtimes</h5>
            <p className="text-secondary small">{error}</p>
          </div>
        ) : groupedByTheatre.length === 0 ? (
          <div className="glass-card p-5 text-center">
            <i className="bi bi-calendar-x text-secondary fs-1 mb-2 d-block"></i>
            <h5 className="text-white">No Showtimes Available</h5>
            <p className="text-secondary small mb-0">
              No active shows found for this selection. Please check back later or pick another theatre.
            </p>
          </div>
        ) : (
          <div className="d-flex flex-column gap-4">
            {groupedByTheatre.map((th) => (
              <div key={th.key} className="glass-card p-4">
                <div className="border-bottom border-secondary border-opacity-25 pb-3 mb-3">
                  <h5 className="fw-bold text-white mb-1">{th.name}</h5>
                  {th.location && (
                    <small className="text-secondary">
                      <i className="bi bi-geo-alt text-danger me-1"></i>
                      {th.location}
                    </small>
                  )}
                </div>

                {th.screens.map((scr) => (
                  <div key={scr.key} className="mb-3 last-mb-0">
                    <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                      <span className="fw-semibold text-light">{scr.label}</span>
                      {scr.meta && (
                        <span className="badge bg-info bg-opacity-25 text-info border border-info border-opacity-25 small">
                          {scr.meta}
                        </span>
                      )}
                    </div>
                    <div className="row g-3">
                      {scr.slots.map((slot) => {
                        const isSoldOut = slot.status === "Sold Out";
                        const badgeClass =
                          slot.status === "Sold Out"
                            ? "bg-danger"
                            : slot.status === "Almost Full"
                            ? "bg-warning text-dark"
                            : slot.status === "Fast Filling"
                            ? "bg-warning text-dark"
                            : "bg-success";
                        return (
                          <div className="col-6 col-sm-4 col-md-3" key={slot._id}>
                            <button
                              disabled={isSoldOut}
                              onClick={() => handleSelectSlot(slot)}
                              className="btn btn-dark w-100 p-3 border border-secondary border-opacity-50 rounded-3 text-center hover-shadow transition-all"
                            >
                              <div className="fs-5 fw-bold text-white mb-1">{slot.showTime}</div>
                              <div className="small text-secondary mb-2">
                                {slot.movie?.title || selectedMovie?.title || "Movie"}
                              </div>
                              <span className={`badge ${badgeClass} px-2 py-1 small`}>
                                {slot.status}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ShowTime;
