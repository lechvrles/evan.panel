import { createClient } from "@supabase/supabase-js";
export function getAdminClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    const missing = [];
    if (!url) missing.push("SUPABASE_URL یا VITE_SUPABASE_URL");
    if (!serviceKey) missing.push("SUPABASE_SERVICE_ROLE_KEY");
    throw new Error(`متغیر محیطی تنظیم نشده است: ${missing.join("، ")}`);
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireAdmin(req, admin) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) {
    const err = new Error("توکن احراز هویت ارسال نشده است");
    err.status = 401;
    throw err;
  }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  console.error(
    `[auth] getUser failed: status=${userError?.status ?? "-"} name=${userError?.name ?? "-"} message=${userError?.message ?? "no user"}`
  );
  if (userError || !userData?.user) {
    const err = new Error("نشست نامعتبر است");
    err.status = 401;
    throw err;
  }

  const { data: emp, error: empError } = await admin
    .from("employees")
    .select("id, role, status")
    .eq("id", userData.user.id)
    .single();

  if (empError || !emp || emp.role !== "admin") {
    const err = new Error("فقط ادمین به این بخش دسترسی دارد");
    err.status = 403;
    throw err;
  }
  if (emp.status === "inactive") {
    const err = new Error("این حساب غیرفعال است");
    err.status = 403;
    throw err;
  }

  return { callerId: userData.user.id };
}

export async function requireEmployee(req, admin) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) {
    const err = new Error("توکن احراز هویت ارسال نشده است");
    err.status = 401;
    throw err;
  }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  console.error(
    `[auth] getUser failed: status=${userError?.status ?? "-"} name=${userError?.name ?? "-"} message=${userError?.message ?? "no user"}`
  );
  if (userError || !userData?.user) {
    const err = new Error("نشست نامعتبر است");
    err.status = 401;
    throw err;
  }

  const { data: emp, error: empError } = await admin
    .from("employees")
    .select("id, status, role, full_name")
    .eq("id", userData.user.id)
    .single();

  if (empError || !emp) {
    const err = new Error("کارمند یافت نشد");
    err.status = 403;
    throw err;
  }
  if (emp.status === "inactive") {
    const err = new Error("این حساب غیرفعال است");
    err.status = 403;
    throw err;
  }

  return { callerId: userData.user.id, callerRole: emp.role, callerName: emp.full_name };
}
