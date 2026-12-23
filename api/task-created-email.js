import { getAdminClient, requireEmployee } from "./_admin.js";
import { sendCreatedTaskEmail } from "./_task-mail.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const admin = getAdminClient();

  try {
    const { callerId } = await requireEmployee(req, admin);
    const taskId = String(req.body?.taskId || "").trim();
    if (!taskId) {
      return res.status(400).json({ error: "شناسه وظیفه الزامی است" });
    }

    const { data: task, error } = await admin
      .from("tasks")
      .select(
        "id, subject, note, due_date, created_at, created_by, status, " +
          "customers(first_name, last_name), assignee:assignee_id(id, full_name, personal_email)"
      )
      .eq("id", taskId)
      .maybeSingle();
    if (error) throw error;
    if (!task) {
      return res.status(404).json({ error: "وظیفه یافت نشد" });
    }
    if (task.created_by !== callerId) {
      return res.status(403).json({ error: "فقط سازنده‌ی وظیفه می‌تواند این ایمیل را بفرستد" });
    }

    const result = await sendCreatedTaskEmail(task);
    if (!result.sent) {
      return res.status(200).json({ ok: true, skipped: result.reason });
    }

    // ایمیل ساخت تسک، جای یادآوری «یک روز بعد از ساخت» را می‌گیرد.
    // اگر ثبت این مقدار خطا بدهد، ایمیل رفته؛ فقط لاگ می‌کنیم تا درخواست خراب نشود.
    const { error: updateError } = await admin
      .from("tasks")
      .update({ reminder_after_sent_at: new Date().toISOString() })
      .eq("id", task.id);
    if (updateError) {
      console.error("task-created-email flag update failed:", updateError.message);
    }

    return res.status(200).json({ ok: true, sent: true });
  } catch (err) {
    console.error("task-created-email error:", err.message);
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
