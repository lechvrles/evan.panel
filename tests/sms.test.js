import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  SMS_PATTERNS,
  buildVisitSmsArgs,
  formatVisitDateTime,
  getVisitReminderHours,
  normalizeIranMobile,
  sendPatternSms,
} from "../api/_sms.js";
import { runVisitSmsReminders } from "../api/_visit-sms-reminders.js";
import { isValidIranMobile, normalizeMobileInput } from "../src/lib/phone.js";

const ENV_KEYS = [
  "MELIPAYAMAK_API_KEY",
  "MELIPAYAMAK_USERNAME",
  "MELIPAYAMAK_PASSWORD",
  "MELIPAYAMAK_PATTERN_WELCOME",
  "MELIPAYAMAK_PATTERN_VISIT_CUSTOMER",
  "MELIPAYAMAK_PATTERN_VISIT_EXPERT",
  "MELIPAYAMAK_PATTERN_VISIT_REMINDER_CUSTOMER",
  "MELIPAYAMAK_PATTERN_VISIT_REMINDER_EXPERT",
  "MELIPAYAMAK_PATTERN_PROFORMA",
  "VISIT_REMINDER_HOURS",
];

let originalEnv;
beforeEach(() => {
  originalEnv = {};
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
  vi.unstubAllGlobals();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createFakeAdmin(initialVisits) {
  const visits = initialVisits.map((v) => ({ ...v }));
  const logs = [];

  function selectVisits() {
    let rows = visits;
    const builder = {
      select() {
        return builder;
      },
      or(expression) {
        const clauses = expression.split(",").map((c) => c.trim().split("."));
        rows = rows.filter((row) =>
          clauses.some(([col, op, val]) => {
            if (op === "is" && val === "null") return row[col] == null;
            if (op === "neq") return row[col] !== val;
            return false;
          })
        );
        return builder;
      },
      gt(col, value) {
        rows = rows.filter(
          (row) => new Date(row[col]).getTime() > new Date(value).getTime()
        );
        return builder;
      },
      lte(col, value) {
        rows = rows.filter(
          (row) => new Date(row[col]).getTime() <= new Date(value).getTime()
        );
        return builder;
      },
      order(col, { ascending = true } = {}) {
        rows = [...rows].sort((a, b) => {
          const diff = new Date(a[col]).getTime() - new Date(b[col]).getTime();
          return ascending ? diff : -diff;
        });
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return builder;
  }

  function updateVisits(patch) {
    const filters = [];
    const builder = {
      eq(col, value) {
        filters.push((row) => row[col] === value);
        return builder;
      },
      is(col, value) {
        filters.push((row) => (value === null ? row[col] == null : row[col] === value));
        return builder;
      },
      then(resolve, reject) {
        for (const row of visits) {
          if (filters.every((fn) => fn(row))) Object.assign(row, patch);
        }
        return Promise.resolve({ error: null }).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    visits,
    logs,
    from(table) {
      if (table === "visits") {
        return {
          select: () => selectVisits(),
          update: (patch) => updateVisits(patch),
        };
      }
      if (table === "sms_logs") {
        return {
          insert: (entry) => {
            logs.push(...(Array.isArray(entry) ? entry : [entry]));
            return Promise.resolve({ error: null });
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
}

describe("normalizeIranMobile", () => {
  it("accepts common Iranian mobile formats", () => {
    expect(normalizeIranMobile("09123456789")).toBe("09123456789");
    expect(normalizeIranMobile("+98 912 345 6789")).toBe("09123456789");
    expect(normalizeIranMobile("0098-912-345-6789")).toBe("09123456789");
    expect(normalizeIranMobile("989123456789")).toBe("09123456789");
    expect(normalizeIranMobile("9123456789")).toBe("09123456789");
    expect(normalizeIranMobile("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(normalizeIranMobile("٠٩١٢٣٤٥٦٧٨٩")).toBe("09123456789");
  });

  it("rejects invalid numbers", () => {
    expect(normalizeIranMobile("")).toBeNull();
    expect(normalizeIranMobile("0912345678")).toBeNull();
    expect(normalizeIranMobile("02188888888")).toBeNull();
    expect(normalizeIranMobile("091234567890")).toBeNull();
    expect(normalizeIranMobile("not a phone")).toBeNull();
  });
});

describe("client mobile input helper", () => {
  it("normalizes pasted numbers for the input field", () => {
    expect(normalizeMobileInput("+98 912 345 6789")).toBe("09123456789");
    expect(normalizeMobileInput("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(normalizeMobileInput("09123456789999")).toBe("09123456789");
    expect(isValidIranMobile("09123456789")).toBe(true);
    expect(isValidIranMobile("0912345")).toBe(false);
  });
});

describe("visit SMS variables", () => {
  const iso = "2026-12-24T06:30:00.000Z";

  it("formats Tehran date/time in Persian", () => {
    expect(formatVisitDateTime(iso)).toEqual({
      date: "پنجشنبه ۳ دی ۱۴۰۵",
      time: "۱۰:۰۰",
    });
  });

  it("orders customer and expert variables correctly", () => {
    expect(
      buildVisitSmsArgs({
        customerName: "علی رضایی",
        expertName: "سارا محمدی",
        visitAt: iso,
        role: "customer",
      })
    ).toEqual(["علی رضایی", "سارا محمدی", "پنجشنبه ۳ دی ۱۴۰۵", "۱۰:۰۰"]);

    expect(
      buildVisitSmsArgs({
        customerName: "علی رضایی",
        expertName: "سارا محمدی",
        visitAt: iso,
        role: "expert",
      })
    ).toEqual(["سارا محمدی", "علی رضایی", "پنجشنبه ۳ دی ۱۴۰۵", "۱۰:۰۰"]);
  });

  it("uses 3 hours as the default reminder window and accepts a custom value", () => {
    expect(getVisitReminderHours()).toBe(3);
    process.env.VISIT_REMINDER_HOURS = "6";
    expect(getVisitReminderHours()).toBe(6);
    process.env.VISIT_REMINDER_HOURS = "invalid";
    expect(getVisitReminderHours()).toBe(3);
  });
});

describe("sendPatternSms", () => {
  it("skips when credentials or pattern are not configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendPatternSms({
      kind: "welcome",
      to: "09123456789",
      args: ["علی رضایی"],
    });
    expect(result).toMatchObject({
      ok: false,
      skipped: true,
      reason: "not_configured",
    });
    expect(result.error).toContain(SMS_PATTERNS.welcome.env);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends pattern variables to the API-key console endpoint", async () => {
    process.env.MELIPAYAMAK_API_KEY = "test-api-key";
    process.env.MELIPAYAMAK_PATTERN_PROFORMA = "12345";
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ recId: 987654321, status: "ok" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendPatternSms({
      kind: "proforma",
      to: "+98 912 345 6789",
      args: ["علی رضایی", "https://example.com/proforma.pdf"],
    });

    expect(result).toMatchObject({
      ok: true,
      providerId: "987654321",
      patternId: "12345",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://console.melipayamak.com/api/send/shared/test-api-key"
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      bodyId: 12345,
      to: "09123456789",
      args: ["علی رضایی", "https://example.com/proforma.pdf"],
    });
  });

  it("sends pattern variables to the username/password REST endpoint", async () => {
    process.env.MELIPAYAMAK_USERNAME = "evan-user";
    process.env.MELIPAYAMAK_PASSWORD = "evan-pass";
    process.env.MELIPAYAMAK_PATTERN_WELCOME = "9001";
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "1234567890",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendPatternSms({
      kind: "welcome",
      to: "09123456789",
      args: ["علی رضایی"],
    });

    expect(result).toMatchObject({
      ok: true,
      providerId: "1234567890",
      patternId: "9001",
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber"
    );
    expect(JSON.parse(init.body)).toEqual({
      username: "evan-user",
      password: "evan-pass",
      to: "09123456789",
      bodyId: 9001,
      text: "علی رضایی",
    });
  });

  it("turns provider error codes into clear Persian errors", async () => {
    process.env.MELIPAYAMAK_API_KEY = "test-api-key";
    process.env.MELIPAYAMAK_PATTERN_PROFORMA = "12345";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => "-10",
      }))
    );

    const result = await sendPatternSms({
      kind: "proforma",
      to: "09123456789",
      args: ["علی رضایی", "https://example.com/proforma.pdf"],
    });
    expect(result.ok).toBe(false);
    expect(result.code).toBe("-10");
    expect(result.error).toContain("لینک");
  });

  it("skips invalid recipient numbers before calling the provider", async () => {
    process.env.MELIPAYAMAK_API_KEY = "test-api-key";
    process.env.MELIPAYAMAK_PATTERN_PROFORMA = "12345";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendPatternSms({
      kind: "proforma",
      to: "02188888888",
      args: ["علی رضایی", "https://example.com/proforma.pdf"],
    });
    expect(result).toMatchObject({
      ok: false,
      skipped: true,
      reason: "invalid_phone",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("runVisitSmsReminders", () => {
  const now = new Date("2026-12-24T09:00:00.000Z");

  function makeVisits() {
    return [
      {
        id: "due",
        visit_at: "2026-12-24T11:00:00.000Z", // 2 hours from now
        created_at: "2026-12-24T08:00:00.000Z",
        status: "open",
        reminder_customer_sent_at: null,
        reminder_expert_sent_at: null,
        customers: {
          id: "cust-1",
          first_name: "علی",
          last_name: "رضایی",
          phone: "09121111111",
        },
        assignee: { id: "emp-1", full_name: "سارا محمدی", phone: "09122222222" },
      },
      {
        id: "fresh",
        visit_at: "2026-12-24T11:00:00.000Z",
        created_at: "2026-12-24T08:59:00.000Z", // fresh: creation SMS already sent
        status: "open",
        reminder_customer_sent_at: null,
        reminder_expert_sent_at: null,
        customers: {
          id: "cust-2",
          first_name: "رضا",
          last_name: "احمدی",
          phone: "09123333333",
        },
        assignee: { id: "emp-2", full_name: "مینا کریمی", phone: "09124444444" },
      },
      {
        id: "done",
        visit_at: "2026-12-24T10:00:00.000Z",
        created_at: "2026-12-24T07:00:00.000Z",
        status: "done",
        reminder_customer_sent_at: null,
        reminder_expert_sent_at: null,
        customers: {
          id: "cust-3",
          first_name: "نگار",
          last_name: "مرادی",
          phone: "09125555555",
        },
        assignee: { id: "emp-1", full_name: "سارا محمدی", phone: "09122222222" },
      },
      {
        id: "far",
        visit_at: "2026-12-24T14:00:00.000Z", // 5 hours from now
        created_at: "2026-12-24T08:00:00.000Z",
        status: "open",
        reminder_customer_sent_at: null,
        reminder_expert_sent_at: null,
        customers: {
          id: "cust-4",
          first_name: "حسین",
          last_name: "نوری",
          phone: "09126666666",
        },
        assignee: { id: "emp-1", full_name: "سارا محمدی", phone: "09122222222" },
      },
    ];
  }

  beforeEach(() => {
    process.env.MELIPAYAMAK_API_KEY = "test-api-key";
    process.env.MELIPAYAMAK_PATTERN_VISIT_REMINDER_CUSTOMER = "2001";
    process.env.MELIPAYAMAK_PATTERN_VISIT_REMINDER_EXPERT = "2002";
  });

  it("sends once to both customer and expert inside the window and skips done/fresh/far visits", async () => {
    const admin = createFakeAdmin(makeVisits());
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ recId: 555555555, status: "ok" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runVisitSmsReminders(admin, { now });

    expect(result).toMatchObject({ hours: 3, checked: 2, sent: 2, skipped: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const customerBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(customerBody).toEqual({
      bodyId: 2001,
      to: "09121111111",
      args: ["علی رضایی", "سارا محمدی", "پنجشنبه ۳ دی ۱۴۰۵", "۱۴:۳۰"],
    });
    const expertBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(expertBody).toEqual({
      bodyId: 2002,
      to: "09122222222",
      args: ["سارا محمدی", "علی رضایی", "پنجشنبه ۳ دی ۱۴۰۵", "۱۴:۳۰"],
    });

    const due = admin.visits.find((v) => v.id === "due");
    expect(due.reminder_customer_sent_at).toBeTruthy();
    expect(due.reminder_expert_sent_at).toBeTruthy();
    expect(admin.logs).toHaveLength(2);
    expect(admin.logs.map((l) => l.status)).toEqual(["sent", "sent"]);

    // اجرای دوباره نباید پیامک تکراری بفرستد
    const second = await runVisitSmsReminders(admin, { now: new Date(now.getTime() + 60_000) });
    expect(second.sent).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("skips missing mobile numbers and leaves their reminder flag empty", async () => {
    const visits = makeVisits();
    visits[0].assignee = { id: "emp-1", full_name: "سارا محمدی", phone: null };
    const admin = createFakeAdmin(visits);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "999999999",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await runVisitSmsReminders(admin, { now });
    expect(result).toMatchObject({ sent: 1, skipped: 1, failed: 0 });
    const due = admin.visits.find((v) => v.id === "due");
    expect(due.reminder_customer_sent_at).toBeTruthy();
    expect(due.reminder_expert_sent_at).toBeNull();
  });

  it("dry-run reports what would be sent without calling the provider or writing flags", async () => {
    process.env.VISIT_REMINDER_HOURS = "2";
    const admin = createFakeAdmin(makeVisits());
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await runVisitSmsReminders(admin, { now, dryRun: true });
    expect(result).toMatchObject({ hours: 2, sent: 2, skipped: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(admin.logs).toHaveLength(0);
    const due = admin.visits.find((v) => v.id === "due");
    expect(due.reminder_customer_sent_at).toBeNull();
    expect(due.reminder_expert_sent_at).toBeNull();
    expect(result.details.map((d) => d.recipient)).toEqual(["customer", "expert"]);
  });
});
