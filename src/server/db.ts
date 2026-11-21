import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const globalDb = globalThis as typeof globalThis & { quanHaPool?: Pool };
const pool = globalDb.quanHaPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
if (process.env.NODE_ENV !== "production") globalDb.quanHaPool = pool;
export const db = drizzle(pool);
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Database = typeof db | Transaction;
export async function closeDatabase() { await pool.end(); }
