import { redis } from "../config/redis.js";
import { AppError } from "../utils/AppError.js";

const SESSION_PREFIX = "session:";

/* ---------------- GET SESSION KEY ---------------- */

function getSessionKey(familyId: string): string {
  return `${SESSION_PREFIX}${familyId}`;
}

/* ---------------- GET SESSION EXPIRY ---------------- */

function getSessionExpiry(expiresAt: Date): number {
  const timestamp = expiresAt.getTime();

  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) {
    throw new AppError("Invalid session expiration", 500);
  }

  return timestamp;
}

/* ---------------- CREATE SESSION ---------------- */

export async function createSession(
  familyId: string,
  userId: string,
  expiresAt: Date
): Promise<void> {
  await redis.set(
    getSessionKey(familyId),
    userId,
    "PXAT",
    getSessionExpiry(expiresAt)
  );
}

/* ---------------- VALIDATE SESSION ---------------- */

export async function validateSession(
  familyId: string,
  userId: string
): Promise<boolean> {
  const sessionUserId = await redis.get(
    getSessionKey(familyId)
  );

  return sessionUserId === userId;
}

/* ---------------- EXTEND SESSION ---------------- */

export async function extendSession(
  familyId: string,
  expiresAt: Date
): Promise<void> {
  const result = await redis.pexpireat(
    getSessionKey(familyId),
    getSessionExpiry(expiresAt)
  );

  if (result !== 1) {
    throw new AppError(
      "Session has been revoked. Please log in again.",
      401
    );
  }
}

/* ---------------- DELETE SESSION ---------------- */

export async function deleteSession(
  familyId: string
): Promise<void> {
  await redis.del(getSessionKey(familyId));
}