import { describe, it, expect } from "vitest";
import { buildCreatedTaskMail, buildUpdatedTaskMail } from "../api/_task-mail.js";

const task = {
  subject: "پیگیری <قرار> بازدید",
  note: "با مشتری هماهنگ شود",
  due_date: "2027-01-05T20:29:59.000Z",
  customers: { first_name: "علی", last_name: "رضایی" },
  assignee: { full_name: "سارا محمدی", personal_email: "sara@example.com" },
};

describe("task mail templates", () => {
  it("builds the created-task email", () => {
    const mail = buildCreatedTaskMail(task);
    expect(mail.subject).toContain("وظیفه جدید:");
    expect(mail.html).toContain("یک وظیفه‌ی جدید به شما محول شد");
    expect(mail.html).toContain("علی رضایی");
  });

  it("builds the updated-task email with editor and changes", () => {
    const mail = buildUpdatedTaskMail(task, {
      editorName: "آرشام فیروزیان",
      changes: ["موضوع از «پیگیری» به «پیگیری <قرار> بازدید» تغییر کرد", "مهلت انجام حذف شد"],
    });
    expect(mail.subject).toContain("وظیفه ویرایش شد:");
    expect(mail.html).toContain("ویرایش و به‌روزرسانی شد");
    expect(mail.html).toContain("ویرایش توسط آرشام فیروزیان");
    expect(mail.html).toContain("تغییرات:");
    expect(mail.html).toContain("مهلت انجام حذف شد");
    expect(mail.html).toContain("مسئول:</b> سارا محمدی");
    // متن کاربر باید escape شود و تگ خام وارد ایمیل نشود.
    expect(mail.html).not.toContain("<قرار>");
    expect(mail.html).toContain("&lt;قرار&gt;");
  });

  it("omits the changes box when there are no changes", () => {
    const mail = buildUpdatedTaskMail(task);
    expect(mail.html).not.toContain("تغییرات:");
  });
});
