// Local login: username or email + password checked against
// employees.password_hash in the cPanel database. No Supabase involved.
import { getPool, signToken, verifyPassword, hashPassword, verifyToken } from "./_db.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const pool = getPool();
    const { username, email, password, newPassword } = req.body || {};

    // Change own password (Profile page): Bearer token + newPassword.
    if (newPassword) {
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const payload = verifyToken(token);
      if (!payload) return res.status(401).json({ error: "نشست نامعتبر است" });
      if (String(newPassword).length < 6) {
        return res.status(400).json({ error: "رمز عبور باید حداقل ۶ کاراکتر باشد" });
      }
      await pool.query("UPDATE employees SET password_hash = ? WHERE id = ?", [
        hashPassword(newPassword),
        payload.sub,
      ]);
      return res.status(200).json({ ok: true });
    }

    const login = String(username || email || "").trim().toLowerCase();
    if (!login || !password) {
      return res.status(400).json({ error: "نام کاربری و رمز عبور الزامی است" });
    }
    // Accept plain username, internal email (username@evan-crm.internal)
    // or the employee's real email.
    const bareUsername = login.split("@")[0];
    const [rows] = await pool.query(
      `SELECT id, username, email, password_hash, full_name, role, status
         FROM employees
        WHERE LOWER(username) = ? OR LOWER(email) = ?
        LIMIT 1`,
      [bareUsername, login]
    );
    const emp = rows[0];
    if (!emp || !verifyPassword(password, emp.password_hash)) {
      return res.status(401).json({ error: "نام کاربری یا رمز عبور نامعتبر است" });
    }
    if (emp.status === "inactive") {
      return res.status(403).json({ error: "این حساب غیرفعال است" });
    }
    const accessToken = signToken(emp);
    return res.status(200).json({
      ok: true,
      access_token: accessToken,
      user: { id: emp.id, email: emp.email, username: emp.username },
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
