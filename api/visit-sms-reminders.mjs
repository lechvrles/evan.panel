import { getAdminClient } from "./_admin.js";
import { runVisitSmsReminders } from "./_visit-sms-reminders.js";
import {
  getSmsCredentialMode,
  SMS_PATTERNS,
} from "./_sms.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// همانند task-reminders.mjs: اگر کرون یا اجرای دستی --env-file را نداد،
// خودمان .env.local/.env را کنار package.json می‌خوانیم.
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

const DRY_RUN =
  process.argv.includes("--dry-run") ||
  /^(1|true|yes)$/i.test(process.env.SMS_REMINDERS_DRY_RUN || "");

async function run() {
  const missing = [];
  if (!process.env.VITE_SUPABASE_URL && !process.env.SUPABASE_URL) {
    missing.push("VITE_SUPABASE_URL یا SUPABASE_URL");
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!DRY_RUN) {
    if (!getSmsCredentialMode()) {
      missing.push("MELIPAYAMAK_API_KEY یا MELIPAYAMAK_USERNAME/MELIPAYAMAK_PASSWORD");
    }
    for (const key of ["visitReminderCustomer", "visitReminderExpert"]) {
      if (!String(process.env[SMS_PATTERNS[key].env] || "").trim()) {
        missing.push(SMS_PATTERNS[key].env);
      }
    }
  }
  if (missing.length) {
    throw new Error(
      `متغیرهای محیطی تنظیم نشده‌اند: ${missing.join("، ")} — این‌ها را در .env.local کنار package.json بگذارید.`
    );
  }

  const admin = getAdminClient();
  const result = await runVisitSmsReminders(admin, { dryRun: DRY_RUN });
  console.log(
    new Date().toISOString(),
    DRY_RUN ? "dry-run visit reminders:" : "visit reminders:",
    {
      hours: result.hours,
      checked: result.checked,
      sent: result.sent,
      skipped: result.skipped,
      failed: result.failed,
    }
  );
  if (DRY_RUN && result.details.length) {
    console.log(JSON.stringify(result.details, null, 2));
  }
  if (result.failed > 0) {
    for (const item of result.details.filter((d) => d.failed)) {
      console.error(`visit reminder failed for ${item.visitId} (${item.recipient}):`, item.error);
    }
  }
}

run().catch((e) => {
  console.error(new Date().toISOString(), "visit-sms-reminders failed:", e?.message || e);
  process.exit(1);
});
