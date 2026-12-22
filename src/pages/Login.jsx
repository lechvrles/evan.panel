import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import cardImage from "@/images/login-card.jpeg";

// لوگوی بالای داشبورد
const CARD_LOGO = "https://evantechco.com/wp-content/uploads/2022/05/logo.webp";

const INTERNAL_EMAIL_DOMAIN = "evan-crm.internal";
const toInternalEmail = (username) =>
  `${username.trim().toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;

const inputClass =
  "login-input w-full rounded-none border-0 border-b border-[#d4d4d4] bg-transparent px-0 pb-2.5 pt-0.5 text-[15px] font-semibold text-[#1c1d21] transition-colors duration-200 placeholder:font-normal placeholder:text-[#b8b8b8] focus:border-[#1c1d21] focus:outline-none focus:ring-0";

export default function Login() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: toInternalEmail(username),
        password,
      });
      if (signInError) throw signInError;

      if (signInData?.user) {
        const formatted = new Intl.DateTimeFormat("fa-IR", {
          dateStyle: "full",
          timeStyle: "short",
        }).format(new Date());
        await supabase
          .from("notifications")
          .insert([{ employee_id: signInData.user.id, message: `ورود به سامانه در ${formatted}` }]);
      }

      navigate("/", { replace: true });
    } catch (err) {
      setError("نام کاربری یا رمز عبور نامعتبر است");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      imageSrc={cardImage}
      logoSrc={CARD_LOGO}
      title="خوش آمدید"
      subtitle="برای ورود، اطلاعات حساب خود را وارد کنید"
    >
      {error && (
        <div
          id="login-error"
          role="alert"
          className="mb-5 rounded-2xl bg-red-50 px-4 py-3 text-[13px] leading-6 text-red-600"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label
            htmlFor="username"
            className="mb-1 block cursor-pointer text-xs font-medium text-[#8a8a8a]"
          >
            نام کاربری
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            placeholder="نام کاربری خود را وارد کنید"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputClass}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "login-error" : undefined}
            required
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1 block cursor-pointer text-xs font-medium text-[#8a8a8a]"
          >
            رمز عبور
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="رمز عبور خود را وارد کنید"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputClass} pl-10`}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "login-error" : undefined}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
              aria-pressed={showPassword}
              title={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
              className="absolute left-0 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#8a8a8a] transition-colors hover:text-[#1c1d21] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1d21]/20"
            >
              {showPassword ? (
                <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-2 inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#1c1d21] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#2d2e33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1c1d21] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              در حال ورود...
            </>
          ) : (
            "ورود"
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
