import mongoose from "mongoose";
import { attachDatabasePool } from "@vercel/functions";

/**
 * One shared MongoDB connection per process.
 *
 * - The connect promise is cached, so concurrent requests during start-up (or after
 *   a dropped connection) wait for the same attempt instead of each opening a new one.
 * - The pool is kept small and idle sockets are closed. The driver opens a pool for
 *   every replica-set member (3 on Atlas), so the old minPoolSize 10 / maxPoolSize 100
 *   meant 30 sockets at rest and up to ~300 under load from a single process, and the
 *   sockets never closed once opened.
 * Tune with MONGODB_MAX_POOL_SIZE if a deployment genuinely needs more.
 *
 * On Vercel every function instance is a separate process with its own client, and a page that
 * fires 15 requests at once can start ~10 instances. So there the pool is tiny (3) and idle
 * sockets close after 5s; attachDatabasePool keeps the instance alive just long enough to close
 * them, instead of a suspended instance holding its sockets open until Atlas times them out.
 */
const ON_VERCEL = Boolean(process.env.VERCEL);
let connecting: Promise<typeof mongoose> | null = null;

/** True when connected (or reconnecting by itself), false when the database could not be reached. */
export async function connectDB(): Promise<boolean> {
  // 1 = connected
  if (mongoose.connection.readyState === 1) return true;

  if (!connecting) {
    const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/islah_db";
    const maxPoolSize = Number(process.env.MONGODB_MAX_POOL_SIZE) || (ON_VERCEL ? 3 : 10);

    connecting = mongoose
      .connect(uri, {
        maxPoolSize,
        minPoolSize: 0,
        maxIdleTimeMS: ON_VERCEL ? 5_000 : 30_000,
        maxConnecting: 2,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      })
      .then((m) => {
        if (ON_VERCEL) {
          try {
            attachDatabasePool(m.connection.getClient());
          } catch (err) {
            console.warn("[MongoDB] attachDatabasePool unavailable:", err);
          }
        }
        console.log(
          `[MongoDB] Connected to ${m.connection.host}/${m.connection.name} (maxPoolSize ${maxPoolSize})`
        );
        return m;
      })
      .catch((error) => {
        // Let the next request try again instead of caching the failure.
        connecting = null;
        throw error;
      });
  }

  try {
    await connecting;
    return true;
  } catch (error) {
    console.error("[MongoDB] Connection error:", error);
    // In local dev, allow server to continue running if MongoDB is not yet started
    console.warn("[MongoDB] Please ensure MongoDB is running or configure MONGODB_URI in .env");
    return false;
  }
}

/** Close the pool on shutdown so restarts (deploys, tsx watch) don't leave sockets open. */
export async function disconnectDB(): Promise<void> {
  connecting = null;
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
