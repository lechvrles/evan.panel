// Local file storage replacing Supabase Storage buckets.
// Files land in ./uploads/<bucket>/<path> on the cPanel host and are served
// by server.js under /uploads/... Upload requires a signed-in employee.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAdminClient, requireEmployee } from "./_admin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.join(__dirname, "..", "uploads");
const BUCKETS = ["avatars", "customer-avatars", "customer-files"];

export function safeUploadPath(bucket, filePath) {
  if (!BUCKETS.includes(bucket)) return null;
  const clean = String(filePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.split("/").some((p) => p === ".." || p === ".")) return null;
  const dest = path.join(UPLOADS_DIR, bucket, clean);
  if (!dest.startsWith(path.join(UPLOADS_DIR, bucket))) return null;
  return dest;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const admin = getAdminClient();
    await requireEmployee(req, admin);
    const { bucket, path: filePath, dataBase64 } = req.body || {};
    const dest = safeUploadPath(bucket, filePath);
    if (!dest || !dataBase64) {
      return res.status(400).json({ error: "فایل یا مسیر نامعتبر است" });
    }
    const buffer = Buffer.from(dataBase64, "base64");
    if (buffer.length > 15 * 1024 * 1024) {
      return res.status(413).json({ error: "حجم فایل بیش از حد مجاز است" });
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buffer);
    return res.status(200).json({ ok: true, path: filePath });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || "خطای سرور" });
  }
}
