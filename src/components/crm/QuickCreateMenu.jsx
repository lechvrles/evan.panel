import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  UserPlus,
  FolderPlus,
  ListTodo,
  CalendarPlus,
  Receipt,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import TaskCreatePanel from "./TaskCreatePanel";
import VisitCreatePanel from "./VisitCreatePanel";
import ProjectFileCreatePanel from "./ProjectFileCreatePanel";
import ProformaInvoicePanel from "./ProformaInvoicePanel";
import { toast } from "@/components/ui/use-toast";

const MENU_ITEMS = [
  { id: "customer", label: "ثبت مشتری جدید", icon: UserPlus },
  { id: "project", label: "ثبت پروژه", icon: FolderPlus },
  { id: "task", label: "ثبت وظیفه جدید", icon: ListTodo },
  { id: "visit", label: "ثبت قرار بازدید", icon: CalendarPlus },
  { id: "proforma", label: "ثبت پیش فاکتور", icon: Receipt },
];

function notifyDataChanged() {
  window.dispatchEvent(new Event("crm:data-changed"));
}

export default function QuickCreateMenu() {
  const navigate = useNavigate();
  const [activeModal, setActiveModal] = useState(null);

  const close = () => setActiveModal(null);

  const handleSelect = (id) => {
    if (id === "customer") {
      navigate("/customers/register");
      return;
    }
    setActiveModal(id);
  };

  const handleTaskSaved = () => {
    setActiveModal(null);
    notifyDataChanged();
    toast({ title: "وظیفه جدید ثبت شد" });
  };

  const handleVisitSaved = () => {
    setActiveModal(null);
    notifyDataChanged();
    toast({ title: "قرار بازدید ثبت شد" });
  };

  const handleProjectSaved = () => {
    setActiveModal(null);
    notifyDataChanged();
    toast({ title: "پروژه جدید ثبت شد" });
  };

  return (
    <>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="ایجاد جدید"
            title="ایجاد جدید"
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-[14px] overflow-hidden antialiased [background-clip:padding-box] text-[#201F1E] text-[13px] font-semibold leading-none bg-gradient-to-b from-[#FFD97E] to-[#FFC94F] border border-[#E9B94E]/60 shadow-[0_10px_22px_-12px_rgba(201,146,32,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] hover:from-[#FFDE8F] hover:to-[#FFD166] active:scale-[0.98] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#201F1E]/70 focus-visible:ring-offset-1 shrink-0"
          >
            <Plus className="w-[18px] h-[18px] shrink-0" strokeWidth={2.6} />
            <span className="leading-none">جدید</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="w-60 rounded-2xl border-white/70 bg-[#f8f5f1]/97 backdrop-blur-xl p-1.5 shadow-[0_26px_55px_-24px_rgba(32,31,30,0.55)] ring-1 ring-black/5"
        >
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <DropdownMenuItem
                key={item.id}
                onSelect={() => handleSelect(item.id)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[#201F1E] cursor-pointer focus:bg-[#FFCF68]/25 focus:text-[#201F1E]"
              >
                <span className="w-8 h-8 rounded-xl bg-[#FFCF68]/30 text-[#8A5F14] grid place-items-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                {item.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <ProjectFileCreatePanel
        open={activeModal === "project"}
        onClose={close}
        onSaved={handleProjectSaved}
      />
      <TaskCreatePanel
        open={activeModal === "task"}
        onClose={close}
        onSaved={handleTaskSaved}
      />
      <VisitCreatePanel
        open={activeModal === "visit"}
        onClose={close}
        onSaved={handleVisitSaved}
      />
      <ProformaInvoicePanel
        open={activeModal === "proforma"}
        onClose={close}
      />
    </>
  );
}
