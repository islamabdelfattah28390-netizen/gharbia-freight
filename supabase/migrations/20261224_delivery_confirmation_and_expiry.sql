-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- صلاحية الطلبات (ساعتان) + تأكيد التسليم من التاجر / الاعتراض + تنضيف القديم
-- شغّل الملف ده بالكامل داخل Supabase Dashboard -> SQL Editor
-- =====================================================================

-- 1) إضافة أعمدة الصلاحية وتأكيد التسليم والاعتراض (آمن للتكرار)
alter table public.shipments
  add column if not exists expires_at timestamptz default (now() + interval '2 hours'),
  add column if not exists driver_delivered_at timestamptz,
  add column if not exists merchant_confirmed_at timestamptz,
  add column if not exists disputed_at timestamptz,
  add column if not exists dispute_reason text;

-- ملء expires_at للطلبات القديمة التي ليس لها قيمة
update public.shipments
set expires_at = created_at + interval '2 hours'
where expires_at is null;

-- 2) تحديث قيد حالات الطلب (CHECK constraint) أياً كان اسمه الحالي
do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'shipments'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format('alter table public.shipments drop constraint %I', c_name);
  end loop;
end $$;

alter table public.shipments
  add constraint shipments_status_check
  check (status in (
    'pending',
    'accepted',
    'in_transit',
    'awaiting_confirmation',
    'completed',
    'disputed',
    'cancelled',
    'expired'
  ));

-- 3) تنضيف الطلبات التجريبية / القديمة المعلّقة لأكتر من ساعتين
update public.shipments
set status = 'expired'
where status = 'pending'
  and created_at < now() - interval '2 hours';

-- 4) Trigger لحماية انتقالات الحالة:
--    - منع قبول طلب منتهي الصلاحية
--    - منع السائق من إقفال الرحلة (completed) لوحده
--    - التاجر فقط يؤكد الاستلام (completed) أو يعترض (disputed)
--    - ملاحظة: خصم العمولة يستمر في التريجر الموجود لديك على status = 'completed'
create or replace function public.enforce_shipment_transitions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  -- الطلبات القديمة/الجديدة: اضبط expires_at عند التغيير لو فاضي
  if new.expires_at is null then
    new.expires_at := coalesce(new.created_at, now()) + interval '2 hours';
  end if;

  -- لو التحديث من مهمة نظام داخلية (pg_cron / service_role بدون auth.uid) اسمح به
  if uid is null then
    if new.status = 'completed' and old.status = 'awaiting_confirmation' then
      new.merchant_confirmed_at := coalesce(new.merchant_confirmed_at, now());
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- pending -> accepted (سائق + غير منتهي الصلاحية)
  if old.status = 'pending' and new.status = 'accepted' then
    if new.driver_id is distinct from uid then
      raise exception 'غير مسموح بقبول الطلب باسم سائق آخر';
    end if;
    if coalesce(old.expires_at, old.created_at + interval '2 hours') < now() then
      raise exception 'الطلب ده انتهت صلاحيته';
    end if;
    return new;
  end if;

  -- pending -> cancelled (التاجر صاحب الطلب فقط)
  if old.status = 'pending' and new.status = 'cancelled' then
    if old.merchant_id is distinct from uid then
      raise exception 'التاجر صاحب الطلب فقط يقدر يلغيه';
    end if;
    return new;
  end if;

  -- accepted -> in_transit (السائق المعيّن فقط)
  if old.status = 'accepted' and new.status = 'in_transit' then
    if old.driver_id is distinct from uid then
      raise exception 'السائق المعيّن فقط يقدر يبدأ الرحلة';
    end if;
    return new;
  end if;

  -- in_transit -> awaiting_confirmation (السائق المعيّن فقط، لا تُخصم عمولة بعد)
  if old.status = 'in_transit' and new.status = 'awaiting_confirmation' then
    if old.driver_id is distinct from uid then
      raise exception 'السائق المعيّن فقط يقدر يسجّل التسليم';
    end if;
    new.driver_delivered_at := now();
    return new;
  end if;

  -- منع السائق من إقفال الرحلة مباشرةً بدون تأكيد التاجر
  if old.status in ('accepted', 'in_transit') and new.status = 'completed' then
    raise exception 'لازم التاجر يأكد الاستلام الأول قبل إقفال الرحلة وخصم العمولة';
  end if;

  -- awaiting_confirmation -> completed (التاجر فقط)
  if old.status = 'awaiting_confirmation' and new.status = 'completed' then
    if old.merchant_id is distinct from uid then
      raise exception 'التاجر صاحب الطلب فقط يقدر يأكد الاستلام';
    end if;
    new.merchant_confirmed_at := now();
    return new;
  end if;

  -- awaiting_confirmation -> disputed (التاجر فقط)
  if old.status = 'awaiting_confirmation' and new.status = 'disputed' then
    if old.merchant_id is distinct from uid then
      raise exception 'التاجر صاحب الطلب فقط يقدر يسجّل اعتراض';
    end if;
    if coalesce(btrim(new.dispute_reason), '') = '' then
      raise exception 'لازم تكتب سبب الاعتراض';
    end if;
    new.disputed_at := now();
    return new;
  end if;

  raise exception 'انتقال الحالة من % إلى % غير مسموح', old.status, new.status;
end;
$$;

drop trigger if exists trg_enforce_shipment_transitions on public.shipments;
create trigger trg_enforce_shipment_transitions
  before update on public.shipments
  for each row
  execute function public.enforce_shipment_transitions();

-- 5) سياسات RLS إضافية تضمن أن:
--    - السائق يقدر يسجّل التسليم (in_transit -> awaiting_confirmation)
--    - التاجر يقدر يأكد الاستلام أو يرفع اعتراض (awaiting_confirmation -> completed / disputed)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'shipments'
      and policyname = 'Drivers mark in_transit shipments awaiting confirmation'
  ) then
    create policy "Drivers mark in_transit shipments awaiting confirmation"
      on public.shipments
      for update
      using (driver_id = auth.uid() and status = 'in_transit')
      with check (driver_id = auth.uid() and status = 'awaiting_confirmation');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'shipments'
      and policyname = 'Merchants confirm or dispute awaiting shipments'
  ) then
    create policy "Merchants confirm or dispute awaiting shipments"
      on public.shipments
      for update
      using (merchant_id = auth.uid() and status = 'awaiting_confirmation')
      with check (merchant_id = auth.uid() and status in ('completed', 'disputed'));
  end if;
end $$;

-- 6) دوال إنهاء صلاحية الطلبات القديمة + التأكيد التلقائي بعد ٢٤ ساعة (لو التاجر مردّش)
create or replace function public.expire_old_shipments()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  update public.shipments
  set status = 'expired'
  where status = 'pending'
    and coalesce(expires_at, created_at + interval '2 hours') < now();
  get diagnostics affected = row_count;
  return affected;
end;
$$;

create or replace function public.auto_confirm_delivered_shipments()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  update public.shipments
  set status = 'completed',
      merchant_confirmed_at = now()
  where status = 'awaiting_confirmation'
    and driver_delivered_at is not null
    and driver_delivered_at < now() - interval '24 hours';
  get diagnostics affected = row_count;
  return affected;
end;
$$;

-- جدولة تلقائية عبر pg_cron إن كان مفعّلاً في المشروع (آمن لو مش مفعّل)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'expire-old-shipments',
      '*/10 * * * *',
      $job$select public.expire_old_shipments();$job$
    );
    perform cron.schedule(
      'auto-confirm-delivered-shipments',
      '0 * * * *',
      $job$select public.auto_confirm_delivered_shipments();$job$
    );
  end if;
end $$;

-- =====================================================================
-- استعلامات مساعدة (اختيارية — شغّلها لوحدها للفحص):
-- =====================================================================
-- أ) عرض تعريف shipments_with_coords عشان تضيف expires_at و dispute_reason في آخر الـ View:
--    select pg_get_viewdef('public.shipments_with_coords'::regclass, true);
--
-- ب) فحص Trigger إنشاء المستخدم (لمعرفة سبب Database error عند التسجيل بأرقام جديدة):
--    select pg_get_functiondef(p.oid)
--    from pg_proc p
--    join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname ilike '%user%';
--
-- ج) فحص قيود جدول profiles (عشان تتأكد هل الخطأ سببه phone unique ولا constraint تاني):
--    select conname, pg_get_constraintdef(oid)
--    from pg_constraint
--    where conrelid = 'public.profiles'::regclass;
