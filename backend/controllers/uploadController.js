import cloudinary, { isCloudinaryConfigured, configureCloudinary } from "../config/cloudinary.js";

// @desc    Upload movie poster to Cloudinary
// @route   POST /api/admin/upload/poster
// @access  Private/Admin
export const uploadMoviePoster = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No poster image provided. Please select an image file.",
      });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(500).json({
        success: false,
        message:
          "Cloudinary credentials are missing or incomplete. Please ensure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are set in your backend .env file.",
      });
    }

    configureCloudinary();

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "cinepass/posters",
        resource_type: "image",
        transformation: [
          { quality: "auto" },
          { fetch_format: "auto" },
        ],
      },
      (error, result) => {
        if (error) {
          return res.status(500).json({
            success: false,
            message: `Cloudinary upload failed: ${error.message || "Unknown error"}`,
          });
        }

        res.status(200).json({
          success: true,
          message: "Poster uploaded successfully.",
          imageUrl: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          format: result.format,
        });
      }
    );

    uploadStream.end(req.file.buffer);
  } catch (error) {
    next(error);
  }
};

export default uploadMoviePoster;

