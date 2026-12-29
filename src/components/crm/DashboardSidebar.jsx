import React, { useState } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import {
  Home as HomeIcon,
  Users,
  PanelRight,
  Settings,
  LogOut,
  User as UserIcon,
  List as ListIcon,
  UserPlus,
  LayoutGrid,
  ChevronDown,
  ShieldCheck,
  PhoneCall,
  Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { roleLabel } from "@/lib/roles";
import { useAuth } from "@/lib/AuthContext";
import { useNotifications } from "@/lib/NotificationsContext";
import { Image } from "@/components/ui/image";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

const LOGO = "https://evantechco.com/wp-content/uploads/2022/05/logo.webp";

const baseNavStructure = [
  {
    type: "section",
    label: "اصلی",
    icon: LayoutGrid,
    items: [
      { to: "/", label: "خانه", icon: HomeIcon, end: true },
      { to: "/notifications", label: "اعلان‌ها", icon: Bell },
    ],
  },
  {
    type: "section",
    label:  "پرونده مشتریان",
    icon: Users,
    items: [
      { to: "/customers", label: "لیست مشتریان", icon: ListIcon, end: true },
      { to: "/customers/register", label: "ثبت مشتری", icon: UserPlus },
    ],
  },
  {
    type: "section",
    label: "تماس‌ها",
    icon: PhoneCall,
    items: [{ to: "/calls", label: "تاریخچه تماس‌ها", icon: PhoneCall, end: true }],
  },
];

function isPathActive(to, end, pathname) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(to + "/");
}

export default function DashboardSidebar({ open, onClose }) {
  const navigate = useNavigate();
  const { employee: current, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const navStructure = [
    ...baseNavStructure,
    ...(current?.role === "admin"
      ? [
          {
            type: "section",
            label: "مدیریت",
            icon: ShieldCheck,
            items: [
              { to: "/employees", label: "مدیریت کارمندان", icon: UserPlus, end: true },
            ],
          },
        ]
      : []),
  ];

  const [expanded, setExpanded] = useState(() => {
    const set = new Set();
    navStructure.forEach((entry, i) => {
      if (
        entry.type === "section" &&
        entry.items.some((it) => isPathActive(it.to, it.end, location.pathname))
      ) {
        set.add(i);
      }
    });
    return set;
  });

  const toggleSection = (idx) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });

  const handleLogout = async () => {
    await logout();
    window.location.href = "/login";
  };

  const linkClass = (isActive) =>
    cn(
      "flex items-center gap-3 h-11 rounded-2xl text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]",
      isActive
        ? "bg-white/85 text-[#201F1E] font-semibold shadow-[0_12px_26px_-20px_rgba(32,31,30,0.65)]"
        : "text-[#201F1E]/65 hover:bg-white/45 hover:text-[#201F1E]"
    );

  return (
    <aside
      className={cn(
        "shrink-0 h-dvh overflow-hidden",
        "fixed top-0 right-0 z-50 w-72 transition-transform duration-300 ease-out",
        open ? "translate-x-0" : "translate-x-full",
        "md:sticky md:top-0 md:translate-x-0 md:transition-[width] md:duration-300",
        open ? "md:w-64" : "md:w-0"
      )}
    >
      <div className="w-72 md:w-64 h-full flex flex-col bg-[#f1ede7]/95 backdrop-blur-2xl md:bg-transparent md:backdrop-blur-none">
        {/* هدر داشبورد (۵۲px) — لوگو + دکمه بستن */}
        <div className="flex items-center justify-between px-4 h-[52px] shrink-0">
          <img src={LOGO} alt="EVAN" className="h-[35px] w-auto" />
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-white/60 grid place-items-center text-[#201F1E]/55 hover:text-[#201F1E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]"
            aria-label="بستن داشبورد"
          >
            <PanelRight className="w-[18px] h-[18px]" />
          </button>
        </div>

        <nav className="p-4 space-y-1">
          {navStructure.map((entry, idx) => {
            if (entry.type === "link") {
              const Icon = entry.icon;
              return (
                <NavLink
                  key={entry.to}
                  to={entry.to}
                  end={entry.end}
                  className={({ isActive }) => cn(linkClass(isActive), "px-3.5")}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  {entry.label}
                </NavLink>
              );
            }
            const SectionIcon = entry.icon;
            const isOpen = expanded.has(idx);
            return (
              <div key={entry.label}>
                <button
                  type="button"
                  onClick={() => toggleSection(idx)}
                  aria-expanded={isOpen}
                  className={cn(
                    "flex items-center gap-3 w-full px-3.5 h-11 rounded-2xl text-sm font-semibold transition-colors hover:bg-white/45 hover:text-[#201F1E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]",
                    isOpen ? "text-[#201F1E]" : "text-[#201F1E]/60"
                  )}
                >
                  <SectionIcon className="w-[18px] h-[18px]" />
                  <span className="flex-1 text-right">{entry.label}</span>
                </button>
                <div
                  aria-hidden={!isOpen}
                  className={cn(
                    "overflow-hidden transition-all",
                    isOpen ? "max-h-96 mt-1 space-y-0.5" : "max-h-0"
                  )}
                >
                  {entry.items.map((item) => {
                    const ItemIcon = item.icon;
                    const showBadge = item.to === "/notifications" && unreadCount > 0;
                    const badgeText =
                      unreadCount > 99
                        ? "+۹۹"
                        : unreadCount.toLocaleString("fa-IR");
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        tabIndex={isOpen ? undefined : -1}
                        className={({ isActive }) =>
                          cn(linkClass(isActive), "pr-9 pl-3.5")
                        }
                      >
                        <span className="flex items-center gap-2 min-w-0 leading-none">
                          {ItemIcon && (
                            <ItemIcon className="w-4 h-4 shrink-0 self-center" />
                          )}
                          <span className="truncate leading-none">{item.label}</span>
                        </span>
                        {showBadge && (
                          <span
                            className="ms-auto min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#201F1E] text-[#FFCF68] text-[11px] font-bold grid place-items-center shadow-[0_6px_14px_-8px_rgba(32,31,30,0.75)] ring-1 ring-white/70"
                            aria-label={`${badgeText} اعلان خوانده‌نشده`}
                          >
                            {badgeText}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* کارت پروفایل کارمند — چسبیده به پایین داشبورد */}
        <div className="p-3 pb-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center gap-3 p-3 rounded-2xl border border-white/80 bg-[#f8f5f1]/90 backdrop-blur-md shadow-[0_18px_36px_-26px_rgba(32,31,30,0.6)] hover:bg-white transition-all text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-[#FFCF68]/75 ring-2 ring-white grid place-items-center text-[#201F1E] shrink-0">
                  {current?.avatar_url ? (
                    <Image
                      src={current.avatar_url}
                      alt="پروفایل"
                      fittingType="fill"
                      className="w-full h-full"
                    />
                  ) : (
                    <UserIcon className="w-[18px] h-[18px]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#201F1E] truncate">
                    {current?.full_name || "کارمند"}
                  </p>
                  <p className="text-[11px] text-[#201F1E]/50 truncate">
                    {current?.position || (current?.role ? roleLabel(current.role) : current?.username)}
                  </p>
                </div>
                <ChevronDown className="w-4 h-4 text-[#201F1E]/40 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              className="w-56 rounded-2xl border-white/70 bg-[#f8f5f1]/95 backdrop-blur-xl shadow-[0_22px_45px_-25px_rgba(32,31,30,0.55)]"
            >
              <DropdownMenuItem
                onClick={() => navigate("/profile")}
                className="rounded-xl focus:bg-[#FFCF68]/30 focus:text-[#201F1E]"
              >
                <Settings className="w-4 h-4" />
                تنظیمات
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleLogout}
                className="rounded-xl text-destructive focus:text-destructive focus:bg-destructive/10"
              >
                <LogOut className="w-4 h-4" />
                خروج
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </aside>
  );
}
