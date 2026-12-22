import "dotenv/config";

import app from "./app.js";
import { connectDB } from "./config/database.js";
import { connectRedis } from "./config/redis.js";

import {
  startExpenseCategoryResultWorker,
} from "./workers/expense-category-result.worker.js";

const PORT = process.env.PORT || 5001;

async function startServer(): Promise<void> {
  try {
    /* ---------------- CONNECT POSTGRESQL ---------------- */

    await connectDB();

    /* ---------------- CONNECT REDIS ---------------- */

    await connectRedis();

    /* ---------------- START WORKER ---------------- */

    startExpenseCategoryResultWorker();

    /* ---------------- START SERVER ---------------- */

    app.listen(PORT, () => {
      console.log(
        `Expense Server is running on Port: ${PORT}`
      );
    });
  } catch (error) {
    console.error("Expense service startup failed:", error);

    process.exit(1);
  }
}

startServer();