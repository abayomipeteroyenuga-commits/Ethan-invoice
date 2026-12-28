import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

let pool;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured.");
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10000,
      ssl: { rejectUnauthorized: true }
    });
    attachDatabasePool(pool);
  }
  return pool;
}

export function send(res, status, body) {
  return res.status(status).json(body);
}

export function requireKey(req) {
  const expected = process.env.INVOICE_ACCESS_KEY;
  const auth = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!expected) {
    const error = new Error("Workspace access is not configured. Set INVOICE_ACCESS_KEY in Vercel.");
    error.status = 503;
    throw error;
  }
  if (!auth || auth.length !== expected.length || auth !== expected) {
    const error = new Error("Enter the correct workspace access key.");
    error.status = 401;
    throw error;
  }
}
