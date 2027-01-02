// Import exported Supabase table data into the local MySQL database.
//
// Usage:
//   node scripts/import-supabase-export.mjs <folder>
//
// <folder> contains one file per table, named <table>.json (array of row
// objects, as exported from Supabase Table Editor / SQL) or <table>.csv.
// Tables are imported in FK-safe order; existing rows are updated in place
// (ON DUPLICATE KEY UPDATE), so re-running is safe. Unknown columns are
// ignored. employees rows get username from their email prefix when missing
// and keep password_hash empty — set passwords afterwards with
// scripts/create-admin.mjs or the panel's reset-password (admin) flow.
//
// DB connection comes from DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD
// (environment or .env / .env.local next to server.js).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { TABLES } from "../api/_schema.js";
import { toDbValue } from "../api/_query.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
for (const name of [".env.local", ".env"]) {
  const file = path.join(root, name);
  if (fs.existsSync(file)) { try { process.loadEnvFile(file); } catch { /* ignore */ } }
}

const folder = process.argv[2];
if (!folder) {
  console.error("Usage: node scripts/import-supabase-export.mjs <folder-with-table-exports>");
  process.exit(1);
}

// FK-safe order: parents before children.
const ORDER = [
  "employees", "customers", "tags", "project_files",
  "customer_access", "customer_tags", "project_file_members", "project_file_tags",
  "tasks", "visits", "call_reports", "call_logs",
  "customer_messages", "project_messages", "customer_activities",
  "notifications", "notification_reads", "sms_logs",
];

function parseCsv(text) {
  const rows = [];
  let row = [], cur = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (ch !== "\r") cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [header, ...data] = rows.filter((r) => r.length > 1 || r[0]);
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] === "" ? null : r[i]])));
}

function readTable(table) {
  const jsonFile = path.join(folder, `${table}.json`);
  const csvFile = path.join(folder, `${table}.csv`);
  if (fs.existsSync(jsonFile)) {
    const parsed = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
    return Array.isArray(parsed) ? parsed : parsed.rows || [];
  }
  if (fs.existsSync(csvFile)) return parseCsv(fs.readFileSync(csvFile, "utf8"));
  return null;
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

let total = 0;
for (const table of ORDER) {
  const rows = readTable(table);
  if (!rows) { console.log(`${table}: no export file, skipped`); continue; }
  const allowed = TABLES[table].cols;
  let imported = 0;
  for (const raw of rows) {
    const row = {};
    for (const [k, v] of Object.entries(raw)) {
      if (allowed.includes(k) && v !== undefined) row[k] = v;
    }
    if (table === "employees") {
      if (!row.username && row.email) row.username = String(row.email).split("@")[0].toLowerCase();
      delete row.password_hash; // never overwrite a locally set password
    }
    const cols = Object.keys(row);
    if (!cols.length) continue;
    const updates = cols.map((c) => `\`${c}\`=VALUES(\`${c}\`)`).join(",");
    await pool.query(
      `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(",")})
       VALUES (${cols.map(() => "?").join(",")})
       ON DUPLICATE KEY UPDATE ${updates}`,
      cols.map((c) => toDbValue(row[c]) ?? null)
    );
    imported++;
  }
  total += imported;
  console.log(`${table}: ${imported} rows imported`);
}
console.log(`Done. ${total} rows total.`);
await pool.end();
