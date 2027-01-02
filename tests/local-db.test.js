import { describe, it, expect, beforeAll } from "vitest";
import { parseSelect, parseOr, executeQuery, QueryBuilder } from "../api/_query.js";
import { hashPassword, verifyPassword, signToken, verifyToken } from "../api/_db.js";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-for-unit-tests";
});

describe("parseSelect", () => {
  it("parses columns and embedded joins", () => {
    const { cols, embeds } = parseSelect(
      "*, creator:created_by(full_name, position), customers(id, first_name)"
    );
    expect(cols).toEqual(["*"]);
    expect(embeds).toHaveLength(2);
    expect(embeds[0]).toMatchObject({ alias: "creator", target: "created_by" });
    expect(embeds[1]).toMatchObject({ alias: "customers", target: "customers" });
  });

  it("parses nested child embeds", () => {
    const { embeds } = parseSelect(
      "*, project_file_members(customer_id, customers(id, first_name))"
    );
    expect(embeds[0].target).toBe("project_file_members");
    expect(embeds[0].inner.embeds[0].target).toBe("customers");
  });
});

describe("parseOr", () => {
  it("parses ilike search and and() groups", () => {
    const nodes = parseOr(
      "and(first_name.ilike.%علی%,last_name.ilike.%رضایی%),phone.ilike.%0912%"
    );
    expect(nodes[0].and).toHaveLength(2);
    expect(nodes[1]).toMatchObject({ col: "phone", op: "ilike", value: "%0912%" });
  });

  it("parses status.is.null,status.neq.done", () => {
    const nodes = parseOr("status.is.null,status.neq.done");
    expect(nodes[0]).toMatchObject({ col: "status", op: "is", value: null });
    expect(nodes[1]).toMatchObject({ col: "status", op: "neq", value: "done" });
  });
});

describe("password hashing + session token", () => {
  it("verifies correct password and rejects wrong one", () => {
    const stored = hashPassword("s3cret-pass");
    expect(stored).not.toContain("s3cret-pass");
    expect(verifyPassword("s3cret-pass", stored)).toBe(true);
    expect(verifyPassword("wrong", stored)).toBe(false);
    expect(verifyPassword("s3cret-pass", null)).toBe(false);
  });

  it("signs and verifies tokens, rejects tampering", () => {
    const token = signToken({ id: "emp-1", username: "arsham", role: "admin" });
    expect(verifyToken(token)?.sub).toBe("emp-1");
    expect(verifyToken(token + "x")).toBeNull();
    expect(verifyToken("garbage")).toBeNull();
  });
});

function fakePool(responses) {
  const calls = [];
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      const next = responses.shift();
      return [next ?? []];
    },
  };
}

describe("executeQuery SQL generation", () => {
  it("builds a filtered, ordered select with embedded join", async () => {
    const pool = fakePool([[{ id: "t1", subject: "x", creator__full_name: "آرشام" }]]);
    const { data, error } = await executeQuery(pool, {
      table: "tasks",
      op: "select",
      select: "*, creator:created_by(full_name)",
      filters: [{ col: "assignee_id", op: "eq", value: "emp-1" }],
      orFilters: ["status.is.null,status.neq.done"],
      order: [{ col: "created_at", ascending: false }],
      limit: 10,
    });
    expect(error).toBeNull();
    expect(pool.calls[0].sql).toContain("LEFT JOIN `employees`");
    expect(pool.calls[0].sql).toContain("t.`assignee_id` = ?");
    expect(pool.calls[0].sql).toContain("t.`status` IS NULL OR t.`status` <> ?");
    expect(data[0].creator).toEqual({ full_name: "آرشام" });
  });

  it("rejects unknown tables and columns", async () => {
    const pool = fakePool([]);
    await expect(
      executeQuery(pool, { table: "users; DROP TABLE", op: "select", select: "*" })
    ).rejects.toThrow();
    await expect(
      executeQuery(pool, {
        table: "customers", op: "select", select: "*",
        filters: [{ col: "password_hash", op: "eq", value: "x" }],
      })
    ).rejects.toThrow();
  });

  it("never returns password_hash", async () => {
    const pool = fakePool([[{ id: "e1", username: "a", password_hash: "scrypt$x$y" }]]);
    const { data } = await executeQuery(pool, {
      table: "employees", op: "select", select: "*",
      filters: [{ col: "id", op: "eq", value: "e1" }], single: true,
    });
    expect(data.password_hash).toBeUndefined();
    expect(data.username).toBe("a");
  });

  it("insert generates uuid and returns selected row", async () => {
    const pool = fakePool([[], [{ id: "c1", first_name: "علی" }]]);
    const qb = new QueryBuilder((spec) => executeQuery(pool, spec), "customers");
    const { data, error } = await qb
      .insert([{ first_name: "علی", phone: "09120000000" }])
      .select("id")
      .single();
    expect(error).toBeNull();
    expect(pool.calls[0].sql).toContain("INSERT INTO `customers`");
    expect(data.id).toBe("c1");
  });

  it("upsert uses ON DUPLICATE KEY UPDATE without clobbering absent keys", async () => {
    const pool = fakePool([[]]);
    const qb = new QueryBuilder((spec) => executeQuery(pool, spec), "call_logs");
    const { error } = await qb.upsert([{ call_id: "123", phone: "0912" }], { onConflict: "call_id" });
    expect(error).toBeNull();
    expect(pool.calls[0].sql).toContain("ON DUPLICATE KEY UPDATE");
    expect(pool.calls[0].sql).not.toContain("`file_id`=VALUES");
  });
});
