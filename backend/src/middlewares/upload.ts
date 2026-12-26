import multer from "multer";

// Use memory storage to stream files directly into Cloudinary without writing to disk
const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 4 * 1024 * 1024, // Vercel refuses requests over about 4.5 MB
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported file type: ${file.mimetype}. Allowed types: JPG, PNG, WEBP, GIF, PDF, DOC, DOCX.`
        )
      );
    }
  },
});
