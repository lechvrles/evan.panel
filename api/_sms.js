// ابزار مشترک پیامک پترن ملی‌پیامک برای APIها و کرون‌ها.
// متن هر پیامک در پنل ملی‌پیامک داخل «پترن» تعریف می‌شود و اینجا فقط
// شناسه‌ی پترن (bodyId) و متغیرها را به ترتیب می‌فرستیم.

export const SMS_PATTERNS = {
  welcome: { env: "MELIPAYAMAK_PATTERN_WELCOME", title: "خوش‌آمدگویی مشتری" },
  visitCustomer: { env: "MELIPAYAMAK_PATTERN_VISIT_CUSTOMER", title: "پیامک قرار بازدید به مشتری" },
  visitExpert: { env: "MELIPAYAMAK_PATTERN_VISIT_EXPERT", title: "پیامک قرار بازدید به کارشناس" },
  visitReminderCustomer: {
    env: "MELIPAYAMAK_PATTERN_VISIT_REMINDER_CUSTOMER",
    title: "یادآوری قرار به مشتری",
  },
  visitReminderExpert: {
    env: "MELIPAYAMAK_PATTERN_VISIT_REMINDER_EXPERT",
    title: "یادآوری قرار به کارشناس",
  },
  proforma: { env: "MELIPAYAMAK_PATTERN_PROFORMA", title: "پیامک پیش‌فاکتور" },
};

const PROVIDER_ERRORS = {
  "0": "نام کاربری یا رمز عبور ملی‌پیامک اشتباه است",
  "2": "اعتبار پنل ملی‌پیامک کافی نیست",
  "5": "شماره فرستنده معتبر نیست",
  "6": "سامانه ملی‌پیامک در حال بروزرسانی است",
  "7": "متن پیامک حاوی کلمه‌ی فیلترشده است",
  "10": "کاربر ملی‌پیامک فعال نیست",
  "11": "پیامک ارسال نشد",
  "12": "کد کاربری یا رمز ملی‌پیامک نادرست است",
  "14": "خط ملی‌پیامک اجازه‌ی ارسال لینک را نمی‌دهد",
  "18": "شماره گیرنده نامعتبر است",
  "19": "محدودیت ساعتی ارسال پیامک ملی‌پیامک رد شد",
  "35": "اعتبار کافی برای ارسال با این خط وجود ندارد",
  "-1": "دسترسی وب‌سرویس پترن غیرفعال است",
  "-2": "شناسه‌ی پترن یا لیست سیاه درست نیست",
  "-3": "هر بار فقط یک شماره می‌تواند گیرنده باشد",
  "-5": "شناسه‌ی پترن معتبر نیست یا تأیید نشده است",
  "-6": "تعداد یا ترتیب متغیرها با متن پترن هم‌خوانی ندارد",
  "-7": "خطای داخلی ملی‌پیامک",
  "-8": "قالب درخواست پترن درست نیست",
  "-9": "خط ارسالی در سیستم تعریف نشده است",
  "-10": "در متغیرهای ارسالی لینک وجود دارد و خط اجازه نمی‌دهد",
  "-11": "محدودیت ارسال یا خطای اعتبار",
};

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const OK_STATUSES = /^(ok|success|successful|true)$/i;

/** شماره موبایل ایران را به قالب 09xxxxxxxxx تبدیل می‌کند؛ اگر معتبر نباشد null. */
export function normalizeIranMobile(raw) {
  let value = String(raw ?? "").trim();
  if (!value) return null;
  value = value.replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p !== -1) return String(p);
    const a = ARABIC_DIGITS.indexOf(ch);
    return a !== -1 ? String(a) : ch;
  });
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("98") && digits.length === 12) digits = "0" + digits.slice(2);
  else if (digits.startsWith("9") && digits.length === 10) digits = "0" + digits;
  return /^09\d{9}$/.test(digits) ? digits : null;
}

export function formatVisitDateTime(iso, timeZone = "Asia/Tehran") {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { date: "", time: "" };
  const dateParts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).formatToParts(date);
  const part = (type) => dateParts.find((p) => p.type === type)?.value || "";
  const dateText = [part("weekday"), part("day"), part("month"), part("year")]
    .filter(Boolean)
    .join(" ");
  const faTime = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
  return { date: dateText, time: faTime };
}

/** متغیرهای پترن قرار بازدید: مشتری [نام مشتری، نام کارشناس، تاریخ، ساعت] و کارشناس برعکس. */
export function buildVisitSmsArgs({ customerName, expertName, visitAt, role }) {
  const { date, time } = formatVisitDateTime(visitAt);
  return role === "expert"
    ? [expertName, customerName, date, time]
    : [customerName, expertName, date, time];
}

export function getVisitReminderHours() {
  const n = Number(process.env.VISIT_REMINDER_HOURS || 3);
  return Number.isFinite(n) && n > 0 ? n : 3;
}

export function getPatternId(kind) {
  const def = SMS_PATTERNS[kind];
  return def ? String(process.env[def.env] || "").trim() : "";
}

export function getSmsCredentialMode() {
  if (String(process.env.MELIPAYAMAK_API_KEY || "").trim()) return "api_key";
  if (
    String(process.env.MELIPAYAMAK_USERNAME || "").trim() &&
    String(process.env.MELIPAYAMAK_PASSWORD || "").trim()
  ) {
    return "password";
  }
  return null;
}

function extractProviderMessage(data, raw) {
  if (data && typeof data === "object") {
    return (
      data.message ||
      data.error ||
      data.status ||
      data.detail ||
      JSON.stringify(data).slice(0, 300)
    );
  }
  return String(raw || "").slice(0, 300);
}

function classifyProviderCode(rawCode) {
  const text = String(rawCode ?? "").trim();
  const num = Number(text);
  if (Number.isFinite(num) && num > 100) {
    return { ok: true, providerId: text };
  }
  const key = Number.isFinite(num) ? String(num) : text;
  return {
    ok: false,
    error: PROVIDER_ERRORS[key] || `خطای ملی‌پیامک: ${text || "پاسخ خالی"}`,
    code: key,
  };
}

function parseApiKeyResponse({ resOk, httpStatus, raw }) {
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }

  if (!resOk) {
    return {
      ok: false,
      error: `ملی‌پیامک خطا داد (${httpStatus}): ${extractProviderMessage(data, raw)}`,
    };
  }

  if (data && typeof data === "object") {
    const recId = data.recId ?? data.rec_id ?? data.RecId;
    const recIdStr = recId === undefined || recId === null ? "" : String(recId).trim();
    if (recIdStr && recIdStr !== "0") {
      return { ok: true, providerId: recIdStr };
    }

    const numericCandidate =
      data.code !== undefined && data.code !== null && String(data.code).trim() !== ""
        ? String(data.code).trim()
        : typeof data.status === "number" ||
            (typeof data.status === "string" &&
              /^-?\d+$/.test(data.status.trim()))
          ? String(data.status).trim()
          : "";
    if (numericCandidate) {
      return classifyProviderCode(numericCandidate);
    }

    const status = typeof data.status === "string" ? data.status.trim() : "";
    if (data.error) {
      return {
        ok: false,
        error: data.message || data.error || extractProviderMessage(data, raw),
        code: data.code,
      };
    }
    if (data.success === true || data.ok === true || OK_STATUSES.test(status)) {
      return { ok: true, providerId: recIdStr };
    }
    if (status) {
      return {
        ok: false,
        error: data.message || extractProviderMessage(data, raw) || status,
        code: data.code,
      };
    }
    return {
      ok: false,
      error: extractProviderMessage(data, raw) || "ارسال پیامک ناموفق بود",
      code: data.code,
    };
  }

  if (data !== null) {
    const text = String(data).trim();
    if (OK_STATUSES.test(text)) return { ok: true, providerId: "" };
    if (/^-?\d+$/.test(text)) return classifyProviderCode(text);
  }
  if (/^-?\d+$/.test(raw)) return classifyProviderCode(raw);
  return {
    ok: false,
    error: `پاسخ نامعتبر از ملی‌پیامک: ${raw.slice(0, 200) || "خالی"}`,
  };
}

/**
 * ارسال پیامک با پترن ملی‌پیامک.
 * اگر MELIPAYAMAK_API_KEY باشد از کنسول REST (send/shared) و در غیر این صورت
 * از وب‌سرویس قدیمی‌تر با username/password استفاده می‌شود.
 */
export async function sendPatternSms({ kind, to, args = [], timeoutMs = 15_000 }) {
  const def = SMS_PATTERNS[kind];
  if (!def) return { ok: false, error: `نوع پیامک ناشناخته است: ${kind}` };

  const patternId = getPatternId(kind);
  const mode = getSmsCredentialMode();
  const missing = [];
  if (!mode) missing.push("MELIPAYAMAK_API_KEY یا MELIPAYAMAK_USERNAME/MELIPAYAMAK_PASSWORD");
  if (!patternId) missing.push(def.env);
  if (missing.length) {
    return {
      ok: false,
      skipped: true,
      reason: "not_configured",
      error: `تنظیمات پیامک کامل نیست: ${missing.join("، ")}`,
    };
  }
  if (!/^\d+$/.test(patternId)) {
    return {
      ok: false,
      skipped: true,
      reason: "bad_pattern",
      error: `شناسه‌ی پترن ${def.env} باید فقط عدد باشد`,
    };
  }

  const phone = normalizeIranMobile(to);
  if (!phone) {
    return {
      ok: false,
      skipped: true,
      reason: "invalid_phone",
      error: "شماره موبایل معتبر نیست",
    };
  }

  const textArgs = (args || []).map((a) => String(a ?? ""));
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    if (mode === "api_key") {
      const apiKey = String(process.env.MELIPAYAMAK_API_KEY).trim();
      const res = await fetch(
        `https://console.melipayamak.com/api/send/shared/${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bodyId: Number(patternId), to: phone, args: textArgs }),
          signal,
        }
      );
      const raw = (await res.text()).trim();
      const parsed = parseApiKeyResponse({ resOk: res.ok, httpStatus: res.status, raw });
      return { ...parsed, patternId };
    }

    const username = String(process.env.MELIPAYAMAK_USERNAME).trim();
    const password = String(process.env.MELIPAYAMAK_PASSWORD).trim();
    const res = await fetch(
      "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          to: phone,
          bodyId: Number(patternId),
          text: textArgs.join(";"),
        }),
        signal,
      }
    );
    const raw = (await res.text()).trim();
    if (!res.ok) {
      return {
        ok: false,
        error: `ملی‌پیامک خطا داد (${res.status}): ${raw.slice(0, 300)}`,
        patternId,
      };
    }
    let code = raw;
    try {
      const data = raw ? JSON.parse(raw) : null;
      if (data && typeof data === "object") {
        code = String(data.Value ?? data.ReturnValue ?? data.recId ?? data.RecId ?? raw);
      }
    } catch {
      code = raw;
    }
    const parsed = classifyProviderCode(code);
    return { ...parsed, patternId };
  } catch (err) {
    const message =
      err?.name === "TimeoutError"
        ? "مهلت اتصال به ملی‌پیامک تمام شد"
        : err?.message || String(err);
    return { ok: false, error: `ارتباط با ملی‌پیامک برقرار نشد: ${message}` };
  }
}

/** ثبت لاگ پیامک؛ خطای لاگ نباید جلوی ارسال یا ثبت اصلی را بگیرد. */
export async function logSms(admin, entry) {
  if (!admin) return;
  try {
    const row = {
      kind: entry.kind,
      customer_id: entry.customerId || null,
      visit_id: entry.visitId || null,
      recipient_type: entry.recipientType || null,
      recipient_phone: entry.recipientPhone ? String(entry.recipientPhone).slice(0, 40) : null,
      pattern_id: entry.patternId ? String(entry.patternId).slice(0, 40) : null,
      status: entry.status,
      provider_id: entry.providerId ? String(entry.providerId).slice(0, 160) : null,
      error: entry.error ? String(entry.error).slice(0, 1000) : null,
    };
    const { error } = await admin.from("sms_logs").insert([row]);
    if (error) console.warn("sms log insert failed:", error.message);
  } catch (err) {
    console.warn("sms log insert failed:", err?.message || err);
  }
}
