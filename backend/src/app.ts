import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import fs from "fs";
import { apiRouter } from "./routes/index.js";
import { notFoundHandler, globalErrorHandler } from "./middlewares/errorHandler.js";
import { securitySanitizer } from "./middlewares/securitySanitizer.js";
import { connectDB } from "./config/db.js";
import { hasCopy } from "./middlewares/cache.js";

export function createApp() {
  const app = express();

  // Lazy DB connection middleware for serverless environments (e.g. Vercel)
  // A public page's data that is in memory does not wait for it, so the website stays up when it is down.
  app.use(async (req, _res, next) => {
    if (hasCopy(req)) void connectDB();
    else (req as any).dbDown = !(await connectDB());
    next();
  });

  // Security headers: Clickjacking protection, XSS filter, MIME sniffing prevention, Hide X-Powered-By
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      frameguard: { action: "deny" },
      noSniff: true,
      xssFilter: true,
      hidePoweredBy: true,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow mobile apps, curl, postman, and local dev ports
        if (
          !origin ||
          /^http:\/\/localhost(:\d+)?$/.test(origin) ||
          /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) ||
          (process.env.CLIENT_URL && origin === process.env.CLIENT_URL) ||
          (process.env.CMS_URL && origin === process.env.CMS_URL) ||
          (process.env.ADMIN_URL && origin === process.env.ADMIN_URL) ||
          origin === "https://iwf-89zl.vercel.app" ||
          /^https:\/\/([a-zA-Z0-9-]+\.)*iwfindia\.org$/.test(origin) ||
          /^https:\/\/([a-zA-Z0-9-]+\.)*vercel\.app$/.test(origin) ||
          /^https:\/\/([a-zA-Z0-9-]+\.)*railway\.app$/.test(origin)
        ) {
          callback(null, true);
        } else if (process.env.NODE_ENV === "production") {
          callback(new Error(`CORS blocked for untrusted origin: ${origin}`));
        } else {
          callback(null, true); // Permissive during preview/dev
        }
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "x-razorpay-signature", "x-member-token"],
    })
  );

  // Raw body parsing for Razorpay Webhook routes (MUST precede express.json for HMAC verification)
  app.use(
    ["/api/webhook/razorpay", "/api/payment/webhook"],
    express.raw({ type: "application/json" })
  );

  // Request body parsing - restricted to 1mb to prevent memory/CPU exhaustion DoS attacks
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  // Security Sanitizer: Neutralizes NoSQL injection and blocks scanner tools
  app.use(securitySanitizer);

  // Logging
  app.use(morgan("dev"));

  // Static files for local uploads fallback (safe for serverless environments like Vercel)
  try {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const uploadsDir = isServerless ? path.join("/tmp", "uploads") : path.resolve(process.cwd(), "uploads");
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    app.use("/uploads", express.static(uploadsDir));
  } catch (err) {
    console.warn("[APP] Bypassed local uploads directory creation (read-only serverless environment):", err);
  }

  // Without the database every other request would wait 10 seconds more and then fail anyway.
  app.use("/api", (req, res, next) => {
    if (!(req as any).dbDown || req.path === "/health") return next();
    res.setHeader("Retry-After", 30);
    res.status(503).json({ success: false, message: "The service is not available for a moment. Please try again shortly." });
  });

  // API Routes - strictly mounted at /api
  app.use("/api", apiRouter);

  // Fallback handlers
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

const app = createApp();
export default app;
