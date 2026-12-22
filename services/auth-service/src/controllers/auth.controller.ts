import type {
  Request,
  Response,
  NextFunction,
  CookieOptions,
} from "express";

import {
  loginSchema,
  registerSchema,
  updateUserParamsSchema,
  updateUserSchema,
} from "../validators/auth.schema.js";

import {
  getAllUsersService,
  loginUser,
  logoutUser,
  refreshUser,
  registerUser,
  updateUserService,
} from "../services/auth.service.js";

import { AppError } from "../utils/AppError.js";
import { sendResponse } from "../utils/apiResponse.js";
import { REFRESH_TOKEN_EXPIRY_MS } from "../utils/tokens.js";


/* ---------------- COOKIE CONFIGURATION ---------------- */

const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "none",
  path: "/api/auth",
};

/* ---------------- REGISTER ---------------- */

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError("Invalid registration data", 400);
    }

    const { name, email, password, role } = parsed.data;

    await registerUser(
      name,
      email.toLowerCase(),
      password,
      role
    );

    sendResponse(
      res,
      201,
      "Registered successfully"
    );

  } catch (error) {
    next(error);
  }
}

/* ---------------- LOGIN ---------------- */

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError("Invalid login data", 400);
    }

    const { email, password } = parsed.data;

    const result = await loginUser(
      email.toLowerCase(),
      password
    );

    const { refreshToken, ...loginResponse } = result;

    res.cookie("refreshToken", refreshToken, {
      ...refreshCookieOptions,
      maxAge: REFRESH_TOKEN_EXPIRY_MS,
    });

    res.setHeader("Cache-Control", "no-store");

    sendResponse(
      res,
      200,
      "Login successful",
      loginResponse
    );

  } catch (error) {
    next(error);
  }
}

/* ---------------- REFRESH TOKEN ---------------- */

export async function refreshController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (
      typeof refreshToken !== "string" ||
      !refreshToken
    ) {
      throw new AppError("Refresh token required", 401);
    }

    const result = await refreshUser(refreshToken);

    // Replace the old refresh token with the rotated token
    res.cookie("refreshToken", result.refreshToken, {
      ...refreshCookieOptions,
      maxAge: REFRESH_TOKEN_EXPIRY_MS,
    });

    res.setHeader("Cache-Control", "no-store");

    sendResponse(
      res,
      200,
      "Token refreshed successfully",
      {
        accessToken: result.accessToken,
      }
    );

  } catch (error) {
    next(error);
  }
}

/* ---------------- LOGOUT ---------------- */

export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const refreshToken = req.cookies?.refreshToken;

    res.setHeader("Cache-Control", "no-store");

    if (
      typeof refreshToken === "string" &&
      refreshToken.length > 0
    ) {
      await logoutUser(refreshToken);
    }

    // Clear refresh token cookie
    res.clearCookie(
      "refreshToken",
      refreshCookieOptions
    );

    sendResponse(
      res,
      200,
      "Logged out successfully"
    );

  } catch (error) {
    next(error);
  }
}

/* ---------------- GET ALL NON-ADMIN USERS ---------------- */

export async function getAllUsersController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    res.setHeader("Cache-Control", "no-store");

    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 5);

    if (!Number.isSafeInteger(page) || page < 1) {
      throw new AppError("Invalid page number", 400);
    }

    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new AppError("Invalid pagination limit", 400);
    }

    const { users, pagination } =
      await getAllUsersService(page, limit);

    sendResponse(
      res,
      200,
      "Users fetched successfully",
      users,
      pagination
    );
  } catch (error) {
    next(error);
  }
}

export async function UpdateUsersController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(
        "Authentication required",
        401
      );
    }

    res.setHeader("Cache-Control", "no-store");

    const paramsValidation =
      updateUserParamsSchema.safeParse(req.params);

    if (!paramsValidation.success) {
      throw new AppError("Invalid user ID", 400);
    }

    const validation =
      updateUserSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ||
          "Invalid request body",
        400
      );
    }

    const updatedUser = await updateUserService(
      paramsValidation.data.id,
      validation.data,
      {
        userId: req.auth.sub,
        roles: req.auth.roles,
        permissions: req.auth.permissions,
      }
    );

    sendResponse(
      res,
      200,
      "User updated successfully",
      updatedUser
    );

  } catch (error) {
    next(error);
  }
}