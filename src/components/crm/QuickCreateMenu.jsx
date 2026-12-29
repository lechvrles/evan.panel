import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  ChevronDown,
  UserPlus,
  ListTodo,
  CalendarPlus,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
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

  return (
    <>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="ایجاد"
            className="inline-flex items-center gap-1.5 h-10 pr-3.5 pl-2.5 rounded-full text-[13px] font-semibold text-white bg-gradient-to-b from-[#C9744B] to-[#A9502C] shadow-[0_14px_30px_-14px_rgba(169,80,44,0.75)] ring-1 ring-white/30 hover:from-[#D48057] hover:to-[#B65932] active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68] focus-visible:ring-offset-1 shrink-0"
          >
            <Plus className="w-[17px] h-[17px]" strokeWidth={2.6} />
            <span className="whitespace-nowrap">ایجاد</span>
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
                onSelect={() => handleSelect(item.id)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[#201F1E] cursor-pointer focus:bg-[#B0562F]/10 focus:text-[#201F1E]"
              >
                <span className="w-8 h-8 rounded-xl bg-[#B0562F]/10 text-[#A9502C] grid place-items-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                {item.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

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
