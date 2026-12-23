// ابزارهای خالصِ منشن (@) که در ورودی‌ها، متن پیام‌ها و ارسال اعلان استفاده می‌شوند.

export function normalizeMentionText(value) {
  return String(value ?? "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function formatMentionName(employee) {
  const name = String(employee?.full_name || "").trim().replace(/\s+/g, " ");
  if (name) return name;
  return String(employee?.username || "").trim();
}

function mentionTokens(employee) {
  const name = String(employee?.full_name || "").trim().replace(/\s+/g, " ");
  const username = String(employee?.username || "").trim();
  return [...new Set([name, username].filter(Boolean))];
}

function tokenToPattern(token) {
  return token
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join("\\s+");
}

/**
 * اگر نشانگر داخل یک تگ @ باشد، محدوده‌ی آن را برمی‌گرداند.
 * خروجی: { start, end, query } یا null
 */
export function getMentionQuery(value, caret) {
  const text = String(value ?? "");
  const pos = caret == null ? text.length : Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, pos);
  const at = before.lastIndexOf("@");
  if (at === -1) return null;
  // داخل ایمیل مثل name@example.com منشن باز نشود
  if (at > 0 && /[A-Za-z0-9._%+-]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (/[\r\n@]/.test(query) || query.length > 50) return null;
  return { start: at, end: pos, query };
}

export function filterMentionEmployees(employees, query) {
  const list = employees || [];
  const q = normalizeMentionText(query);
  if (!q) return list;
  return list.filter((employee) => {
    const name = normalizeMentionText(employee.full_name);
    const username = normalizeMentionText(employee.username);
    return name.includes(q) || username.includes(q);
  });
}

// اگر بعد از کامل شدن نام کارمند فاصله زده شده، منشن تمام‌شده حساب می‌شود.
export function isCompletedMention(query, employees) {
  if (!/\s$/.test(String(query ?? ""))) return false;
  const normalized = normalizeMentionText(query);
  return (employees || []).some((employee) =>
    mentionTokens(employee).some((token) => normalizeMentionText(token) === normalized)
  );
}

export function findMentionedEmployees(text, employees = []) {
  const str = String(text ?? "");
  if (!str.includes("@")) return [];
  const found = [];
  for (const employee of employees || []) {
    let matched = false;
    for (const token of mentionTokens(employee)) {
      const pattern = new RegExp(`@${tokenToPattern(token)}(?![\\p{L}\\p{N}_])`, "giu");
      let match;
      while ((match = pattern.exec(str))) {
        if (match.index > 0 && /[A-Za-z0-9._%+-]/.test(str[match.index - 1])) continue;
        matched = true;
        break;
      }
      if (matched) break;
    }
    if (matched) found.push(employee);
  }
  return found;
}

export function splitMentions(text, employees = []) {
  const str = String(text ?? "");
  if (!str.includes("@")) return [{ text: str, mention: false }];
  const tokens = [...new Set((employees || []).flatMap(mentionTokens))].sort(
    (a, b) => b.length - a.length
  );
  if (!tokens.length) return [{ text: str, mention: false }];

  const pattern = new RegExp(
    `@(?:${tokens.map(tokenToPattern).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu"
  );
  const parts = [];
  let last = 0;
  let match;
  while ((match = pattern.exec(str))) {
    if (match.index > 0 && /[A-Za-z0-9._%+-]/.test(str[match.index - 1])) continue;
    if (match.index > last) parts.push({ text: str.slice(last, match.index), mention: false });
    parts.push({ text: match[0], mention: true });
    last = match.index + match[0].length;
  }
  if (last < str.length) parts.push({ text: str.slice(last), mention: false });
  return parts.length ? parts : [{ text: str, mention: false }];
}

export function mentionSnippet(text, maxLength = 90) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trimEnd()}…`;
}
