import { Router } from "express";

import { authenticate } from "../middleware/authenticate.js";
import { authorizePermissions } from "../middleware/authorize.js";
import { PERMISSIONS } from "../constants/permissions.js";

import {
  createExpense,
  getExpense,
  updateExpense,
  deleteExpense,
  getDashboardData,
} from "../controllers/expense.controller.js";

import {
  createIncome,
  getIncome,
  updateIncome,
  deleteIncome,
} from "../controllers/income.controller.js";

import {
  getMonthlyExpenseReport,
} from "../controllers/expense-report.controller.js";

const router = Router();

// Apply authentication to all routes
router.use(authenticate);

/* ---------------- EXPENSE ROUTES ---------------- */

router.post(
  "/",
  authorizePermissions(PERMISSIONS.EXPENSES.CREATE),
  createExpense
);

router.get(
  "/",
  authorizePermissions(PERMISSIONS.EXPENSES.READ),
  getExpense
);

router.patch(
  "/:id",
  authorizePermissions(PERMISSIONS.EXPENSES.UPDATE),
  updateExpense
);

router.delete(
  "/:id",
  authorizePermissions(PERMISSIONS.EXPENSES.DELETE),
  deleteExpense
);

/* ---------------- INCOME ROUTES ---------------- */

router.post(
  "/income",
  authorizePermissions(PERMISSIONS.INCOME.CREATE),
  createIncome
);

router.get(
  "/income",
  authorizePermissions(PERMISSIONS.INCOME.READ),
  getIncome
);

router.patch(
  "/income/:id",
  authorizePermissions(PERMISSIONS.INCOME.UPDATE),
  updateIncome
);

router.delete(
  "/income/:id",
  authorizePermissions(PERMISSIONS.INCOME.DELETE),
  deleteIncome
);

/* ---------------- REPORT ROUTES ---------------- */

router.get(
  "/report",
  authorizePermissions(PERMISSIONS.EXPENSES.READ),
  getMonthlyExpenseReport
);

/* ---------------- DASHBOARD ROUTES ---------------- */

router.get(
  "/dashboard",
  authorizePermissions(PERMISSIONS.EXPENSES.READ),
  getDashboardData
);

export default router;