const resolveApiBase = () => {
  const envUrl =
    typeof import.meta !== "undefined" ? import.meta.env?.VITE_API_URL : "";
  if (envUrl && String(envUrl).trim()) {
    return String(envUrl).trim().replace(/\/+$/, "");
  }
  if (
    typeof window !== "undefined" &&
    ["localhost", "127.0.0.1"].includes(window.location.hostname)
  ) {
    return "http://localhost:5000/api";
  }
  return "/api";
};

const API_BASE = resolveApiBase();

const getToken = () => {
  try {
    return localStorage.getItem("token") || "";
  } catch {
    return "";
  }
};

export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const saveSession = (token, user) => {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("isLoggedIn", "true");
};

export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem("isLoggedIn");
};

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    const err = new Error(
      "Unable to reach CinePass server. Please check your connection and try again."
    );
    err.status = 0;
    throw err;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearSession();
    }
    const err = new Error(
      data?.message || `Request failed with status ${response.status}`
    );
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const loginUser = (email, password) =>
  request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

export const registerUser = ({ name, email, password, phone = "" }) =>
  request("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password, phone }),
  });

export const getMovies = () => request("/movies");

export const getMovieByIdOrSlug = (idOrSlug) => request(`/movies/${idOrSlug}`);

export const getTheatres = () => request("/theatres");

export const getMyBookings = () => request("/bookings/my-bookings");

export const cancelBooking = (bookingId) =>
  request(`/bookings/${bookingId}/cancel`, {
    method: "PUT",
  });

export const getShows = ({ movieId, movieSlug, theatreId, screenId, showDate } = {}) => {
  const params = new URLSearchParams();
  if (movieId) params.set("movieId", movieId);
  if (movieSlug) params.set("movieSlug", movieSlug);
  if (theatreId) params.set("theatreId", theatreId);
  if (screenId) params.set("screenId", screenId);
  if (showDate) params.set("showDate", showDate);
  const qs = params.toString();
  return request(`/shows${qs ? `?${qs}` : ""}`);
};

export const getSeatMap = (showId) => request(`/shows/${showId}/seat-map`);

export const lockSeats = (showId, seats) =>
  request(`/shows/${showId}/lock-seats`, {
    method: "POST",
    body: JSON.stringify({ seats }),
  });

export const releaseSeats = (showId) =>
  request(`/shows/${showId}/release-seats`, {
    method: "POST",
  });

export const confirmBooking = ({
  showId,
  seats,
  paymentMethod,
  paymentTransactionId,
  paymentStatus,
}) =>
  request("/bookings/confirm", {
    method: "POST",
    body: JSON.stringify({
      showId,
      seats,
      paymentMethod,
      paymentTransactionId,
      paymentStatus,
    }),
  });
