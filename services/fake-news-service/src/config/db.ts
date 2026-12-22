import "dotenv/config";
import { Pool } from "pg";

const DB_URI = process.env.DATABASE_URL;

if (!DB_URI) {
  throw new Error("DATABASE URI is missing");
}

export const pool = new Pool({
  connectionString: DB_URI,
  ssl: {
    rejectUnauthorized: false,
  },
  max: 10,
  min: 2,
  idleTimeoutMillis: 60000,
  connectionTimeoutMillis: 5000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

pool.on("error", (error) => {
  console.error("[PostgreSQL] Unexpected pool error:", error.message);
});

export async function connectDB(): Promise<void> {
  const start = performance.now();

  try {
    const result = await pool.query("SELECT NOW()");

    console.log("[PostgreSQL] Connected successfully");
    console.log("[PostgreSQL] Database time:", result.rows[0].now);
    console.log(
      "[PostgreSQL] Connection duration:",
      `${(performance.now() - start).toFixed(2)} ms`
    );
  } catch (error) {
    console.error("[PostgreSQL] Connection failed:", error);
    throw error;
  }
}