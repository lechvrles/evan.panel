import { getAdminClient, requireEmployee } from "../_admin.js";
import {
  buildVisitSmsArgs,
  getVisitReminderHours,
  logSms,
  sendPatternSms,
} from "../_sms.js";

const HOUR = 3600 * 1000;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const admin = getAdminClient();
  try {
    await requireEmployee(req, admin);
    const visitId = String(req.body?.visitId || "").trim();
    if (!visitId) {
      return res.status(400).json({ error: "شناسه‌ی قرار بازدید الزامی است" });
    }

    const { data: visit, error } = await admin
      .from("visits")
      .select(
        "id, visit_at, created_at, sms_customer_sent_at, sms_expert_sent_at, " +
          "reminder_customer_sent_at, reminder_expert_sent_at, " +
          "customers(id, first_name, last_name, phone), " +
          "assignee:assignee_id(id, full_name, phone)"
      )
      .eq("id", visitId)
      .maybeSingle();
    if (error) throw error;
    if (!visit) {
      return res.status(404).json({ error: "قرار بازدید یافت نشد" });
    }

    const customer = visit.customers;
    const assignee = visit.assignee;
    const customerName =
      `${customer?.first_name || ""} ${customer?.last_name || ""}`.trim() || "مشتری گرامی";
    const expertName = (assignee?.full_name || "").trim() || "کارشناس";

    const sendTo = async ({ recipientType, phone, sentAtColumn, kind, args }) => {
      if (visit[sentAtColumn]) {
        return { sent: false, skipped: "already_sent", message: "پیامک قبلاً ارسال شده است" };
      }
      if (!phone) {
        const message =
          recipientType === "expert"
            ? "شماره موبایل کارشناس در پروفایلش ثبت نشده است"
            : "شماره موبایل مشتری ثبت نشده است";
        await logSms(admin, {
          kind,
          customerId: customer?.id || null,
          visitId: visit.id,
          recipientType,
          recipientPhone: phone,
          status: "skipped",
          error: message,
        });
        return { sent: false, skipped: "missing_phone", message };
      }

      const result = await sendPatternSms({ kind, to: phone, args });
      await logSms(admin, {
        kind,
        customerId: customer?.id || null,
        visitId: visit.id,
        recipientType,
        recipientPhone: phone,
        patternId: result.patternId,
        status: result.ok ? "sent" : result.skipped ? "skipped" : "failed",
        providerId: result.providerId,
        error: result.error,
      });

      if (!result.ok) {
        if (result.skipped) {
          return { sent: false, skipped: result.reason, message: result.error };
        }
        return { sent: false, error: result.error || "ارسال پیامک ناموفق بود" };
      }

      const { error: updateError } = await admin
        .from("visits")
        .update({ [sentAtColumn]: new Date().toISOString() })
        .eq("id", visit.id)
        .is(sentAtColumn, null);
      if (updateError) {
        console.error(`visit sms ${recipientType} flag update failed:`, updateError.message);
      }
      return { sent: true, providerId: result.providerId };
    };

    const customerResult = await sendTo({
      recipientType: "customer",
      phone: customer?.phone,
      sentAtColumn: "sms_customer_sent_at",
      kind: "visitCustomer",
      args: buildVisitSmsArgs({
        customerName,
        expertName,
        visitAt: visit.visit_at,
        role: "customer",
      }),
    });

    const expertResult = await sendTo({
      recipientType: "expert",
      phone: assignee?.phone,
      sentAtColumn: "sms_expert_sent_at",
      kind: "visitExpert",
      args: buildVisitSmsArgs({
        customerName,
        expertName,
        visitAt: visit.visit_at,
        role: "expert",
      }),
    });

    // اگر قرار همین حالا داخل بازه‌ی یادآوری است و پیامک ثبت قرار واقعاً
    // برای هر گیرنده فرستاده شده، همان پیامک نقش یادآوری را هم دارد و نباید
    // چند دقیقه بعد دوباره پیامک تکراری برسد. اگر ارسال ناموفق/بدون تنظیمات
    // بوده، پرچم یادآوری را نمی‌گذاریم تا کرون بعدی دوباره تلاش کند.
    const visitTs = new Date(visit.visit_at).getTime();
    const now = Date.now();
    if (visitTs > now && visitTs <= now + getVisitReminderHours() * HOUR) {
      const reminderPatch = {};
      const sentNow = (result) => result?.sent || result?.skipped === "already_sent";
      const nowIso = new Date().toISOString();
      if (sentNow(customerResult) && !visit.reminder_customer_sent_at) {
        reminderPatch.reminder_customer_sent_at = nowIso;
      }
      if (sentNow(expertResult) && !visit.reminder_expert_sent_at) {
        reminderPatch.reminder_expert_sent_at = nowIso;
      }
      if (Object.keys(reminderPatch).length) {
        const { error: reminderError } = await admin
          .from("visits")
          .update(reminderPatch)
          .eq("id", visit.id);
        if (reminderError) {
          console.error("visit reminder flag prefill failed:", reminderError.message);
        }
      }
    }

    return res.status(200).json({
      ok: true,
      results: { customer: customerResult, expert: expertResult },
    });
  } catch (err) {
    console.error("sms visit error:", err.message);
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
