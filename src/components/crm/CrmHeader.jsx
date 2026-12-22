import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PanelRight, Search, Bell, X, User as UserIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/lib/NotificationsContext";
import { supabase } from "@/lib/supabaseClient";
import { Image } from "@/components/ui/image";

const LOGO = "https://evantechco.com/wp-content/uploads/2022/05/logo.webp";

export default function CrmHeader({ dashboardOpen, onToggleDashboard }) {
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const parts = q.split(/\s+/).filter(Boolean);
      let req = supabase
        .from("customers")
        .select("id, first_name, last_name, phone, avatar_url");

      if (parts.length >= 2) {
        req = req.or(
          `and(first_name.ilike.%${parts[0]}%,last_name.ilike.%${parts[1]}%),` +
          `and(first_name.ilike.%${parts[1]}%,last_name.ilike.%${parts[0]}%),` +
          `first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%`
        );
      } else {
        req = req.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%`);
      }

      const { data, error } = await req.limit(8);
      setResults(error ? [] : data || []);
      setSearching(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
    setResults([]);
  };

  const goToCustomer = (id) => {
    closeSearch();
    navigate(`/customers/${id}`);
  };

  const ResultsList = () => {
    if (!query.trim()) return null;
    return (
      <div className="absolute top-full inset-x-0 mt-2 rounded-[1.4rem] bg-[#f8f5f1]/95 backdrop-blur-xl shadow-[0_26px_55px_-28px_rgba(32,31,30,0.55)] ring-1 ring-white/70 overflow-y-auto max-h-80 p-1.5">
        {searching ? (
          <div className="flex items-center justify-center py-6 text-[#201F1E]/50">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        ) : results.length === 0 ? (
          <p className="text-sm text-[#201F1E]/50 text-center py-6">
            مشتری‌ای پیدا نشد.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => goToCustomer(c.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#FFCF68]/25 transition-colors text-right"
                >
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-[#B5A18B]/20 ring-1 ring-white/80 grid place-items-center shrink-0">
                    {c.avatar_url ? (
                      <Image
                        src={c.avatar_url}
                        alt={`${c.first_name} ${c.last_name}`}
                        fittingType="fill"
                        className="w-full h-full"
                      />
                    ) : (
                      <UserIcon className="w-4 h-4 text-[#201F1E]/50" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[#201F1E] truncate">
                      {c.first_name} {c.last_name}
                    </p>
                    {c.phone && (
                      <p className="text-[11px] text-[#201F1E]/50 truncate">{c.phone}</p>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-transparent">
        <div className="flex items-center gap-3 px-4 sm:px-6 h-[52px]">
          {/* راست: آیکن داشبورد (طبق عکس: PanelRight) — باز می‌شود و در حالت باز محو */}
          <button
            onClick={onToggleDashboard}
            className={cn(
              "w-10 h-10 rounded-full grid place-items-center transition-all duration-300 shrink-0 border border-white/70 bg-white/55 backdrop-blur-md text-[#201F1E] shadow-[0_12px_30px_-22px_rgba(32,31,30,0.55)] hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]",
              dashboardOpen
                ? "opacity-0 pointer-events-none scale-90"
                : "opacity-100"
            )}
            aria-label="داشبورد"
          >
            <PanelRight className="w-[18px] h-[18px]" />
          </button>

          {/* وسط: در حالت بسته لوگو، در حالت باز جستجو */}
          <div className="flex-1 flex justify-center min-w-0">
            {dashboardOpen ? (
              <div className="relative w-full max-w-lg">
                <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-[17px] h-[17px] text-[#201F1E]/50 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجوی مشتریان، سفارش‌ها…"
                  className="w-full h-10 pr-11 pl-4 rounded-full bg-white/55 backdrop-blur-md border border-white/70 shadow-[0_14px_34px_-25px_rgba(32,31,30,0.55)] text-[13px] text-[#201F1E] placeholder:text-[#201F1E]/45 transition-all focus:bg-white/85 focus:border-white focus:outline-none focus:ring-4 focus:ring-[#FFCF68]/30"
                />
                <ResultsList />
              </div>
            ) : (
              <img src={LOGO} alt="EVAN" className="h-8 w-auto" />
            )}
          </div>

          {/* چپ: اعلان‌ها، جستجو (فقط در حالت بسته) */}
          <div className="flex items-center gap-2 text-[#201F1E]/70 shrink-0">
            <button
              onClick={() => navigate("/notifications")}
              className="relative w-10 h-10 rounded-full border border-white/70 bg-white/55 backdrop-blur-md shadow-[0_12px_30px_-22px_rgba(32,31,30,0.55)] hover:bg-white/85 grid place-items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]"
              aria-label="اعلان‌ها"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-[#FFCF68] ring-2 ring-white" />
              )}
            </button>
            {!dashboardOpen && (
              <button
                onClick={() => setSearchOpen(true)}
                className="w-10 h-10 rounded-full border border-white/70 bg-white/55 backdrop-blur-md shadow-[0_12px_30px_-22px_rgba(32,31,30,0.55)] hover:bg-white/85 grid place-items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]"
                aria-label="جستجو"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* پنل جستجوی تاشو (فقط در حالت بسته) */}
      {searchOpen && !dashboardOpen && (
        <div className="fixed top-[52px] inset-x-0 bottom-0 z-40">
          <div
            className="absolute inset-0 bg-[#201F1E]/30 backdrop-blur-sm"
            onClick={closeSearch}
          />
          <div className="absolute top-0 inset-x-0 mx-auto max-w-2xl px-4 pt-4">
            <div className="relative">
              <div className="relative flex items-center h-14 rounded-full bg-[#f8f5f1]/95 backdrop-blur-xl shadow-[0_26px_55px_-28px_rgba(32,31,30,0.55)] ring-1 ring-white/70">
                <Search className="absolute right-5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#201F1E]/50 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجوی مشتریان، سفارش‌ها، محصولات…"
                  className="w-full h-full pr-12 pl-12 rounded-full bg-transparent text-[13px] text-[#201F1E] placeholder:text-[#201F1E]/45 focus:outline-none"
                />
                <button
                  onClick={closeSearch}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full hover:bg-[#FFCF68]/35 grid place-items-center text-[#201F1E]/55 hover:text-[#201F1E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCF68]"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ResultsList />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
