import { pool } from "../db";
import { SCHEMA_SQL } from "./schema";

/**
 * Ensures all LifeLink Blood tables exist in PostgreSQL.
 * Safe to run on every server startup because statements use IF NOT EXISTS.
 */
export async function ensureSchema(): Promise<void> {
  await pool.query(SCHEMA_SQL);
}
