import { getAdminClient } from "./_admin.js";
import nodemailer from "nodemailer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// مثل server.js: اگر کرون یا اجرای دستی --env-file را نداد، خودمان .env.local را بخوانیم.
// process.loadEnvFile مقدارهای موجود را بازنویسی نمی‌کند، پس اولویت با متغیرهای محیطی است.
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

const HOUR = 3600 * 1000;
const DRY_RUN =
  process.argv.includes("--dry-run") || /^(1|true|yes)$/i.test(process.env.REMINDERS_DRY_RUN || "");

const SELECT =
  "id, subject, note, due_date, created_at, customers(first_name, last_name), " +
  "assignee:assignee_id(id, full_name, personal_email)";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const faDate = (iso) =>
  new Intl.DateTimeFormat("fa-IR", { dateStyle: "full", timeZone: "Asia/Tehran" }).format(new Date(iso));

let transporter;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 465 = SSL، 587 = STARTTLS
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 30_000,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, html }) {
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    html,
  });
}

function buildMail(task, kind) {
  const name = task.assignee?.full_name || "همکار گرامی";
  const customer = task.customers
    ? `${task.customers.first_name} ${task.customers.last_name}`
    : "—";
  const intro =
    kind === "after"
      ? "یک روز از ایجاد وظیفه‌ی زیر گذشته است و هنوز انجام نشده:"
      : "تا موعد انجام وظیفه‌ی زیر کمتر از یک روز مانده است:";
  const site = process.env.SITE_URL || "";
  const html = `
<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#222">
  <p>${esc(name)} عزیز، سلام</p>
  <p>${intro}</p>
  <div style="border:1px solid #e5e5e5;border-radius:12px;padding:12px 16px;background:#fafafa">
    <p style="margin:0"><b>موضوع:</b> ${esc(task.subject)}</p>
    <p style="margin:0"><b>مشتری:</b> ${esc(customer)}</p>
    ${task.due_date ? `<p style="margin:0"><b>موعد:</b> ${esc(faDate(task.due_date))}</p>` : ""}
    ${task.note ? `<p style="margin:6px 0 0;white-space:pre-wrap">${esc(task.note)}</p>` : ""}
  </div>
  ${site ? `<p><a href="${esc(site)}">ورود به پنل</a></p>` : ""}
</div>`;
  return {
    subject:
      kind === "after"
        ? `یادآوری وظیفه: ${task.subject}`
        : `موعد وظیفه نزدیک است: ${task.subject}`,
    html,
  };
}

// اسم این تابع نباید process باشد؛ وگرنه در کل فایل process.env از کار می‌افتد.
async function sendDueReminders(admin, tasks, kind, flagColumn) {
  let sent = 0;
  for (const task of tasks) {
    const to = task.assignee?.personal_email;
    if (!to) continue; // ایمیل ثبت نشده؛ دفعه‌ی بعد دوباره بررسی می‌شود
    try {
      const mail = buildMail(task, kind);
      if (DRY_RUN) {
        console.log(`[dry-run] (${kind}) would send to ${to}: ${mail.subject}`);
        sent++;
        continue;
      }
      await sendMail({ to, ...mail });
      const { error } = await admin
        .from("tasks")
        .update({ [flagColumn]: new Date().toISOString() })
        .eq("id", task.id);
      if (error) throw new Error(`ایمیل ارسال شد ولی ثبت وضعیت یادآوری ناموفق بود: ${error.message}`);
      sent++;
    } catch (e) {
      console.error(`task-reminders (${kind}) failed for`, task.id, e.message);
    }
  }
  return sent;
}

async function run() {
  const missing = [];
  if (!process.env.VITE_SUPABASE_URL && !process.env.SUPABASE_URL) missing.push("VITE_SUPABASE_URL یا SUPABASE_URL");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!process.env.SMTP_HOST) missing.push("SMTP_HOST");
  if (!process.env.SMTP_USER) missing.push("SMTP_USER");
  if (!process.env.SMTP_PASS) missing.push("SMTP_PASS");
  if (missing.length) {
    throw new Error(
      `متغیرهای محیطی تنظیم نشده‌اند: ${missing.join("، ")} — این‌ها را در .env.local کنار package.json بگذارید؛ متغیرهای بخش Node.js App در cPanel به کرون نمی‌رسند.`
    );
  }

  const admin = getAdminClient();
  const now = Date.now();
  const notDone = "status.is.null,status.neq.done";

  // ۱) یک روز بعد از ایجاد تسک
  const { data: afterTasks, error: e1 } = await admin
    .from("tasks")
    .select(SELECT)
    .or(notDone)
    .is("reminder_after_sent_at", null)
    .lte("created_at", new Date(now - 24 * HOUR).toISOString());
  if (e1) throw e1;

  // ۲) یک روز قبل از موعد (موعد در ۴۸ ساعت آینده و هنوز نگذشته)
  const { data: beforeTasks, error: e2 } = await admin
    .from("tasks")
    .select(SELECT)
    .or(notDone)
    .is("reminder_before_sent_at", null)
    .gt("due_date", new Date(now).toISOString())
    .lte("due_date", new Date(now + 48 * HOUR).toISOString());
  if (e2) throw e2;

  const after = await sendDueReminders(admin, afterTasks || [], "after", "reminder_after_sent_at");
  const before = await sendDueReminders(admin, beforeTasks || [], "before", "reminder_before_sent_at");
  console.log(new Date().toISOString(), DRY_RUN ? "dry-run would send:" : "sent:", { after, before });
}

run().catch((e) => {
  console.error(new Date().toISOString(), "task-reminders failed:", e?.message || e);
  process.exit(1);
});
