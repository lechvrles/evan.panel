import React, { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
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
import { toast } from "@/components/ui/use-toast";
import MentionField from "@/components/crm/MentionField";
import { findMentionedEmployees, mentionSnippet } from "@/lib/mentions";
import {
  loadMentionEmployees,
  notifyTaggedEmployees,
  useMentionEmployees,
} from "@/lib/mentionEmployees";
import { sendSmsRequest } from "@/lib/smsClient";
import {
  CONSTRUCTION_STAGES,
  PROJECT_TYPES,
  isMissingSchemaError,
} from "@/lib/projectOptions";
import {
  Loader2,
  Save,
  FolderKanban,
  MapPin,
  Ruler,
  StickyNote,
  Frown,
  ArrowRight,
  Trash2,
  Search,
  User as UserIcon,
  UserPlus,
  Check,
  X,
} from "lucide-react";

const PERSIAN_NAME_REGEX = /^[\u0600-\u06FF\s\u200C]+$/;
const stripToPersian = (v) => v.replace(/[^\u0600-\u06FF\s\u200C]/g, "");
const stripToDigits = (v) => v.replace(/\D/g, "").slice(0, 11);
const fullName = (c) => `${c.first_name || ""} ${c.last_name || ""}`.trim();
const EMPTY_NEW_PERSON = { first_name: "", last_name: "", phone: "" };

export default function ProjectEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { employee } = useAuth();
  const mentionEmployees = useMentionEmployees();

  const originalDescRef = useRef("");
  const originalMemberIdsRef = useRef([]);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [form, setForm] = useState(null);
  const [members, setMembers] = useState([]);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const [creatingPerson, setCreatingPerson] = useState(false);
  const [newPerson, setNewPerson] = useState(EMPTY_NEW_PERSON);
  const [newPersonError, setNewPersonError] = useState("");
  const [savingPerson, setSavingPerson] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error: fetchError } = await supabase
        .from("project_files")
        .select(
          "*, project_file_members(customer_id, customers(id, first_name, last_name, phone))"
        )
        .eq("id", id)
        .maybeSingle();

      if (!active) return;
      if (fetchError || !data) {
        setNotFound(true);
        originalDescRef.current = "";
        originalMemberIdsRef.current = [];
      } else {
        const linked = (data.project_file_members || [])
          .map((m) => m.customers)
          .filter(Boolean);
        setForm({
          id: data.id,
          name: data.name || "",
          location: data.location || "",
          construction_stage: data.construction_stage || "",
          project_type: data.project_type || "",
          area_sqm:
            data.area_sqm !== null && data.area_sqm !== undefined ? String(data.area_sqm) : "",
          description: data.description || "",
          created_by: data.created_by || null,
        });
        setMembers(linked);
        originalDescRef.current = data.description || "";
        originalMemberIdsRef.current = linked.map((m) => m.id);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [id]);

  // جستجوی مشتریان برای افزودن به افراد مرتبط
  useEffect(() => {
    const q = query.trim().replace(/[,()%]/g, "");
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      const parts = q.split(/\s+/).filter(Boolean);
      let req = supabase.from("customers").select("id, first_name, last_name, phone");
      req =
        parts.length >= 2
          ? req.or(
              `and(first_name.ilike.%${parts[0]}%,last_name.ilike.%${parts[1]}%),` +
                `first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%`
            )
          : req.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%`);
      const { data, error: searchError } = await req.limit(8);
      setResults(searchError ? [] : data || []);
      setSearching(false);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (notFound || !form) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <Frown className="w-10 h-10 text-muted-foreground mb-3 opacity-70" />
          <h2 className="font-heading text-lg font-semibold">پروژه یافت نشد</h2>
          <button
            type="button"
            onClick={() => navigate("/projects")}
            className="mt-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به لیست پروژه‌ها
          </button>
        </div>
      </div>
    );
  }

  const canManage = employee?.role === "admin" || form.created_by === employee?.id;
  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const isMember = (cid) => members.some((m) => m.id === cid);

  const addMember = (c) => {
    if (!isMember(c.id)) setMembers((list) => [...list, c]);
    setQuery("");
    setResults([]);
  };

  const removeMember = (cid) => {
    setMembers((list) => list.filter((m) => m.id !== cid));
  };

  const startCreatingPerson = () => {
    const q = query.trim();
    const isDigits = /^\d+$/.test(q);
    const [first = "", ...rest] = isDigits ? [] : stripToPersian(q).trim().split(/\s+/);
    setNewPerson({
      first_name: first,
      last_name: rest.join(" "),
      phone: isDigits ? stripToDigits(q) : "",
    });
    setNewPersonError("");
    setCreatingPerson(true);
  };

  const saveNewPerson = async () => {
    setNewPersonError("");
    const first = newPerson.first_name.trim();
    const last = newPerson.last_name.trim();
    if (!first || !PERSIAN_NAME_REGEX.test(first)) {
      return setNewPersonError("نام باید فقط حروف فارسی باشد");
    }
    if (!last || !PERSIAN_NAME_REGEX.test(last)) {
      return setNewPersonError("نام خانوادگی باید فقط حروف فارسی باشد");
    }
    if (newPerson.phone.length !== 11) {
      return setNewPersonError("شماره تلفن باید دقیقاً ۱۱ رقم باشد");
    }

    setSavingPerson(true);
    try {
      const { data: existing } = await supabase
        .from("customers")
        .select("id, first_name, last_name, phone")
        .eq("phone", newPerson.phone)
        .maybeSingle();
      if (existing) {
        addMember(existing);
        setCreatingPerson(false);
        return;
      }

      const { data: created, error: insertError } = await supabase
        .from("customers")
        .insert([
          {
            first_name: first,
            last_name: last,
            phone: newPerson.phone,
            project_name: form.name.trim() || null,
            project_location: form.location.trim() || null,
          },
        ])
        .select("id, first_name, last_name, phone")
        .single();
      if (insertError) throw insertError;

      sendSmsRequest("/api/sms/welcome", { customerId: created.id }).then((res) => {
        if (!res?.ok) console.error("ارسال پیامک خوش‌آمد ناموفق بود:", res?.error);
      });

      addMember(created);
      setCreatingPerson(false);
      setNewPerson(EMPTY_NEW_PERSON);
    } catch (err) {
      setNewPersonError(err.message || "ثبت مشتری ناموفق بود");
    } finally {
      setSavingPerson(false);
    }
  };

  const handleDelete = async () => {
    if (
      !window.confirm(
        `پروژه «${form.name}» همراه با پیام‌ها و اعضای مرتبطش حذف شود؟ این کار قابل بازگشت نیست.`
      )
    ) {
      return;
    }

    setError("");
    setDeleting(true);
    const { data, error: delError } = await supabase
      .from("project_files")
      .delete()
      .eq("id", id)
      .select("id");
    setDeleting(false);

    if (delError) {
      setError(delError.message || "حذف پروژه ناموفق بود");
      return;
    }
    if (!data?.length) {
      setError("اجازه‌ی حذف این پروژه را ندارید (فقط سازنده پروژه یا مدیر سیستم).");
      return;
    }

    window.dispatchEvent(new Event("crm:data-changed"));
    toast({ title: "پروژه حذف شد" });
    navigate("/projects", { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedName = form.name.trim();
    const trimmedLocation = form.location.trim();
    if (!trimmedName) return setError("نام پروژه را وارد کنید");
    if (!trimmedLocation) return setError("موقعیت مکانی را وارد کنید");
    if (!form.construction_stage) return setError("مرحله ساخت را انتخاب کنید");

    const parsedArea =
      form.area_sqm.trim() === "" ? null : Number(form.area_sqm.replace(/,/g, "").trim());
    if (parsedArea !== null && (!Number.isFinite(parsedArea) || parsedArea < 0)) {
      return setError("متراژ باید یک عدد معتبر باشد");
    }

    setSaving(true);
    try {
      const basePatch = {
        name: trimmedName,
        location: trimmedLocation,
        construction_stage: form.construction_stage,
      };
      const fullPatch = {
        ...basePatch,
        project_type: form.project_type || null,
        area_sqm: parsedArea,
        description: form.description.trim() || null,
      };

      let schemaWarning = false;
      const { data: updatedRows, error: updateError } = await supabase
        .from("project_files")
        .update(fullPatch)
        .eq("id", id)
        .select("id");

      if (updateError) {
        if (isMissingSchemaError(updateError)) {
          schemaWarning = true;
          const { data: fallbackRows, error: fallbackError } = await supabase
            .from("project_files")
            .update(basePatch)
            .eq("id", id)
            .select("id");
          if (fallbackError) throw fallbackError;
          if (!fallbackRows?.length) {
            throw new Error("اجازه‌ی ویرایش این پروژه را ندارید (فقط سازنده یا مدیر سیستم).");
          }
        } else {
          throw updateError;
        }
      } else if (!updatedRows?.length) {
        throw new Error("اجازه‌ی ویرایش این پروژه را ندارید (فقط سازنده یا مدیر سیستم).");
      }

      // همگام‌سازی افراد مرتبط (اضافه‌شده و حذف‌شده)
      const currentIds = members.map((m) => m.id);
      const originalIds = originalMemberIdsRef.current;
      const toAdd = currentIds.filter((cid) => !originalIds.includes(cid));
      const toRemove = originalIds.filter((cid) => !currentIds.includes(cid));

      if (toAdd.length) {
        const { error: addErr } = await supabase
          .from("project_file_members")
          .insert(toAdd.map((customer_id) => ({ project_file_id: id, customer_id })));
        if (addErr) throw addErr;
      }

      if (toRemove.length) {
        const { error: remErr } = await supabase
          .from("project_file_members")
          .delete()
          .eq("project_file_id", id)
          .in("customer_id", toRemove);
        if (remErr) throw remErr;
      }

      // اعلان برای همکاران تگ‌شده در توضیحات تکمیلی
      if (!schemaWarning && form.description.includes("@")) {
        const allEmployees = mentionEmployees.length
          ? mentionEmployees
          : await loadMentionEmployees();
        const previouslyMentioned = findMentionedEmployees(
          originalDescRef.current,
          allEmployees
        ).map((item) => item.id);
        await notifyTaggedEmployees({
          text: form.description,
          employees: allEmployees,
          actor: employee,
          excludeIds: previouslyMentioned,
          buildMessage: () =>
            `📝 ${employee?.full_name?.trim() || "یکی از همکاران"} شما را در توضیحات پروژه «${trimmedName}» تگ کرد: ${mentionSnippet(form.description)}`,
        });
      }

      originalDescRef.current = form.description;
      originalMemberIdsRef.current = currentIds;
      window.dispatchEvent(new Event("crm:data-changed"));

      if (schemaWarning) {
        toast({
          title: "اطلاعات اصلی ذخیره شد",
          description:
            "برای ذخیره نوع پروژه، متراژ و توضیحات، فایل SQL مهاجرت پروژه را در Supabase اجرا کنید.",
        });
      } else {
        toast({ title: "تغییرات پروژه ذخیره شد" });
      }

      navigate(`/projects/${id}`);
    } catch (err) {
      setError(err.message || "ذخیره تغییرات پروژه ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <button
        type="button"
        onClick={() => navigate(`/projects/${id}`)}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
      >
        <ArrowRight className="w-4 h-4" />
        بازگشت به جزئیات پروژه
      </button>

      {!canManage && (
        <div className="mb-6 rounded-2xl border border-amber-300/70 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          فقط سازنده‌ی پروژه یا مدیر سیستم مجاز به ویرایش یا حذف این پروژه است.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {/* اطلاعات اصلی پروژه */}
        <section className="rounded-[28px] bg-card border border-border overflow-hidden shadow-sm">
          <div className="px-6 sm:px-8 py-5 border-b border-border bg-gradient-to-bl from-accent/60 to-transparent">
            <h1 className="font-heading text-lg sm:text-xl font-semibold tracking-tight">
              ویرایش پروژه
            </h1>
            <p className="text-sm text-muted-foreground">{form.name}</p>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field label="نام پروژه" required icon={FolderKanban}>
              <Input
                value={form.name}
                onChange={setField("name")}
                required
                className="h-11 pr-10"
                placeholder="نام پروژه"
              />
            </Field>

            <div className="space-y-2">
              <Label className="text-sm font-medium">نوع پروژه</Label>
              <Select
                value={form.project_type || ""}
                onValueChange={(v) => setForm((f) => ({ ...f, project_type: v }))}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="انتخاب نوع پروژه" />
                </SelectTrigger>
                <SelectContent>
                  {PROJECT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">
                مرحله ساخت<span className="text-destructive mr-0.5">*</span>
              </Label>
              <Select
                value={form.construction_stage || ""}
                onValueChange={(v) => setForm((f) => ({ ...f, construction_stage: v }))}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="مرحله ساخت را انتخاب کنید" />
                </SelectTrigger>
                <SelectContent>
                  {CONSTRUCTION_STAGES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Field label="متراژ (متر مربع)" icon={Ruler}>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form.area_sqm}
                onChange={setField("area_sqm")}
                className="h-11 pr-10 tabular-nums"
                placeholder="مثلاً: ۴۵۰"
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="موقعیت مکانی" required icon={MapPin}>
                <Input
                  value={form.location}
                  onChange={setField("location")}
                  required
                  className="h-11 pr-10"
                  placeholder="شهر، منطقه، آدرس پروژه"
                />
              </Field>
            </div>
          </div>
        </section>

        {/* توضیحات تکمیلی */}
        <section className="rounded-[28px] bg-card border border-border overflow-hidden shadow-sm">
          <div className="px-6 sm:px-8 py-5 border-b border-border bg-gradient-to-bl from-accent/60 to-transparent">
            <h2 className="font-heading text-lg sm:text-xl font-semibold tracking-tight">
              توضیحات تکمیلی
            </h2>
          </div>
          <div className="p-6 sm:p-8">
            <Field label="یادداشت و مشخصات تکمیلی پروژه" icon={StickyNote}>
              <MentionField
                multiline
                value={form.description}
                onChange={setField("description")}
                employees={mentionEmployees}
                rows={4}
                className="flex w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="جزئیات فنی، نیازهای کارفرما، زمان‌بندی… (برای تگ همکار @ را تایپ کنید)"
              />
            </Field>
          </div>
        </section>

        {/* مدیریت افراد مرتبط */}
        <section
          id="members"
          className="rounded-[28px] bg-card border border-border overflow-hidden shadow-sm"
        >
          <div className="px-6 sm:px-8 py-5 border-b border-border bg-gradient-to-bl from-accent/60 to-transparent">
            <h2 className="font-heading text-lg sm:text-xl font-semibold tracking-tight">
              افراد مرتبط
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              مشتریان یا ذی‌نفعان مرتبط با این پروژه را اضافه یا حذف کنید.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            {members.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {members.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-accent/60 pl-1.5 pr-3 h-8 text-xs"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{fullName(m)}</span>
                    {m.phone && (
                      <span className="text-muted-foreground tabular-nums">· {m.phone}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeMember(m.id)}
                      aria-label={`حذف ${fullName(m)}`}
                      className="w-5 h-5 rounded-full grid place-items-center text-muted-foreground hover:bg-card hover:text-destructive transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                هنوز فردی به این پروژه متصل نشده است.
              </p>
            )}

            {!creatingPerson ? (
              <div className="rounded-xl border border-border p-3 space-y-2">
                <div className="relative">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                    placeholder="جستجو در مشتریان (نام یا شماره)…"
                    className="h-9 pr-9"
                  />
                </div>

                {query.trim() && (
                  <div className="max-h-44 overflow-y-auto scrollbar-thin">
                    {searching ? (
                      <div className="flex justify-center py-3 text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </div>
                    ) : results.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-3">
                        مشتری‌ای پیدا نشد.
                      </p>
                    ) : (
                      <ul className="space-y-0.5">
                        {results.map((c) => {
                          const added = isMember(c.id);
                          return (
                            <li key={c.id}>
                              <button
                                type="button"
                                disabled={added}
                                onClick={() => addMember(c)}
                                className="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-right hover:bg-accent transition-colors disabled:opacity-60 disabled:hover:bg-transparent"
                              >
                                <span className="w-7 h-7 rounded-full bg-accent grid place-items-center shrink-0">
                                  {added ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-medium truncate">
                                    {fullName(c)}
                                  </span>
                                  {c.phone && (
                                    <span className="block text-xs text-muted-foreground tabular-nums">
                                      {c.phone}
                                    </span>
                                  )}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={startCreatingPerson}
                  className="w-full flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-right hover:bg-accent transition-colors"
                >
                  <UserPlus className="w-4 h-4 text-muted-foreground shrink-0" />
                  ساخت مشتری جدید و افزودن به پروژه
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-border p-3 space-y-2.5 bg-accent/30">
                <p className="text-xs font-medium">مشتری جدید</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={newPerson.first_name}
                    onChange={(e) =>
                      setNewPerson((p) => ({
                        ...p,
                        first_name: stripToPersian(e.target.value),
                      }))
                    }
                    placeholder="نام"
                    className="h-9"
                  />
                  <Input
                    value={newPerson.last_name}
                    onChange={(e) =>
                      setNewPerson((p) => ({
                        ...p,
                        last_name: stripToPersian(e.target.value),
                      }))
                    }
                    placeholder="نام خانوادگی"
                    className="h-9"
                  />
                </div>
                <Input
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  value={newPerson.phone}
                  onChange={(e) =>
                    setNewPerson((p) => ({ ...p, phone: stripToDigits(e.target.value) }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveNewPerson();
                    }
                  }}
                  placeholder="شماره تلفن ۰۹xxxxxxxxx"
                  className="h-9 tabular-nums"
                />
                {newPersonError && (
                  <p className="text-[11px] text-destructive">{newPersonError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCreatingPerson(false)}
                    disabled={savingPerson}
                  >
                    بازگشت
                  </Button>
                  <Button type="button" size="sm" onClick={saveNewPerson} disabled={savingPerson}>
                    {savingPerson ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "ثبت و افزودن"
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>

        {error && (
          <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleDelete}
              disabled={deleting || saving}
              className="text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
            >
              {deleting ? (
                <Loader2 className="w-4 h-4 ml-2 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4 ml-2" />
              )}
              حذف پروژه
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="destructive"
              onClick={() => navigate(`/projects/${id}`)}
              disabled={saving}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              disabled={saving || savingPerson || !canManage}
              className="h-11 px-6"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 ml-2 animate-spin" />
                  در حال ذخیره…
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 ml-2" />
                  ذخیره تغییرات
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Field({ label, required, icon: Icon, children }) {
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium">
        {label}
        {required && <span className="text-destructive mr-0.5">*</span>}
      </Label>
      <div className="relative">
        {Icon && (
          <Icon className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        )}
        {children}
      </div>
    </div>
  );
}
