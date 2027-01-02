// Local MySQL query engine implementing exactly the Supabase query-builder
// subset evan.panel uses, so the frontend and api/* handlers keep working
// unchanged against the cPanel database instead of Supabase/PostgREST.
//
// Supported: select (columns, *, embedded many-to-one joins
// `employees(full_name)`, aliased `creator:created_by(full_name)`, and
// one-to-many child embeds `project_file_members(customer_id, customers(...))`),
// insert/update/upsert(onConflict)/delete with optional chained .select(),
// eq/neq/gt/gte/lt/lte/in/is/ilike/like/not/match/or(...) filters,
// order/limit/range, single/maybeSingle.
import { randomUUID } from "node:crypto";
import { TABLES, JOIN_FK, CHILD_FK, FK_TABLE } from "./_schema.js";

const IDENT = /^[a-z_][a-z0-9_]*$/i;

function assertTable(table) {
  if (!IDENT.test(table) || !TABLES[table]) {
    throw Object.assign(new Error(`جدول ناشناخته: ${table}`), { status: 400 });
  }
}
function assertColumn(table, col) {
  if (!IDENT.test(col) || !TABLES[table].cols.includes(col)) {
    throw Object.assign(new Error(`ستون ناشناخته: ${table}.${col}`), { status: 400 });
  }
}
const q = (ident) => `\`${ident}\``;

// Values coming from JS: undefined -> skip, Date -> ISO, boolean -> 1/0,
// objects/arrays -> JSON text (for JSON columns), ISO date strings stay.
export function toDbValue(v) {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString().slice(0, 23).replace("T", " ");
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    return v.slice(0, 23).replace("T", " ").replace(/Z$/, "");
  }
  return v;
}

// Rows coming back: strip password_hash always; parse JSON columns that
// mysql2 returned as text; Dates -> ISO strings.
function cleanRow(table, row) {
  if (!row) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "password_hash") continue;
    if (v instanceof Date) out[k] = v.toISOString();
    else if (typeof v === "string" && (TABLES[table]?.json || []).includes(k)) {
      try { out[k] = JSON.parse(v); } catch { out[k] = v; }
    } else out[k] = v;
  }
  return out;
}

// ---- select-string parsing -------------------------------------------------
// "*, creator:created_by(id, full_name), project_file_members(customer_id, customers(id))"
export function parseSelect(select) {
  const cols = [];
  const embeds = [];
  if (!select || select.trim() === "*") return { cols: ["*"], embeds };
  let depth = 0;
  let cur = "";
  const parts = [];
  for (const ch of select) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; }
    else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  for (const raw of parts) {
    const part = raw.trim();
    const m = part.match(/^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)\((.*)\)$/i);
    if (m) {
      const [, alias, target, inner] = m;
      embeds.push({ alias: alias || target, target, inner: parseSelect(inner) });
    } else if (part === "*") cols.push("*");
    else cols.push(part.replace(/\s+/g, ""));
  }
  return { cols, embeds };
}

// ---- filter building -------------------------------------------------------
const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "LIKE", like: "LIKE" };

function filterSql(table, f, params) {
  const { col, op, value } = f;
  assertColumn(table, col);
  const c = `t.${q(col)}`;
  if (op === "is") return value === null ? `${c} IS NULL` : `${c} IS ${value ? "TRUE" : "FALSE"}`;
  if (op === "in") {
    const vals = Array.isArray(value) ? value : [value];
    if (!vals.length) return "1=0";
    params.push(...vals.map(toDbValue));
    return `${c} IN (${vals.map(() => "?").join(",")})`;
  }
  if (op === "not") {
    // .not(col, "is", null)
    if (value?.op === "is" && value?.value === null) return `${c} IS NOT NULL`;
    throw Object.assign(new Error("فیلتر not پشتیبانی نمی‌شود"), { status: 400 });
  }
  if (!OPS[op]) throw Object.assign(new Error(`عملگر ناشناخته: ${op}`), { status: 400 });
  if (value === null && op === "eq") return `${c} IS NULL`;
  if (value === null && op === "neq") return `${c} IS NOT NULL`;
  params.push(toDbValue(value));
  // MySQL LIKE with utf8mb4_*_ci collation is case-insensitive like ilike.
  return `${c} ${OPS[op]} ?`;
}

// PostgREST or() grammar subset: "a.ilike.%x%,and(b.eq.1,c.neq.2),status.is.null"
export function parseOr(expr) {
  const parts = [];
  let depth = 0, cur = "";
  for (const ch of expr) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; }
    else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts.map((p) => {
    p = p.trim();
    const and = p.match(/^and\((.*)\)$/s);
    if (and) return { and: parseOr(and[1]) };
    const m = p.match(/^([a-z_][a-z0-9_]*)\.([a-z]+)\.(.*)$/s);
    if (!m) throw Object.assign(new Error(`فیلتر or نامعتبر: ${p}`), { status: 400 });
    let [, col, op, value] = m;
    if (op === "is") value = value === "null" ? null : value === "true";
    return { col, op, value };
  });
}

function orSql(table, nodes, params) {
  return nodes.map((n) => {
    if (n.and) return `(${n.and.map((x) => filterSql(table, x, params)).join(" AND ")})`;
    return filterSql(table, n, params);
  }).join(" OR ");
}

function whereSql(table, spec, params) {
  const clauses = [];
  for (const f of spec.filters || []) clauses.push(filterSql(table, f, params));
  for (const expr of spec.orFilters || []) clauses.push(`(${orSql(table, parseOr(expr), params)})`);
  return clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
}

// ---- main executor ---------------------------------------------------------
// spec: { table, op: select|insert|update|upsert|delete, select, values,
//         filters, orFilters, order:[{col,ascending}], limit, range:[a,b],
//         single, maybeSingle, onConflict }
export async function executeQuery(pool, spec) {
  const { table } = spec;
  assertTable(table);
  const params = [];

  if (spec.op === "insert" || spec.op === "upsert") {
    const rowsIn = (Array.isArray(spec.values) ? spec.values : [spec.values]).map((r) => ({ ...r }));
    if (!rowsIn.length) return { data: spec.select ? [] : null, error: null };
    for (const row of rowsIn) {
      if (TABLES[table].cols.includes("id") && !row.id) row.id = randomUUID();
      if (table === "customers" && !row.created_by && spec.callerId) row.created_by = spec.callerId;
    }
    const cols = [...new Set(rowsIn.flatMap((r) => Object.keys(r)))].filter((c) => {
      assertColumn(table, c); return true;
    });
    const placeholders = rowsIn.map(() => `(${cols.map(() => "?").join(",")})`).join(",");
    for (const row of rowsIn) for (const c of cols) params.push(toDbValue(row[c]) ?? null);
    let sql = `INSERT INTO ${q(table)} (${cols.map(q).join(",")}) VALUES ${placeholders}`;
    if (spec.op === "upsert") {
      const updates = cols.filter((c) => c !== spec.onConflict && c !== "id")
        .map((c) => `${q(c)}=VALUES(${q(c)})`).join(",");
      if (updates) sql += ` ON DUPLICATE KEY UPDATE ${updates}`;
    }
    await pool.query(sql, params);
    await logActivity(pool, spec, rowsIn);
    if (!spec.select) return { data: null, error: null };
    const ids = rowsIn.map((r) => r.id).filter(Boolean);
    const fetched = ids.length
      ? await executeQuery(pool, { table, op: "select", select: spec.select, filters: [{ col: "id", op: "in", value: ids }] })
      : { data: rowsIn };
    return finish(fetched.data, spec);
  }

  if (spec.op === "update") {
    const entries = Object.entries(spec.values || {}).filter(([, v]) => v !== undefined);
    if (!entries.length) return { data: spec.select ? [] : null, error: null };
    for (const [c] of entries) assertColumn(table, c);
    const setSql = entries.map(([c]) => `t.${q(c)}=?`).join(",");
    params.push(...entries.map(([, v]) => toDbValue(v)));
    const where = whereSql(table, spec, params);
    // Capture ids first when caller chained .select() (PostgREST returns rows).
    let ids = null;
    if (spec.select || table === "customers") {
      const [pre] = await pool.query(`SELECT t.id FROM ${q(table)} t${where}`, params.slice(entries.length));
      ids = pre.map((r) => r.id);
    }
    await pool.query(`UPDATE ${q(table)} t SET ${setSql}${where}`, params);
    if (table === "customers" && spec.callerId && ids?.length) {
      for (const id of ids) {
        await insertActivity(pool, id, spec.callerId, "customer_updated", { fields: entries.map(([c]) => c) });
      }
    }
    if (!spec.select) return { data: null, error: null };
    if (!ids.length) return finish([], spec);
    const fetched = await executeQuery(pool, { table, op: "select", select: spec.select, filters: [{ col: "id", op: "in", value: ids }] });
    return finish(fetched.data, spec);
  }

  if (spec.op === "delete") {
    const where = whereSql(table, spec, params);
    let ids = null;
    let preRows = [];
    if (spec.select || table === "customer_access" || table === "customer_tags") {
      const [pre] = await pool.query(`SELECT t.* FROM ${q(table)} t${where}`, params);
      preRows = pre;
      ids = pre.map((r) => r.id);
    }
    await pool.query(`DELETE t FROM ${q(table)} t${where}`, params);
    if (spec.callerId && (table === "customer_access" || table === "customer_tags")) {
      for (const r of preRows) {
        await insertActivity(pool, r.customer_id, spec.callerId,
          table === "customer_access" ? "access_revoked" : "tag_removed", {});
      }
    }
    if (!spec.select) return { data: null, error: null };
    return finish((ids || []).map((id) => ({ id })), spec);
  }

  // select
  const { cols, embeds } = parseSelect(spec.select);
  const manyToOne = [];
  const oneToMany = [];
  for (const e of embeds) {
    if (!TABLES[e.target] && FK_TABLE[e.target]) { e.fk = e.target; e.target = FK_TABLE[e.target]; }
    assertTable(e.target);
    if (CHILD_FK[`${table}->${e.target}`]) oneToMany.push(e);
    else manyToOne.push(e);
  }
  const selectParts = [];
  if (cols.includes("*")) selectParts.push("t.*");
  else for (const c of cols) { assertColumn(table, c); selectParts.push(`t.${q(c)}`); }
  // Always fetch id + FK columns needed for embeds, strip extras later if needed.
  const extraCols = new Set();
  if (oneToMany.length && !cols.includes("*") && !cols.includes("id")) extraCols.add("id");
  const joins = [];
  manyToOne.forEach((e, i) => {
    const fk = e.fk || JOIN_FK[`${table}->${e.target}`] || guessFk(table, e.target, e.alias);
    if (!fk) throw Object.assign(new Error(`ارتباط ${table} به ${e.target} شناخته نشد`), { status: 400 });
    assertColumn(table, fk);
    if (!cols.includes("*") && !cols.includes(fk)) extraCols.add(fk);
    const a = `j${i}`;
    const innerCols = e.inner.cols.includes("*") ? TABLES[e.target].cols : e.inner.cols;
    for (const c of innerCols) {
      if (c === "password_hash") continue;
      assertColumn(e.target, c);
      selectParts.push(`${a}.${q(c)} AS ${q(`${e.alias}__${c}`)}`);
    }
    joins.push(`LEFT JOIN ${q(e.target)} ${a} ON ${a}.id = t.${q(fk)}`);
    e._fk = fk;
  });
  for (const c of extraCols) selectParts.push(`t.${q(c)} AS ${q(`__extra_${c}`)}`);

  let sql = `SELECT ${selectParts.join(",")} FROM ${q(table)} t ${joins.join(" ")}`;
  sql += whereSql(table, spec, params);
  if (spec.order?.length) {
    const parts = spec.order.map((o) => {
      assertColumn(table, o.col);
      return `t.${q(o.col)} ${o.ascending === false ? "DESC" : "ASC"}`;
    });
    sql += ` ORDER BY ${parts.join(",")}`;
  }
  if (spec.range) sql += ` LIMIT ${Number(spec.range[1]) - Number(spec.range[0]) + 1} OFFSET ${Number(spec.range[0])}`;
  else if (spec.limit) sql += ` LIMIT ${Number(spec.limit)}`;
  else if (spec.single || spec.maybeSingle) sql += " LIMIT 2";

  const [rows] = await pool.query(sql, params);
  let data = rows.map((row) => {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (k.startsWith("__extra_")) { out[k.slice(8)] = v; continue; }
      const sep = k.indexOf("__");
      if (sep > 0 && manyToOne.some((e) => e.alias === k.slice(0, sep))) continue;
      out[k] = v;
    }
    for (const e of manyToOne) {
      const obj = {};
      let any = false;
      for (const [k, v] of Object.entries(row)) {
        if (k.startsWith(`${e.alias}__`)) { obj[k.slice(e.alias.length + 2)] = v; if (v !== null) any = true; }
      }
      out[e.alias] = any ? cleanRow(e.target, obj) : null;
    }
    return cleanRow(table, out);
  });

  // one-to-many child embeds (e.g. project_file_members with nested customers)
  for (const e of oneToMany) {
    const fk = CHILD_FK[`${table}->${e.target}`];
    const parentIds = data.map((r) => r.id).filter(Boolean);
    const childSelect = buildChildSelect(e);
    const childSpec = {
      table: e.target, op: "select", select: childSelect,
      filters: parentIds.length ? [{ col: fk, op: "in", value: parentIds }] : [{ col: fk, op: "eq", value: "__none__" }],
    };
    const { data: children } = await executeQuery(pool, childSpec);
    const byParent = new Map();
    for (const ch of children || []) {
      const key = ch[fk];
      if (!byParent.has(key)) byParent.set(key, []);
      const { [fk]: _drop, ...rest } = ch;
      byParent.get(key).push(rest);
    }
    for (const row of data) row[e.alias] = byParent.get(row.id) || [];
  }

  return finish(data, spec);
}

function buildChildSelect(embed) {
  const fk = CHILD_FK[Object.keys(CHILD_FK).find((k) => k.endsWith(`->${embed.target}`))];
  const cols = embed.inner.cols.includes("*") ? ["*"] : [...new Set([fk, ...embed.inner.cols])];
  const nested = embed.inner.embeds.map((n) => `${n.alias === n.target ? "" : `${n.alias}:`}${n.target}(${n.inner.cols.join(",")})`);
  return [...cols, ...nested].join(",");
}

function guessFk(table, target, alias) {
  // alias:created_by(...) style arrives as target=created_by in PostgREST
  // syntax creator:created_by(...) — handled by caller remapping; here try
  // conventional names.
  const candidates = [`${target.replace(/s$/, "")}_id`, `${alias}_id`, alias];
  return candidates.find((c) => TABLES[table].cols.includes(c)) || null;
}

async function insertActivity(pool, customerId, actorId, action, details) {
  if (!customerId) return;
  try {
    await pool.query(
      "INSERT INTO customer_activities (id, customer_id, actor_id, action, details) VALUES (?,?,?,?,?)",
      [randomUUID(), customerId, actorId || null, action, JSON.stringify(details || {})]
    );
  } catch { /* activity log must never break the main write */ }
}

async function logActivity(pool, spec, rowsIn) {
  if (!spec.callerId || spec.op !== "insert") return;
  const map = {
    customers: ["customer_created", (r) => r.id],
    customer_access: ["access_granted", (r) => r.customer_id],
    customer_tags: ["tag_added", (r) => r.customer_id],
  };
  const entry = map[spec.table];
  if (!entry) return;
  for (const row of rowsIn) await insertActivity(pool, entry[1](row), spec.callerId, entry[0], {});
}

function finish(data, spec) {
  if (spec.single) {
    if (!data?.length) return { data: null, error: { message: "ردیفی یافت نشد", code: "PGRST116" } };
    return { data: data[0], error: null };
  }
  if (spec.maybeSingle) return { data: data?.[0] ?? null, error: null };
  return { data, error: null };
}

// Chainable builder mirroring supabase-js, used server-side (api/_admin.js)
// and serialized by the browser client.
export class QueryBuilder {
  constructor(run, table) {
    this.run = run;
    this.spec = { table, op: "select", filters: [], orFilters: [], order: [] };
  }
  select(cols) {
    if (this.spec.op === "select") this.spec.select = cols || "*";
    else this.spec.select = cols || "*";
    return this;
  }
  insert(values) { this.spec.op = "insert"; this.spec.values = values; return this; }
  upsert(values, opts = {}) {
    this.spec.op = "upsert"; this.spec.values = values; this.spec.onConflict = opts.onConflict;
    return this;
  }
  update(values) { this.spec.op = "update"; this.spec.values = values; return this; }
  delete() { this.spec.op = "delete"; return this; }
  eq(col, v) { this.spec.filters.push({ col, op: "eq", value: v }); return this; }
  neq(col, v) { this.spec.filters.push({ col, op: "neq", value: v }); return this; }
  gt(col, v) { this.spec.filters.push({ col, op: "gt", value: v }); return this; }
  gte(col, v) { this.spec.filters.push({ col, op: "gte", value: v }); return this; }
  lt(col, v) { this.spec.filters.push({ col, op: "lt", value: v }); return this; }
  lte(col, v) { this.spec.filters.push({ col, op: "lte", value: v }); return this; }
  in(col, v) { this.spec.filters.push({ col, op: "in", value: v }); return this; }
  is(col, v) { this.spec.filters.push({ col, op: "is", value: v }); return this; }
  ilike(col, v) { this.spec.filters.push({ col, op: "ilike", value: v }); return this; }
  like(col, v) { this.spec.filters.push({ col, op: "like", value: v }); return this; }
  not(col, op, v) { this.spec.filters.push({ col, op: "not", value: { op, value: v } }); return this; }
  match(obj) { for (const [col, v] of Object.entries(obj)) this.eq(col, v); return this; }
  or(expr) { this.spec.orFilters.push(expr); return this; }
  order(col, opts = {}) { this.spec.order.push({ col, ascending: opts.ascending !== false }); return this; }
  limit(n) { this.spec.limit = n; return this; }
  range(a, b) { this.spec.range = [a, b]; return this; }
  single() { this.spec.single = true; return this; }
  maybeSingle() { this.spec.maybeSingle = true; return this; }
  then(resolve, reject) {
    return Promise.resolve()
      .then(() => this.run(this.spec))
      .then((r) => ({ data: r?.data ?? null, error: r?.error ?? null }))
      .catch((err) => ({ data: null, error: { message: err.message, code: err.code === "ER_DUP_ENTRY" ? "23505" : err.code } }))
      .then(resolve, reject);
  }
}
