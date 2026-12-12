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
