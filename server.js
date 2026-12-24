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
import taskCreatedEmail from "./api/task-created-email.js";
import smsWelcome from "./api/sms/welcome.js";
import smsVisit from "./api/sms/visit.js";
import smsProforma from "./api/sms/proforma.js";
import visitSmsReminders from "./api/visit-sms-reminders.js";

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
app.post("/api/task-created-email", taskCreatedEmail);
app.post("/api/sms/welcome", smsWelcome);
app.post("/api/sms/visit", smsVisit);
app.post("/api/sms/proforma", smsProforma);
app.all("/api/visit-sms-reminders", visitSmsReminders);
app.all("/api/telefonchy-webhook", telefonchyWebhook);

const dist = path.join(__dirname, "dist");
app.use(express.static(dist));
app.get("/{*splat}", (req, res) => res.sendFile(path.join(dist, "index.html")));

app.listen(process.env.PORT || 3000);
