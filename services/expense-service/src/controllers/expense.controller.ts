import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { z } from "zod";

import { AppError } from "../utils/AppError.js";
import { sendResponse } from "../utils/apiResponse.js";

import {
  createExpenseService,
  getExpensesByUserId,
  updateExpenseService,
  deleteExpenseService,
  getDashboardService,
} from "../services/expense.services.js";

/* ---------------- VALIDATION SCHEMAS ---------------- */

const createExpenseSchema = z.object({
  title: z.string().trim().min(1).max(150),
  amount: z.number().finite().positive(),
  category: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).optional(),
  expenseDate: z.iso.date().optional(),
});

const updateExpenseSchema = z
  .object({
    title: z.string().trim().min(1).max(150).optional(),
    amount: z.number().finite().positive().optional(),
    description: z.string().max(2000).nullable().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
  );

/* ---------------- FORMAT VALIDATION ERRORS ---------------- */

function formatValidationError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const field = issue.path.join(".");

      return field
        ? `${field}: ${issue.message}`
        : issue.message;
    })
    .join(", ");
}

/* ---------------- CREATE EXPENSE ---------------- */

export async function createExpense(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const result = createExpenseSchema.safeParse(req.body);

    if (!result.success) {
      throw new AppError(
        formatValidationError(result.error),
        400
      );
    }

    const expense = await createExpenseService({
      ...result.data,
      userId: req.auth.sub,
    });

    sendResponse(
      res,
      201,
      "Expense created successfully",
      expense
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- GET EXPENSES ---------------- */

export async function getExpense(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const expenses = await getExpensesByUserId(
      req.auth.sub
    );

    sendResponse(
      res,
      200,
      "Expenses fetched successfully",
      expenses
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- GET DASHBOARD DATA ---------------- */

export async function getDashboardData(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const dashboardData = await getDashboardService(
      req.auth.sub
    );

    sendResponse(
      res,
      200,
      "Dashboard data fetched successfully",
      dashboardData
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- UPDATE EXPENSE ---------------- */

export async function updateExpense(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    /* ---------------- VALIDATE EXPENSE ID ---------------- */

    const parsedId = z.uuid().safeParse(req.params.id);

    if (!parsedId.success) {
      throw new AppError("Invalid expense ID", 400);
    }

    /* ---------------- VALIDATE REQUEST BODY ---------------- */

    const result = updateExpenseSchema.safeParse(req.body);

    if (!result.success) {
      throw new AppError(
        formatValidationError(result.error),
        400
      );
    }

    /* ---------------- UPDATE EXPENSE ---------------- */

    const expense = await updateExpenseService({
      id: parsedId.data,
      userId: req.auth.sub,
      ...result.data,
    });

    if (!expense) {
      throw new AppError("Expense not found", 404);
    }

    sendResponse(
      res,
      200,
      "Expense updated successfully",
      expense
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- DELETE EXPENSE ---------------- */

export async function deleteExpense(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    /* ---------------- VALIDATE EXPENSE ID ---------------- */

    const parsedId = z.uuid().safeParse(req.params.id);

    if (!parsedId.success) {
      throw new AppError("Invalid expense ID", 400);
    }

    /* ---------------- DELETE EXPENSE ---------------- */

    const expense = await deleteExpenseService({
      id: parsedId.data,
      userId: req.auth.sub,
    });

    if (!expense) {
      throw new AppError("Expense not found", 404);
    }

    sendResponse(
      res,
      200,
      "Expense deleted successfully",
      expense
    );
  } catch (error) {
    next(error);
  }
}