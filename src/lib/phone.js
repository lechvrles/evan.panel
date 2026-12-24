const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

const toEnglishDigits = (value) =>
  String(value ?? "").replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p !== -1) return String(p);
    const a = ARABIC_DIGITS.indexOf(ch);
    return a !== -1 ? String(a) : ch;
  });

/** ورودی کاربر را برای فیلد موبایل تمیز می‌کند: 09xxxxxxxxx (حداکثر ۱۱ رقم). */
export function normalizeMobileInput(raw) {
  let digits = toEnglishDigits(raw).replace(/\D/g, "");
  if (digits.startsWith("0098")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("98") && digits.length >= 12) digits = "0" + digits.slice(2);
  else if (digits.startsWith("9")) digits = "0" + digits;
  return digits.slice(0, 11);
}

/** بررسی معتبر بودن موبایل ایران به قالب 09xxxxxxxxx. */
export function isValidIranMobile(raw) {
  const value = normalizeMobileInput(raw);
  return /^09\d{9}$/.test(value);
}
