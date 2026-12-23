import {
  getTheatres,
  findTheatreByIdOrSlug,
  createTheatre as storeCreateTheatre,
  updateTheatre as storeUpdateTheatre,
  deleteTheatre as storeDeleteTheatre,
} from "../services/storageService.js";

// @desc    Get all theatres
// @route   GET /api/theatres
// @access  Public
export const getAllTheatres = async (req, res, next) => {
  try {
    const theatres = await getTheatres();
    res.status(200).json({
      success: true,
      count: theatres.length,
      theatres,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single theatre by ID or slug
// @route   GET /api/theatres/:idOrSlug
// @access  Public
export const getTheatreByIdOrSlug = async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    const theatre = await findTheatreByIdOrSlug(idOrSlug);

    if (!theatre) {
      return res.status(404).json({
        success: false,
        message: "Theatre not found.",
      });
    }

    res.status(200).json({
      success: true,
      theatre,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new theatre
// @route   POST /api/theatres
// @access  Private/Admin
export const createTheatre = async (req, res, next) => {
  try {
    const { name, slug, location, city, distance, amenities, screenType } = req.body;

    if (!name || !location) {
      return res.status(400).json({
        success: false,
        message: "Theatre name and location are required.",
      });
    }

    const generatedSlug =
      slug ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "");

    const theatre = await storeCreateTheatre({
      name,
      slug: generatedSlug,
      location,
      city: city || "Chennai",
      distance: distance || "2.5 km away",
      amenities: amenities || ["4K Dolby Atmos", "Air Conditioned", "Snack Bar"],
      screenType: screenType || "IMAX 3D & 4K Laser",
    });

    res.status(201).json({
      success: true,
      message: "Theatre created successfully.",
      theatre,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update theatre
// @route   PUT /api/theatres/:id
// @access  Private/Admin
export const updateTheatre = async (req, res, next) => {
  try {
    // Only super_admin / legacy admin may reassign a theatre's city or cityId
    if (req.user && !["super_admin", "admin"].includes(req.user.role)) {
      const existing = req.targetTheatre || (await findTheatreByIdOrSlug(req.params.id));
      if (!existing) {
        return res.status(404).json({ success: false, message: "Theatre not found." });
      }
      if (
        req.body.city !== undefined &&
        String(req.body.city).trim().toLowerCase() !==
          String(existing.city || "").trim().toLowerCase()
      ) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Only super administrators can change a theatre's city.",
        });
      }
      if (
        req.body.cityId !== undefined &&
        String(req.body.cityId ?? "") !== String(existing.cityId ?? "")
      ) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Only super administrators can change a theatre's cityId.",
        });
      }
    }

    const updated = await storeUpdateTheatre(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, message: "Theatre not found." });
    }

    res.status(200).json({
      success: true,
      message: "Theatre updated successfully.",
      theatre: updated,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete theatre
// @route   DELETE /api/theatres/:id
// @access  Private/Admin
export const deleteTheatre = async (req, res, next) => {
  try {
    await storeDeleteTheatre(req.params.id);
    res.status(200).json({
      success: true,
      message: "Theatre deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
};
