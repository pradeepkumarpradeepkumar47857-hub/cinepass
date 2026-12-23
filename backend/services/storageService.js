import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

import User from "../models/User.js";
import Movie from "../models/Movie.js";
import Theatre from "../models/Theatre.js";
import Show from "../models/Show.js";
import Booking from "../models/Booking.js";
import City from "../models/City.js";
import Screen from "../models/Screen.js";
import SeatLayout from "../models/SeatLayout.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, "..", "data");

// Ensure data folder exists for offline JSON fallback
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const isMongoActive = () => mongoose.connection.readyState === 1;

// Helper to read/write JSON files
const readJson = (file, defaultVal = []) => {
  const filePath = path.join(DATA_DIR, file);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultVal, null, 2));
    return defaultVal;
  }
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return defaultVal;
  }
};

const writeJson = (file, data) => {
  const filePath = path.join(DATA_DIR, file);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
};

// Initial Data Seed for local fallback
export const initLocalData = async () => {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@gmail.com";
  const adminPassword = process.env.ADMIN_PASSWORD || "12345678";
  const hashedAdminPassword = await bcrypt.hash(adminPassword, 10);

  // Users
  let users = readJson("users.json", []);
  if (!users.some((u) => u.email === adminEmail.toLowerCase())) {
    users.push({
      _id: "usr_admin_001",
      name: "Cinema Administrator",
      email: adminEmail.toLowerCase(),
      password: hashedAdminPassword,
      role: "admin",
      phone: "+91 9876543210",
      createdAt: new Date().toISOString(),
    });
    writeJson("users.json", users);
  }

  // Movies
  let movies = readJson("movies.json", []);
  if (movies.length === 0) {
    movies = [
      {
        _id: "mov_leo_001",
        title: "Leo",
        slug: "leo",
        image: "/assets/leo.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Bloody Sweet",
        rating: "8.5 / 10",
        genre: "Action Thriller",
        language: "Tamil",
        duration: "2h 44m",
        price: 180,
        description:
          "Parthiban is a mild-mannered cafe owner in Himachal Pradesh who gets entangled in a dangerous underworld conflict. As ruthless gangsters track him down, secrets about his past emerge in this action-packed thriller directed by Lokesh Kanagaraj.",
        cast: [
          { name: "Thalapathy Vijay", role: "Parthiban / Leo Das" },
          { name: "Trisha Krishnan", role: "Sathya" },
          { name: "Sanjay Dutt", role: "Antony Das" },
          { name: "Arjun Sarja", role: "Harold Das" },
        ],
        status: "now_showing",
        releaseDate: "Now Showing",
        isTrending: true,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_vikram_002",
        title: "Vikram",
        slug: "vikram",
        image: "/assets/vikram.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Hitlist Begins",
        rating: "9.0 / 10",
        genre: "Action Crime",
        language: "Tamil",
        duration: "2h 53m",
        price: 180,
        description:
          "A high-octane action thriller following a special black-ops squad led by Amar investigating a series of masked vigilante murders linked to a deadly drug syndicate controlled by Rolex and Sandhanam.",
        cast: [
          { name: "Kamal Haasan", role: "Agent Vikram" },
          { name: "Vijay Sethupathi", role: "Santhanam" },
          { name: "Fahadh Faasil", role: "Amar" },
          { name: "Suriya", role: "Rolex" },
        ],
        status: "now_showing",
        releaseDate: "Now Showing",
        isTrending: true,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_jailer_003",
        title: "Jailer",
        slug: "jailer",
        image: "/assets/jailer.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Hukum - Tiger Ka Hukum",
        rating: "8.8 / 10",
        genre: "Action Comedy",
        language: "Tamil",
        duration: "2h 48m",
        price: 180,
        description:
          "Muthuvel Pandian is a retired jailer living a quiet domestic life. When his police officer son vanishes while investigating an idol smuggling ring, Tiger Muthuvel Pandian steps back into action.",
        cast: [
          { name: "Rajinikanth", role: "Muthuvel Pandian (Tiger)" },
          { name: "Vinayakan", role: "Varman" },
          { name: "Mohanlal", role: "Mathew" },
          { name: "Shiva Rajkumar", role: "Narasimha" },
        ],
        status: "now_showing",
        releaseDate: "Now Showing",
        isTrending: true,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_karuppu_004",
        title: "Karuppu",
        slug: "karuppu",
        image: "/assets/karuppu.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "The Legend of Justice",
        rating: "8.4 / 10",
        genre: "Drama Thriller",
        language: "Tamil",
        duration: "2h 30m",
        price: 180,
        description:
          "A gripping narrative exploring rural justice, courage, and resilience against corrupt local forces in deep Tamil Nadu.",
        cast: [
          { name: "Suriya", role: "Karuppu" },
          { name: "Pooja Hegde", role: "Madhavi" },
          { name: "Prakash Raj", role: "Periyavar" },
        ],
        status: "now_showing",
        releaseDate: "Now Showing",
        isTrending: true,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_jana_005",
        title: "Jananayagan",
        slug: "jananayagan",
        image: "/assets/jananayagan.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Voice of the People",
        rating: "Upcoming",
        genre: "Political Drama",
        language: "Tamil",
        duration: "2h 35m",
        price: 200,
        description:
          "An intense political drama showcasing the rise of an honest grassroot leader against powerful dynastic rule.",
        status: "coming_soon",
        releaseDate: "Dec 2026",
        isTrending: false,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_dc_006",
        title: "DC Universe",
        slug: "dc",
        image: "/assets/dc.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Gods and Monsters",
        rating: "Upcoming",
        genre: "Superhero Action",
        language: "English / Tamil",
        duration: "2h 40m",
        price: 250,
        description:
          "A brand-new cinematic chapter introducing iconic superheroes battling cosmic threats across parallel dimensions.",
        status: "coming_soon",
        releaseDate: "Oct 2026",
        isTrending: false,
        createdAt: new Date().toISOString(),
      },
      {
        _id: "mov_benz_007",
        title: "BENZ",
        slug: "benz",
        image: "/assets/benz.jpg",
        backdrop: "/assets/hero.jpg",
        tagline: "Full Speed Ahead",
        rating: "Upcoming",
        genre: "Action Thriller",
        language: "Tamil",
        duration: "2h 20m",
        price: 200,
        description:
          "A stylish high-octane heist thriller involving modified luxury supercars, undercover agents, and revenge.",
        status: "coming_soon",
        releaseDate: "Nov 2026",
        isTrending: false,
        createdAt: new Date().toISOString(),
      },
    ];
    writeJson("movies.json", movies);
  }

  // Theatres
  let theatres = readJson("theatres.json", []);
  if (theatres.length === 0) {
    theatres = [
      {
        _id: "th_pvr_001",
        name: "PVR Cinemas - Grand Galaxia",
        slug: "pvr",
        location: "Anna Nagar, Chennai",
        city: "Chennai",
        distance: "2.4 km away",
        amenities: ["4K Dolby Atmos", "Recliner Seats", "Food Court", "Valet Parking"],
        screenType: "IMAX 3D & 4K Laser",
        createdAt: new Date().toISOString(),
      },
      {
        _id: "th_inox_002",
        name: "INOX Multiplex - City Mall",
        slug: "inox",
        location: "Royapettah, Chennai",
        city: "Chennai",
        distance: "4.1 km away",
        amenities: ["Dolby 7.1", "Laser Projection", "Gourmet Snacks", "VIP Lounge"],
        screenType: "LUXE Screen",
        createdAt: new Date().toISOString(),
      },
      {
        _id: "th_ags_003",
        name: "AGS Cinemas - IT Corridor",
        slug: "ags",
        location: "OMR, Navalur, Chennai",
        city: "Chennai",
        distance: "6.8 km away",
        amenities: ["4K Projection", "Gourmet Snack Bar", "Spacious Seats"],
        screenType: "Dolby Atmos",
        createdAt: new Date().toISOString(),
      },
      {
        _id: "th_luxe_004",
        name: "Luxe Cinemas - Velocity Mall",
        slug: "luxe",
        location: "Velachery, Chennai",
        city: "Chennai",
        distance: "8.2 km away",
        amenities: ["RGB Laser", "IMAX Screen", "VIP Lounge", "Cafe"],
        screenType: "IMAX Experience",
        createdAt: new Date().toISOString(),
      },
    ];
    writeJson("theatres.json", theatres);
  }

  // Shows
  let shows = readJson("shows.json", []);
  if (shows.length === 0) {
    const dates = ["Today", "Tomorrow", "Sunday"];
    const timeSlots = [
      { time: "10:00 AM", status: "Available", type: "4K Dolby" },
      { time: "02:00 PM", status: "Fast Filling", type: "IMAX 3D" },
      { time: "06:00 PM", status: "Fast Filling", type: "4K Laser" },
      { time: "10:00 PM", status: "Available", type: "Dolby Atmos" },
    ];

    const nowShowing = movies.filter((m) => m.status === "now_showing");
    let showIdCounter = 1;

    for (const movie of nowShowing) {
      for (const theatre of theatres) {
        for (const date of dates) {
          for (const slot of timeSlots) {
            const preBooked = slot.status === "Fast Filling" ? ["A3", "A4", "B5", "C2", "D7"] : ["A1", "B2"];
            shows.push({
              _id: `shw_${showIdCounter++}`,
              movie: movie._id,
              theatre: theatre._id,
              showDate: date,
              showTime: slot.time,
              screenName: `${theatre.name.split("-")[0].trim()} Screen 1`,
              screenType: slot.type,
              pricing: {
                regular: movie.price || 180,
                premium: (movie.price || 180) + 40,
                recliner: 350,
              },
              bookedSeats: preBooked,
              totalSeats: 40,
              status: slot.status,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
    }
    writeJson("shows.json", shows);
  }

  // Bookings
  readJson("bookings.json", []);
};

// ==================== STORAGE ABSTRACTION API ====================

// --- USERS ---
export const findUserByEmail = async (email) => {
  const normalized = email.toLowerCase().trim();
  if (isMongoActive()) {
    return await User.findOne({ email: normalized });
  }
  const users = readJson("users.json", []);
  const u = users.find((user) => user.email === normalized);
  if (!u) return null;
  return {
    ...u,
    comparePassword: async (pwd) => await bcrypt.compare(pwd, u.password),
  };
};

export const findUserById = async (id) => {
  const idStr = String(id || "");
  if (isMongoActive() && /^[0-9a-fA-F]{24}$/.test(idStr)) {
    return await User.findById(idStr).select("-password");
  }
  const users = readJson("users.json", []);
  const u = users.find((user) => user._id === idStr);
  if (!u) return null;
  const { password, ...safeUser } = u;
  return safeUser;
};

export const createUser = async ({ name, email, password, phone, role = "customer" }) => {
  const normalized = email.toLowerCase().trim();
  if (isMongoActive()) {
    return await User.create({ name, email: normalized, password, phone, role });
  }
  const users = readJson("users.json", []);
  const hashedPassword = await bcrypt.hash(password, 10);
  const newUser = {
    _id: `usr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name,
    email: normalized,
    password: hashedPassword,
    phone: phone || "",
    role,
    createdAt: new Date().toISOString(),
  };
  users.push(newUser);
  writeJson("users.json", users);
  return newUser;
};

// --- MOVIES ---
export const getMovies = async ({ status, search, trending }) => {
  if (isMongoActive()) {
    let query = {};
    if (status) query.status = status;
    if (trending === "true") query.isTrending = true;
    if (search && search.trim() !== "") {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { genre: regex }, { language: regex }];
    }
    return await Movie.find(query).sort({ createdAt: -1 });
  }

  let movies = readJson("movies.json", []);
  if (status) {
    movies = movies.filter((m) => m.status === status);
  }
  if (trending === "true") {
    movies = movies.filter((m) => m.isTrending);
  }
  if (search && search.trim() !== "") {
    const q = search.trim().toLowerCase();
    movies = movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        (m.language && m.language.toLowerCase().includes(q))
    );
  }
  return movies;
};

export const findMovieBySlugOrId = async (idOrSlug) => {
  if (isMongoActive()) {
    if (idOrSlug.match(/^[0-9a-fA-F]{24}$/)) {
      return await Movie.findById(idOrSlug);
    }
    return await Movie.findOne({ slug: idOrSlug.toLowerCase() });
  }
  const movies = readJson("movies.json", []);
  return (
    movies.find(
      (m) => m._id === idOrSlug || m.slug.toLowerCase() === idOrSlug.toLowerCase()
    ) || null
  );
};

export const createMovie = async (movieData) => {
  if (isMongoActive()) {
    return await Movie.create(movieData);
  }
  const movies = readJson("movies.json", []);
  const newMovie = {
    _id: `mov_${Date.now()}`,
    ...movieData,
    createdAt: new Date().toISOString(),
  };
  movies.unshift(newMovie);
  writeJson("movies.json", movies);
  return newMovie;
};

export const updateMovie = async (id, movieData) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Movie.findByIdAndUpdate(id, movieData, { new: true });
  }
  const movies = readJson("movies.json", []);
  const index = movies.findIndex((m) => m._id === id || m.slug === id);
  if (index === -1) return null;
  movies[index] = { ...movies[index], ...movieData };
  writeJson("movies.json", movies);
  return movies[index];
};

export const deleteMovie = async (id) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Movie.findByIdAndDelete(id);
  }
  let movies = readJson("movies.json", []);
  const initialLen = movies.length;
  movies = movies.filter((m) => m._id !== id && m.slug !== id);
  writeJson("movies.json", movies);
  return movies.length !== initialLen;
};

// --- THEATRES ---
export const getTheatres = async () => {
  if (isMongoActive()) {
    return await Theatre.find().sort({ createdAt: 1 });
  }
  return readJson("theatres.json", []);
};

export const findTheatreByIdOrSlug = async (idOrSlug) => {
  if (isMongoActive()) {
    if (idOrSlug.match(/^[0-9a-fA-F]{24}$/)) {
      return await Theatre.findById(idOrSlug);
    }
    return await Theatre.findOne({ slug: idOrSlug.toLowerCase() });
  }
  const theatres = readJson("theatres.json", []);
  return (
    theatres.find(
      (t) => t._id === idOrSlug || t.slug.toLowerCase() === idOrSlug.toLowerCase()
    ) || null
  );
};

export const createTheatre = async (theatreData) => {
  if (isMongoActive()) {
    return await Theatre.create(theatreData);
  }
  const theatres = readJson("theatres.json", []);
  const newTheatre = {
    _id: `th_${Date.now()}`,
    ...theatreData,
    createdAt: new Date().toISOString(),
  };
  theatres.push(newTheatre);
  writeJson("theatres.json", theatres);
  return newTheatre;
};

export const updateTheatre = async (id, theatreData) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Theatre.findByIdAndUpdate(id, theatreData, { new: true });
  }
  const theatres = readJson("theatres.json", []);
  const index = theatres.findIndex((t) => t._id === id || t.slug === id);
  if (index === -1) return null;
  theatres[index] = { ...theatres[index], ...theatreData };
  writeJson("theatres.json", theatres);
  return theatres[index];
};

export const deleteTheatre = async (id) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Theatre.findByIdAndDelete(id);
  }
  let theatres = readJson("theatres.json", []);
  theatres = theatres.filter((t) => t._id !== id && t.slug !== id);
  writeJson("theatres.json", theatres);
  return true;
};

// --- SHOWS ---
export const getShows = async ({ movieId, movieSlug, theatreId, showDate }) => {
  if (isMongoActive()) {
    let query = {};
    if (movieId) query.movie = movieId;
    else if (movieSlug) {
      const m = await Movie.findOne({ slug: movieSlug.toLowerCase() });
      if (m) query.movie = m._id;
    }
    if (theatreId) query.theatre = theatreId;
    if (showDate) query.showDate = showDate;

    return await Show.find(query)
      .populate("movie", "title slug image rating genre duration language price")
      .populate("theatre", "name slug location distance amenities screenType")
      .populate("screen", "screenNumber screenName screenType soundFormat projectionType capacity")
      .sort({ showDate: 1, showTime: 1 });
  }

  let shows = readJson("shows.json", []);
  const movies = readJson("movies.json", []);
  const theatres = readJson("theatres.json", []);

  if (movieId) {
    shows = shows.filter((s) => s.movie === movieId);
  } else if (movieSlug) {
    const m = movies.find((mov) => mov.slug === movieSlug.toLowerCase());
    if (m) {
      shows = shows.filter((s) => s.movie === m._id);
    }
  }

  if (theatreId) {
    shows = shows.filter((s) => s.theatre === theatreId);
  }

  if (showDate) {
    shows = shows.filter((s) => s.showDate === showDate);
  }

  // Populate references
  return shows.map((s) => ({
    ...s,
    movie: movies.find((m) => m._id === s.movie) || { title: "Movie", slug: "movie" },
    theatre: theatres.find((t) => t._id === s.theatre) || { name: "Theatre", location: "Chennai" },
  }));
};

export const findShowById = async (id) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Show.findById(id)
      .populate("movie", "title slug image rating genre duration price")
      .populate("theatre", "name slug location amenities screenType")
      .populate("screen", "screenNumber screenName screenType soundFormat projectionType capacity");
  }

  const shows = readJson("shows.json", []);
  const s = shows.find((show) => show._id === id);
  if (!s) return null;

  const movies = readJson("movies.json", []);
  const theatres = readJson("theatres.json", []);

  return {
    ...s,
    movie: movies.find((m) => m._id === s.movie) || { title: "Movie", slug: "movie" },
    theatre: theatres.find((t) => t._id === s.theatre) || { name: "Theatre", location: "Chennai" },
  };
};

export const createShow = async (showData) => {
  if (isMongoActive()) {
    return await Show.create(showData);
  }
  const shows = readJson("shows.json", []);
  const newShow = {
    _id: `shw_${Date.now()}`,
    ...showData,
    bookedSeats: showData.bookedSeats || [],
    createdAt: new Date().toISOString(),
  };
  shows.push(newShow);
  writeJson("shows.json", shows);
  return newShow;
};

export const updateShow = async (id, showData) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Show.findByIdAndUpdate(id, showData, { new: true });
  }
  const shows = readJson("shows.json", []);
  const index = shows.findIndex((s) => s._id === id);
  if (index === -1) return null;
  shows[index] = { ...shows[index], ...showData };
  writeJson("shows.json", shows);
  return shows[index];
};

export const deleteShow = async (id) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Show.findByIdAndDelete(id);
  }
  let shows = readJson("shows.json", []);
  shows = shows.filter((s) => s._id !== id);
  writeJson("shows.json", shows);
  return true;
};

// --- BOOKINGS & DOUBLE-BOOKING PREVENTION ---
export const saveBooking = async (bookingData) => {
  const { showId, seats } = bookingData;

  // 1. Verify and atomically reserve seats
  if (isMongoActive()) {
    if (showId && showId.match(/^[0-9a-fA-F]{24}$/)) {
      const showDoc = await Show.findById(showId);
      if (showDoc) {
        const conflicting = seats.filter((seat) => showDoc.bookedSeats.includes(seat));
        if (conflicting.length > 0) {
          throw new Error(`Seats ${conflicting.join(", ")} are already booked. Please choose available seats.`);
        }

        const updated = await Show.findOneAndUpdate(
          { _id: showId, bookedSeats: { $nin: seats } },
          { $addToSet: { bookedSeats: { $each: seats } } },
          { new: true }
        );

        if (!updated) {
          throw new Error("One or more seats have just been booked. Please choose other seats.");
        }
      }
    }

    return await Booking.create(bookingData);
  }

  // Local storage atomic check
  const shows = readJson("shows.json", []);
  let matchedShow = null;
  if (showId) {
    matchedShow = shows.find((s) => s._id === showId);
  }

  if (matchedShow) {
    const conflicting = seats.filter((seat) => (matchedShow.bookedSeats || []).includes(seat));
    if (conflicting.length > 0) {
      throw new Error(`Seats ${conflicting.join(", ")} are already booked. Please select available seats.`);
    }

    matchedShow.bookedSeats = [...(matchedShow.bookedSeats || []), ...seats];
    if (matchedShow.bookedSeats.length >= (matchedShow.totalSeats || 40)) {
      matchedShow.status = "Sold Out";
    } else if (matchedShow.bookedSeats.length >= (matchedShow.totalSeats || 40) * 0.7) {
      matchedShow.status = "Almost Full";
    }
    writeJson("shows.json", shows);
  }

  const bookings = readJson("bookings.json", []);
  const newBooking = {
    _id: `bkg_${Date.now()}`,
    ...bookingData,
    createdAt: new Date().toISOString(),
  };
  bookings.unshift(newBooking);
  writeJson("bookings.json", bookings);
  return newBooking;
};

export const getBookingsByUser = async (userId) => {
  if (isMongoActive()) {
    return await Booking.find({ user: userId }).sort({ createdAt: -1 });
  }
  const bookings = readJson("bookings.json", []);
  return bookings.filter((b) => b.user === userId || b.customerEmail === userId);
};

export const getBookingById = async (id) => {
  if (isMongoActive()) {
    if (id.startsWith("CP-")) return await Booking.findOne({ bookingId: id });
    if (id.match(/^[0-9a-fA-F]{24}$/)) return await Booking.findById(id);
    return await Booking.findOne({ bookingId: id });
  }
  const bookings = readJson("bookings.json", []);
  return bookings.find((b) => b._id === id || b.bookingId === id) || null;
};

export const cancelBooking = async (id) => {
  if (isMongoActive()) {
    const idStr = String(id || "");
    const booking = /^[0-9a-fA-F]{24}$/.test(idStr)
      ? await Booking.findById(idStr)
      : await Booking.findOne({ bookingId: idStr });
    if (!booking) return null;
    booking.bookingStatus = "cancelled";
    await booking.save();

    if (booking.show) {
      await Show.findByIdAndUpdate(booking.show, {
        $pull: { bookedSeats: { $in: booking.seats } },
        $set: { status: "Available" },
      });
    }
    return booking;
  }

  const bookings = readJson("bookings.json", []);
  const booking = bookings.find((b) => b._id === id || b.bookingId === id);
  if (!booking) return null;

  booking.bookingStatus = "cancelled";
  writeJson("bookings.json", bookings);

  // Free seats
  if (booking.show) {
    const shows = readJson("shows.json", []);
    const show = shows.find((s) => s._id === booking.show);
    if (show && show.bookedSeats) {
      show.bookedSeats = show.bookedSeats.filter((seat) => !booking.seats.includes(seat));
      show.status = "Available";
      writeJson("shows.json", shows);
    }
  }

  return booking;
};

export const getAllBookings = async ({ movie, date, paymentStatus, bookingStatus, search }) => {
  if (isMongoActive()) {
    let query = {};
    if (movie) query.movieTitle = new RegExp(movie.trim(), "i");
    if (date) query.showDate = date.trim();
    if (paymentStatus) query.paymentStatus = paymentStatus.trim();
    if (bookingStatus) query.bookingStatus = bookingStatus.trim();
    if (search) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [
        { bookingId: regex },
        { customerName: regex },
        { customerEmail: regex },
        { movieTitle: regex },
        { theatreName: regex },
      ];
    }
    return await Booking.find(query).sort({ createdAt: -1 });
  }

  let bookings = readJson("bookings.json", []);
  if (movie) {
    const m = movie.toLowerCase();
    bookings = bookings.filter((b) => b.movieTitle && b.movieTitle.toLowerCase().includes(m));
  }
  if (date) {
    bookings = bookings.filter((b) => b.showDate === date);
  }
  if (paymentStatus) {
    bookings = bookings.filter((b) => b.paymentStatus === paymentStatus);
  }
  if (bookingStatus) {
    bookings = bookings.filter((b) => b.bookingStatus === bookingStatus);
  }
  if (search) {
    const q = search.toLowerCase();
    bookings = bookings.filter(
      (b) =>
        (b.bookingId && b.bookingId.toLowerCase().includes(q)) ||
        (b.customerName && b.customerName.toLowerCase().includes(q)) ||
        (b.customerEmail && b.customerEmail.toLowerCase().includes(q)) ||
        (b.movieTitle && b.movieTitle.toLowerCase().includes(q)) ||
        (b.theatreName && b.theatreName.toLowerCase().includes(q))
    );
  }
  return bookings;
};

export const getAdminStats = async () => {
  if (isMongoActive()) {
    const totalCustomers = await User.countDocuments({ role: "customer" });
    const totalBookings = await Booking.countDocuments();
    const confirmedBookings = await Booking.countDocuments({ bookingStatus: "confirmed" });
    const revenueAgg = await Booking.aggregate([
      { $match: { paymentStatus: "completed", bookingStatus: "confirmed" } },
      { $group: { _id: null, totalRevenue: { $sum: "$totalAmount" } } },
    ]);
    const totalRevenue = revenueAgg.length > 0 ? revenueAgg[0].totalRevenue : 0;
    const totalMovies = await Movie.countDocuments();
    const nowShowingCount = await Movie.countDocuments({ status: "now_showing" });
    const comingSoonCount = await Movie.countDocuments({ status: "coming_soon" });
    const totalTheatres = await Theatre.countDocuments();
    const totalShows = await Show.countDocuments();
    const recentBookings = await Booking.find().sort({ createdAt: -1 }).limit(10);

    return {
      stats: {
        totalCustomers,
        totalBookings,
        confirmedBookings,
        totalRevenue,
        totalMovies,
        nowShowingCount,
        comingSoonCount,
        totalTheatres,
        totalShows,
      },
      recentBookings,
    };
  }

  const users = readJson("users.json", []);
  const movies = readJson("movies.json", []);
  const theatres = readJson("theatres.json", []);
  const shows = readJson("shows.json", []);
  const bookings = readJson("bookings.json", []);

  const totalCustomers = users.filter((u) => u.role === "customer").length;
  const totalBookings = bookings.length;
  const confirmedBookings = bookings.filter((b) => b.bookingStatus === "confirmed").length;
  const totalRevenue = bookings
    .filter((b) => b.paymentStatus === "completed" && b.bookingStatus === "confirmed")
    .reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);

  const totalMovies = movies.length;
  const nowShowingCount = movies.filter((m) => m.status === "now_showing").length;
  const comingSoonCount = movies.filter((m) => m.status === "coming_soon").length;
  const totalTheatres = theatres.length;
  const totalShows = shows.length;
  const recentBookings = bookings.slice(0, 10);

  return {
    stats: {
      totalCustomers,
      totalBookings,
      confirmedBookings,
      totalRevenue,
      totalMovies,
      nowShowingCount,
      comingSoonCount,
      totalTheatres,
      totalShows,
    },
    recentBookings,
  };
};

export const getAllCustomers = async () => {
  if (isMongoActive()) {
    return await User.find({ role: "customer" }).select("-password").sort({ createdAt: -1 });
  }
  const users = readJson("users.json", []);
  return users
    .filter((u) => u.role === "customer")
    .map(({ password, ...u }) => u);
};

// --- CITIES ---
export const getAllCities = async (filter = {}) => {
  if (isMongoActive()) {
    return await City.find(filter).sort({ name: 1 });
  }
  const cities = readJson("cities.json", []);
  return cities;
};

export const findCityByIdOrSlug = async (idOrSlug) => {
  if (isMongoActive()) {
    if (idOrSlug.match(/^[0-9a-fA-F]{24}$/)) {
      return await City.findById(idOrSlug);
    }
    return await City.findOne({ slug: idOrSlug.toLowerCase() });
  }
  const cities = readJson("cities.json", []);
  return (
    cities.find(
      (c) => c._id === idOrSlug || c.slug.toLowerCase() === idOrSlug.toLowerCase()
    ) || null
  );
};

export const createCity = async (cityData) => {
  if (isMongoActive()) {
    return await City.create(cityData);
  }
  const cities = readJson("cities.json", []);
  const newCity = {
    _id: `ct_${Date.now()}`,
    ...cityData,
    createdAt: new Date().toISOString(),
  };
  cities.push(newCity);
  writeJson("cities.json", cities);
  return newCity;
};

// --- SCREENS ---
export const getScreensByTheatre = async (theatreId) => {
  if (isMongoActive()) {
    return await Screen.find({ theatre: theatreId }).sort({ screenNumber: 1 });
  }
  const screens = readJson("screens.json", []);
  return screens
    .filter((s) => s.theatre === theatreId || s.theatreId === theatreId)
    .sort((a, b) => a.screenNumber - b.screenNumber);
};

export const findScreenById = async (screenId) => {
  if (isMongoActive() && screenId.match(/^[0-9a-fA-F]{24}$/)) {
    return await Screen.findById(screenId).populate("theatre", "name slug location city");
  }
  const screens = readJson("screens.json", []);
  return screens.find((s) => s._id === screenId) || null;
};

export const createScreen = async (screenData) => {
  if (isMongoActive()) {
    return await Screen.create(screenData);
  }
  const screens = readJson("screens.json", []);
  const newScreen = {
    _id: `scr_${Date.now()}`,
    ...screenData,
    createdAt: new Date().toISOString(),
  };
  screens.push(newScreen);
  writeJson("screens.json", screens);
  return newScreen;
};

export const updateScreen = async (id, screenData) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Screen.findByIdAndUpdate(id, screenData, { new: true });
  }
  const screens = readJson("screens.json", []);
  const index = screens.findIndex((s) => s._id === id);
  if (index === -1) return null;
  screens[index] = { ...screens[index], ...screenData };
  writeJson("screens.json", screens);
  return screens[index];
};

export const deleteScreen = async (id) => {
  if (isMongoActive() && id.match(/^[0-9a-fA-F]{24}$/)) {
    return await Screen.findByIdAndDelete(id);
  }
  let screens = readJson("screens.json", []);
  screens = screens.filter((s) => s._id !== id);
  writeJson("screens.json", screens);
  return true;
};

// --- SEAT LAYOUTS ---
export const findSeatLayoutByScreen = async (screenId) => {
  if (isMongoActive() && screenId.match(/^[0-9a-fA-F]{24}$/)) {
    return await SeatLayout.findOne({ screen: screenId });
  }
  const layouts = readJson("seatlayouts.json", []);
  return layouts.find((l) => l.screen === screenId || l.screenId === screenId) || null;
};

export const saveSeatLayout = async (screenId, layoutData) => {
  if (isMongoActive()) {
    return await SeatLayout.findOneAndUpdate(
      { screen: screenId },
      { ...layoutData, screen: screenId },
      { new: true, upsert: true, runValidators: true }
    );
  }
  const layouts = readJson("seatlayouts.json", []);
  const index = layouts.findIndex((l) => l.screen === screenId || l.screenId === screenId);
  const updatedLayout = {
    _id: index >= 0 ? layouts[index]._id : `lay_${Date.now()}`,
    screen: screenId,
    ...layoutData,
    updatedAt: new Date().toISOString(),
  };
  if (index >= 0) {
    layouts[index] = updatedLayout;
  } else {
    layouts.push(updatedLayout);
  }
  writeJson("seatlayouts.json", layouts);
  return updatedLayout;
};
