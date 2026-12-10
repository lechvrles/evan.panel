import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Mail } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function PersonalEmailPrompt() {
  const { employee, refreshEmployee } = useAuth();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // هر بار که Home مونت شود، اگر ایمیل خالی باشد دوباره نمایش داده می‌شود
  const open = !!employee && !employee.personal_email && !dismissed;

  const handleSave = async (e) => {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError("فرمت ایمیل صحیح نیست");
      return;
    }
    setSaving(true);
    setError("");
    const { error: err } = await supabase
      .from("employees")
      .update({ personal_email: value })
      .eq("id", employee.id);
    setSaving(false);
    if (err) {
      setError(err.message || "ذخیره ایمیل ناموفق بود");
      return;
    }
    await refreshEmployee();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && setDismissed(true)}>
      <DialogContent dir="rtl" className="max-w-md rounded-[28px]">
        <form onSubmit={handleSave} className="space-y-4">
          <DialogHeader className="text-right sm:text-right">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 grid place-items-center mb-2">
              <Mail className="w-5 h-5" />
            </div>
            <DialogTitle>ایمیل شخصی ثبت نشده است</DialogTitle>
            <DialogDescription>
              برای دریافت یادآوری وظایف، ایمیل شخصی خود را وارد کنید.
            </DialogDescription>
          </DialogHeader>

          <Input
            type="email"
            dir="ltr"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="h-11 text-left"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}

          <DialogFooter className="gap-2 sm:space-x-0 sm:justify-start">
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "ذخیره"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => navigate("/profile")}>
              رفتن به پروفایل
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDismissed(true)}>
              بعداً
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
