import { redis } from "../config/redis.js";

const SESSION_TTL = 7 * 24 * 60 * 60;

// Create a session during login
export async function createSession(
  familyId: string,
  userId: string
): Promise<void> {
  await redis.set(
    `session:${familyId}`,
    userId,
    "EX",
    SESSION_TTL
  );
}

// Validate an active session
export async function validateSession(
  familyId: string,
  userId: string
): Promise<boolean> {
  const sessionUserId = await redis.get(
    `session:${familyId}`
  );

  return sessionUserId === userId;
}

// Extend session lifetime during refresh
export async function extendSession(
  familyId: string
): Promise<void> {
  const result = await redis.expire(
    `session:${familyId}`,
    SESSION_TTL
  );

  if (result !== 1) {
    throw new Error("SESSION_REVOKED");
  }
}

// Delete a session during logout or reuse detection
export async function deleteSession(
  familyId: string
): Promise<void> {
  await redis.del(`session:${familyId}`);
}