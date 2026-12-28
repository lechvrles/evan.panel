import { getAdminClient, requireEmployee } from "./_admin.js";
import { sendUpdatedTaskEmail } from "./_task-mail.js";

const TASK_SELECT =
  "id, customer_id, subject, note, due_date, created_at, created_by, assignee_id, status, " +
  "customers(first_name, last_name), assignee:assignee_id(id, full_name, personal_email)";

const faDate = (iso) =>
  new Intl.DateTimeFormat("fa-IR", { dateStyle: "full", timeZone: "Asia/Tehran" }).format(
    new Date(iso)
  );

// مقایسهٔ موعد در سطح «روز» (به وقت تهران) تا جابه‌جایی ساعتِ پایان روز،
// ویرایشِ بدون تغییر را تغییر حساب نکند.
const tehranDay = (iso) =>
  iso
    ? new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: "Asia/Tehran",
      }).format(new Date(iso))
    : null;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const admin = getAdminClient();

  try {
    const { callerId, callerRole, callerName } = await requireEmployee(req, admin);

    const taskId = String(req.body?.taskId || "").trim();
    const subject = String(req.body?.subject || "").trim();
    const assigneeId = String(req.body?.assigneeId || "").trim();
    const note = String(req.body?.note || "").trim() || null;
    const dueDateRaw = req.body?.dueDate ?? null;
    const dueDate = dueDateRaw ? new Date(dueDateRaw) : null;

    if (!taskId) return res.status(400).json({ error: "شناسه وظیفه الزامی است" });
    if (!subject) return res.status(400).json({ error: "موضوع وظیفه را وارد کنید" });
    if (subject.length > 500) return res.status(400).json({ error: "موضوع وظیفه بیش از حد طولانی است" });
    if (!assigneeId) return res.status(400).json({ error: "کاربر مسئول را انتخاب کنید" });
    if (dueDate && Number.isNaN(dueDate.getTime())) {
      return res.status(400).json({ error: "مهلت زمانی نامعتبر است" });
    }

    const { data: task, error } = await admin
      .from("tasks")
      .select(TASK_SELECT)
      .eq("id", taskId)
      .maybeSingle();
    if (error) throw error;
    if (!task) return res.status(404).json({ error: "وظیفه یافت نشد" });

    // ویرایش فقط برای ادمین و سازندهٔ وظیفه مجاز است؛ این بررسی سمت سرور انجام
    // می‌شود تا مخفی‌کردن دکمه در رابط کاربری تنها لایهٔ محافظ نباشد.
    if (callerRole !== "admin" && task.created_by !== callerId) {
      return res
        .status(403)
        .json({ error: "فقط ادمین و سازندهٔ وظیفه می‌توانند آن را ویرایش کنند" });
    }

    const { data: newAssignee, error: assigneeError } = await admin
      .from("employees")
      .select("id, full_name, personal_email, status")
      .eq("id", assigneeId)
      .maybeSingle();
    if (assigneeError) throw assigneeError;
    if (!newAssignee) return res.status(400).json({ error: "کاربر مسئول یافت نشد" });
    if (newAssignee.status === "inactive" && assigneeId !== task.assignee_id) {
      return res.status(400).json({ error: "کاربر مسئول غیرفعال است" });
    }

    const dueChanged = tehranDay(task.due_date) !== tehranDay(dueDate?.toISOString() || null);
    const nextDueDate = dueChanged ? (dueDate ? dueDate.toISOString() : null) : task.due_date;

    const changes = [];
    if (subject !== task.subject) {
      changes.push(`موضوع از «${task.subject}» به «${subject}» تغییر کرد`);
    }
    if (assigneeId !== task.assignee_id) {
      changes.push(
        `مسئول از ${task.assignee?.full_name || "—"} به ${newAssignee.full_name || "—"} تغییر کرد`
      );
    }
    if (dueChanged) {
      changes.push(
        nextDueDate
          ? `مهلت انجام به ${faDate(nextDueDate)} تغییر کرد`
          : "مهلت انجام حذف شد"
      );
    }
    if (note !== (task.note || null)) {
      changes.push(note ? "یادداشت وظیفه به‌روزرسانی شد" : "یادداشت وظیفه حذف شد");
    }

    if (changes.length === 0) {
      return res.status(200).json({ ok: true, unchanged: true, task });
    }

    const patch = {
      subject,
      assignee_id: assigneeId,
      due_date: nextDueDate,
      note,
    };
    // اگر موعد یا مسئول عوض شده، یادآوری «یک روز قبل از موعد» باید برای
    // موعد/مسئول جدید دوباره قابل ارسال باشد.
    if (dueChanged || assigneeId !== task.assignee_id) {
      patch.reminder_before_sent_at = null;
    }

    const { data: updatedTask, error: updateError } = await admin
      .from("tasks")
      .update(patch)
      .eq("id", task.id)
      .select(TASK_SELECT)
      .single();
    if (updateError) throw updateError;

    const customerName = updatedTask.customers
      ? `${updatedTask.customers.first_name} ${updatedTask.customers.last_name}`
      : "";

    // اعلان داخل پنل برای مسئول (اگر خودش ویرایش نکرده باشد)
    if (assigneeId !== callerId) {
      const { error: notifyError } = await admin.from("notifications").insert([
        {
          employee_id: assigneeId,
          message: `✏️ وظیفه${customerName ? ` برای مشتری ${customerName}` : ""} ویرایش شد: ${subject}`,
        },
      ]);
      if (notifyError) {
        console.error("task-update notification failed:", notifyError.message);
      }
    }

    // ایمیل «وظیفه ویرایش شد» برای مسئول. اگر خودِ مسئول ویرایش کرده باشد،
    // ایمیل به خودش فرستاده نمی‌شود. خطای ایمیل، ویرایشِ ثبت‌شده را برنمی‌گرداند.
    let email = { sent: false, reason: "self_edit" };
    if (assigneeId !== callerId) {
      try {
        email = await sendUpdatedTaskEmail(updatedTask, {
          editorName: callerName,
          changes,
        });
      } catch (mailError) {
        console.error("task-update email failed:", mailError.message);
        email = { sent: false, reason: "send_failed", error: mailError.message };
      }
    }

    return res.status(200).json({ ok: true, task: updatedTask, changes, email });
  } catch (err) {
    console.error("task-update error:", err.message);
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
