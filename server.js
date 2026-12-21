import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import createEmployee from "./api/create-employee.js";
import deleteEmployee from "./api/delete-employee.js";
import resetPassword from "./api/reset-employee-password.js";
import callCustomer from "./api/call-customer.js";
import callRecording from "./api/call-recording.js";
import telefonchyWebhook from "./api/telefonchy-webhook.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read the env file when the host does not hand the variables to us itself.
// A value already in process.env always wins, so host/cPanel variables take
// precedence. .env.local is loaded first so it wins over .env (Vite's order).
// Both the app folder and the working folder are tried, in case the host
// starts the process somewhere other than where the file lives.
const envFiles = [".env.local", ".env"];
const envDirs = [...new Set([__dirname, process.cwd()])];
const envLoaded = [];
for (const dir of envDirs) {
  for (const name of envFiles) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
      envLoaded.push(file);
    } catch (err) {
      console.error(`[env] could not read ${file}: ${err.message}`);
    }
  }
}

// Names only, never the values: this line is what tells us which source worked.
console.log(`[env] files read: ${envLoaded.length ? envLoaded.join(" | ") : "NONE"}`);
console.log(
  `[env] ${["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL", "VITE_SUPABASE_URL"]
    .map((key) => `${key}=${process.env[key] ? "set" : "MISSING"}`)
    .join("  ")}`
);

const app = express();
app.use(express.json());

app.post("/api/create-employee", createEmployee);
app.post("/api/delete-employee", deleteEmployee);
app.post("/api/reset-employee-password", resetPassword);
app.post("/api/call-customer", callCustomer);
app.get("/api/call-recording", callRecording);
app.all("/api/telefonchy-webhook", telefonchyWebhook);

const dist = path.join(__dirname, "dist");
// موقت: بعد از تست حتماً پاک شود
app.get("/api/_debug-env", (req, res) => {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const u = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
  res.json({
    keyLen: k.length,
    keyTrimmedLen: k.trim().length,
    keyStart: k.slice(0, 3),
    hasQuote: /["']/.test(k),
    url: u,
  });
});
app.use(express.static(dist));
app.get("/{*splat}", (req, res) => res.sendFile(path.join(dist, "index.html")));

app.listen(process.env.PORT || 3000);
