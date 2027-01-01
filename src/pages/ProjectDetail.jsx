import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import {
  Loader2,
  FolderKanban,
  Pencil,
  ArrowRight,
  Frown,
  MapPin,
  Layers,
  Building2,
  Ruler,
  StickyNote,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ProjectTimeline from "@/components/crm/ProjectTimeline";
import ProjectTags from "@/components/crm/ProjectTags";
import TaskCreatePanel from "@/components/crm/TaskCreatePanel";
import VisitCreatePanel from "@/components/crm/VisitCreatePanel";
import ProformaInvoicePanel from "@/components/crm/ProformaInvoicePanel";
import MentionText from "@/components/crm/MentionText";
import { useMentionEmployees } from "@/lib/mentionEmployees";
import { formatAreaSqm } from "@/lib/projectOptions";

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const mentionEmployees = useMentionEmployees();

  const [project, setProject] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [taskOpen, setTaskOpen] = useState(false);
  const [visitOpen, setVisitOpen] = useState(false);
  const [proformaOpen, setProformaOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);

    (async () => {
      const { data, error } = await supabase
        .from("project_files")
        .select(
          "*, creator:created_by(id, full_name), project_file_members(customer_id, customers(id, first_name, last_name, phone, title))"
        )
        .eq("id", id)
        .maybeSingle();

      if (!active) return;
      if (error || !data) {
        setNotFound(true);
        setProject(null);
        setMembers([]);
      } else {
        setProject(data);
        setMembers(
          (data.project_file_members || [])
            .map((m) => m.customers)
            .filter(Boolean)
        );
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <Frown className="w-10 h-10 text-muted-foreground mb-3 opacity-70" />
          <h2 className="font-heading text-lg font-semibold">پروژه یافت نشد</h2>
          <p className="text-sm text-muted-foreground mt-1">
            این پروژه حذف شده یا شما به آن دسترسی ندارید.
          </p>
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

  const editTo = `/projects/${id}/edit`;
  const primaryMember = members[0] || null;
  const primaryMemberName = primaryMember
    ? `${primaryMember.first_name || ""} ${primaryMember.last_name || ""}`.trim()
    : "";
  const areaLabel = formatAreaSqm(project.area_sqm);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <button
        type="button"
        onClick={() => navigate("/projects")}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowRight className="w-4 h-4" />
        بازگشت به لیست پروژه‌ها
      </button>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* ستون راست — کارت هویت پروژه، جزئیات و افراد مرتبط */}
        <div className="w-full lg:w-72 shrink-0 space-y-6">
          {/* قالب مربعی هویت پروژه */}
          <div className="relative rounded-[28px] bg-card border border-border overflow-hidden shadow-sm aspect-square flex flex-col items-center justify-center text-center p-6">
            <button
              type="button"
              onClick={() => navigate(editTo)}
              aria-label="ویرایش پروژه"
              title="ویرایش پروژه"
              className="absolute top-3 left-3 w-9 h-9 rounded-full border border-foreground text-foreground grid place-items-center hover:bg-accent transition-colors"
            >
              <Pencil className="w-4 h-4" />
            </button>

            <div className="w-24 h-24 shrink-0 rounded-full bg-accent grid place-items-center">
              <FolderKanban className="w-10 h-10 text-muted-foreground" />
            </div>

            <h1 className="font-heading text-xl font-semibold mt-4 break-words line-clamp-2">
              {project.name}
            </h1>

            <ProjectTags projectId={id} />
          </div>

          {/* قالب مستطیل عمودی — جزئیات پروژه */}
          <div className="rounded-[28px] bg-card border border-border overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-gradient-to-bl from-accent/60 to-transparent">
              <h2 className="font-heading text-base font-semibold">جزئیات پروژه</h2>
              <button
                type="button"
                onClick={() => navigate(editTo)}
                aria-label="ویرایش پروژه"
                className="w-9 h-9 rounded-full border border-foreground text-foreground grid place-items-center hover:bg-accent transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>
            <div className="px-6 py-4">
              <InfoRow icon={Building2} label="نوع پروژه" value={project.project_type} />
              <InfoRow icon={Layers} label="مرحله ساخت" value={project.construction_stage} />
              <InfoRow
                icon={Ruler}
                label="متراژ"
                value={areaLabel}
                tabular
              />
              <InfoRow icon={MapPin} label="موقعیت مکانی" value={project.location} />
              <InfoRow
                icon={Users}
                label="افراد مرتبط"
                value={
                  members.length > 0 ? (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {members.map((m, idx) => {
                        const memberName = `${m.first_name || ""} ${m.last_name || ""}`.trim() || "مشتری";
                        return (
                          <React.Fragment key={m.id}>
                            <button
                              type="button"
                              onClick={() => navigate(`/customers/${m.id}`)}
                              className="text-primary underline underline-offset-4 hover:opacity-75 transition-opacity text-right"
                            >
                              {memberName}
                            </button>
                            {idx < members.length - 1 && (
                              <span aria-hidden="true" className="text-muted-foreground">
                                ،
                              </span>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </span>
                  ) : (
                    ""
                  )
                }
              />
              {project.description && (
                <InfoRow
                  icon={StickyNote}
                  label="توضیحات تکمیلی"
                  value={
                    <MentionText text={project.description} employees={mentionEmployees} />
                  }
                />
              )}
            </div>
          </div>
        </div>

        {/* ستون اصلی — تایم‌لاین کامل پروژه */}
        <div className="w-full min-w-0 lg:flex-1">
          <ProjectTimeline
            projectId={id}
            projectName={project.name}
            primaryCustomerId={primaryMember?.id}
            primaryCustomerName={primaryMemberName}
            refreshKey={refreshKey}
            onAddTask={() => setTaskOpen(true)}
            onAddVisit={() => setVisitOpen(true)}
            onAddProforma={() => setProformaOpen(true)}
          />
        </div>
      </div>

      <TaskCreatePanel
        open={taskOpen}
        onClose={() => setTaskOpen(false)}
        onSaved={() => setRefreshKey((k) => k + 1)}
        customerId={primaryMember?.id}
        customerName={primaryMemberName}
        projectFileId={id}
        projectName={project.name}
      />
      <VisitCreatePanel
        open={visitOpen}
        onClose={() => setVisitOpen(false)}
        onSaved={() => setRefreshKey((k) => k + 1)}
        initialTargetType="project"
        projectFileId={id}
        projectName={project.name}
        projectLocation={project.location}
        customerId={primaryMember?.id}
        customerName={primaryMemberName}
      />
      <ProformaInvoicePanel
        open={proformaOpen}
        onClose={() => setProformaOpen(false)}
        initialTargetType="project"
        projectId={id}
        projectName={project.name}
        projectLocation={project.location}
        customerId={primaryMember?.id}
        customerName={primaryMemberName}
        customerPhone={primaryMember?.phone}
      />
    </div>
  );
}

function InfoRow({ icon: Icon, label, value, tabular = false }) {
  return (
    <div className="flex items-start gap-3 py-3.5">
      {Icon && (
        <div className="w-8 h-8 rounded-lg bg-accent/60 grid place-items-center shrink-0 mt-0.5">
          <Icon className="w-4 h-4 text-muted-foreground" />
        </div>
      )}
      <div className={cn(Icon ? "" : "pr-11", "min-w-0 flex-1")}>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("text-sm font-medium break-words mt-0.5", tabular && "tabular-nums")}>
          {value ? value : "—"}
        </p>
      </div>
    </div>
  );
}
