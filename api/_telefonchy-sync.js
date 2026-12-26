import { getAdminClient } from "./_admin.js";
import { buildCallRow, callIdOf } from "./_telefonchy.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const API_PAGE_SIZE = 25;

function jalaliDate(date) {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type) => parts.find((p) => p.type === type)?.value || "";
  return `${part("year")}/${part("month")}/${part("day")}`;
}

async function fetchCallsPage({ token, serviceId, dateFrom, dateTo, page, fetchImpl }) {
  const qs = new URLSearchParams({
    service_id: serviceId,
    date_from: `${dateFrom} 00:00`,
    date_to: `${dateTo} 23:59`,
    page: String(page),
  });
  const res = await fetchImpl(`https://panel.telefonchy.com/webservice/v1/calls?${qs}`, {
    headers: { Accept: "application/json", "webservice-token": token },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok || !json || String(json.status || "").toLowerCase() !== "ok") {
    const reason = json?.message || text.slice(0, 200) || res.statusText;
    throw new Error(`Telefonchy calls API error (${res.status}): ${reason}`);
  }
  const payload = json.data || {};
  const items = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.calls)
      ? payload.calls
      : Array.isArray(payload)
        ? payload
        : [];
  return { items, pagination: payload.pagination || json.paginator || null };
}

/** شماره‌های جاافتاده و فایل‌های صوتی جدید را از API تلفن‌چی وارد call_logs می‌کند. */
export async function syncTelefonchyCalls({
  admin = null,
  token = process.env.TELEFONCHY_TOKEN,
  serviceId = process.env.TELEFONCHY_SERVICE_ID,
  lookbackDays = 14,
  now = new Date(),
  maxPages = 10,
  fetchImpl = fetch,
} = {}) {
  if (!token || !serviceId) {
    return { ok: false, skipped: true, reason: "not_configured" };
  }
  if (!admin) admin = getAdminClient();

  const fromDate = new Date(now.getTime() - lookbackDays * DAY_MS);
  const dateFrom = jalaliDate(fromDate);
  const dateTo = jalaliDate(now);
  const callsById = new Map();
  let pages = 0;

  for (let page = 1; page <= maxPages; page += 1) {
    const { items, pagination } = await fetchCallsPage({
      token,
      serviceId,
      dateFrom,
      dateTo,
      page,
      fetchImpl,
    });
    pages += 1;
    if (!items.length) break;
    for (const call of items) {
      const id = callIdOf(call);
      if (id) callsById.set(id, call);
    }
    if (pagination) {
      if (
        pagination.has_more === false ||
        (typeof pagination.total_pages === "number" && page >= pagination.total_pages)
      ) {
        break;
      }
    } else if (items.length < API_PAGE_SIZE) {
      break;
    }
  }

  const calls = [...callsById.values()];
  if (!calls.length) return { ok: true, fetched: 0, inserted: 0, updated: 0, pages };

  const ids = [...callsById.keys()];
  const existingById = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { data, error } = await admin
      .from("call_logs")
      .select("call_id, file_id, matched_customer_id, employee_id, raw_payload")
      .in("call_id", chunk);
    if (error) throw error;
    for (const row of data || []) existingById.set(row.call_id, row);
  }

  const caches = { customers: new Map(), employees: new Map() };
  const toInsert = [];
  const toUpdate = [];
  const reportFileUpdates = [];

  for (const call of calls) {
    const row = await buildCallRow(admin, call, caches);
    if (!row) continue;
    const existing = existingById.get(row.call_id);
    if (!existing) {
      toInsert.push(row);
      if (row.file_id) reportFileUpdates.push(row);
      continue;
    }
    const fileId = row.file_id || existing.file_id || null;
    const mergedRow = { ...row, file_id: fileId };
    if (row.file_id && row.file_id !== existing.file_id) reportFileUpdates.push(mergedRow);
    const changed =
      (existing.file_id || null) !== fileId ||
      (existing.matched_customer_id || null) !== (row.matched_customer_id || null) ||
      (existing.employee_id || null) !== (row.employee_id || null) ||
      JSON.stringify(existing.raw_payload || null) !== JSON.stringify(row.raw_payload || null);
    if (changed) toUpdate.push(mergedRow);
  }

  let inserted = 0;
  let updated = 0;

  if (toInsert.length) {
    const { error } = await admin.from("call_logs").upsert(toInsert, { onConflict: "call_id" });
    if (error) throw error;
    inserted = toInsert.length;
  }

  for (const row of toUpdate) {
    const { error } = await admin.from("call_logs").update(row).eq("call_id", row.call_id);
    if (error) {
      console.error("telefonchy sync update failed:", row.call_id, error.message);
    } else {
      updated += 1;
    }
  }

  for (const row of reportFileUpdates) {
    const { error } = await admin
      .from("call_reports")
      .update({ file_id: row.file_id })
      .eq("call_id", row.call_id)
      .is("file_id", null);
    if (error) console.error("telefonchy sync report update failed:", row.call_id, error.message);
  }

  return { ok: true, fetched: calls.length, inserted, updated, pages };
}
