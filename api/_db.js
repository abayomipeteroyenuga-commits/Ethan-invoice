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


export function cookieValue(req, name) {
  const raw = String(req.headers.cookie || "");
  const entry = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

export async function requireUser(req, pool) {
  const token = cookieValue(req, "ethan_invoice_session");
  if (!token) { const e = new Error("Please sign in to continue."); e.status = 401; throw e; }
  const { createHash } = await import("node:crypto");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await pool.query(
    `SELECT u.id,u.email,u.name,b.id AS business_id,b.name AS business_name,b.currency
     FROM auth_sessions s JOIN app_users u ON u.id=s.user_id
     JOIN business_members m ON m.user_id=u.id AND m.status='active'
     JOIN businesses b ON b.id=m.business_id AND b.status='active'
     WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active'
     ORDER BY m.created_at ASC LIMIT 1`, [tokenHash]
  );
  if (!result.rowCount) { const e = new Error("Your session has expired. Please sign in again."); e.status = 401; throw e; }
  await pool.query("UPDATE auth_sessions SET last_seen_at=now() WHERE token_hash=$1", [tokenHash]);
  return result.rows[0];
}
