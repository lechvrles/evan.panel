export const CONSTRUCTION_STAGES = [
  "طراحی و نقشه",
  "اخذ مجوز",
  "تخریب و گودبرداری",
  "فونداسیون",
  "اسکلت",
  "سفت‌کاری",
  "تأسیسات",
  "نازک‌کاری",
  "نما",
  "تکمیل و تحویل",
];

export const PROJECT_TYPES = [
  "مسکونی",
  "تجاری",
  "اداری",
  "ویلایی",
  "صنعتی",
  "بازسازی و دکوراسیون",
  "مشارکتی / ترکیبی",
  "سایر",
];

export function formatAreaSqm(value) {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "";
  return `${num.toLocaleString("fa-IR")} متر مربع`;
}

export function isMissingSchemaError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the")
  );
}
