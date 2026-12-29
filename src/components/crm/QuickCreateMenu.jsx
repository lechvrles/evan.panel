import React, { useState } from "react";
import {
  Plus,
  ChevronDown,
  UserPlus,
  ListTodo,
  CalendarPlus,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import CustomerRegistration from "@/pages/CustomerRegistration";
import TaskCreatePanel from "./TaskCreatePanel";
import VisitCreatePanel from "./VisitCreatePanel";
import { toast } from "@/components/ui/use-toast";

const MENU_ITEMS = [
  { id: "customer", label: "ثبت مشتری جدید", icon: UserPlus },
  { id: "task", label: "ثبت وظیفه جدید", icon: ListTodo },
  { id: "visit", label: "ثبت قرار بازدید", icon: CalendarPlus },
];

function notifyDataChanged() {
  window.dispatchEvent(new Event("crm:data-changed"));
}

function CustomerCreateModal({ open, onClose, onSaved }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="ثبت مشتری جدید"
    >
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        aria-hidden="true"
      />
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-background rounded-[28px] border border-border shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">ثبت مشتری جدید</h2>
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 scrollbar-thin">
          <CustomerRegistration embedded onClose={onClose} onSaved={onSaved} />
        </div>
      </div>
    </div>
  );
}

export default function QuickCreateMenu() {
  const [activeModal, setActiveModal] = useState(null);

  const close = () => setActiveModal(null);

  const handleCustomerSaved = () => {
    setActiveModal(null);
    notifyDataChanged();
    toast({ title: "مشتری جدید ثبت شد" });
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

  return (
    <>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="ایجاد جدید"
            className="inline-flex items-center gap-1.5 h-10 pr-3.5 pl-2.5 rounded-full text-[13px] font-semibold text-white bg-gradient-to-b from-[#7C5CFF] to-[#5B3FE0] shadow-[0_14px_30px_-14px_rgba(91,63,224,0.85)] ring-1 ring-white/25 hover:from-[#876AFF] hover:to-[#6549EA] active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68] focus-visible:ring-offset-1 shrink-0"
          >
            <Plus className="w-[17px] h-[17px]" strokeWidth={2.6} />
            <span className="whitespace-nowrap sm:hidden">جدید</span>
            <span className="hidden whitespace-nowrap sm:inline">ایجاد جدید</span>
            <ChevronDown className="w-4 h-4 opacity-85" strokeWidth={2.2} />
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
                onSelect={() => setActiveModal(item.id)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[#201F1E] cursor-pointer focus:bg-[#6B4CE6]/10 focus:text-[#201F1E]"
              >
                <span className="w-8 h-8 rounded-xl bg-[#6B4CE6]/10 text-[#5B3FE0] grid place-items-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                {item.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <CustomerCreateModal
        open={activeModal === "customer"}
        onClose={close}
        onSaved={handleCustomerSaved}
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
    </>
  );
}
