import React, { useEffect, useMemo, useState } from "react";
import { X, Loader2, Receipt, ExternalLink } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthContext";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const PROFORMA_SITE_URL = "https://evantech.infinityfree.me/";

const TARGETS = [
  { id: "customer", label: "مشتری" },
  { id: "project", label: "پروژه" },
];

function buildProformaUrl({ targetType, customer, project, expert }) {
  const url = new URL(PROFORMA_SITE_URL);
  url.searchParams.set("type", targetType);

  if (targetType === "customer" && customer) {
    const fullName = `${customer.first_name || ""} ${customer.last_name || ""}`.trim();
    if (customer.id) url.searchParams.set("customer_id", String(customer.id));
    if (fullName) url.searchParams.set("customer_name", fullName);
    if (customer.phone) url.searchParams.set("customer_phone", customer.phone);
    if (customer.project_name) url.searchParams.set("project_name", customer.project_name.trim());
    if (customer.project_location) {
      url.searchParams.set("project_location", customer.project_location.trim());
    }
  } else if (targetType === "project" && project) {
    if (project.id) url.searchParams.set("project_id", String(project.id));
    if (project.name) url.searchParams.set("project_name", project.name);
    if (project.location) url.searchParams.set("project_location", project.location);
  }

  if (expert) {
    if (expert.id) url.searchParams.set("expert_id", String(expert.id));
    if (expert.full_name) url.searchParams.set("expert_name", expert.full_name.trim());
    if (expert.phone) url.searchParams.set("expert_phone", expert.phone);
  }

  return url.toString();
}

export default function ProformaInvoicePanel({
  open,
  onClose,
  initialTargetType = "customer",
  customerId,
  customerName,
  customerPhone,
  projectId,
  projectName,
  projectLocation,
}) {
  const { employee } = useAuth();
  const [employees, setEmployees] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [projectFiles, setProjectFiles] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  const [targetType, setTargetType] = useState(initialTargetType);
  const [selectedCustomerId, setSelectedCustomerId] = useState(customerId || "");
  const [selectedProjectName, setSelectedProjectName] = useState(projectName || "");
  const [selectedExpertId, setSelectedExpertId] = useState(employee?.id || "");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;

    setTargetType(initialTargetType === "project" ? "project" : "customer");
    setSelectedCustomerId(customerId || "");
    setSelectedProjectName((projectName || "").trim());
    setSelectedExpertId(employee?.id || "");
    setError("");
    setLoadingData(true);

    let active = true;
    (async () => {
      try {
        const [empRes, custRes, projRes] = await Promise.all([
          supabase
            .from("employees")
            .select("id, full_name, position, status, phone")
            .order("full_name", { ascending: true }),
          supabase
            .from("customers")
            .select("id, first_name, last_name, phone, project_name, project_location")
            .order("created_at", { ascending: false })
            .limit(500),
          supabase
            .from("project_files")
            .select("id, name, location")
            .order("created_at", { ascending: false })
            .limit(500),
        ]);

        if (!active) return;

        const activeEmployees = (empRes.data || []).filter((e) => e.status !== "inactive");
        setEmployees(activeEmployees);
        setCustomers(custRes.data || []);
        setProjectFiles(projRes.error ? [] : projRes.data || []);
      } catch {
        if (!active) return;
        setError("دریافت اطلاعات مشتریان و کارشناسان ناموفق بود.");
      } finally {
        if (active) setLoadingData(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, initialTargetType, customerId, projectName, employee?.id]);

  // بستن مدال با کلید Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  // فهرست مشتریان (با تضمین وجود مشتری فعلی در حالت باز شدن از داخل چت)
  const customerOptions = useMemo(() => {
    if (!customerId) return customers;
    const exists = customers.some((c) => String(c.id) === String(customerId));
    if (exists) return customers;
    const parts = (customerName || "").trim().split(/\s+/);
    const first_name = parts[0] || "مشتری";
    const last_name = parts.slice(1).join(" ");
    return [
      {
        id: customerId,
        first_name,
        last_name,
        phone: customerPhone || "",
        project_name: projectName || "",
        project_location: projectLocation || "",
      },
      ...customers,
    ];
  }, [customers, customerId, customerName, customerPhone, projectName, projectLocation]);

  // تجمیع پروژه‌های جدول project_files و پروژه‌های ثبت‌شده روی کارت مشتریان بدون تکرار
  const projectOptions = useMemo(() => {
    const map = new Map();

    projectFiles.forEach((p) => {
      const name = (p.name || "").trim();
      if (name && !map.has(name)) {
        map.set(name, { id: p.id, name, location: (p.location || "").trim() });
      }
    });

    customers.forEach((c) => {
      const name = (c.project_name || "").trim();
      if (name && !map.has(name)) {
        map.set(name, { id: null, name, location: (c.project_location || "").trim() });
      }
    });

    const initialProject = (projectName || "").trim();
    if (initialProject && !map.has(initialProject)) {
      map.set(initialProject, {
        id: projectId || null,
        name: initialProject,
        location: (projectLocation || "").trim(),
      });
    }

    return [...map.values()];
  }, [projectFiles, customers, projectId, projectName, projectLocation]);

  const selectedCustomer = useMemo(
    () => customerOptions.find((c) => String(c.id) === String(selectedCustomerId)) || null,
    [customerOptions, selectedCustomerId]
  );

  const selectedProject = useMemo(
    () => projectOptions.find((p) => p.name === selectedProjectName) || null,
    [projectOptions, selectedProjectName]
  );

  const selectedExpert = useMemo(
    () => employees.find((e) => String(e.id) === String(selectedExpertId)) || null,
    [employees, selectedExpertId]
  );

  const targetUrl = useMemo(
    () =>
      buildProformaUrl({
        targetType,
        customer: selectedCustomer,
        project: selectedProject,
        expert: selectedExpert,
      }),
    [targetType, selectedCustomer, selectedProject, selectedExpert]
  );

  if (!open) return null;

  const handleNextStepClick = (e) => {
    if (targetType === "customer" && !selectedCustomerId) {
      e.preventDefault();
      setError("لطفاً مشتری را انتخاب کنید");
      return;
    }
    if (targetType === "project" && !selectedProjectName) {
      e.preventDefault();
      setError("لطفاً پروژه را انتخاب کنید");
      return;
    }
    if (!selectedExpertId) {
      e.preventDefault();
      setError("لطفاً کارشناس را انتخاب کنید");
      return;
    }

    setError("");
    onClose?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proforma-invoice-title"
    >
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => onClose?.()}
      />
      <div className="relative w-full max-w-md max-h-[85vh] overflow-y-auto bg-card rounded-[28px] border border-border shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-primary shrink-0" />
            <h2 id="proforma-invoice-title" className="font-heading text-base font-semibold">
              ثبت پیش فاکتور
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="w-8 h-8 rounded-lg hover:bg-accent grid place-items-center text-muted-foreground transition-colors"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {/* انتخاب مشتری یا پروژه */}
          <div className="space-y-2">
            <Label>انتخاب مشتری یا پروژه</Label>
            <div className="flex items-center gap-1 bg-accent/60 rounded-full p-1 w-fit">
              {TARGETS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTargetType(t.id);
                    setError("");
                  }}
                  className={cn(
                    "px-4 h-8 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors",
                    targetType === t.id
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {targetType === "customer" ? (
              <Select
                value={selectedCustomerId ? String(selectedCustomerId) : ""}
                onValueChange={(value) => {
                  setSelectedCustomerId(value);
                  setError("");
                }}
              >
                <SelectTrigger className="h-10">
                  <SelectValue
                    placeholder={
                      loadingData && customerOptions.length === 0
                        ? "در حال بارگذاری مشتریان…"
                        : "مشتری را انتخاب کنید"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {loadingData && customerOptions.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      در حال بارگذاری…
                    </div>
                  ) : customerOptions.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-muted-foreground">
                      مشتری‌ای ثبت نشده است.
                    </p>
                  ) : (
                    customerOptions.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        <span>
                          {c.first_name} {c.last_name}
                        </span>
                        {c.phone ? (
                          <span className="text-muted-foreground tabular-nums">
                            {" "}
                            · {c.phone}
                          </span>
                        ) : null}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={selectedProjectName}
                onValueChange={(value) => {
                  setSelectedProjectName(value);
                  setError("");
                }}
              >
                <SelectTrigger className="h-10">
                  <SelectValue
                    placeholder={
                      loadingData && projectOptions.length === 0
                        ? "در حال بارگذاری پروژه‌ها…"
                        : "پروژه را انتخاب کنید"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {loadingData && projectOptions.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      در حال بارگذاری…
                    </div>
                  ) : projectOptions.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-muted-foreground">
                      پروژه‌ای ثبت نشده است.
                    </p>
                  ) : (
                    projectOptions.map((p) => (
                      <SelectItem key={p.name} value={p.name}>
                        {p.name}
                        {p.location ? ` · ${p.location}` : ""}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* انتخاب کارشناس */}
          <div className="space-y-1.5">
            <Label>انتخاب کارشناس</Label>
            <Select
              value={selectedExpertId ? String(selectedExpertId) : ""}
              onValueChange={(value) => {
                setSelectedExpertId(value);
                setError("");
              }}
            >
              <SelectTrigger className="h-10">
                <SelectValue
                  placeholder={
                    loadingData && employees.length === 0
                      ? "در حال بارگذاری کارشناسان…"
                      : "کارشناس را انتخاب کنید"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {loadingData && employees.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    در حال بارگذاری…
                  </div>
                ) : employees.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-muted-foreground">
                    کارشناسی ثبت نشده است.
                  </p>
                ) : (
                  employees.map((emp) => (
                    <SelectItem key={emp.id} value={String(emp.id)}>
                      {emp.full_name || "بدون نام"}
                      {emp.position ? ` · ${emp.position}` : ""}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="destructive" onClick={() => onClose?.()}>
              انصراف
            </Button>
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleNextStepClick}
              className={cn(buttonVariants({ variant: "default" }), "gap-1.5")}
            >
              <span>مرحله بعد</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
