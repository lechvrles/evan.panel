-- ثبت پرونده (پروژه): نام، موقعیت مکانی، مرحله ساخت و افراد مرتبط از لیست مشتریان
-- این فایل را یک بار در Supabase → SQL Editor اجرا کنید. فقط جدول جدید می‌سازد و به داده‌های قبلی دست نمی‌زند.

BEGIN;

CREATE TABLE IF NOT EXISTS public.project_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text,
  construction_stage text,
  created_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- افراد مرتبط با هر پرونده (ارتباط چند به چند با مشتری‌ها)
CREATE TABLE IF NOT EXISTS public.project_file_members (
  project_file_id uuid NOT NULL REFERENCES public.project_files(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_file_id, customer_id)
);

CREATE INDEX IF NOT EXISTS project_files_created_at_idx
  ON public.project_files (created_at DESC);
CREATE INDEX IF NOT EXISTS project_file_members_customer_idx
  ON public.project_file_members (customer_id);

ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_file_members ENABLE ROW LEVEL SECURITY;

-- همه‌ی کارمندان ثبت‌شده پرونده‌ها را ببینند و پرونده ثبت کنند
DROP POLICY IF EXISTS "employees can read project files" ON public.project_files;
CREATE POLICY "employees can read project files"
  ON public.project_files FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = auth.uid()));

DROP POLICY IF EXISTS "employees can create project files" ON public.project_files;
CREATE POLICY "employees can create project files"
  ON public.project_files FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = auth.uid()));

-- ویرایش/حذف فقط برای سازنده‌ی پرونده یا ادمین
DROP POLICY IF EXISTS "owner or admin can update project files" ON public.project_files;
CREATE POLICY "owner or admin can update project files"
  ON public.project_files FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin())
  WITH CHECK (created_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "owner or admin can delete project files" ON public.project_files;
CREATE POLICY "owner or admin can delete project files"
  ON public.project_files FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "employees can read project file members" ON public.project_file_members;
CREATE POLICY "employees can read project file members"
  ON public.project_file_members FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = auth.uid()));

DROP POLICY IF EXISTS "employees can add project file members" ON public.project_file_members;
CREATE POLICY "employees can add project file members"
  ON public.project_file_members FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = auth.uid()));

DROP POLICY IF EXISTS "owner or admin can remove project file members" ON public.project_file_members;
CREATE POLICY "owner or admin can remove project file members"
  ON public.project_file_members FOR DELETE TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.project_files f
      WHERE f.id = project_file_id AND f.created_by = auth.uid()
    )
  );

COMMIT;
