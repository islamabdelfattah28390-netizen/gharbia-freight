-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- تنظيف التريجر القديم المكرر على جدول public.shipments
-- يحافظ على:
--   - trg_protect_shipment_sensitive_columns (حماية الأسعار والبيانات)
--   - trg_validate_shipment_on_insert (التحقق عند إنشاء الشحنة)
--   - trg_enforce_shipment_transitions (سير العمل وحل الاعتراضات)
--   - أي تريجر لخصم العمولة / المحفظة (wallets / wallet_transactions / commission)
--   - أي تريجر لمزامنة حالة المركبة (vehicles)
-- شغّل الملف ده داخل Supabase Dashboard -> SQL Editor
-- =====================================================================

-- 1) حذف التريجر القديم المكرر بالاسم المعروف (إن وُجد)
drop trigger if exists trg_shipments_guard on public.shipments;

-- 2) فحص آمن وحذف أي تريجر قديم آخر مكرر لحراسة التعديل (مثل guard_shipment_update)
--    مع حماية تامة لأي تريجر يخص العمولة أو المحافظ أو مزامنة المركبات أو الإشعارات
do $$
declare
  rec record;
  v_src text;
  v_keep_triggers text[] := array[
    'trg_protect_shipment_sensitive_columns',
    'trg_validate_shipment_on_insert',
    'trg_enforce_shipment_transitions'
  ];
begin
  for rec in
    select
      t.tgname,
      p.proname,
      pg_get_functiondef(p.oid) as func_def
    from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'shipments'
      and not t.tgisinternal
      and not (t.tgname = any(v_keep_triggers))
  loop
    v_src := lower(coalesce(rec.func_def, ''));

    -- لا نلمس أبداً أي تريجر يخص العمولة أو المحفظة أو مزامنة المركبة أو الإشعارات
    if v_src ~ '(wallet|commission|vehicles|notify|http_post|pg_net)'
       or lower(rec.tgname) ~ '(wallet|commission|vehicle|notify|push|webhook)' then
      raise notice 'Keeping essential trigger: % (function: %)', rec.tgname, rec.proname;
      continue;
    end if;

    -- حذف أي تريجر قديم مكرر لحراسة تعديل الشحنة
    if lower(rec.tgname) ~ 'guard'
       or lower(rec.proname) ~ 'guard'
       or v_src ~ '(cannot modify|not allowed to update|invalid status transition|cannot change price|غير مسموح بتعديل)' then
      execute format('drop trigger if exists %I on public.shipments', rec.tgname);
      raise notice 'Dropped duplicate legacy trigger: % (function: %)', rec.tgname, rec.proname;
    else
      raise notice 'Skipped unrecognized trigger (review manually): % (function: %)', rec.tgname, rec.proname;
    end if;
  end loop;
end $$;

-- 3) عرض التريجرات المتبقية النشطة على public.shipments للتأكيد
select
  t.tgname as trigger_name,
  p.proname as function_name,
  t.tgenabled as enabled_flag
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'shipments'
  and not t.tgisinternal
order by t.tgname;
