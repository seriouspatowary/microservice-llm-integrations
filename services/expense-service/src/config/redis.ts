import { createClient } from "redis";

const REDIS_URL = process.env.REDIS_URL;

if (!REDIS_URL) {
  throw new Error("REDIS_URL is required");
}

export const redis = createClient({
  url: REDIS_URL,
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 5000,
  },
});

/* ---------------- REDIS EVENTS ---------------- */

redis.on("error", (error: Error) => {
  console.error("Redis error:", error.message);
});

/* ---------------- REDIS CONNECTION ---------------- */

export async function connectRedis(): Promise<void> {
  if (!redis.isOpen) {
    await redis.connect();
    console.log("Redis connected successfully");
  }
}