import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthContext";
import {
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  FileText,
  X,
  Filter,
  Check,
  ListTodo,
  Trash2,
  Reply,
  Pencil,
  CalendarCheck,
  MapPin,
  RefreshCw,
  Receipt,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatJalali } from "./JalaliDatePicker";
import MentionField from "./MentionField";
import MentionText from "./MentionText";
import { findMentionedEmployees, mentionSnippet } from "@/lib/mentions";
import {
  loadMentionEmployees,
  notifyTaggedEmployees,
  useMentionEmployees,
} from "@/lib/mentionEmployees";
import useAutoRefresh from "@/hooks/useAutoRefresh";
import TaskCreatePanel from "./TaskCreatePanel";
import { isMissingSchemaError } from "@/lib/projectOptions";

const ACCEPTED_FILES =
  "image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.txt,.csv";
const MAX_FILE_MB = 15;

const TYPE_FILTERS = [
  { id: "all", label: "همه" },
  { id: "messages", label: "پیام‌ها" },
  { id: "tasks", label: "وظایف" },
  { id: "visits", label: "قرار بازدید" },
  { id: "files", label: "فایل‌ها" },
];

const NAME_COLORS = [
  "text-rose-600",
  "text-blue-600",
  "text-emerald-600",
  "text-amber-600",
  "text-purple-600",
  "text-cyan-600",
  "text-pink-600",
  "text-indigo-600",
];

function colorForLabel(label) {
  const str = label || "کارمند";
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return NAME_COLORS[Math.abs(hash) % NAME_COLORS.length];
}

function formatDate(iso) {
  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "long",
  }).format(new Date(iso));
}

function formatTime(iso) {
  return new Intl.DateTimeFormat("fa-IR", {
    timeStyle: "short",
  }).format(new Date(iso));
}

export default function ProjectTimeline({
  projectId,
  projectName,
  primaryCustomerId,
  primaryCustomerName,
  refreshKey,
  onAddTask,
  onAddVisit,
  onAddProforma,
}) {
  const { employee } = useAuth();
  const mentionEmployees = useMentionEmployees();
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [messagesRefresh, setMessagesRefresh] = useState(0);
  const [autoRefreshTick, setAutoRefreshTick] = useState(0);
  const [typeFilter, setTypeFilter] = useState("all");
  const [personFilter, setPersonFilter] = useState("all");
  const [chatSchemaMissing, setChatSchemaMissing] = useState(false);

  const [fileUrls, setFileUrls] = useState({});
  const [messageText, setMessageText] = useState("");
  const [pendingFile, setPendingFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const fileInputRef = useRef(null);
  const messagesRef = useRef(null);
  const contentRef = useRef(null);
  const followLatestRef = useRef(true);
  const [replyTo, setReplyTo] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setFeed(null);
    setTypeFilter("all");
    setPersonFilter("all");
    setReplyTo(null);
    setEditingId(null);
    setSendError("");
    followLatestRef.current = true;
  }, [projectId]);

  useLayoutEffect(() => {
    if (!loading && followLatestRef.current && messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [feed, loading, typeFilter, personFilter]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (followLatestRef.current && messagesRef.current) {
        messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
      }
    });
    if (contentRef.current) observer.observe(contentRef.current);
    if (messagesRef.current) observer.observe(messagesRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      const trimmedName = (projectName || "").trim();
      const [messagesRes, tasksRes, visitsByIdRes, visitsByNameRes] = await Promise.all([
        supabase
          .from("project_messages")
          .select("*, employees(full_name, position)")
          .eq("project_file_id", projectId)
          .order("created_at", { ascending: true }),
        supabase
          .from("tasks")
          .select("*, creator:created_by(full_name, position), assignee:assignee_id(full_name)")
          .eq("project_file_id", projectId)
          .order("created_at", { ascending: true }),
        supabase
          .from("visits")
          .select("*, creator:created_by(full_name, position), assignee:assignee_id(full_name)")
          .eq("project_file_id", projectId)
          .order("created_at", { ascending: true }),
        trimmedName
          ? supabase
              .from("visits")
              .select("*, creator:created_by(full_name, position), assignee:assignee_id(full_name)")
              .eq("project_name", trimmedName)
              .order("created_at", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (!active) return;

      setChatSchemaMissing(Boolean(messagesRes.error && isMissingSchemaError(messagesRes.error)));

      // تجمیع بدون تکرار قرارهای بازدید (هم با project_file_id و هم با project_name)
      const visitsMap = new Map();
      [
        ...(visitsByIdRes.error ? [] : visitsByIdRes.data || []),
        ...(visitsByNameRes.error ? [] : visitsByNameRes.data || []),
      ].forEach((v) => {
        if (!visitsMap.has(v.id)) visitsMap.set(v.id, v);
      });

      const merged = [
        ...(messagesRes.error
          ? []
          : (messagesRes.data || []).map((m) => ({ ...m, _kind: "message" }))),
        ...(tasksRes.error
          ? []
          : (tasksRes.data || []).map((t) => ({
              ...t,
              _kind: "task",
              employee_id: t.created_by,
              employees: t.creator,
            }))),
        ...[...visitsMap.values()].map((v) => ({
          ...v,
          _kind: "visit",
          employee_id: v.created_by,
          employees: v.creator,
        })),
      ].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      setFeed(merged);
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [projectId, projectName, refreshKey, messagesRefresh, autoRefreshTick]);

  useAutoRefresh(() => setAutoRefreshTick((k) => k + 1), { intervalMs: 10000 });

  // لینک امن برای فایل‌های پیوست‌شده در پیام‌های پروژه
  useEffect(() => {
    if (!feed?.length) return;
    const withFile = feed.filter(
      (m) => m._kind === "message" && m.file_path && !fileUrls[m.id]
    );
    if (!withFile.length) return;

    (async () => {
      const entries = await Promise.all(
        withFile.map(async (m) => {
          const { data } = await supabase.storage
            .from("customer-files")
            .createSignedUrl(m.file_path, 3600);
          return [m.id, data?.signedUrl || null];
        })
      );
      setFileUrls((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    })();
  }, [feed, fileUrls]);

  const isEmpty = !loading && feed?.length === 0;
  const filterActive = typeFilter !== "all" || personFilter !== "all";

  const peopleMap = {};
  (feed || []).forEach((item) => {
    if (item.employee_id) peopleMap[item.employee_id] = item.employees?.full_name || "کارمند";
  });
  const people = Object.entries(peopleMap).map(([id, name]) => ({ id, name }));

  const visibleFeed = (feed || []).filter((item) => {
    if (personFilter !== "all" && item.employee_id !== personFilter) return false;
    if (typeFilter === "messages") return item._kind === "message";
    if (typeFilter === "tasks") return item._kind === "task";
    if (typeFilter === "visits") return item._kind === "visit";
    if (typeFilter === "files") return item._kind === "message" && Boolean(item.file_path);
    return true;
  });

  const noMatches = !loading && !isEmpty && (feed?.length ?? 0) > 0 && visibleFeed.length === 0;

  const applyTypeFilter = (value) => {
    followLatestRef.current = true;
    setTypeFilter(value);
  };
  const applyPersonFilter = (value) => {
    followLatestRef.current = true;
    setPersonFilter(value);
  };
  const clearFilters = () => {
    followLatestRef.current = true;
    setTypeFilter("all");
    setPersonFilter("all");
  };

  const handlePickFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setSendError(`حجم فایل نباید بیشتر از ${MAX_FILE_MB} مگابایت باشد`);
      e.target.value = "";
      return;
    }
    setSendError("");
    setPendingFile(file);
  };

  const clearPendingFile = () => {
    setPendingFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageText.trim() && !pendingFile) return;
    setSending(true);
    setSendError("");
    try {
      let file_path = null;
      let file_name = null;
      let file_type = null;

      if (pendingFile) {
        const ext = pendingFile.name.includes(".") ? pendingFile.name.split(".").pop() : "";
        const path = `projects/${projectId}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}${ext ? "." + ext : ""}`;
        const { error: uploadError } = await supabase.storage
          .from("customer-files")
          .upload(path, pendingFile, { contentType: pendingFile.type });
        if (uploadError) throw uploadError;
        file_path = path;
        file_name = pendingFile.name;
        file_type = pendingFile.type;
      }

      const text = messageText.trim();
      const { error: insertError } = await supabase.from("project_messages").insert([
        {
          project_file_id: projectId,
          employee_id: employee?.id || null,
          reply_to_id: replyTo?.id || null,
          message: text,
          file_path,
          file_name,
          file_type,
        },
      ]);
      if (insertError) throw insertError;

      if (text.includes("@")) {
        const allEmployees = mentionEmployees.length
          ? mentionEmployees
          : await loadMentionEmployees();
        await notifyTaggedEmployees({
          text,
          employees: allEmployees,
          actor: employee,
          buildMessage: () =>
            `💬 ${employee?.full_name?.trim() || "یکی از همکاران"} شما را در چت پروژه «${projectName}» تگ کرد: ${mentionSnippet(text)}`,
        });
      }

      setMessageText("");
      setReplyTo(null);
      clearPendingFile();
      followLatestRef.current = true;
      setMessagesRefresh((k) => k + 1);
    } catch (err) {
      if (isMissingSchemaError(err)) {
        setChatSchemaMissing(true);
        setSendError(
          "جدول چت پروژه هنوز در دیتابیس ایجاد نشده است. فایل SQL مهاجرت پروژه را در Supabase اجرا کنید."
        );
      } else {
        setSendError(err.message || "ارسال پیام ناموفق بود");
      }
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (m) => {
    if (!window.confirm("این پیام حذف شود؟")) return;
    const { error: err } = await supabase.from("project_messages").delete().eq("id", m.id);
    if (!err) {
      setFeed((prev) => prev.filter((i) => !(i._kind === "message" && i.id === m.id)));
    }
  };

  const handleToggleTask = async (task) => {
    const nextStatus = task.status === "done" ? "open" : "done";
    const { error: err } = await supabase
      .from("tasks")
      .update({
        status: nextStatus,
        completed_at: nextStatus === "done" ? new Date().toISOString() : null,
      })
      .eq("id", task.id);
    if (!err) {
      setFeed((prev) =>
        prev.map((i) => (i._kind === "task" && i.id === task.id ? { ...i, status: nextStatus } : i))
      );
    }
  };

  const handleDeleteTask = async (task) => {
    if (!window.confirm(`وظیفهٔ «${task.subject}» حذف شود؟`)) return;
    const { error: err } = await supabase.from("tasks").delete().eq("id", task.id);
    if (!err) setFeed((prev) => prev.filter((i) => !(i._kind === "task" && i.id === task.id)));
  };

  const handleToggleVisit = async (visit) => {
    const nextStatus = visit.status === "done" ? "scheduled" : "done";
    const { error: err } = await supabase
      .from("visits")
      .update({ status: nextStatus })
      .eq("id", visit.id);
    if (!err) {
      setFeed((prev) =>
        prev.map((i) =>
          i._kind === "visit" && i.id === visit.id ? { ...i, status: nextStatus } : i
        )
      );
    }
  };

  const handleDeleteVisit = async (visit) => {
    if (!window.confirm("این قرار بازدید حذف شود؟")) return;
    const { error: err } = await supabase.from("visits").delete().eq("id", visit.id);
    if (!err) setFeed((prev) => prev.filter((i) => !(i._kind === "visit" && i.id === visit.id)));
  };

  const startReply = (m) => {
    setEditingId(null);
    setReplyTo(m);
    inputRef.current?.focus();
  };
  const startEdit = (m) => {
    setReplyTo(null);
    setEditingId(m.id);
    setEditText(m.message || "");
  };
  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };
  const saveEdit = async (m) => {
    const text = editText.trim();
    if (!text && !m.file_path) return;
    if (text === (m.message || "")) return cancelEdit();
    setSavingEdit(true);
    const patch = { message: text, edited_at: new Date().toISOString() };
    const { error: err } = await supabase
      .from("project_messages")
      .update(patch)
      .eq("id", m.id);
    setSavingEdit(false);
    if (err) {
      setSendError(err.message || "ویرایش پیام ناموفق بود");
      return;
    }
    if (text.includes("@")) {
      const allEmployees = mentionEmployees.length
        ? mentionEmployees
        : await loadMentionEmployees();
      const previousIds = findMentionedEmployees(m.message || "", allEmployees).map(
        (item) => item.id
      );
      await notifyTaggedEmployees({
        text,
        employees: allEmployees,
        actor: employee,
        excludeIds: previousIds,
        buildMessage: () =>
          `💬 ${employee?.full_name?.trim() || "یکی از همکاران"} شما را در چت پروژه «${projectName}» تگ کرد: ${mentionSnippet(text)}`,
      });
    }
    setFeed((prev) =>
      prev.map((i) => (i._kind === "message" && i.id === m.id ? { ...i, ...patch } : i))
    );
    cancelEdit();
  };

  const jumpTo = (id) => {
    followLatestRef.current = false;
    document.getElementById(`pmsg-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const messageById = new Map(
    (feed || []).filter((i) => i._kind === "message").map((m) => [m.id, m])
  );

  return (
    <div className="rounded-[28px] bg-card border border-border shadow-sm flex flex-col h-[70dvh] lg:h-[calc(100dvh-12rem)] min-h-[20rem] min-w-0 overflow-hidden">
      {/* هدر تایم‌لاین */}
      <div className="px-6 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
        <h2 className="font-heading text-base font-semibold truncate">{projectName}</h2>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoRefreshTick((k) => k + 1)}
            disabled={loading}
            aria-label="بروزرسانی تاریخچه پروژه"
            title="بروزرسانی تاریخچه پروژه"
            className="grid h-9 w-9 place-items-center rounded-full border border-border hover:bg-accent transition-colors disabled:opacity-60"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          </button>

          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  "shrink-0 inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
                  filterActive
                    ? "bg-primary text-primary-foreground border-primary hover:opacity-90"
                    : "border-border hover:bg-accent"
                )}
                aria-label="فیلتر محتوای پروژه"
                title="فیلتر محتوای پروژه"
              >
                <Filter className="w-3.5 h-3.5" />
                فیلتر
              </button>
            </PopoverTrigger>
            <PopoverContent dir="rtl" align="start" className="w-64 space-y-4 p-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold">نوع محتوا</p>
                <div className="flex flex-wrap gap-1.5">
                  {TYPE_FILTERS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => applyTypeFilter(t.id)}
                      className={cn(
                        "rounded-full px-3 py-1 text-xs transition-colors",
                        typeFilter === t.id
                          ? "bg-primary text-primary-foreground"
                          : "bg-accent/60 hover:bg-accent"
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold">شخص</p>
                <div className="max-h-44 space-y-0.5 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => applyPersonFilter("all")}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-accent"
                  >
                    همه افراد
                    {personFilter === "all" && <Check className="w-3.5 h-3.5" />}
                  </button>
                  {people.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => applyPersonFilter(person.id)}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-accent"
                    >
                      <span className="truncate">{person.name}</span>
                      {personFilter === person.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>

              {filterActive && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="w-full rounded-md border border-border py-1.5 text-xs hover:bg-accent"
                >
                  پاک کردن فیلتر
                </button>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* لیست پیام‌ها، وظایف و بازدیدها */}
      <div
        ref={messagesRef}
        role="region"
        aria-label="تایم‌لاین فعالیت‌های پروژه"
        aria-busy={loading}
        tabIndex={0}
        onScroll={() => {
          const node = messagesRef.current;
          if (!node) return;
          followLatestRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-thin px-3 sm:px-6 py-5"
      >
        <div
          ref={contentRef}
          className={cn(
            "flex flex-col min-h-full",
            isEmpty || noMatches ? "items-center justify-center" : "space-y-4"
          )}
        >
          {loading && !feed ? (
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          ) : noMatches ? (
            <div className="flex flex-col items-center text-muted-foreground">
              <Filter className="w-8 h-8 mb-2 opacity-60" />
              <p className="text-sm">موردی با این فیلتر پیدا نشد.</p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2 text-xs text-primary hover:underline"
              >
                پاک کردن فیلتر
              </button>
            </div>
          ) : isEmpty ? (
            <div className="flex flex-col items-center text-center text-muted-foreground max-w-sm">
              <MessageSquare className="w-8 h-8 mb-2 opacity-60" />
              <p className="text-sm">هنوز پیام، وظیفه یا قرار بازدیدی برای این پروژه ثبت نشده است.</p>
              {chatSchemaMissing && (
                <p className="text-xs text-amber-700 mt-2">
                  برای فعال‌سازی چت و فیلدهای جدید پروژه، فایل SQL مهاجرت را در Supabase اجرا کنید.
                </p>
              )}
            </div>
          ) : (
            visibleFeed.map((item, index) => (
              <React.Fragment key={`${item._kind}-${item.id}`}>
                {(index === 0 ||
                  formatDate(item.created_at) !== formatDate(visibleFeed[index - 1].created_at)) && (
                  <div
                    role="separator"
                    className="flex items-center justify-center gap-3 shrink-0 py-2 text-xs text-muted-foreground"
                  >
                    <span className="h-px flex-1 bg-border" />
                    <span className="rounded-full bg-muted px-3 py-1 tabular-nums">
                      {formatDate(item.created_at)}
                    </span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                )}

                {item._kind === "task" ? (
                  <ProjectTaskBubble
                    item={item}
                    canManage={employee?.role === "admin" || item.created_by === employee?.id}
                    onToggle={handleToggleTask}
                    onEdit={setEditingTask}
                    onDelete={handleDeleteTask}
                  />
                ) : item._kind === "visit" ? (
                  <ProjectVisitBubble
                    item={item}
                    canDelete={employee?.role === "admin" || item.created_by === employee?.id}
                    onToggle={handleToggleVisit}
                    onDelete={handleDeleteVisit}
                  />
                ) : (
                  <ProjectMessageBubble
                    item={item}
                    replied={item.reply_to_id ? messageById.get(item.reply_to_id) : null}
                    fileUrl={fileUrls[item.id]}
                    isOwn={item.employee_id === employee?.id}
                    canDelete={employee?.role === "admin" || item.employee_id === employee?.id}
                    isEditing={editingId === item.id}
                    editText={editText}
                    setEditText={setEditText}
                    savingEdit={savingEdit}
                    mentionEmployees={mentionEmployees}
                    onReply={startReply}
                    onStartEdit={startEdit}
                    onCancelEdit={cancelEdit}
                    onSaveEdit={saveEdit}
                    onDelete={handleDeleteMessage}
                    onJump={jumpTo}
                  />
                )}
              </React.Fragment>
            ))
          )}
        </div>
      </div>

      {/* نوار ارسال پایین تایم‌لاین */}
      <div className="border-t border-border px-3 sm:px-4 py-3 shrink-0 space-y-2 bg-card">
        {sendError && <p className="text-xs text-destructive px-2">{sendError}</p>}

        {replyTo && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-accent/60 px-3 py-1.5 text-xs">
            <span className="truncate text-muted-foreground">
              پاسخ به{" "}
              <b className="text-foreground">{replyTo.employees?.full_name || "کارمند"}</b>:{" "}
              {replyTo.message || replyTo.file_name || "پیوست"}
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="لغو پاسخ"
              className="w-6 h-6 rounded-md grid place-items-center text-muted-foreground hover:text-foreground shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {pendingFile && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-accent/60 px-3 py-1.5 text-xs">
            <span className="flex items-center gap-1.5 truncate">
              <FileText className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{pendingFile.name}</span>
            </span>
            <button
              type="button"
              onClick={clearPendingFile}
              aria-label="حذف فایل پیوست"
              className="w-6 h-6 rounded-md grid place-items-center text-muted-foreground hover:text-foreground shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSendMessage} className="flex items-center gap-1.5 sm:gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_FILES}
            onChange={handlePickFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-9 h-9 rounded-full hover:bg-accent grid place-items-center text-muted-foreground transition-colors shrink-0"
            aria-label="پیوست فایل"
            title="پیوست فایل"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <div className="relative flex-1 min-w-0">
            <MentionField
              value={messageText}
              inputRef={inputRef}
              onChange={(e) => setMessageText(e.target.value)}
              employees={mentionEmployees}
              dropdownPlacement="top"
              placeholder="پیام پروژه بنویسید… برای تگ همکار @ را تایپ کنید"
              className="w-full h-10 rounded-full bg-accent/40 border border-transparent focus:border-ring focus:outline-none pr-4 pl-10 text-sm"
            />
            {(messageText.trim() || pendingFile) && (
              <button
                type="submit"
                disabled={sending}
                className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-primary text-primary-foreground grid place-items-center hover:opacity-90 active:scale-95 transition-all disabled:opacity-50"
                aria-label="ارسال پیام"
                title="ارسال پیام"
              >
                {sending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onAddTask?.()}
            className="w-9 h-9 rounded-full bg-amber-600 text-white grid place-items-center hover:opacity-90 active:scale-95 transition-all shrink-0"
            aria-label="ایجاد وظیفه"
            title="ایجاد وظیفه"
          >
            <ListTodo className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onAddVisit?.()}
            className="w-9 h-9 rounded-full bg-violet-600 text-white grid place-items-center hover:opacity-90 active:scale-95 transition-all shrink-0"
            aria-label="قرار بازدید"
            title="قرار بازدید"
          >
            <CalendarCheck className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onAddProforma?.()}
            className="w-9 h-9 rounded-full bg-sky-600 text-white grid place-items-center hover:opacity-90 active:scale-95 transition-all shrink-0"
            aria-label="ثبت پیش فاکتور"
            title="ثبت پیش فاکتور"
          >
            <Receipt className="w-4 h-4" />
          </button>
        </form>
      </div>

      <TaskCreatePanel
        open={Boolean(editingTask)}
        task={editingTask}
        onClose={() => setEditingTask(null)}
        onSaved={() => setMessagesRefresh((k) => k + 1)}
        customerId={primaryCustomerId}
        customerName={primaryCustomerName}
        projectFileId={projectId}
        projectName={projectName}
      />
    </div>
  );
}

function ProjectTaskBubble({ item, canManage, onToggle, onEdit, onDelete }) {
  const done = item.status === "done";
  const overdue = !done && item.due_date && new Date(item.due_date) < new Date();

  return (
    <div className="max-w-[85%] mr-auto rounded-2xl rounded-tr-sm bg-amber-50/90 border border-amber-200/70 px-4 py-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-amber-900 mb-2 border-b border-amber-200/50 pb-1.5">
        <span className="flex items-center gap-1.5 shrink-0">
          <ListTodo className="w-3.5 h-3.5 text-amber-700" />
          {item.employees?.full_name && <span>{item.employees.full_name}</span>}
          <span className="font-normal text-amber-800/80">· وظیفه</span>
        </span>
        <span className="text-amber-800/80 font-normal shrink-0 tabular-nums">
          {formatTime(item.created_at)}
        </span>
      </div>

      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onToggle(item)}
          aria-label={done ? "بازگرداندن وظیفه" : "انجام شد"}
          className={cn(
            "mt-0.5 w-5 h-5 rounded-full border grid place-items-center shrink-0 transition-colors",
            done
              ? "bg-emerald-500 border-emerald-500 text-white"
              : "border-amber-400 hover:bg-amber-100"
          )}
        >
          {done && <Check className="w-3 h-3" />}
        </button>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-sm font-medium text-amber-950 break-words",
              done && "line-through text-muted-foreground"
            )}
          >
            {item.subject}
          </p>
          {item.note && (
            <p className="text-sm text-foreground/80 whitespace-pre-wrap break-words mt-1">
              {item.note}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-amber-200/60 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800/80">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>مسئول: {item.assignee?.full_name || "—"}</span>
          {item.due_date && (
            <span className={cn("tabular-nums", overdue && "text-destructive font-medium")}>
              مهلت: {formatJalali(new Date(item.due_date))}
              {overdue && " (گذشته)"}
            </span>
          )}
        </span>
        {canManage && (
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(item)}
              aria-label="ویرایش وظیفه"
              title="ویرایش وظیفه"
              className="w-6 h-6 rounded-md grid place-items-center text-amber-800/70 hover:bg-amber-100 hover:text-amber-950 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(item)}
              aria-label="حذف وظیفه"
              title="حذف وظیفه"
              className="w-6 h-6 rounded-md grid place-items-center text-amber-800/70 hover:bg-destructive/10 hover:text-destructive transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

function ProjectVisitBubble({ item, canDelete, onToggle, onDelete }) {
  const done = item.status === "done";
  const when = new Date(item.visit_at);
  const overdue = !done && when < new Date();

  return (
    <div className="max-w-[85%] mr-auto rounded-2xl rounded-tr-sm bg-violet-50/90 border border-violet-200/70 px-4 py-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-violet-900 mb-2 border-b border-violet-200/50 pb-1.5">
        <span className="flex items-center gap-1.5 shrink-0">
          <CalendarCheck className="w-3.5 h-3.5 text-violet-700" />
          {item.employees?.full_name && <span>{item.employees.full_name}</span>}
          <span className="font-normal text-violet-800/80">· قرار بازدید</span>
        </span>
        <span className="text-violet-800/80 font-normal shrink-0 tabular-nums">
          {formatTime(item.created_at)}
        </span>
      </div>

      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onToggle(item)}
          aria-label={done ? "بازگرداندن قرار" : "بازدید انجام شد"}
          className={cn(
            "mt-0.5 w-5 h-5 rounded-full border grid place-items-center shrink-0 transition-colors",
            done
              ? "bg-emerald-500 border-emerald-500 text-white"
              : "border-violet-400 hover:bg-violet-100"
          )}
        >
          {done && <Check className="w-3 h-3" />}
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <p
            className={cn(
              "text-sm font-medium text-violet-950 tabular-nums",
              done && "line-through text-muted-foreground"
            )}
          >
            {formatJalali(when)} — ساعت {formatTime(item.visit_at)}
            {overdue && <span className="text-destructive text-xs mr-1.5">(گذشته)</span>}
          </p>
          {item.project_location && (
            <p className="text-xs text-violet-900/80 flex items-center gap-1">
              <MapPin className="w-3 h-3 shrink-0" />
              {item.project_location}
            </p>
          )}
          {item.note && (
            <p className="text-sm text-foreground/80 whitespace-pre-wrap break-words">
              {item.note}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-violet-200/60 flex items-center justify-between gap-2 text-xs text-violet-800/80">
        <span>کارشناس: {item.assignee?.full_name || "—"}</span>
        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(item)}
            aria-label="حذف قرار"
            className="w-6 h-6 rounded-md grid place-items-center text-violet-800/70 hover:bg-destructive/10 hover:text-destructive transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function ProjectMessageBubble({
  item,
  replied,
  fileUrl,
  isOwn,
  canDelete,
  isEditing,
  editText,
  setEditText,
  savingEdit,
  mentionEmployees,
  onReply,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onJump,
}) {
  const isImage = Boolean(item.file_type?.startsWith("image/"));

  return (
    <div
      id={`pmsg-${item.id}`}
      className="group max-w-[85%] mr-auto rounded-2xl rounded-tr-sm bg-accent/70 border border-border px-4 py-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3 text-xs font-semibold mb-1">
        <span className={colorForLabel(item.employees?.position || item.employees?.full_name)}>
          {item.employees?.full_name || "کارمند"}
        </span>
        <span className="flex items-center gap-1.5 text-muted-foreground font-normal shrink-0">
          {!isEditing && (
            <span className="flex items-center gap-0.5 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => onReply(item)}
                aria-label="ریپلای"
                title="ریپلای"
                className="w-6 h-6 rounded-md grid place-items-center hover:bg-card hover:text-foreground"
              >
                <Reply className="w-3.5 h-3.5" />
              </button>
              {isOwn && (
                <button
                  type="button"
                  onClick={() => onStartEdit(item)}
                  aria-label="ویرایش پیام"
                  title="ویرایش پیام"
                  className="w-6 h-6 rounded-md grid place-items-center hover:bg-card hover:text-foreground"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(item)}
                  aria-label="حذف پیام"
                  title="حذف پیام"
                  className="w-6 h-6 rounded-md grid place-items-center hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          )}
          <span className="tabular-nums">{formatTime(item.created_at)}</span>
          {item.edited_at && <span className="text-[11px] opacity-70">(ویرایش‌شده)</span>}
        </span>
      </div>

      {replied && (
        <button
          type="button"
          onClick={() => onJump(replied.id)}
          className="mb-2 w-full text-right rounded-lg bg-card/70 border border-border/70 px-2.5 py-1.5 text-xs hover:bg-card transition-colors"
        >
          <p className="font-medium text-foreground truncate">
            {replied.employees?.full_name || "کارمند"}
          </p>
          <p className="text-muted-foreground truncate">
            {replied.message || replied.file_name || "پیوست"}
          </p>
        </button>
      )}

      {item.file_path && (
        <div className="mb-2">
          {isImage && fileUrl ? (
            <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="block">
              <img
                src={fileUrl}
                alt={item.file_name || "تصویر پیوست"}
                referrerPolicy="no-referrer"
                className="max-h-64 rounded-xl border border-border object-cover"
              />
            </a>
          ) : fileUrl ? (
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-card border border-border px-3 py-2 text-xs hover:bg-accent transition-colors"
            >
              <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />
              <span className="truncate max-w-[220px]">{item.file_name || "دانلود فایل"}</span>
            </a>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              در حال آماده‌سازی فایل…
            </span>
          )}
        </div>
      )}

      {isEditing ? (
        <div className="space-y-2 mt-1">
          <MentionField
            multiline
            rows={2}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            employees={mentionEmployees}
            className="w-full rounded-xl bg-card border border-input px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={onCancelEdit}
              disabled={savingEdit}
              className="px-2.5 py-1 rounded-lg text-xs text-muted-foreground hover:bg-card"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(item)}
              disabled={savingEdit}
              className="px-3 py-1 rounded-lg text-xs bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {savingEdit ? "در حال ذخیره…" : "ذخیره"}
            </button>
          </div>
        </div>
      ) : (
        item.message && (
          <p className="text-sm text-foreground/90 whitespace-pre-wrap break-words">
            <MentionText text={item.message} employees={mentionEmployees} />
          </p>
        )
      )}
    </div>
  );
}
