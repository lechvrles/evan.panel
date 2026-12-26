import { useEffect, useRef } from "react";

/**
 * اجرای دوره‌ای تابع فقط وقتی صفحه در مرورگر قابل مشاهده است.
 * با برگشت به تب یا پنجره هم یک بار تازه‌سازی انجام می‌شود.
 */
export default function useAutoRefresh(callback, { intervalMs = 15000, enabled = true } = {}) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) return undefined;

    const runIfVisible = () => {
      if (document.visibilityState !== "visible") return;
      callbackRef.current?.();
    };

    window.addEventListener("focus", runIfVisible);
    document.addEventListener("visibilitychange", runIfVisible);
    const timer = intervalMs > 0 ? window.setInterval(runIfVisible, intervalMs) : null;

    return () => {
      window.removeEventListener("focus", runIfVisible);
      document.removeEventListener("visibilitychange", runIfVisible);
      if (timer) window.clearInterval(timer);
    };
  }, [enabled, intervalMs]);
}
