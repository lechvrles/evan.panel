import React, { useEffect, useState } from "react";
import { X, Loader2, ListTodo } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import JalaliDatePicker from "./JalaliDatePicker";
import { isMissingSchemaError } from "@/lib/projectOptions";

export default function TaskCreatePanel({
  open,
  onClose,
  onSaved,
  customerId,
  customerName,
  projectFileId = null,
  projectName = "",
  task = null,
}) {
  const { employee, session } = useAuth();
  const isEdit = Boolean(task?.id);
  // ویرایش فقط برای ادمین و سازندهٔ وظیفه است (بررسی نهایی سمت سرور در /api/task-update).
  const canEdit = !isEdit || employee?.role === "admin" || task.created_by === employee?.id;
  const [employees, setEmployees] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [subject, setSubject] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setSubject(task?.subject || "");
    setAssigneeId(task?.assignee_id || employee?.id || "");
    setDueDate(task?.due_date ? new Date(task.due_date) : null);
    setNote(task?.note || "");
    setError("");
    setSelectedCustomerId(customerId || "");
    setCustomers([]);
    let active = true;
    (async () => {
      // در حالت ایجاد از داشبورد مشتری یا پروژه از قبل انتخاب نشده؛ لیست مشتری‌ها را می‌گیریم.
      const needCustomerList = !task && !customerId && !projectFileId;
      const [employeesResult, customersResult] = await Promise.all([
        supabase
          .from("employees")
          .select("id, full_name, position, status")
          .order("full_name", { ascending: true }),
        needCustomerList
          ? supabase
              .from("customers")
              .select("id, first_name, last_name, project_name")
              .order("created_at", { ascending: false })
              .limit(500)
          : Promise.resolve({ data: null }),
      ]);
      if (!active) return;
      const { data } = employeesResult;
      const list = (data || []).filter((e) => e.status !== "inactive");
      // مسئول فعلی اگر غیرفعال شده باشد هم باید در فهرست بماند تا فرم خالی نشان داده نشود.
      if (task?.assignee_id && !list.some((e) => e.id === task.assignee_id)) {
        list.push({ id: task.assignee_id, full_name: task.assignee?.full_name || "مسئول فعلی" });
      }
      setEmployees(list);
      if (needCustomerList) setCustomers(customersResult?.data || []);
    })();
    return () => {
      active = false;
    };
  }, [open, employee?.id, task, customerId, projectFileId]);

  const needsCustomerChoice = !isEdit && !customerId && !projectFileId;
  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
  const effectiveCustomerId = customerId || selectedCustomerId || null;
  const effectiveCustomerName =
    customerName ||
    (selectedCustomer
      ? `${selectedCustomer.first_name || ""} ${selectedCustomer.last_name || ""}`.trim()
      : "");

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (needsCustomerChoice && !selectedCustomerId) {
      setError("مشتری را انتخاب کنید");
      return;
    }
    if (!subject.trim()) {
      setError("موضوع وظیفه را وارد کنید");
      return;
    }
    if (!assigneeId) {
      setError("کاربر مسئول را انتخاب کنید");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let due = null;
      if (dueDate) {
        const d = new Date(dueDate);
        d.setHours(23, 59, 59, 0); // مهلت تا پایان همان روز
        due = d.toISOString();
      }

      if (isEdit) {
        if (!canEdit) {
          throw new Error("فقط ادمین و سازندهٔ وظیفه می‌توانند آن را ویرایش کنند");
        }
        const {
          data: { session: liveSession },
        } = await supabase.auth.getSession();
        const token = liveSession?.access_token || session?.access_token;
        if (!token) throw new Error("نشست شما منقضی شده است؛ دوباره وارد شوید");
        const res = await fetch("/api/task-update", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            taskId: task.id,
            subject: subject.trim(),
            assigneeId,
            dueDate: due,
            note: note.trim(),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "ویرایش وظیفه ناموفق بود");
        onSaved?.(body.task);
        onClose();
        return;
      }

      const baseTaskRow = {
        customer_id: effectiveCustomerId,
        subject: subject.trim(),
        assignee_id: assigneeId,
        created_by: employee?.id || null,
        due_date: due,
        note: note.trim() || null,
      };
      const fullTaskRow = projectFileId
        ? { ...baseTaskRow, project_file_id: projectFileId }
        : baseTaskRow;

      let createdTask;
      const { data: insertedTask, error: insertError } = await supabase
        .from("tasks")
        .insert([fullTaskRow])
        .select("id")
        .single();
      if (insertError) {
        if (projectFileId && isMissingSchemaError(insertError) && effectiveCustomerId) {
          const { data: fallbackTask, error: fallbackError } = await supabase
            .from("tasks")
            .insert([baseTaskRow])
            .select("id")
            .single();
          if (fallbackError) throw fallbackError;
          createdTask = fallbackTask;
        } else if (projectFileId && isMissingSchemaError(insertError)) {
          throw new Error(
            "برای ثبت وظیفه اختصاصی پروژه، ابتدا فایل SQL مهاجرت پروژه را در Supabase اجرا کنید."
          );
        } else {
          throw insertError;
        }
      } else {
        createdTask = insertedTask;
      }

      // اعلان برای کاربر مسئول (اگر خودش نیست)
      if (assigneeId !== employee?.id) {
        const targetLabel = projectFileId
          ? `پروژه ${projectName}`
          : `مشتری ${effectiveCustomerName}`;
        await supabase.from("notifications").insert([
          {
            employee_id: assigneeId,
            message: `📌 وظیفه جدید برای ${targetLabel}: ${subject.trim()}`,
          },
        ]);
      }

      // ایمیل وظیفه‌ی جدید بلافاصله بعد از ساخت فرستاده می‌شود.
      // عمداً منتظرش نمی‌مانیم تا فرم دیر بسته نشود؛ اگر خطا بدهد، کرون بعدی دوباره تلاش می‌کند.
      if (createdTask?.id) {
        const taskId = createdTask.id;
        (async () => {
          try {
            const {
              data: { session: liveSession },
            } = await supabase.auth.getSession();
            const token = liveSession?.access_token || session?.access_token;
            if (!token) return;
            const res = await fetch("/api/task-created-email", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ taskId }),
            });
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              console.error("ارسال ایمیل وظیفه ناموفق بود:", body.error || res.status);
            }
          } catch (err) {
            console.error("ارسال ایمیل وظیفه ناموفق بود:", err?.message || err);
          }
        })();
      }

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || "ایجاد وظیفه ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => !saving && onClose()}
      />
      <div className="relative w-full max-w-md max-h-[85vh] overflow-y-auto bg-card rounded-[28px] border border-border shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <ListTodo className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">{isEdit ? "ویرایش وظیفه" : "ایجاد وظیفه"}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-accent grid place-items-center text-muted-foreground"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {needsCustomerChoice ? (
            <div className="space-y-1.5">
              <Label>مشتری</Label>
              <Select value={selectedCustomerId} onValueChange={setSelectedCustomerId}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="مشتری را انتخاب کنید" />
                </SelectTrigger>
                <SelectContent>
                  {customers.length === 0 && (
                    <p className="px-2 py-3 text-xs text-muted-foreground">
                      مشتری‌ای ثبت نشده است.
                    </p>
                  )}
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.first_name} {c.last_name}
                      {c.project_name ? ` — ${c.project_name}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : projectFileId ? (
            <p className="text-sm text-muted-foreground">
              پروژه: <span className="font-medium text-foreground">{projectName}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              مشتری: <span className="font-medium text-foreground">{customerName}</span>
            </p>
          )}

          {isEdit && !canEdit && (
            <p className="text-xs text-destructive">
              فقط ادمین و سازندهٔ وظیفه می‌توانند آن را ویرایش کنند.
            </p>
          )}

          <div className="space-y-1.5">
            <Label>موضوع</Label>
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="مثلاً: پیگیری قرار بازدید"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label>انتخاب کاربر</Label>
            <Select value={assigneeId} onValueChange={setAssigneeId}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="کاربر مسئول را انتخاب کنید" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.full_name || "بدون نام"}
                    {emp.position ? ` — ${emp.position}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>مهلت زمانی</Label>
            <JalaliDatePicker value={dueDate} onChange={setDueDate} />
          </div>

          <div className="space-y-1.5">
            <Label>یادداشت</Label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              className="flex w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="توضیحات وظیفه…"
            />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="destructive" onClick={onClose} disabled={saving}>
              انصراف
            </Button>
            <Button type="submit" disabled={saving || (isEdit && !canEdit)}>
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isEdit ? (
                "ذخیره تغییرات"
              ) : (
                "ایجاد"
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
