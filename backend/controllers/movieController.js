import {
  getMovies,
  findMovieBySlugOrId,
  createMovie as storeCreateMovie,
  updateMovie as storeUpdateMovie,
  deleteMovie as storeDeleteMovie,
} from "../services/storageService.js";

// @desc    Get all movies with optional status and search filter
// @route   GET /api/movies
// @access  Public
export const getAllMovies = async (req, res, next) => {
  try {
    const { status, search, trending } = req.query;
    const movies = await getMovies({ status, search, trending });

    res.status(200).json({
      success: true,
      count: movies.length,
      movies,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single movie by slug or ID
// @route   GET /api/movies/:idOrSlug
// @access  Public
export const getMovieBySlugOrId = async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    const movie = await findMovieBySlugOrId(idOrSlug);

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: `Movie with identifier "${idOrSlug}" not found.`,
      });
    }

    res.status(200).json({
      success: true,
      movie,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new movie
// @route   POST /api/movies
// @access  Private/Admin
export const createMovie = async (req, res, next) => {
  try {
    const {
      title,
      slug,
      image,
      backdrop,
      tagline,
      rating,
      genre,
      language,
      duration,
      price,
      description,
      cast,
      status,
      releaseDate,
      isTrending,
    } = req.body;

    if (!title || !description || !image) {
      return res.status(400).json({
        success: false,
        message: "Title, description, and poster image are required.",
      });
    }

    const generatedSlug =
      slug ||
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "");

    const existing = await findMovieBySlugOrId(generatedSlug);
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `A movie with slug "${generatedSlug}" already exists.`,
      });
    }

    const movie = await storeCreateMovie({
      title,
      slug: generatedSlug,
      image,
      backdrop: backdrop || image,
      tagline: tagline || "",
      rating: rating || "8.5 / 10",
      genre: genre || "Action Thriller",
      language: language || "Tamil",
      duration: duration || "2h 30m",
      price: price ? Number(price) : 180,
      description,
      cast: cast || [],
      status: status || "now_showing",
      releaseDate: releaseDate || "Now Showing",
      isTrending: !!isTrending,
    });

    res.status(201).json({
      success: true,
      message: "Movie added successfully.",
      movie,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update an existing movie
// @route   PUT /api/movies/:id
// @access  Private/Admin
export const updateMovie = async (req, res, next) => {
  try {
    const updatedMovie = await storeUpdateMovie(req.params.id, req.body);
    if (!updatedMovie) {
      return res.status(404).json({ success: false, message: "Movie not found." });
    }

    res.status(200).json({
      success: true,
      message: "Movie updated successfully.",
      movie: updatedMovie,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a movie
// @route   DELETE /api/movies/:id
// @access  Private/Admin
export const deleteMovie = async (req, res, next) => {
  try {
    const deleted = await storeDeleteMovie(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Movie not found." });
    }

    res.status(200).json({
      success: true,
      message: "Movie deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
};
