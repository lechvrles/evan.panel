import { supabase } from "@/lib/supabaseClient";

const SKIP_MESSAGES = {
  not_configured: "تنظیمات ملی‌پیامک در سرور کامل نیست",
  invalid_phone: "شماره موبایل معتبر نیست",
  missing_phone: "شماره موبایل ثبت نشده است",
  already_sent: "این پیامک قبلاً ارسال شده است",
  bad_pattern: "شناسه‌ی پترن ملی‌پیامک معتبر نیست",
};

export function smsSkipMessage(reason, fallback) {
  return SKIP_MESSAGES[reason] || fallback || "پیامک ارسال نشد";
}

export function visitSmsWarning(results) {
  if (!results) return "";
  const issues = [];
  for (const [key, label] of [
    ["customer", "مشتری"],
    ["expert", "کارشناس"],
  ]) {
    const r = results[key];
    if (!r || r.sent || r.skipped === "already_sent") continue;
    if (r.skipped === "not_configured") {
      issues.push("تنظیمات ملی‌پیامک در سرور کامل نیست");
    } else if (r.skipped === "missing_phone" || r.skipped === "invalid_phone") {
      issues.push(`پیامک ${label}: ${r.message || SKIP_MESSAGES[r.skipped]}`);
    } else if (r.skipped) {
      issues.push(`پیامک ${label}: ${smsSkipMessage(r.skipped, r.message)}`);
    } else if (r.error) {
      issues.push(`پیامک ${label}: ${r.error}`);
    }
  }
  return [...new Set(issues)].join(" | ");
}

export async function sendSmsRequest(path, body) {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) return { ok: false, error: "نشست کاربر پیدا نشد" };

    const res = await fetch(path, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body || {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json.error || `خطای ارسال پیامک (${res.status})` };
    }
    return json;
  } catch (err) {
    return { ok: false, error: err?.message || "خطای ارتباط با سرور" };
  }
}
