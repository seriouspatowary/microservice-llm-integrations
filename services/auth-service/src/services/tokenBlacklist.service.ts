import { redis } from "../config/redis.js";


const TOKEN_BLACKLIST_PREFIX = "auth:blacklist:token:";
const SESSION_BLACKLIST_PREFIX = "auth:blacklist:session:";

const ACCESS_TOKEN_TTL = 5 * 60;

// Blacklist an individual access token
export async function blacklistToken(
  jti: string,
  exp: number
): Promise<void> {
  const currentTime = Math.floor(Date.now() / 1000);

  const ttl = exp - currentTime;

  if (ttl <= 0) return;

  await redis.set(
    `${TOKEN_BLACKLIST_PREFIX}${jti}`,
    "1",
    "EX",
    ttl
  );
}

// Blacklist an entire session
export async function blacklistSession(
  sid: string
): Promise<void> {
  await redis.set(
    `${SESSION_BLACKLIST_PREFIX}${sid}`,
    "1",
    "EX",
    ACCESS_TOKEN_TTL
  );
}

// Check whether an individual token is blacklisted
export async function isTokenBlacklisted(
  jti: string
): Promise<boolean> {
  const result = await redis.exists(
    `${TOKEN_BLACKLIST_PREFIX}${jti}`
  );

  return result > 0;
}

// Check whether a session is blacklisted
export async function isSessionBlacklisted(
  sid: string
): Promise<boolean> {
  const result = await redis.exists(
    `${SESSION_BLACKLIST_PREFIX}${sid}`
  );

  return result > 0;
}

// Check both token and session revocation
export async function isAccessRevoked(
  jti: string,
  sid: string
): Promise<boolean> {
  const result = await redis.exists(
    `${TOKEN_BLACKLIST_PREFIX}${jti}`,
    `${SESSION_BLACKLIST_PREFIX}${sid}`
  );

  return result > 0;
}