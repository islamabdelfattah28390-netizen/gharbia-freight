-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- تأمين أرقام الموبايل المصرية: تنظيف تلقائي + قيد CHECK + فهرس UNIQUE + RPC
-- شغّل الملف ده بالكامل داخل Supabase Dashboard -> SQL Editor
-- =====================================================================

-- 1) دالة لتنظيف رقم الموبايل وتحويل الأرقام العربية/الفارسية لإنجليزية
create or replace function public.normalize_egypt_phone(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text;
begin
  if p_raw is null then
    return null;
  end if;

  -- تحويل الأرقام العربية الهندية (٠-٩) والفارسية (۰-۹) إلى إنجليزية
  v_clean := translate(p_raw, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  -- إزالة المسافات والشرطات والأقواس
  v_clean := regexp_replace(v_clean, '[\s\-()]+', '', 'g');

  if v_clean = '' then
    return null;
  end if;

  -- إزالة كود الدولة المصري لو موجود
  if v_clean like '+20%' then
    v_clean := '0' || substr(v_clean, 4);
  elsif v_clean like '0020%' then
    v_clean := '0' || substr(v_clean, 5);
  elsif v_clean like '20%' and length(v_clean) = 12 then
    v_clean := '0' || substr(v_clean, 3);
  end if;

  return v_clean;
end;
$$;

-- 2) Trigger لتنظيف عمود phone تلقائياً قبل أي INSERT أو UPDATE على profiles
create or replace function public.trg_fn_normalize_profile_phone()
returns trigger
language plpgsql
as $$
begin
  if new.phone is not null then
    new.phone := public.normalize_egypt_phone(new.phone);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_normalize_profile_phone on public.profiles;
create trigger trg_normalize_profile_phone
  before insert or update of phone on public.profiles
  for each row
  execute function public.trg_fn_normalize_profile_phone();

-- 3) تنظيف البيانات القديمة بأمان قبل إضافة CHECK و UNIQUE
do $$
declare
  v_invalid_count integer := 0;
  v_dup_count integer := 0;
begin
  -- تطبيع المسافات والأرقام العربية في السجلات الموجودة
  update public.profiles
  set phone = public.normalize_egypt_phone(phone)
  where phone is not null
    and phone is distinct from public.normalize_egypt_phone(phone);

  -- تفريغ الأرقام القديمة غير المطابقة للصيغة المصرية (بدون حذف أي حساب)
  update public.profiles
  set phone = null
  where phone is not null
    and phone !~ '^01[0125][0-9]{8}$';
  get diagnostics v_invalid_count = row_count;

  -- معالجة أي أرقام مكررة قديمة: نحتفظ بأقدم سجل ونفرّغ الرقم من المكررات الأحدث
  with ranked as (
    select
      ctid,
      row_number() over (partition by phone order by ctid asc) as rn
    from public.profiles
    where phone is not null
  )
  update public.profiles p
  set phone = null
  from ranked r
  where p.ctid = r.ctid
    and r.rn > 1;
  get diagnostics v_dup_count = row_count;

  raise notice 'Phone cleanup done: % invalid cleared, % duplicates cleared', v_invalid_count, v_dup_count;
end $$;

-- 4) قيد CHECK لصيغة رقم الموبايل المصري الصحيح (11 رقماً يبدأ بـ 010 أو 011 أو 012 أو 015)
alter table public.profiles
  drop constraint if exists profiles_phone_egypt_check;

alter table public.profiles
  add constraint profiles_phone_egypt_check
  check (phone is null or phone ~ '^01[0125][0-9]{8}$');

-- 5) فهرس UNIQUE لمنع تسجيل أكثر من حساب بنفس رقم الموبايل
create unique index if not exists idx_profiles_phone_unique
  on public.profiles (phone)
  where phone is not null;

-- 6) RPC عامة وسريعة للتحقق الفوري من توفر الرقم أثناء التسجيل دون كشف أي بيانات
create or replace function public.check_phone_available(p_phone text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_phone text;
begin
  v_phone := public.normalize_egypt_phone(p_phone);
  if v_phone is null or v_phone !~ '^01[0125][0-9]{8}$' then
    return false;
  end if;

  return not exists (
    select 1
    from public.profiles
    where phone = v_phone
  );
end;
$$;

revoke all on function public.check_phone_available(text) from public;
grant execute on function public.check_phone_available(text) to anon, authenticated;
