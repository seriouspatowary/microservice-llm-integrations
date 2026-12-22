import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../utils/AppError.js";


export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError && error.isOperational) {
    if (error.statusCode >= 500) {
      console.error(error);
    }

    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Unexpected error:", error);

    res.status(500).json({ 
        success: false,
        message: "Internal Server Error"
    })
}