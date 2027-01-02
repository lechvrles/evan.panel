// Create or reset the first admin account in the local database.
// Interactive: asks for username, full name and password (typed password is
// hashed with scrypt; nothing is stored in plain text and no default
// password exists anywhere).
//
// Usage: node scripts/create-admin.mjs
// DB connection comes from DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD
// (environment or .env / .env.local next to server.js).
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { hashPassword } from "../api/_db.js";
import { randomUUID } from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
for (const name of [".env.local", ".env"]) {
  const file = path.join(root, name);
  if (fs.existsSync(file)) { try { process.loadEnvFile(file); } catch { /* ignore */ } }
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

const username = (await ask("Username (نام کاربری ادمین): ")).trim().toLowerCase();
const fullName = (await ask("Full name (نام و نام خانوادگی): ")).trim() || username;
const password = await ask("Password (رمز عبور، حداقل ۶ کاراکتر): ");
rl.close();

if (!username || !password || password.length < 6) {
  console.error("نام کاربری الزامی و رمز عبور باید حداقل ۶ کاراکتر باشد.");
  process.exit(1);
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  charset: "utf8mb4",
  timezone: "Z",
});

await pool.query(
  `INSERT INTO employees (id, username, email, password_hash, full_name, role, status)
   VALUES (?, ?, ?, ?, ?, 'admin', 'active')
   ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash),
                           full_name = VALUES(full_name),
                           role = 'admin', status = 'active'`,
  [randomUUID(), username, `${username}@evan-crm.internal`, hashPassword(password), fullName]
);
console.log(`Admin "${username}" is ready. Login with this username and the password you just set.`);
await pool.end();
