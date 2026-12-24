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
    if (!customerId) {
      return res.status(400).json({ error: "شناسه‌ی مشتری الزامی است" });
    }

    const { data: customer, error } = await admin
      .from("customers")
      .select("id, first_name, last_name, phone, welcome_sms_sent_at")
      .eq("id", customerId)
      .maybeSingle();
    if (error) throw error;
    if (!customer) {
      return res.status(404).json({ error: "مشتری یافت نشد" });
    }

    if (customer.welcome_sms_sent_at) {
      return res.status(200).json({ ok: true, skipped: "already_sent", message: "پیامک خوش‌آمد قبلاً ارسال شده است" });
    }

    const customerName =
      `${customer.first_name || ""} ${customer.last_name || ""}`.trim() || "مشتری گرامی";

    const result = await sendPatternSms({
      kind: "welcome",
      to: customer.phone,
      args: [customerName],
    });

    await logSms(admin, {
      kind: "welcome",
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
      return res.status(502).json({ ok: false, error: result.error || "ارسال پیامک خوش‌آمد ناموفق بود" });
    }

    const { error: updateError } = await admin
      .from("customers")
      .update({ welcome_sms_sent_at: new Date().toISOString() })
      .eq("id", customer.id)
      .is("welcome_sms_sent_at", null);
    if (updateError) {
      console.error("welcome sms flag update failed:", updateError.message);
    }

    return res.status(200).json({ ok: true, sent: true, providerId: result.providerId });
  } catch (err) {
    console.error("sms welcome error:", err.message);
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
