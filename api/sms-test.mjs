import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  SMS_PATTERNS,
  buildVisitSmsArgs,
  getPatternId,
  getSmsCredentialMode,
  normalizeIranMobile,
  sendPatternSms,
} from "./_sms.js";

// مثل بقیه‌ی اسکریپت‌های خط فرمان، اگر --env-file داده نشد خودمان
// .env.local/.env کنار package.json را می‌خوانیم.
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const dir of [...new Set([rootDir, process.cwd()])]) {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
    } catch (err) {
      console.error(`[env] could not read ${file}: ${err.message}`);
    }
  }
}

function arg(name, fallback = "") {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : fallback;
}

const args = process.argv.slice(2);
const send = args.includes("--send");
const kind = arg("--kind", "welcome");
const phone = arg("--phone");
const personName = arg("--name", "مشتری آزمایشی");
const expertName = arg("--expert", "کارشناس آزمایشی");
const visitAt = arg("--visit-at", new Date(Date.now() + 4 * 3600 * 1000).toISOString());
const link = arg("--link", "https://example.com/test.pdf");

const def = SMS_PATTERNS[kind];
if (!def) {
  console.error(`نوع پیامک «${kind}» شناخته نشد. گزینه‌های مجاز:`);
  for (const [key, value] of Object.entries(SMS_PATTERNS)) {
    console.error(`- ${key}: ${value.title}`);
  }
  process.exit(1);
}

if (!phone) {
  console.error(
    "شماره‌ی موبایل را با --phone بدهید؛ مثلاً:\n" +
      'node api/sms-test.mjs --phone 09123456789 --name "نام شما" --kind welcome --send'
  );
  process.exit(1);
}

const normalizedPhone = normalizeIranMobile(phone);
if (!normalizedPhone) {
  console.error(`شماره‌ی موبایل «${phone}» معتبر نیست. قالب درست: 09123456789`);
  process.exit(1);
}

let smsArgs;
if (kind === "welcome") {
  smsArgs = [personName];
} else if (kind === "proforma") {
  smsArgs = [personName, link];
} else {
  const visitDate = new Date(visitAt);
  if (Number.isNaN(visitDate.getTime())) {
    console.error(`تاریخ --visit-at معتبر نیست: ${visitAt}`);
    process.exit(1);
  }
  const role = kind === "visitExpert" || kind === "visitReminderExpert" ? "expert" : "customer";
  smsArgs = buildVisitSmsArgs({
    customerName: personName,
    expertName,
    visitAt: visitDate.toISOString(),
    role,
  });
}

const mode = getSmsCredentialMode();
const patternId = getPatternId(kind);
const missing = [];
if (!mode) {
  missing.push("MELIPAYAMAK_API_KEY یا MELIPAYAMAK_USERNAME + MELIPAYAMAK_PASSWORD");
}
if (!patternId) missing.push(def.env);
else if (!/^\d+$/.test(patternId)) missing.push(`${def.env} (باید فقط عدد باشد)`);

console.log("— بررسی تنظیمات پیامک CRM —");
console.log(
  "روش احراز هویت:",
  mode === "api_key"
    ? "کلید API کنسول (MELIPAYAMAK_API_KEY)"
    : mode === "password"
      ? "نام کاربری و رمز پنل"
      : "تنظیم نشده"
);
console.log(`پترن ${def.title}:`, patternId ? (missing.length ? "نامعتبر" : "ثبت شده") : "خالی");
console.log(`شماره گیرنده: ${normalizedPhone}`);
console.log(`نوع پیامک: ${kind} (${def.title})`);
console.log("متغیرهایی که به پترن فرستاده می‌شوند:", JSON.stringify(smsArgs));

if (missing.length) {
  console.error("❌ تنظیمات کامل نیست. این موردها خالی یا نامعتبرند:");
  for (const item of missing) console.error(`- ${item}`);
  console.error("این متغیرها را در .env.local کنار package.json روی سرور بگذارید.");
  process.exit(1);
}

if (!send) {
  console.log("✅ تنظیمات برای این پترن کامل است.");
  console.log("حالت آزمایشی است و هیچ پیامکی ارسال نشد. برای ارسال واقعی --send را اضافه کنید.");
  process.exit(0);
}

console.log("در حال ارسال پیامک آزمایشی واقعی...");
const result = await sendPatternSms({ kind, to: normalizedPhone, args: smsArgs });
if (result.ok) {
  console.log("✅ ملی‌پیامک درخواست را پذیرفت.");
  console.log("شناسه‌ی پیام نزد ملی‌پیامک:", result.providerId || "(ندارد)");
  console.log("حالا گوشی شماره‌ی بالا را چک کنید؛ اگر پیامک رسید یعنی کلید/رمز و این پترن درست کار می‌کنند.");
  process.exit(0);
}

console.error(`❌ ارسال پیامک انجام نشد: ${result.error || "خطای نامشخص"}`);
if (result.code) console.error("کد خطای ملی‌پیامک:", result.code);
if (result.skipped) console.error("دلیل رد شدن:", result.reason);
process.exit(1);
