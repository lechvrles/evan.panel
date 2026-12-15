import express from "express";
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
for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(__dirname, envFile));
  } catch {
    // file not present — nothing to load
  }
}

const app = express();
app.use(express.json());

app.post("/api/create-employee", createEmployee);
app.post("/api/delete-employee", deleteEmployee);
app.post("/api/reset-employee-password", resetPassword);
app.post("/api/call-customer", callCustomer);
app.get("/api/call-recording", callRecording);
app.all("/api/telefonchy-webhook", telefonchyWebhook);

const dist = path.join(__dirname, "dist");
app.use(express.static(dist));
app.get("/{*splat}", (req, res) => res.sendFile(path.join(dist, "index.html")));

app.listen(process.env.PORT || 3000);
