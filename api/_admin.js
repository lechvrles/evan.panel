// Local-DB replacement for the old Supabase service-role admin client.
// getAdminClient() returns a client with the same .from()/.auth surface the
// api/* handlers already use, backed by the cPanel MySQL database.
import { getDbClient, verifyToken } from "./_db.js";

export function getAdminClient() {
  return getDbClient();
}

function bearerToken(req) {
  const authHeader = req.headers.authorization || "";
  return authHeader.replace(/^Bearer\s+/i, "");
}

async function callerEmployee(req, admin) {
  const token = bearerToken(req);
  if (!token) {
    throw Object.assign(new Error("توکن احراز هویت ارسال نشده است"), { status: 401 });
  }
  const payload = verifyToken(token);
  if (!payload) {
    throw Object.assign(new Error("نشست نامعتبر است"), { status: 401 });
  }
  const { data: emp, error } = await admin
    .from("employees")
    .select("id, status, role, full_name")
    .eq("id", payload.sub)
    .single();
  if (error || !emp) {
    throw Object.assign(new Error("کارمند یافت نشد"), { status: 403 });
  }
  if (emp.status === "inactive") {
    throw Object.assign(new Error("این حساب غیرفعال است"), { status: 403 });
  }
  return emp;
}

export async function requireAdmin(req, admin) {
  const emp = await callerEmployee(req, admin);
  if (emp.role !== "admin") {
    throw Object.assign(new Error("فقط ادمین به این بخش دسترسی دارد"), { status: 403 });
  }
  return { callerId: emp.id };
}

export async function requireEmployee(req, admin) {
  const emp = await callerEmployee(req, admin);
  return { callerId: emp.id, callerRole: emp.role, callerName: emp.full_name };
}
