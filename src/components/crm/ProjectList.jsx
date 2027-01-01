import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import {
  Loader2,
  Inbox,
  FolderKanban,
  Pencil,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { CONSTRUCTION_STAGES, formatAreaSqm } from "@/lib/projectOptions";

const COLUMNS = [
  "نام پروژه",
  "موقعیت مکانی",
  "مرحله ساخت",
  "متراژ",
  "افراد مرتبط",
];

function formatMemberSummary(members) {
  if (!members?.length) return "—";
  const first = members[0];
  const firstName = `${first.first_name || ""} ${first.last_name || ""}`.trim() || "مشتری";
  if (members.length === 1) return firstName;
  return `${firstName} (+${(members.length - 1).toLocaleString("fa-IR")})`;
}

export default function ProjectList() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [stageFilter, setStageFilter] = useState("all");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const onDataChanged = () => setReloadKey((k) => k + 1);
    window.addEventListener("crm:data-changed", onDataChanged);
    return () => window.removeEventListener("crm:data-changed", onDataChanged);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");

    (async () => {
      const { data, error } = await supabase
        .from("project_files")
        .select(
          "*, creator:created_by(id, full_name), project_file_members(customer_id, customers(id, first_name, last_name, phone))"
        )
        .order("created_at", { ascending: false })
        .limit(200);

      if (!active) return;
      if (error) {
        setLoadError("دریافت فهرست پروژه‌ها ناموفق بود.");
        setProjects([]);
      } else {
        const normalized = (data || []).map((row) => ({
          ...row,
          members: (row.project_file_members || [])
            .map((m) => m.customers)
            .filter(Boolean),
        }));
        setProjects(normalized);
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const stageCounts = useMemo(() => {
    const counts = {};
    (projects || []).forEach((p) => {
      const s = (p.construction_stage || "").trim();
      if (s) counts[s] = (counts[s] || 0) + 1;
    });
    return counts;
  }, [projects]);

  const stageOptions = useMemo(() => {
    const extras = Object.keys(stageCounts).filter((s) => !CONSTRUCTION_STAGES.includes(s));
    return [...CONSTRUCTION_STAGES, ...extras];
  }, [stageCounts]);

  const filtered = useMemo(() => {
    if (!projects) return [];
    if (stageFilter === "all") return projects;
    return projects.filter((p) => (p.construction_stage || "").trim() === stageFilter);
  }, [projects, stageFilter]);

  const hasFilter = stageFilter !== "all";

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      {/* هدر: فیلتر کشویی مرحله ساخت و شمارش */}
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border">
        <div className="w-fit">
          <Select dir="rtl" value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="w-fit gap-2 h-9 rounded-xl bg-background/60 text-xs text-right">
              <SelectValue placeholder="انتخاب مرحله ساخت" />
            </SelectTrigger>
            <SelectContent align="start" className="text-right">
              <SelectItem value="all" className="text-right">
                همه
                {!loading && projects
                  ? ` (${projects.length.toLocaleString("fa-IR")})`
                  : ""}
              </SelectItem>
              {stageOptions.map((stage) => {
                const count = stageCounts[stage] || 0;
                return (
                  <SelectItem key={stage} value={stage} className="text-right">
                    {stage}
                    {!loading && count > 0
                      ? ` (${count.toLocaleString("fa-IR")})`
                      : ""}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        {!loading && projects && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground shrink-0">
            {hasFilter && (
              <button
                type="button"
                onClick={() => setStageFilter("all")}
                className="text-foreground underline underline-offset-4 hover:opacity-80 whitespace-nowrap"
              >
                نمایش همه
              </button>
            )}
            <span className="tabular-nums whitespace-nowrap">
              {filtered.length.toLocaleString("fa-IR")} پروژه
            </span>
          </div>
        )}
      </div>

      {/* بدنه جدول */}
      <div className="min-h-[160px]">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <p className="text-sm text-destructive">{loadError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              تلاش مجدد
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-muted-foreground">
            <Inbox className="w-8 h-8 mb-2 opacity-60" />
            <p className="text-sm">
              {hasFilter
                ? "پروژه‌ای در این مرحله ساخت ثبت نشده است."
                : "هنوز پروژه‌ای ثبت نشده است."}
            </p>
            {hasFilter && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => setStageFilter("all")}
              >
                نمایش همه پروژه‌ها
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-xs text-muted-foreground bg-accent/30">
                  {COLUMNS.map((col) => (
                    <th key={col} className="font-medium px-4 py-3 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="px-2 py-3 bg-accent/30" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const areaLabel = formatAreaSqm(p.area_sqm);

                  return (
                    <tr
                      key={p.id}
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className="cursor-pointer hover:bg-accent/40 border-t border-border transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-accent grid place-items-center shrink-0 text-muted-foreground">
                            <FolderKanban className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate max-w-[220px]">
                              {p.name}
                            </p>
                            {p.project_type && (
                              <p className="text-xs text-muted-foreground truncate">
                                {p.project_type}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground max-w-[220px]">
                        <span className="block truncate">{p.location || "—"}</span>
                      </td>
                      <td className="px-4 py-3 text-foreground whitespace-nowrap">
                        {p.construction_stage || "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap tabular-nums">
                        {areaLabel || "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap tabular-nums">
                        {formatMemberSummary(p.members)}
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/projects/${p.id}/edit`);
                            }}
                            className="w-7 h-7 rounded-lg grid place-items-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                            aria-label="ویرایش پروژه"
                            title="ویرایش پروژه"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/projects/${p.id}`);
                            }}
                            className="w-7 h-7 rounded-lg grid place-items-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                            aria-label="مشاهده جزئیات پروژه"
                            title="مشاهده جزئیات پروژه"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
