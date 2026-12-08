import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

const connectionString =
  process.env.DATABASE_URL ||
  "postgres://postgres:postgres@localhost:5432/lifelink_blood";

const useSsl =
  process.env.DATABASE_SSL === "true" ||
  (process.env.NODE_ENV === "production" &&
    process.env.DATABASE_SSL !== "false");

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
});

export interface DbStatus {
  connected: boolean;
  message: string;
}

/**
 * Checks whether the PostgreSQL database is reachable right now.
 * Returns a friendly status instead of throwing so the health endpoint
 * can guide setup before PostgreSQL is installed.
 */
export async function checkDatabaseConnection(): Promise<DbStatus> {
  try {
    const result = await pool.query("SELECT NOW() AS server_time");
    const serverTime = result.rows[0]?.server_time;
    return {
      connected: true,
      message: `Connected to PostgreSQL (server time: ${serverTime})`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return {
      connected: false,
      message: `PostgreSQL not connected yet (${detail})`,
    };
  }
}
