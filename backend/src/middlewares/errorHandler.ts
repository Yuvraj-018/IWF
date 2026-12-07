import { Request, Response, NextFunction } from "express";

export function notFoundHandler(req: Request, res: Response, _next: NextFunction): void {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
}

export function globalErrorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // File upload problems are the user's to fix (too big / wrong type), not server errors.
  if (err?.name === "MulterError" || String(err?.message || "").startsWith("Unsupported file type")) {
    res.status(400).json({
      success: false,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? "File is too large. Please upload a file under 10 MB."
          : err.message || "File could not be uploaded.",
    });
    return;
  }
  console.error("[Unhandled Error]:", err);
  const status = err.status || 500;
  res.status(status).json({
    success: false,
    message: err.message || "Internal server error",
    stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
}
