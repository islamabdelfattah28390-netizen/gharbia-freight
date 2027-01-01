-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- نظام الإدارة (Admin) + طلبات شحن محافظ السائقين (Wallet Top-ups)
-- شغّل الملف ده بالكامل داخل Supabase Dashboard -> SQL Editor
-- =====================================================================
-- ملاحظة: اسم جدول المحافظ الفعلي في المشروع هو public.wallets (وليس driver_wallets)
-- =====================================================================

-- 1) إضافة صلاحية الأدمن لجدول profiles
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

-- دالة مساعدة آمنة (SECURITY DEFINER) لمنع التكرار اللانهائي في سياسات RLS
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select is_admin from public.profiles where id = auth.uid()),
    false
  );
$$;

-- منع أي مستخدم عادي من ترقية نفسه إلى أدمن عبر UPDATE على profiles
create or replace function public.prevent_self_admin_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and new.is_admin is distinct from old.is_admin
     and not public.is_current_user_admin() then
    raise exception 'غير مسموح بتعديل صلاحيات الإدارة';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_self_admin_escalation on public.profiles;
create trigger trg_prevent_self_admin_escalation
  before update on public.profiles
  for each row
  execute function public.prevent_self_admin_escalation();


-- 2) جدول طلبات شحن محافظ السائقين
create table if not exists public.wallet_topups (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric not null check (amount > 0),
  payment_method text not null check (payment_method in ('vodafone_cash', 'instapay')),
  sender_reference text not null check (char_length(btrim(sender_reference)) >= 3),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_wallet_topups_driver_created
  on public.wallet_topups (driver_id, created_at desc);

create index if not exists idx_wallet_topups_status_created
  on public.wallet_topups (status, created_at asc);

alter table public.wallet_topups enable row level security;

-- سياسات RLS على wallet_topups
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wallet_topups'
      and policyname = 'Drivers read own topups'
  ) then
    create policy "Drivers read own topups"
      on public.wallet_topups
      for select
      using (driver_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wallet_topups'
      and policyname = 'Drivers create own pending topups'
  ) then
    create policy "Drivers create own pending topups"
      on public.wallet_topups
      for insert
      with check (
        driver_id = auth.uid()
        and status = 'pending'
        and reviewed_at is null
        and admin_note is null
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wallet_topups'
      and policyname = 'Admins read all topups'
  ) then
    create policy "Admins read all topups"
      on public.wallet_topups
      for select
      using (public.is_current_user_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'wallet_topups'
      and policyname = 'Admins update all topups'
  ) then
    create policy "Admins update all topups"
      on public.wallet_topups
      for update
      using (public.is_current_user_admin())
      with check (public.is_current_user_admin());
  end if;
end $$;


-- 3) سياسات RLS للأدمن على shipments و profiles
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'shipments'
      and policyname = 'Admins read all shipments'
  ) then
    create policy "Admins read all shipments"
      on public.shipments
      for select
      using (public.is_current_user_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'shipments'
      and policyname = 'Admins update all shipments'
  ) then
    create policy "Admins update all shipments"
      on public.shipments
      for update
      using (public.is_current_user_admin())
      with check (public.is_current_user_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'Admins read all profiles'
  ) then
    create policy "Admins read all profiles"
      on public.profiles
      for select
      using (public.is_current_user_admin());
  end if;
end $$;


-- 4) تحديث تريجر انتقالات الشحنات ليسمح للأدمن بحل الاعتراضات (disputed -> completed / cancelled)
create or replace function public.enforce_shipment_transitions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  is_admin boolean := public.is_current_user_admin();
begin
  if new.expires_at is null then
    new.expires_at := coalesce(new.created_at, now()) + interval '2 hours';
  end if;

  -- عمليات النظام الداخلية (pg_cron / service_role)
  if uid is null then
    if new.status = 'completed' and old.status = 'awaiting_confirmation' then
      new.merchant_confirmed_at := coalesce(new.merchant_confirmed_at, now());
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- السماح للأدمن بحل الاعتراضات فقط
  if is_admin and old.status = 'disputed' and new.status in ('completed', 'cancelled') then
    if new.status = 'completed' then
      new.merchant_confirmed_at := coalesce(new.merchant_confirmed_at, now());
    end if;
    return new;
  end if;

  if old.status = 'pending' and new.status = 'accepted' then
    if new.driver_id is distinct from uid then
      raise exception 'غير مسموح بقبول الطلب باسم سائق آخر';
    end if;
    if coalesce(old.expires_at, old.created_at + interval '2 hours') < now() then
      raise exception 'الطلب ده انتهت صلاحيته';
    end if;
    return new;
  end if;

  if old.status = 'pending' and new.status = 'cancelled' then
    if old.merchant_id is distinct from uid then
      raise exception 'التاجر صاحب الطلب فقط يقدر يلغيه';
    end if;
    return new;
  end if;

  if old.status = 'accepted' and new.status = 'in_transit' then
    if old.driver_id is distinct from uid then
      raise exception 'السائق المعيّن فقط يقدر يبدأ الرحلة';
    end if;
    return new;
  end if;

  if old.status = 'in_transit' and new.status = 'awaiting_confirmation' then
    if old.driver_id is distinct from uid then
      raise exception 'السائق المعيّن فقط يقدر يسجّل التسليم';
    end if;
    new.driver_delivered_at := now();
    return new;
  end if;

  if old.status in ('accepted', 'in_transit') and new.status = 'completed' then
    raise exception 'لازم التاجر يأكد الاستلام الأول قبل إقفال الرحلة وخصم العمولة';
  end if;

  if old.status = 'awaiting_confirmation' and new.status = 'completed' then
    if old.merchant_id is distinct from uid then
      raise exception 'التاجر صاحب الطلب فقط يقدر يأكد الاستلام';
    end if;
    new.merchant_confirmed_at := now();
    return new;
  end if;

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


-- 5) RPC: حل الاعتراضات بواسطة الأدمن
create or replace function public.admin_resolve_dispute(
  p_shipment_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shipment public.shipments%rowtype;
  v_new_status text;
begin
  if not public.is_current_user_admin() then
    raise exception 'غير مصرح لك تنفيذ هذا الإجراء (للإدارة فقط)';
  end if;

  if p_action = 'complete' then
    v_new_status := 'completed';
  elsif p_action = 'cancel' then
    v_new_status := 'cancelled';
  else
    raise exception 'إجراء غير صالح — استخدم complete أو cancel';
  end if;

  select * into v_shipment
  from public.shipments
  where id = p_shipment_id
  for update;

  if not found then
    raise exception 'الشحنة غير موجودة';
  end if;

  if v_shipment.status <> 'disputed' then
    raise exception 'الشحنة ليست في حالة اعتراض حالياً';
  end if;

  -- عند complete يعمل تريجر خصم العمولة تلقائياً على status = 'completed'
  update public.shipments
  set status = v_new_status,
      merchant_confirmed_at = case
        when v_new_status = 'completed' then coalesce(merchant_confirmed_at, now())
        else merchant_confirmed_at
      end
  where id = p_shipment_id;

  return jsonb_build_object(
    'id', p_shipment_id,
    'status', v_new_status
  );
end;
$$;

revoke all on function public.admin_resolve_dispute(uuid, text) from public;
grant execute on function public.admin_resolve_dispute(uuid, text) to authenticated;


-- 6) RPC: مراجعة طلبات شحن المحافظ بواسطة الأدمن (مع قفل صف المحفظة لمنع السباق)
create or replace function public.admin_review_topup(
  p_topup_id uuid,
  p_approve boolean,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_topup public.wallet_topups%rowtype;
  v_balance numeric;
  v_new_balance numeric;
  v_method_label text;
  v_note text;
begin
  if not public.is_current_user_admin() then
    raise exception 'غير مصرح لك تنفيذ هذا الإجراء (للإدارة فقط)';
  end if;

  select * into v_topup
  from public.wallet_topups
  where id = p_topup_id
  for update;

  if not found then
    raise exception 'طلب الشحن غير موجود';
  end if;

  if v_topup.status <> 'pending' then
    raise exception 'تمت مراجعة طلب الشحن ده بالفعل';
  end if;

  v_note := nullif(btrim(coalesce(p_note, '')), '');

  if not p_approve then
    update public.wallet_topups
    set status = 'rejected',
        admin_note = v_note,
        reviewed_at = now()
    where id = p_topup_id;

    return jsonb_build_object(
      'id', p_topup_id,
      'status', 'rejected'
    );
  end if;

  -- إنشاء المحفظة تلقائياً لو مش موجودة ثم قفلها أثناء التحديث
  insert into public.wallets (driver_id, balance)
  values (v_topup.driver_id, 0)
  on conflict (driver_id) do nothing;

  select balance into v_balance
  from public.wallets
  where driver_id = v_topup.driver_id
  for update;

  v_new_balance := v_balance + v_topup.amount;

  update public.wallets
  set balance = v_new_balance
  where driver_id = v_topup.driver_id;

  v_method_label := case v_topup.payment_method
    when 'vodafone_cash' then 'فودافون كاش'
    when 'instapay' then 'إنستاباي'
    else v_topup.payment_method
  end;

  insert into public.wallet_transactions (
    driver_id,
    type,
    amount,
    balance_after,
    note
  ) values (
    v_topup.driver_id,
    'topup',
    v_topup.amount,
    v_new_balance,
    coalesce(v_note, format('شحن محفظة عبر %s — مرجع: %s', v_method_label, v_topup.sender_reference))
  );

  update public.wallet_topups
  set status = 'approved',
      admin_note = v_note,
      reviewed_at = now()
  where id = p_topup_id;

  return jsonb_build_object(
    'id', p_topup_id,
    'status', 'approved',
    'balance_after', v_new_balance
  );
end;
$$;

revoke all on function public.admin_review_topup(uuid, boolean, text) from public;
grant execute on function public.admin_review_topup(uuid, boolean, text) to authenticated;

-- تفعيل Realtime لجدول wallet_topups (اختياري وآمن)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'wallet_topups'
     ) then
    alter publication supabase_realtime add table public.wallet_topups;
  end if;
end $$;

-- =====================================================================
-- لترقية حسابك إلى أدمن، بدّل الإيميل وشغّل السطر ده لوحده:
-- update public.profiles
-- set is_admin = true
-- where id = (select id from auth.users where email = 'your-email@example.com');
--
-- تنبيه مهم: لو دالة guard_shipment_update() عندك بتمنع تغيير status من disputed
-- إلى completed أو cancelled، تأكد من السماح بالانتقالين دول لما يكون:
--   public.is_current_user_admin() = true
-- =====================================================================
