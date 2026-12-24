import {
  buildVisitSmsArgs,
  formatVisitDateTime,
  getVisitReminderHours,
  logSms,
  normalizeIranMobile,
  sendPatternSms,
} from "./_sms.js";

const HOUR = 3600 * 1000;
const FRESH_VISIT_GRACE_MS = 5 * 60 * 1000;

/**
 * یادآوری پیامکی قرارهای بازدید نزدیک برای مشتری و کارشناس.
 * فقط قرارهای انجام‌نشده‌ای که موعدشان تا VISIT_REMINDER_HOURS ساعت آینده است
 * بررسی می‌شوند و برای هر گیرنده یک بار پیامک می‌رود.
 */
export async function runVisitSmsReminders(admin, { now = new Date(), dryRun = false } = {}) {
  const hours = getVisitReminderHours();
  const windowEnd = new Date(now.getTime() + hours * HOUR);
  const notDone = "status.is.null,status.neq.done";

  const { data: visits, error } = await admin
    .from("visits")
    .select(
      "id, visit_at, created_at, reminder_customer_sent_at, reminder_expert_sent_at, " +
        "customers(id, first_name, last_name, phone), " +
        "assignee:assignee_id(id, full_name, phone)"
    )
    .or(notDone)
    .gt("visit_at", now.toISOString())
    .lte("visit_at", windowEnd.toISOString())
    .order("visit_at", { ascending: true });
  if (error) throw error;

  const result = { hours, checked: (visits || []).length, sent: 0, skipped: 0, failed: 0, details: [] };

  for (const visit of visits || []) {
    // اگر قرار تازه ثبت شده، پیامک ثبت قرار همان کار یادآوری را می‌کند.
    if (
      visit.created_at &&
      new Date(visit.created_at).getTime() > now.getTime() - FRESH_VISIT_GRACE_MS
    ) {
      continue;
    }

    const customer = visit.customers;
    const assignee = visit.assignee;
    const customerName =
      `${customer?.first_name || ""} ${customer?.last_name || ""}`.trim() || "مشتری گرامی";
    const expertName = (assignee?.full_name || "").trim() || "کارشناس";
    const { date, time } = formatVisitDateTime(visit.visit_at);

    const recipients = [
      {
        recipientType: "customer",
        flagColumn: "reminder_customer_sent_at",
        phone: customer?.phone,
        kind: "visitReminderCustomer",
        args: buildVisitSmsArgs({ customerName, expertName, visitAt: visit.visit_at, role: "customer" }),
        missingMessage: "شماره موبایل مشتری ثبت نشده است",
        customerId: customer?.id || null,
      },
      {
        recipientType: "expert",
        flagColumn: "reminder_expert_sent_at",
        phone: assignee?.phone,
        kind: "visitReminderExpert",
        args: buildVisitSmsArgs({ customerName, expertName, visitAt: visit.visit_at, role: "expert" }),
        missingMessage: "شماره موبایل کارشناس در پروفایلش ثبت نشده است",
        customerId: customer?.id || null,
      },
    ];

    for (const r of recipients) {
      if (visit[r.flagColumn]) continue;

      const normalizedPhone = normalizeIranMobile(r.phone);
      if (dryRun) {
        result.details.push({
          visitId: visit.id,
          visitAt: visit.visit_at,
          date,
          time,
          recipient: r.recipientType,
          to: normalizedPhone || r.phone || null,
          kind: r.kind,
          args: r.args,
          wouldSend: !!normalizedPhone,
          skipReason: !r.phone ? "missing_phone" : !normalizedPhone ? "invalid_phone" : null,
        });
        if (!normalizedPhone) result.skipped += 1;
        else result.sent += 1;
        continue;
      }

      if (!r.phone || !normalizedPhone) {
        result.skipped += 1;
        result.details.push({
          visitId: visit.id,
          recipient: r.recipientType,
          skipped: !r.phone ? "missing_phone" : "invalid_phone",
          message: !r.phone ? r.missingMessage : "شماره موبایل معتبر نیست",
        });
        continue;
      }

      const sms = await sendPatternSms({ kind: r.kind, to: normalizedPhone, args: r.args });

      if (sms.ok) {
        const { error: updateError } = await admin
          .from("visits")
          .update({ [r.flagColumn]: new Date().toISOString() })
          .eq("id", visit.id)
          .is(r.flagColumn, null);
        if (updateError) {
          console.error(
            `visit reminder ${r.recipientType} flag update failed:`,
            updateError.message
          );
        }
        await logSms(admin, {
          kind: r.kind,
          customerId: r.customerId,
          visitId: visit.id,
          recipientType: r.recipientType,
          recipientPhone: r.phone,
          patternId: sms.patternId,
          status: "sent",
          providerId: sms.providerId,
        });
        result.sent += 1;
        result.details.push({
          visitId: visit.id,
          recipient: r.recipientType,
          sent: true,
          providerId: sms.providerId,
        });
      } else if (sms.skipped) {
        result.skipped += 1;
        result.details.push({
          visitId: visit.id,
          recipient: r.recipientType,
          skipped: sms.reason,
          message: sms.error,
        });
      } else {
        result.failed += 1;
        await logSms(admin, {
          kind: r.kind,
          customerId: r.customerId,
          visitId: visit.id,
          recipientType: r.recipientType,
          recipientPhone: r.phone,
          patternId: sms.patternId,
          status: "failed",
          error: sms.error,
        });
        result.details.push({
          visitId: visit.id,
          recipient: r.recipientType,
          failed: true,
          error: sms.error,
        });
      }
    }
  }

  return result;
}
