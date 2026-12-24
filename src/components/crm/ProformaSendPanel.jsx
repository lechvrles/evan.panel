import React, { useEffect, useState } from "react";
import { X, Loader2, FileText, Link2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { sendSmsRequest, smsSkipMessage } from "@/lib/smsClient";

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export default function ProformaSendPanel({
  open,
  onClose,
  customerId,
  customerName,
  customerPhone,
}) {
  const [link, setLink] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setLink("");
    setError("");
    setSending(false);
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const value = link.trim();
    if (!value) {
      setError("لینک دانلود پیش‌فاکتور را وارد کنید");
      return;
    }
    if (!isHttpUrl(value)) {
      setError("لینک باید کامل باشد و با http یا https شروع شود");
      return;
    }
    if (value.length > 1000) {
      setError("لینک پیش‌فاکتور بیش از حد طولانی است");
      return;
    }

    setSending(true);
    const res = await sendSmsRequest("/api/sms/proforma", { customerId, link: value });
    setSending(false);

    if (!res.ok) {
      setError(res.error || "ارسال پیامک پیش‌فاکتور ناموفق بود");
      return;
    }
    if (res.skipped) {
      setError(smsSkipMessage(res.skipped, res.message));
      return;
    }

    toast({
      title: "پیامک پیش‌فاکتور ارسال شد",
      description: `متن و لینک دانلود برای ${customerName} پیامک شد.`,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => !sending && onClose()}
      />
      <div className="relative w-full max-w-md max-h-[85vh] overflow-y-auto bg-card rounded-[28px] border border-border shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">ارسال پیش‌فاکتور با پیامک</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-accent grid place-items-center text-muted-foreground"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div className="rounded-2xl bg-accent/50 border border-border px-4 py-3 space-y-1">
            <p className="text-xs text-muted-foreground">گیرنده</p>
            <p className="text-sm font-medium">{customerName || "مشتری"}</p>
            <p className="text-xs text-muted-foreground" dir="ltr">
              {customerPhone ? customerPhone : "شماره موبایل ثبت نشده است"}
            </p>
          </div>

          {!customerPhone && (
            <p className="text-xs text-amber-700">
              برای ارسال پیامک، ابتدا شماره موبایل مشتری را در اطلاعات مشتری ثبت کنید.
            </p>
          )}

          <div className="space-y-1.5">
            <Label>لینک دانلود پیش‌فاکتور</Label>
            <div className="relative">
              <Link2 className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                type="url"
                dir="ltr"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                className="h-11 pr-10 text-left"
                placeholder="https://example.com/proforma.pdf"
                disabled={sending}
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">
              متن پیامک از پترن «پیش‌فاکتور» در پنل ملی‌پیامک خوانده می‌شود و این لینک
              همراه با نام مشتری به آن اضافه می‌شود.
            </p>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="destructive" onClick={onClose} disabled={sending}>
              انصراف
            </Button>
            <Button type="submit" disabled={sending || !customerPhone}>
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Send className="w-4 h-4 ml-2" />
                  ارسال پیامک
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
