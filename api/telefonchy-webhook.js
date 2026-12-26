import { getAdminClient } from "./_admin.js";
import {
  buildCallRow,
  normalizeWebhookBody,
  validFileId,
} from "./_telefonchy.js";

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const raw = { ...(req.query || {}), ...(req.body || {}) };
    console.log("telefonchy webhook:", JSON.stringify(raw));

    const p = normalizeWebhookBody(raw);
    const admin = getAdminClient();
    const callId = p.call_id != null ? String(p.call_id).trim() || null : null;
    const fileId = validFileId(p.file_id);

    // رویداد زنگ‌خوردن را ذخیره نمی‌کنیم؛ رویداد قطع تماس یا همگام‌سازی، تماس کامل را ثبت می‌کند.
    if (p.event === "ringing") {
      return res.status(200).json({ ok: true, skipped: true, reason: "ringing" });
    }

    // رویداد آماده شدن فایل صوتی ترکیبی: فقط شناسه‌ها را روی ردیف موجود اعمال می‌کند.
    if (p.event === "recording.merged.ready") {
      if (callId && fileId) {
        const { error: updateLogError } = await admin
          .from("call_logs")
          .update({ file_id: fileId, raw_payload: raw })
          .eq("call_id", callId);
        if (updateLogError) console.error("call_logs update failed:", updateLogError.message);

        const { error: updateReportError } = await admin
          .from("call_reports")
          .update({ file_id: fileId })
          .eq("call_id", callId)
          .is("file_id", null);
        if (updateReportError) {
          console.error("call_reports update failed:", updateReportError.message);
        } else {
          console.log("✅ file_id applied to call_logs and call_reports:", callId, fileId);
        }
      } else {
        console.warn("recording.merged.ready without valid call_id/file_id");
      }
      return res.status(200).json({ ok: true });
    }

    if (!callId) {
      console.warn("webhook received without call_id/cuid:", raw);
      return res.status(200).json({ ok: true, skipped: true });
    }

    const row = await buildCallRow(
      admin,
      {
        cuid: callId,
        type: p.type,
        call_source: p.call_source,
        call_dest: p.call_dest,
        status: p.status,
        time_talk: p.time_talk,
        file_id: fileId,
        started_at: p.date,
      },
      {},
      { rawPayload: raw }
    );

    if (!row) return res.status(200).json({ ok: true, skipped: true });
    // اگر رویداد فعلی فایل صوتی ندارد، مقدار قبلی file_id پاک نشود.
    if (!fileId) delete row.file_id;

    const { error: upsertError } = await admin
      .from("call_logs")
      .upsert([row], { onConflict: "call_id" });
    if (upsertError) {
      console.error("call_logs upsert failed:", upsertError.message);
      return res.status(500).json({ ok: false, error: upsertError.message });
    }

    if (fileId) {
      const { error: reportError } = await admin
        .from("call_reports")
        .update({ file_id: fileId })
        .eq("call_id", callId)
        .is("file_id", null);
      if (reportError) console.error("call_reports update failed:", reportError.message);
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("telefonchy-webhook error:", err);
    return res.status(500).json({ ok: false, error: String(err?.message || err) });
  }
}
