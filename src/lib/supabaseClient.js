// Local database client (cPanel MySQL) with the same interface the panel
// used with Supabase, so no page/component had to change when the database
// moved off Supabase. Queries are sent to POST /api/db/query on this same
// host; login is username/email + password against the local database.
// The export is still named `supabase` to avoid touching every import.

const SESSION_KEY = "evan-local-session";
const listeners = new Set();

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // storage unavailable; session simply will not persist
  }
  for (const cb of listeners) {
    try { cb(session ? "SIGNED_IN" : "SIGNED_OUT", session); } catch { /* noop */ }
  }
}

async function apiPost(path, body) {
  const session = readSession();
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON response */ }
  if (!res.ok) {
    return { data: null, error: { message: json?.error?.message || json?.error || `خطای سرور (${res.status})`, code: json?.error?.code, status: res.status } };
  }
  return json;
}

class QueryBuilder {
  constructor(table) {
    this.spec = { table, op: "select", filters: [], orFilters: [], order: [] };
  }
  select(cols) { this.spec.select = cols || "*"; return this; }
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
    return apiPost("/api/db/query", { spec: this.spec })
      .then((r) => ({ data: r?.data ?? null, error: r?.error ?? null }))
      .catch((err) => ({ data: null, error: { message: err.message } }))
      .then(resolve, reject);
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const supabase = {
  from: (table) => new QueryBuilder(table),

  rpc: async (name) => {
    const r = await apiPost("/api/db/query", { rpc: name });
    return { data: r?.data ?? null, error: r?.error ?? null };
  },

  auth: {
    getSession: async () => ({ data: { session: readSession() }, error: null }),
    getUser: async () => {
      const session = readSession();
      return { data: { user: session?.user || null }, error: null };
    },
    onAuthStateChange: (cb) => {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
    },
    signInWithPassword: async ({ email, username, password }) => {
      const r = await apiPost("/api/auth/login", { email, username, password });
      if (r.error || !r.access_token) {
        return { data: { user: null, session: null }, error: r.error || { message: "ورود ناموفق بود" } };
      }
      const session = { access_token: r.access_token, user: r.user };
      writeSession(session);
      return { data: { user: r.user, session }, error: null };
    },
    signOut: async () => {
      writeSession(null);
      return { error: null };
    },
    updateUser: async ({ password }) => {
      const r = await apiPost("/api/auth/login", { newPassword: password });
      return { data: { user: readSession()?.user || null }, error: r.error || null };
    },
  },

  storage: {
    from: (bucket) => ({
      upload: async (path, file) => {
        try {
          const dataBase64 = await fileToBase64(file);
          const r = await apiPost("/api/storage/upload", { bucket, path, dataBase64 });
          return { data: r.error ? null : { path }, error: r.error || null };
        } catch (err) {
          return { data: null, error: { message: err.message } };
        }
      },
      getPublicUrl: (path) => ({
        data: { publicUrl: `/uploads/${bucket}/${String(path).replace(/^\/+/, "")}` },
      }),
      createSignedUrl: async (path) => ({
        data: { signedUrl: `/uploads/${bucket}/${String(path).replace(/^\/+/, "")}` },
        error: null,
      }),
    }),
  },
};
