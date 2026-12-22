import jwt from "jsonwebtoken";
import {
  randomBytes,
  randomUUID,
  createHash,
} from "node:crypto";

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

if (!JWT_ACCESS_SECRET || JWT_ACCESS_SECRET.length < 32) {
  throw new Error(
    "JWT_ACCESS_SECRET must contain at least 32 characters"
  );
}

export interface AccessTokenPayload {
  sub: string;
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
  sid: string;
}

export const ACCESS_TOKEN_EXPIRY = "5m";

export const REFRESH_TOKEN_EXPIRY_MS =
  7 * 24 * 60 * 60 * 1000;

// Generate access token
export function generateAccessToken(
  payload: AccessTokenPayload
): string {
  return jwt.sign(
    {
      sub: payload.sub,
      name: payload.name,
      email: payload.email,
      roles: payload.roles,
      permissions: payload.permissions,
      sid: payload.sid,
      tokenType: "access",
    },
    JWT_ACCESS_SECRET!,
    {
      algorithm: "HS256",
      expiresIn: ACCESS_TOKEN_EXPIRY,
      issuer: "auth-service",
      audience: "microservices",
      jwtid: randomUUID(),
    }
  );
}

// Generate cryptographically secure refresh token
export function generateRefreshToken(): string {
  return randomBytes(64).toString("base64url");
}

// Hash refresh token before storing in PostgreSQL
export function hashRefreshToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

// Calculate refresh token expiration
export function getRefreshTokenExpiry(): Date {
  return new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);
}