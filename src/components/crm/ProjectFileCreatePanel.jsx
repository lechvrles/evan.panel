import React, { useEffect, useState } from "react";
import {
  X,
  Loader2,
  FolderPlus,
  FolderKanban,
  MapPin,
  Search,
  User as UserIcon,
  UserPlus,
  Check,
  Ruler,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { sendSmsRequest } from "@/lib/smsClient";
import {
  CONSTRUCTION_STAGES,
  PROJECT_TYPES,
  isMissingSchemaError,
} from "@/lib/projectOptions";

export { CONSTRUCTION_STAGES };

const PERSIAN_NAME_REGEX = /^[\u0600-\u06FF\s\u200C]+$/;
const stripToPersian = (v) => v.replace(/[^\u0600-\u06FF\s\u200C]/g, "");
const stripToDigits = (v) => v.replace(/\D/g, "").slice(0, 11);
const fullName = (c) => `${c.first_name || ""} ${c.last_name || ""}`.trim();

const EMPTY_NEW_PERSON = { first_name: "", last_name: "", phone: "" };

export default function ProjectFileCreatePanel({ open, onClose, onSaved }) {
  const { employee } = useAuth();

  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [stage, setStage] = useState("");
  const [projectType, setProjectType] = useState("");
  const [areaSqm, setAreaSqm] = useState("");
  const [description, setDescription] = useState("");
  const [members, setMembers] = useState([]); // [{ id, first_name, last_name, phone }]

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const [creating, setCreating] = useState(false);
  const [newPerson, setNewPerson] = useState(EMPTY_NEW_PERSON);
  const [newPersonError, setNewPersonError] = useState("");
  const [savingPerson, setSavingPerson] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName("");
    setLocation("");
    setStage("");
    setProjectType("");
    setAreaSqm("");
    setDescription("");
    setMembers([]);
    setQuery("");
    setResults([]);
    setCreating(false);
    setNewPerson(EMPTY_NEW_PERSON);
    setNewPersonError("");
    setError("");
  }, [open]);

  // جستجوی مشتری‌ها
  useEffect(() => {
    const q = query.trim().replace(/[,()%]/g, "");
    if (!open || !q) {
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
  }, [query, open]);

  if (!open) return null;

  const isMember = (id) => members.some((m) => m.id === id);

  const addMember = (c) => {
    if (!isMember(c.id)) setMembers((list) => [...list, c]);
    setQuery("");
    setResults([]);
  };

  const removeMember = (id) => setMembers((list) => list.filter((m) => m.id !== id));

  const startCreating = () => {
    // اگر متن جستجو فارسی است، به عنوان نام/نام خانوادگی پیش‌فرض استفاده شود
    const q = query.trim();
    const isDigits = /^\d+$/.test(q);
    const [first = "", ...rest] = isDigits ? [] : stripToPersian(q).trim().split(/\s+/);
    setNewPerson({
      first_name: first,
      last_name: rest.join(" "),
      phone: isDigits ? stripToDigits(q) : "",
    });
    setNewPersonError("");
    setCreating(true);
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
        setCreating(false);
        setNewPersonError("");
        return;
      }

      const { data: created, error: insertError } = await supabase
        .from("customers")
        .insert([
          {
            first_name: first,
            last_name: last,
            phone: newPerson.phone,
            project_name: name.trim() || null,
            project_location: location.trim() || null,
          },
        ])
        .select("id, first_name, last_name, phone")
        .single();
      if (insertError) throw insertError;

      // مثل صفحه ثبت مشتری، پیامک خوش‌آمد ارسال می‌شود (خطای آن مانع ثبت نیست)
      sendSmsRequest("/api/sms/welcome", { customerId: created.id }).then((res) => {
        if (!res?.ok) console.error("ارسال پیامک خوش‌آمد ناموفق بود:", res?.error);
      });

      addMember(created);
      setCreating(false);
      setNewPerson(EMPTY_NEW_PERSON);
    } catch (err) {
      setNewPersonError(err.message || "ثبت مشتری ناموفق بود");
    } finally {
      setSavingPerson(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("نام پروژه را وارد کنید");
    if (!location.trim()) return setError("موقعیت مکانی را وارد کنید");
    if (!stage) return setError("مرحله ساخت را انتخاب کنید");

    const parsedArea =
      areaSqm.trim() === "" ? null : Number(areaSqm.replace(/,/g, "").trim());
    if (parsedArea !== null && (!Number.isFinite(parsedArea) || parsedArea < 0)) {
      return setError("متراژ باید یک عدد معتبر باشد");
    }

    setSaving(true);
    try {
      const baseRow = {
        name: name.trim(),
        location: location.trim(),
        construction_stage: stage,
        created_by: employee?.id || null,
      };
      const fullRow = {
        ...baseRow,
        project_type: projectType || null,
        area_sqm: parsedArea,
        description: description.trim() || null,
      };

      let file;
      const { data: createdFile, error: insertError } = await supabase
        .from("project_files")
        .insert([fullRow])
        .select("id")
        .single();

      if (insertError) {
        if (isMissingSchemaError(insertError)) {
          const { data: fallbackFile, error: fallbackError } = await supabase
            .from("project_files")
            .insert([baseRow])
            .select("id")
            .single();
          if (fallbackError) throw fallbackError;
          file = fallbackFile;
        } else {
          throw insertError;
        }
      } else {
        file = createdFile;
      }

      if (members.length && file?.id) {
        const { error: membersError } = await supabase
          .from("project_file_members")
          .insert(members.map((m) => ({ project_file_id: file.id, customer_id: m.id })));
        if (membersError) throw membersError;
      }

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || "ثبت پروژه ناموفق بود");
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
            <FolderPlus className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">ثبت پروژه</h2>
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

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4" noValidate>
          {/* نام */}
          <div className="space-y-1.5">
            <Label>
              نام<span className="text-destructive mr-0.5">*</span>
            </Label>
            <div className="relative">
              <FolderKanban className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 pr-9"
                placeholder="نام پروژه"
              />
            </div>
          </div>

          {/* موقعیت مکانی */}
          <div className="space-y-1.5">
            <Label>
              موقعیت مکانی<span className="text-destructive mr-0.5">*</span>
            </Label>
            <div className="relative">
              <MapPin className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="h-10 pr-9"
                placeholder="شهر، منطقه، آدرس پروژه"
              />
            </div>
          </div>

          {/* مرحله ساخت */}
          <div className="space-y-1.5">
            <Label>
              مرحله ساخت<span className="text-destructive mr-0.5">*</span>
            </Label>
            <Select value={stage} onValueChange={setStage}>
              <SelectTrigger className="h-10">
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

          {/* نوع پروژه و متراژ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>نوع پروژه</Label>
              <Select value={projectType} onValueChange={setProjectType}>
                <SelectTrigger className="h-10">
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
            <div className="space-y-1.5">
              <Label>متراژ (متر مربع)</Label>
              <div className="relative">
                <Ruler className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="h-10 pr-9 tabular-nums"
                  placeholder="مثلاً: ۴۵۰"
                />
              </div>
            </div>
          </div>

          {/* توضیحات تکمیلی */}
          <div className="space-y-1.5">
            <Label>توضیحات تکمیلی</Label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="flex w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="مشخصات فنی یا یادداشت کوتاه پروژه…"
            />
          </div>

          {/* افراد مرتبط */}
          <div className="space-y-2">
            <Label>افراد مرتبط</Label>

            {members.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {members.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-accent/60 pl-1.5 pr-3 h-8 text-xs"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-muted-foreground" />
                    {fullName(m)}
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
            )}

            {!creating ? (
              <div className="rounded-xl border border-border p-2 space-y-1.5">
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
                                    <span className="block text-xs text-muted-foreground">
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
                  onClick={startCreating}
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
                      setNewPerson((p) => ({ ...p, first_name: stripToPersian(e.target.value) }))
                    }
                    placeholder="نام"
                    className="h-9"
                  />
                  <Input
                    value={newPerson.last_name}
                    onChange={(e) =>
                      setNewPerson((p) => ({ ...p, last_name: stripToPersian(e.target.value) }))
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
                  className="h-9"
                />
                {newPersonError && (
                  <p className="text-[11px] text-destructive">{newPersonError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCreating(false)}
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

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="destructive" onClick={onClose} disabled={saving}>
              انصراف
            </Button>
            <Button type="submit" disabled={saving || savingPerson}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "ثبت پروژه"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
