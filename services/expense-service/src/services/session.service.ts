import { redis } from "../config/redis.js";

const SESSION_PREFIX = "session:";

/* ---------------- GET SESSION KEY ---------------- */

function getSessionKey(familyId: string): string {
  return `${SESSION_PREFIX}${familyId}`;
}

/* ---------------- VALIDATE SESSION ---------------- */

export async function validateSession(
  familyId: string,
  userId: string
): Promise<boolean> {
  if (!redis.isReady) {
    throw new Error("Redis is unavailable");
  }

  const sessionUserId = await redis.get(
    getSessionKey(familyId)
  );

  return sessionUserId === userId;
}