import { getAdminClient } from "./_admin.js";
import { runVisitSmsReminders } from "./_visit-sms-reminders.js";

export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const admin = getAdminClient();
    const result = await runVisitSmsReminders(admin);
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    console.error("visit-sms-reminders error:", err);
    return res.status(500).json({ error: err.message || "خطای سرور" });
  }
}
