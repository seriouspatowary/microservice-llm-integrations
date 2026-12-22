import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { startExpenseCategoryWorker } from "./workers/expense-category.worker.js";

const PORT = process.env.PORT || 5002;

async function StartServer() {
  try {
    // Step 1: Connect PostgreSQL
    await connectDB();
    console.log("PostgreSQL connected");
    await startExpenseCategoryWorker();

    // Step 2: Start Express server
    app.listen(PORT, () => {
      console.log(
        `Fake News Service running on port ${PORT}`
      );
    });
   

  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

StartServer();