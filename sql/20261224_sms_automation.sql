-- اتوماسیون پیامک ملی‌پیامک (خوش‌آمد مشتری، قرار بازدید، یادآوری، پیش‌فاکتور)
-- این فایل را یک بار در Supabase → SQL Editor اجرا کنید. فقط ستون/جدول اضافه می‌کند و به داده‌های قبلی دست نمی‌زند.

BEGIN;

-- موبایل کارشناس برای ارسال پیامک قرار بازدید و یادآوری
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS phone text;

-- جلوگیری از ارسال دوباره‌ی پیامک خوش‌آمد برای یک مشتری
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS welcome_sms_sent_at timestamptz;

-- وضعیت ارسال پیامک‌های ثبت قرار و یادآوری برای هر طرف
ALTER TABLE public.visits
  ADD COLUMN IF NOT EXISTS sms_customer_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sms_expert_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_customer_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_expert_sent_at timestamptz;

-- لاگ ارسال‌ها برای عیب‌یابی
CREATE TABLE IF NOT EXISTS public.sms_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  visit_id uuid REFERENCES public.visits(id) ON DELETE SET NULL,
  recipient_type text,
  recipient_phone text,
  pattern_id text,
  status text NOT NULL,
  provider_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sms_logs_created_at_idx
  ON public.sms_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS visits_sms_reminder_idx
  ON public.visits (visit_at)
  WHERE status IS NULL OR status <> 'done';

-- فقط سرور (service_role) به لاگ‌ها دسترسی دارد
ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;

-- ادمین فعال بتواند موبایل، سمت، داخلی، نقش و وضعیت کارمندان دیگر را
-- از صفحه‌ی «مدیریت کارمندان» ویرایش کند. (قبلاً فقط ویرایش رکورد خود مجاز بود.)
DROP POLICY IF EXISTS "admins can update employees" ON public.employees;
CREATE POLICY "admins can update employees"
  ON public.employees
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

COMMIT;
