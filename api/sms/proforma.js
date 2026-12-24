import { getAdminClient, requireEmployee } from "../_admin.js";
import { logSms, sendPatternSms } from "../_sms.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const admin = getAdminClient();
  try {
    await requireEmployee(req, admin);
    const customerId = String(req.body?.customerId || "").trim();
    const rawLink = String(req.body?.link || "").trim();
    if (!customerId) {
      return res.status(400).json({ error: "شناسه‌ی مشتری الزامی است" });
    }
    if (!rawLink) {
      return res.status(400).json({ error: "لینک دانلود پیش‌فاکتور الزامی است" });
    }
    let link;
    try {
      const parsed = new URL(rawLink);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("bad protocol");
      link = parsed.toString();
    } catch {
      return res.status(400).json({ error: "لینک پیش‌فاکتور باید با http یا https شروع شود" });
    }
    if (link.length > 1000) {
      return res.status(400).json({ error: "لینک پیش‌فاکتور بیش از حد طولانی است" });
    }

    const { data: customer, error } = await admin
      .from("customers")
      .select("id, first_name, last_name, phone")
      .eq("id", customerId)
      .maybeSingle();
    if (error) throw error;
    if (!customer) {
      return res.status(404).json({ error: "مشتری یافت نشد" });
    }

    const customerName =
      `${customer.first_name || ""} ${customer.last_name || ""}`.trim() || "مشتری گرامی";

    const result = await sendPatternSms({
      kind: "proforma",
      to: customer.phone,
      args: [customerName, link],
    });

    await logSms(admin, {
      kind: "proforma",
      customerId: customer.id,
      recipientType: "customer",
      recipientPhone: customer.phone,
      patternId: result.patternId,
      status: result.ok ? "sent" : result.skipped ? "skipped" : "failed",
      providerId: result.providerId,
      error: result.error,
    });

    if (!result.ok) {
      if (result.skipped) {
        return res.status(200).json({
          ok: true,
          skipped: result.reason,
          message: result.error,
        });
      }
      return res.status(502).json({ ok: false, error: result.error || "ارسال پیامک پیش‌فاکتور ناموفق بود" });
    }

    return res.status(200).json({ ok: true, sent: true, providerId: result.providerId });
  } catch (err) {
    console.error("sms proforma error:", err.message);
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
