import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { AppError } from "../utils/AppError.js";
import { sendResponse } from "../utils/apiResponse.js";

import {
  generateMonthlyReport,
} from "../services/expense-report.service.js";

/* ---------------- GET MONTHLY EXPENSE REPORT ---------------- */

export const getMonthlyExpenseReport = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const userId = req.auth.sub;
    const { month } = req.query;

    /* ---------------- VALIDATE MONTH ---------------- */

    if (
      typeof month !== "string" ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ) {
      throw new AppError(
        "Month must be in YYYY-MM format",
        400
      );
    }

    /* ---------------- GENERATE REPORT ---------------- */

    const report = await generateMonthlyReport(
      userId,
      month
    );

    sendResponse(
      res,
      200,
      "Monthly expense report fetched successfully",
      report
    );
  } catch (error) {
    next(error);
  }
};