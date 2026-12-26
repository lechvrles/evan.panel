import { describe, it, expect } from "vitest";
import {
  buildCallRow,
  callIdOf,
  normalizeWebhookBody,
  parseTelefonchyDate,
  validFileId,
} from "../api/_telefonchy.js";
import { syncTelefonchyCalls } from "../api/_telefonchy-sync.js";

function createFakeAdmin(initial = {}) {
  const tables = {
    call_logs: [...(initial.call_logs || [])].map((row) => ({ ...row })),
    call_reports: [...(initial.call_reports || [])].map((row) => ({ ...row })),
    customers: [...(initial.customers || [])],
    employees: [...(initial.employees || [])],
  };
  const recorded = { upserted: [], updatedLogs: [], updatedReports: [] };

  function matches(row, conditions) {
    return conditions.every((fn) => fn(row));
  }

  function makeBuilder(table) {
    let action = "select";
    let patch = null;
    let rowsToUpsert = null;
    const conditions = [];
    const builder = {
      select() {
        action = "select";
        return builder;
      },
      in(col, values) {
        conditions.push((row) => values.includes(row[col]));
        return builder;
      },
      eq(col, value) {
        conditions.push((row) => String(row[col]) === String(value));
        return builder;
      },
      is(col, value) {
        conditions.push((row) => (value === null ? row[col] == null : row[col] === value));
        return builder;
      },
      or(expression) {
        const clauses = expression.split(",").map((clause) => {
          const [col, op, ...rest] = clause.trim().split(".");
          return { col, op, value: rest.join(".") };
        });
        conditions.push((row) =>
          clauses.some(({ col, op, value }) => {
            if (op === "ilike") {
              const needle = value.replace(/%/g, "").toLowerCase();
              return String(row[col] || "").toLowerCase().includes(needle);
            }
            return false;
          })
        );
        return builder;
      },
      limit() {
        return builder;
      },
      update(values) {
        action = "update";
        patch = values;
        return builder;
      },
      upsert(rows, options) {
        action = "upsert";
        rowsToUpsert = rows;
        recorded.upserted.push({ table, rows, options });
        for (const row of rows) {
          const index = tables[table].findIndex(
            (existing) => existing[options.onConflict] === row[options.onConflict]
          );
          if (index >= 0) Object.assign(tables[table][index], row);
          else tables[table].push({ ...row });
        }
        return Promise.resolve({ error: null });
      },
      maybeSingle() {
        const row = tables[table].find((item) => matches(item, conditions)) || null;
        return Promise.resolve({ data: row, error: null });
      },
      then(resolve, reject) {
        let result = { data: null, error: null };
        if (action === "select") {
          result = { data: tables[table].filter((row) => matches(row, conditions)), error: null };
        } else if (action === "update") {
          const touched = tables[table].filter((row) => matches(row, conditions));
          for (const row of touched) Object.assign(row, patch);
          if (table === "call_logs") recorded.updatedLogs.push(...touched.map((row) => ({ ...row })));
          if (table === "call_reports") {
            recorded.updatedReports.push(...touched.map((row) => ({ ...row })));
          }
          result = { data: null, error: null };
        }
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    tables,
    recorded,
    from(table) {
      return makeBuilder(table);
    },
  };
}

function responseJson(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    text: async () => JSON.stringify(payload),
  };
}

describe("telefonchy helpers", () => {
  it("parses Tehran-local timestamps and rejects nonsense years", () => {
    expect(parseTelefonchyDate("2026-12-26 12:58:41")).toBe("2026-12-26T09:28:41.000Z");
    expect(parseTelefonchyDate("2026-12-26T09:30:23.000Z")).toBe("2026-12-26T09:30:23.000Z");
    expect(parseTelefonchyDate("1399-04-21 12:02:18")).toBeNull();
    expect(parseTelefonchyDate(null)).toBeNull();
  });

  it("rejects empty/false recording ids", () => {
    expect(validFileId(false)).toBeNull();
    expect(validFileId("false")).toBeNull();
    expect(validFileId("0")).toBeNull();
    expect(validFileId("")).toBeNull();
    expect(validFileId("4i1E-abc")).toBe("4i1E-abc");
  });

  it("normalizes event and CDR webhook payload shapes", () => {
    const event = normalizeWebhookBody({
      event: "hangup",
      cuid: "1798277316.272451",
      type: "incoming",
      src: "09120001111",
      dest: "295209",
      date: "2026-12-26 12:58:41",
    });
    expect(event).toMatchObject({
      event: "hangup",
      call_id: "1798277316.272451",
      type: "incoming",
      call_source: "09120001111",
      call_dest: "295209",
    });

    const nested = normalizeWebhookBody({
      route: "cdr",
      data: {
        call_id: "71966",
        type: "outgoing",
        call_source: { number: "295209" },
        call_dest: { number: "09120002222" },
        status: "ANSWERED",
        created_at: "2026-12-26 12:58:41",
      },
    });
    expect(nested).toMatchObject({
      call_id: "71966",
      type: "outgoing",
      status: "ANSWERED",
    });
  });

  it("uses cuid as call_id and builds matched call rows", async () => {
    expect(callIdOf({ cuid: "1798277316.272451", id: "internal" })).toBe("1798277316.272451");

    const admin = createFakeAdmin({
      customers: [{ id: "cust-1", phone: "09121234567", phone2: null }],
      employees: [{ id: "emp-1", extension: "298747" }],
    });

    const row = await buildCallRow(admin, {
      cuid: "1798277316.272451",
      type: "outgoing",
      call_source: "298747",
      call_dest: "09121234567",
      status: "ANSWERED",
      started_at: "2026-12-26 12:58:41",
      file_id: false,
    });

    expect(row).toMatchObject({
      call_id: "1798277316.272451",
      phone: "09121234567",
      matched_customer_id: "cust-1",
      employee_id: "emp-1",
      file_id: null,
      received_at: "2026-12-26T09:28:41.000Z",
    });
  });
});

describe("syncTelefonchyCalls", () => {
  const apiCall = (overrides = {}) => ({
    cuid: "1798277316.272451",
    id: "internal-id-1",
    type: "outgoing",
    status: "ANSWERED",
    call_source: "298747",
    call_dest: "09121234567",
    exten: { number: 298747, name: "کارشناس" },
    file_id: "4i1E-6b7cdb34-02e4-4329-98b9-645ed49253ee",
    started_at: "2026-12-26 12:58:41",
    created_at: "2026-12-26T09:30:23.000Z",
    ...overrides,
  });

  it("returns skipped when configuration is missing", async () => {
    const result = await syncTelefonchyCalls({
      admin: createFakeAdmin(),
      token: "",
      serviceId: "",
    });
    expect(result).toEqual({ ok: false, skipped: true, reason: "not_configured" });
  });

  it("fetches pages, inserts new calls, updates recordings and is idempotent", async () => {
    const existingRow = {
      call_id: "1111111111.1",
      phone: "09120000000",
      matched_customer_id: null,
      employee_id: "emp-1",
      file_id: null,
      raw_payload: { old: true },
      received_at: "2026-12-20T08:00:00.000Z",
    };
    const admin = createFakeAdmin({
      call_logs: [existingRow],
      call_reports: [
        { call_id: "1111111111.1", file_id: null },
        { call_id: "1798277316.272451", file_id: null },
      ],
      customers: [{ id: "cust-1", phone: "09121234567", phone2: null }],
      employees: [{ id: "emp-1", extension: "298747" }],
    });

    const page1 = [
      apiCall(),
      apiCall({
        cuid: "1111111111.1",
        id: "internal-id-old",
        call_dest: "09120000000",
        started_at: "2026-12-20 11:30:00",
        file_id: "4i1E-updated-file",
      }),
    ];
    const page2 = [
      apiCall({
        cuid: "2222222222.2",
        id: "internal-id-2",
        type: "incoming",
        call_source: "09121234567",
        call_dest: "298747",
        file_id: false,
        started_at: "2026-12-25 10:00:00",
      }),
    ];

    const requests = [];
    const fetchImpl = async (url) => {
      requests.push(String(url));
      const page = new URL(url).searchParams.get("page");
      if (page === "1") {
        return responseJson({
          status: "Ok",
          data: {
            data: page1,
            pagination: { current_page: 1, total_pages: 2, has_more: true },
          },
        });
      }
      return responseJson({
        status: "Ok",
        data: {
          data: page2,
          pagination: { current_page: 2, total_pages: 2, has_more: false },
        },
      });
    };

    const now = new Date("2026-12-26T12:00:00.000Z");
    const first = await syncTelefonchyCalls({
      admin,
      token: "test-token",
      serviceId: "test-service",
      now,
      fetchImpl,
    });

    expect(first).toEqual({ ok: true, fetched: 3, inserted: 2, updated: 1, pages: 2 });
    expect(requests).toHaveLength(2);
    const firstUrl = new URL(requests[0]);
    expect(firstUrl.searchParams.get("service_id")).toBe("test-service");
    expect(firstUrl.searchParams.get("date_from")).toBe("1405/09/21 00:00");
    expect(firstUrl.searchParams.get("date_to")).toBe("1405/10/05 23:59");

    const newest = admin.tables.call_logs.find((row) => row.call_id === "1798277316.272451");
    expect(newest).toMatchObject({
      phone: "09121234567",
      matched_customer_id: "cust-1",
      employee_id: "emp-1",
      file_id: "4i1E-6b7cdb34-02e4-4329-98b9-645ed49253ee",
      received_at: "2026-12-26T09:28:41.000Z",
    });
    const incoming = admin.tables.call_logs.find((row) => row.call_id === "2222222222.2");
    expect(incoming).toMatchObject({
      phone: "09121234567",
      matched_customer_id: "cust-1",
      employee_id: "emp-1",
      file_id: null,
    });
    expect(admin.tables.call_reports).toEqual([
      { call_id: "1111111111.1", file_id: "4i1E-updated-file" },
      { call_id: "1798277316.272451", file_id: "4i1E-6b7cdb34-02e4-4329-98b9-645ed49253ee" },
    ]);

    const second = await syncTelefonchyCalls({
      admin,
      token: "test-token",
      serviceId: "test-service",
      now,
      fetchImpl,
    });
    expect(second).toEqual({ ok: true, fetched: 3, inserted: 0, updated: 0, pages: 2 });
  });

  it("supports legacy data.calls response and root paginator shape", async () => {
    const admin = createFakeAdmin({
      employees: [{ id: "emp-1", extension: "8747" }],
    });
    const requests = [];
    const fetchImpl = async (url) => {
      requests.push(String(url));
      return responseJson({
        status: "Ok",
        data: {
          calls: [apiCall({ call_source: "8747", call_dest: "09121112233" })],
        },
        paginator: { current: 1, total_pages: 1, next: 1 },
      });
    };
    const result = await syncTelefonchyCalls({
      admin,
      token: "t",
      serviceId: "s",
      now: new Date("2026-12-26T12:00:00.000Z"),
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(result.inserted).toBe(1);
    expect(requests).toHaveLength(1);
  });
});
