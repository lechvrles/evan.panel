import { syncTelefonchyCalls } from "./_telefonchy-sync.js";

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = String(req.headers.authorization || "");
    if (auth !== `Bearer ${secret}`) {
      return res.status(401).json({ error: "unauthorized" });
    }
  }

  try {
    const result = await syncTelefonchyCalls();
    if (result.skipped) {
      return res.status(503).json({
        ok: false,
        error: "تنظیمات تلفن‌چی روی سرور کامل نیست (TELEFONCHY_TOKEN / TELEFONCHY_SERVICE_ID)",
      });
    }
    return res.status(200).json(result);
  } catch (err) {
    console.error("telefonchy-sync error:", err);
    return res.status(500).json({ ok: false, error: String(err?.message || err) });
  }
}
