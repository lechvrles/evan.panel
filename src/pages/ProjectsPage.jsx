import React from "react";
import ProjectList from "@/components/crm/ProjectList";

export default function ProjectsPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-heading text-2xl sm:text-3xl font-semibold tracking-tight">
          لیست پروژه‌ها
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          همه پروژه‌های ثبت‌شده را در اینجا مشاهده و مدیریت کنید.
        </p>
      </div>

      <ProjectList />
    </div>
  );
}
