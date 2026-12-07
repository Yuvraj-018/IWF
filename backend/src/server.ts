import dotenv from "dotenv";
dotenv.config();

import { createApp } from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";

const PORT = process.env.PORT || 5000;

async function bootstrap() {
  await connectDB();

  const app = createApp();

  const server = app.listen(PORT, () => {
    console.log(`===============================================`);
    console.log(`  ISLAH Backend Server running on port ${PORT}`);
    console.log(`  Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`  Health Check: http://localhost:${PORT}/api/health`);
    console.log(`===============================================`);
  });

  // Close HTTP and MongoDB cleanly so restarts don't leave orphaned connections.
  const shutdown = (signal: string) => {
    console.log(`[Server] ${signal} received, shutting down…`);
    server.close(() => {
      disconnectDB().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
