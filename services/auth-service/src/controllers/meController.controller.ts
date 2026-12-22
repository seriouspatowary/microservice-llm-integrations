import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../utils/AppError.js";
import { sendResponse } from "../utils/apiResponse.js";


export function meController(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    sendResponse(
      res,
      200,
      "User profile fetched successfully",
      {
        user: {
          id: req.auth.sub,
          name: req.auth.name,
          email: req.auth.email,
          roles: req.auth.roles,
          permissions: req.auth.permissions,
        },
      }
    );
  } catch (error) {
    next(error);
  }
}