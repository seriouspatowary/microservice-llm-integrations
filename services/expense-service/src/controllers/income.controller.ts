import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { z } from "zod";

import { AppError } from "../utils/AppError.js";
import { sendResponse } from "../utils/apiResponse.js";

import {
  createIncomeService,
  deleteIncomeService,
  getIncomeService,
  updateIncomeService,
} from "../services/income.services.js";

/* ---------------- VALIDATION SCHEMAS ---------------- */

const createIncomeSchema = z.object({
  title: z.string().trim().min(1).max(150),
  amount: z.number().finite().positive(),
  category: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).optional(),
  incomeDate: z.iso.date().optional(),
});

const updateIncomeSchema = z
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

/* ---------------- CREATE INCOME ---------------- */

export async function createIncome(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const result = createIncomeSchema.safeParse(req.body);

    if (!result.success) {
      throw new AppError(
        formatValidationError(result.error),
        400
      );
    }

    const income = await createIncomeService({
      ...result.data,
      userId: req.auth.sub,
    });

    sendResponse(
      res,
      201,
      "Income created successfully",
      income
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- GET INCOME ---------------- */

export async function getIncome(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    const incomes = await getIncomeService(req.auth.sub);

    sendResponse(
      res,
      200,
      "Income fetched successfully",
      incomes
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- UPDATE INCOME ---------------- */

export async function updateIncome(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    /* ---------------- VALIDATE INCOME ID ---------------- */

    const parseId = z.uuid().safeParse(req.params.id);

    if (!parseId.success) {
      throw new AppError("Invalid income ID", 400);
    }

    /* ---------------- VALIDATE REQUEST BODY ---------------- */

    const result = updateIncomeSchema.safeParse(req.body);

    if (!result.success) {
      throw new AppError(
        formatValidationError(result.error),
        400
      );
    }

    /* ---------------- UPDATE INCOME ---------------- */

    const income = await updateIncomeService({
      id: parseId.data,
      userId: req.auth.sub,
      ...result.data,
    });

    if (!income) {
      throw new AppError("Income not found", 404);
    }

    sendResponse(
      res,
      200,
      "Income updated successfully",
      income
    );
  } catch (error) {
    next(error);
  }
}

/* ---------------- DELETE INCOME ---------------- */

export async function deleteIncome(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401);
    }

    /* ---------------- VALIDATE INCOME ID ---------------- */

    const parseId = z.uuid().safeParse(req.params.id);

    if (!parseId.success) {
      throw new AppError("Invalid income ID", 400);
    }

    /* ---------------- DELETE INCOME ---------------- */

    const income = await deleteIncomeService({
      id: parseId.data,
      userId: req.auth.sub,
    });

    if (!income) {
      throw new AppError("Income not found", 404);
    }

    sendResponse(
      res,
      200,
      "Income deleted successfully",
      income
    );
  } catch (error) {
    next(error);
  }
}