// ابزار مشترک دریافت و نگاشت تماس‌های تلفن‌چی (وب‌هوک و همگام‌سازی).

export function last10(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.slice(-10);
}

export function num(v) {
  if (v == null) return null;
  if (typeof v === "object") return v.number || v.num || v.code || null;
  return String(v);
}

export function validFileId(v) {
  if (v == null || v === false) return null;
  const text = String(v).trim();
  if (!text || ["0", "false", "null", "undefined"].includes(text.toLowerCase())) return null;
  return text;
}

/** زمان‌های بدون منطقه‌ی زمانی تلفن‌چی به وقت تهران هستند. */
export function parseTelefonchyDate(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(text);
  const iso = text.replace(" ", "T") + (hasZone ? "" : "+03:30");
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // جلوگیری از تفسیر اشتباهی تاریخ شمسی (مثل 1399-04-21) به‌عنوان سال میلادی
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2200) return null;
  return date.toISOString();
}

export function callIdOf(call) {
  const raw = call?.cuid ?? call?.unique_id ?? call?.call_id ?? call?.id ?? null;
  if (raw == null) return null;
  const id = String(raw).trim();
  return id || null;
}

/**
 * بدنه‌ی وب‌هوک تلفن‌چی ممکن است رویداد تماس (ringing/hangup با cuid/src/dest)،
 * رویداد فایل صوتی یا CDR قدیمی (با call_id) باشد.
 */
export function normalizeWebhookBody(raw) {
  const nested =
    raw && typeof raw.data === "object" && raw.data !== null && !Array.isArray(raw.data)
      ? raw.data
      : {};
  const pick = (...keys) => {
    for (const key of keys) {
      const value = raw?.[key] ?? nested?.[key];
      if (value != null) return value;
    }
    return null;
  };

  return {
    event: pick("event"),
    call_id: pick("cuid", "unique_id", "call_id"),
    file_id: pick("file_id"),
    type: pick("type"),
    call_source: pick("call_source", "src"),
    call_dest: pick("call_dest", "dest"),
    status: pick("status"),
    time_talk: pick("time_talk"),
    date: pick("date", "datetime", "started_at", "created_at"),
  };
}

/** یک ردیف آماده‌ی جدول call_logs از اطلاعات خام تماس می‌سازد. */
export async function buildCallRow(admin, call, caches = {}, { rawPayload = call } = {}) {
  const callId = callIdOf(call);
  if (!callId) return null;

  const type = call.type;
  const customerPhone = type === "incoming" ? num(call.call_source) : num(call.call_dest);
  const ourNumber = type === "incoming" ? num(call.call_dest) : num(call.call_source);

  let matchedCustomerId = null;
  const tail = last10(customerPhone);
  if (tail.length === 10) {
    if (caches.customers?.has(tail)) {
      matchedCustomerId = caches.customers.get(tail);
    } else {
      const { data: match, error } = await admin
        .from("customers")
        .select("id")
        .or(`phone.ilike.%${tail},phone2.ilike.%${tail}`)
        .limit(1)
        .maybeSingle();
      if (error) console.error("telefonchy customer match failed:", error.message);
      matchedCustomerId = match?.id || null;
      caches.customers?.set(tail, matchedCustomerId);
    }
  }

  let handledByEmployeeId = null;
  if (ourNumber) {
    const ext = String(ourNumber);
    if (caches.employees?.has(ext)) {
      handledByEmployeeId = caches.employees.get(ext);
    } else {
      const { data: empMatch, error } = await admin
        .from("employees")
        .select("id")
        .eq("extension", ext)
        .limit(1)
        .maybeSingle();
      if (error) console.error("telefonchy employee match failed:", error.message);
      handledByEmployeeId = empMatch?.id || null;
      caches.employees?.set(ext, handledByEmployeeId);
    }
  }

  const receivedAt =
    parseTelefonchyDate(call.started_at) ||
    parseTelefonchyDate(call.created_at) ||
    parseTelefonchyDate(call.date) ||
    parseTelefonchyDate(call.datetime);

  const row = {
    phone: customerPhone || null,
    matched_customer_id: matchedCustomerId,
    employee_id: handledByEmployeeId,
    call_id: callId,
    file_id: validFileId(call.file_id),
    raw_payload: rawPayload,
  };
  if (receivedAt) row.received_at = receivedAt;
  return row;
}
