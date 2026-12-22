import type {
  Request,
  Response,
  NextFunction,
} from "express";

import jwt from "jsonwebtoken";



import { AppError } from "../utils/AppError.js";
import { ACCESS_TOKEN_EXPIRY } from "../constants/auth.js";
import { validateSession } from "../services/session.service.js";

/* ---------------- TYPES ---------------- */

export interface AuthUser {
  sub: string;
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
  jti: string;
  sid: string;
}

/* ---------------- EXTEND EXPRESS REQUEST ---------------- */

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

/* ---------------- JWT CONFIGURATION ---------------- */

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET as string;

if (!JWT_ACCESS_SECRET || JWT_ACCESS_SECRET.length < 32) {
  throw new Error(
    "JWT_ACCESS_SECRET must contain at least 32 characters"
  );
}

/* ---------------- AUTHENTICATION MIDDLEWARE ---------------- */

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    /* ---------------- EXTRACT ACCESS TOKEN ---------------- */

    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      throw new AppError("Access token required", 401);
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      throw new AppError("Access token required", 401);
    }

    /* ---------------- JWT VALIDATION ---------------- */

    let decoded: string | jwt.JwtPayload;

    try {
      decoded = jwt.verify(token, JWT_ACCESS_SECRET, {
        issuer: "auth-service",
        audience: "microservices",
        algorithms: ["HS256"],
        maxAge: ACCESS_TOKEN_EXPIRY,
      });
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError("Access token expired", 401);
      }

      if (error instanceof jwt.JsonWebTokenError) {
        throw new AppError("Invalid access token", 401);
      }

      throw error;
    }

    /* ---------------- PAYLOAD VALIDATION ---------------- */

    if (
      typeof decoded === "string" ||
      decoded.tokenType !== "access" ||
      typeof decoded.exp !== "number" ||
      typeof decoded.iat !== "number" ||
      typeof decoded.jti !== "string" ||
      !decoded.jti ||
      typeof decoded.sid !== "string" ||
      !decoded.sid ||
      typeof decoded.sub !== "string" ||
      !decoded.sub ||
      typeof decoded.name !== "string" ||
      typeof decoded.email !== "string" ||
      !Array.isArray(decoded.roles) ||
      !decoded.roles.every(
        (role) => typeof role === "string"
      ) ||
      !Array.isArray(decoded.permissions) ||
      !decoded.permissions.every(
        (permission) => typeof permission === "string"
      )
    ) {
      throw new AppError(
        "Invalid access token payload",
        401
      );
    }

    /* ---------------- REDIS SESSION VALIDATION ---------------- */

    let isSessionValid: boolean;

    try {
      isSessionValid = await validateSession(
        decoded.sid,
        decoded.sub
      );
    } catch (error) {
      console.error(
        "Redis session validation failed:",
        error
      );

      throw new AppError(
        "Authentication service temporarily unavailable",
        503
      );
    }

    if (!isSessionValid) {
      throw new AppError(
        "Session expired or revoked",
        401
      );
    }

    /* ---------------- ATTACH AUTHENTICATED USER ---------------- */

    req.auth = {
      sub: decoded.sub,
      name: decoded.name,
      email: decoded.email,
      roles: decoded.roles,
      permissions: decoded.permissions,
      jti: decoded.jti,
      sid: decoded.sid,
    };
  } catch (error) {
    next(error);
    return;
  }

  next();
}