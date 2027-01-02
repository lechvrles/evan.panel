// Local database (cPanel MySQL/MariaDB) + local auth helpers.
// Replaces Supabase: data lives on the same host as the panel, login is
// username/email + password checked against employees.password_hash.
import mysql from "mysql2/promise";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { executeQuery, QueryBuilder } from "./_query.js";

let pool = null;

export function getPool() {
  if (pool) return pool;
  const missing = ["DB_NAME", "DB_USER", "DB_PASSWORD"].filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`متغیر محیطی دیتابیس تنظیم نشده است: ${missing.join("، ")}`);
  }
  pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4",
    timezone: "Z",
    dateStrings: false,
  });
  return pool;
}

// Server-side client with the same .from() builder the api/* handlers used
// with the Supabase service-role client.
export function getDbClient() {
  const p = getPool();
  return {
    from: (table) => new QueryBuilder((spec) => executeQuery(p, spec), table),
    rpc: async (name, args, callerId) => runRpc(p, name, callerId),
    auth: {
      getUser: async (token) => {
        const payload = verifyToken(token);
        if (!payload) return { data: { user: null }, error: { message: "نشست نامعتبر است", status: 401 } };
        return { data: { user: { id: payload.sub, email: payload.email } }, error: null };
      },
      admin: {
        createUser: async ({ email, password, user_metadata = {} }) => {
          const username = String(email || "").split("@")[0].toLowerCase();
          const { data, error } = await new QueryBuilder((s) => executeQuery(p, s), "employees")
            .insert([{
              username,
              email,
              password_hash: hashPassword(password),
              full_name: user_metadata.full_name || username,
              role: user_metadata.role || "employee",
              position: user_metadata.position || null,
              phone: user_metadata.phone || null,
              extension: user_metadata.extension || null,
              status: "active",
            }])
            .select("id, username, email")
            .single();
          if (error) return { data: { user: null }, error };
          return { data: { user: { id: data.id, email: data.email } }, error: null };
        },
        deleteUser: async (id) => {
          const { error } = await new QueryBuilder((s) => executeQuery(p, s), "employees")
            .delete().eq("id", id);
          return { data: null, error };
        },
        updateUserById: async (id, { password }) => {
          const { error } = await new QueryBuilder((s) => executeQuery(p, s), "employees")
            .update({ password_hash: hashPassword(password) }).eq("id", id);
          return { data: null, error };
        },
      },
    },
  };
}

// ---- password hashing (scrypt, no extra dependency) ------------------------
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const candidate = scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

// ---- session token (HS256 JWT, secret from env) ----------------------------
function authSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("متغیر محیطی AUTH_SECRET تنظیم نشده است");
  return secret;
}
const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function signToken(employee) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    sub: employee.id,
    email: employee.email || null,
    username: employee.username || null,
    role: employee.role || null,
    iat: now,
    exp: now + 60 * 60 * 24 * 30,
  }));
  const sig = createHmac("sha256", authSecret()).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  let expected;
  try {
    expected = createHmac("sha256", authSecret()).update(`${header}.${payload}`).digest("base64url");
  } catch {
    return null;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.sub || (data.exp && data.exp < Math.floor(Date.now() / 1000))) return null;
    return data;
  } catch {
    return null;
  }
}

// ---- notification RPCs (were Postgres functions in Supabase) ---------------
export async function runRpc(pool, name, callerId) {
  if (!callerId) return { data: null, error: { message: "نشست نامعتبر است" } };
  if (name === "unread_notifications_count") {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS c FROM notifications n
        WHERE (n.employee_id = ? AND n.is_read = 0)
           OR (n.employee_id IS NULL AND NOT EXISTS
               (SELECT 1 FROM notification_reads r
                 WHERE r.notification_id = n.id AND r.employee_id = ?))`,
      [callerId, callerId]
    );
    return { data: Number(rows[0]?.c || 0), error: null };
  }
  if (name === "list_my_notifications") {
    const [rows] = await pool.query(
      `SELECT n.*, e.full_name AS actor_name
         FROM notifications n
         LEFT JOIN employees e ON e.id = n.actor_id
        WHERE n.employee_id = ? OR n.employee_id IS NULL
        ORDER BY n.created_at DESC
        LIMIT 200`,
      [callerId]
    );
    return {
      data: rows.map((r) => ({
        ...r,
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
      })),
      error: null,
    };
  }
  if (name === "mark_all_notifications_read") {
    await pool.query(
      "UPDATE notifications SET is_read = 1 WHERE employee_id = ? AND is_read = 0",
      [callerId]
    );
    await pool.query(
      `INSERT IGNORE INTO notification_reads (notification_id, employee_id)
       SELECT id, ? FROM notifications WHERE employee_id IS NULL`,
      [callerId]
    );
    return { data: null, error: null };
  }
  return { data: null, error: { message: `RPC ناشناخته: ${name}` } };
}
