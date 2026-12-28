import nodemailer from "nodemailer";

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

export function buildCreatedTaskMail(task) {
  const name = task.assignee?.full_name?.trim() || "همکار گرامی";
  const customer = task.customers
    ? `${task.customers.first_name} ${task.customers.last_name}`
    : "—";
  const site = process.env.SITE_URL || "";
  const subject = `وظیفه جدید: ${task.subject}`;
  const html = `
<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#222">
  <p>${esc(name)} عزیز، سلام</p>
  <p>یک وظیفه‌ی جدید به شما محول شد:</p>
  <div style="border:1px solid #e5e5e5;border-radius:12px;padding:12px 16px;background:#fafafa">
    <p style="margin:0"><b>موضوع:</b> ${esc(task.subject)}</p>
    <p style="margin:0"><b>مشتری:</b> ${esc(customer)}</p>
    ${task.due_date ? `<p style="margin:0"><b>موعد:</b> ${esc(faDate(task.due_date))}</p>` : ""}
    ${task.note ? `<p style="margin:6px 0 0;white-space:pre-wrap">${esc(task.note)}</p>` : ""}
  </div>
  ${site ? `<p><a href="${esc(site)}">ورود به پنل</a></p>` : ""}
</div>`;
  return { subject, html };
}

export function buildUpdatedTaskMail(task, { editorName = "", changes = [] } = {}) {
  const name = task.assignee?.full_name?.trim() || "همکار گرامی";
  const customer = task.customers
    ? `${task.customers.first_name} ${task.customers.last_name}`
    : "—";
  const site = process.env.SITE_URL || "";
  const subject = `وظیفه ویرایش شد: ${task.subject}`;
  const editor = editorName?.trim();
  const changeItems = (changes || []).filter(Boolean);
  const html = `
<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#222">
  <p>${esc(name)} عزیز، سلام</p>
  <p>وظیفه‌ی زیر ویرایش و به‌روزرسانی شد${editor ? ` (ویرایش توسط ${esc(editor)})` : ""}:</p>
  ${
    changeItems.length
      ? `<div style="border:1px solid #f3d27a;border-radius:12px;padding:12px 16px;background:#fff8e1;margin-bottom:12px">
    <p style="margin:0"><b>تغییرات:</b></p>
    <ul style="margin:4px 0 0;padding-right:20px">
      ${changeItems.map((change) => `<li>${esc(change)}</li>`).join("\n      ")}
    </ul>
  </div>`
      : ""
  }
  <div style="border:1px solid #e5e5e5;border-radius:12px;padding:12px 16px;background:#fafafa">
    <p style="margin:0"><b>موضوع:</b> ${esc(task.subject)}</p>
    <p style="margin:0"><b>مشتری:</b> ${esc(customer)}</p>
    ${task.assignee?.full_name ? `<p style="margin:0"><b>مسئول:</b> ${esc(task.assignee.full_name)}</p>` : ""}
    ${task.due_date ? `<p style="margin:0"><b>موعد:</b> ${esc(faDate(task.due_date))}</p>` : ""}
    ${task.note ? `<p style="margin:6px 0 0;white-space:pre-wrap">${esc(task.note)}</p>` : ""}
  </div>
  ${site ? `<p><a href="${esc(site)}">ورود به پنل</a></p>` : ""}
</div>`;
  return { subject, html };
}

async function sendTaskEmail(task, mail) {
  const to = task.assignee?.personal_email?.trim();
  if (!to) return { sent: false, reason: "no_email" };
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    const err = new Error("تنظیمات SMTP کامل نیست (SMTP_HOST / SMTP_USER / SMTP_PASS)");
    err.status = 500;
    throw err;
  }
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    ...mail,
  });
  return { sent: true };
}

export async function sendCreatedTaskEmail(task) {
  return sendTaskEmail(task, buildCreatedTaskMail(task));
}

export async function sendUpdatedTaskEmail(task, options = {}) {
  return sendTaskEmail(task, buildUpdatedTaskMail(task, options));
}
