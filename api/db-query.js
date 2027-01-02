// Authenticated data endpoint for the browser compatibility client.
// The frontend sends the same query-builder spec it used with Supabase;
// this executes it against the local MySQL database. Only signed-in,
// active employees may use it; table/column allowlists live in _schema.js.
import { getAdminClient, requireEmployee } from "./_admin.js";
import { getPool, runRpc } from "./_db.js";
import { executeQuery } from "./_query.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const admin = getAdminClient();
    const { callerId } = await requireEmployee(req, admin);
    const { spec, rpc } = req.body || {};
    if (rpc) {
      const result = await runRpc(getPool(), rpc, callerId);
      return res.status(200).json(result);
    }
    if (!spec?.table || !spec?.op) {
      return res.status(400).json({ error: "درخواست نامعتبر است" });
    }
    const result = await executeQuery(getPool(), { ...spec, callerId });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.status || 500).json({
      data: null,
      error: { message: err.message || "خطای سرور", code: err.code === "ER_DUP_ENTRY" ? "23505" : err.code },
    });
  }
}
