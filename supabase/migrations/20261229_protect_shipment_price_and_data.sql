-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- تأمين السعر وبيانات الشحنة الحساسة (BEFORE INSERT & BEFORE UPDATE)
-- شغّل الملف ده بالكامل داخل Supabase Dashboard -> SQL Editor
-- =====================================================================
-- ملاحظة مهمة عن أسماء الأعمدة الفعلية في قاعدة البيانات (من كود التطبيق):
--   - السعر: suggested_price (وليس price)
--   - المواقع: pickup_location / dropoff_location (PostGIS EWKT)
--   - المحافظ: wallets (وليس driver_wallets)
--   - التعريفة المعتمدة في الواجهة الحية (frontend/src/lib/api.ts):
--       tricycle:      base=45,  per_km=8,  min_fare=70,  max_kg=500,  loaders=120
--       quarter_truck: base=110, per_km=15, min_fare=180, max_kg=1500, loaders=120
--       jumbo:         base=240, per_km=26, min_fare=400, max_kg=4000, loaders=120
--     (تنبيه: ملف backend/pricing_config.json فيه أرقام أعلى قديمة — راجع توحيدهم لاحقاً)
-- =====================================================================

-- 1) دالة BEFORE UPDATE: منع تعديل أي عمود حساس حتى لو لم تتغير حالة الشحنة (status)
--    تعمل بجانب guard_shipment_update() بدون حذفها أو التعارض معها.
--    استخدام to_jsonb() يضمن حماية جميع الأعمدة الحساسة أياً كان اسمها
--    (suggested_price / price / pickup_location / pickup_lat / ...) بدون أي أخطاء.
create or replace function public.protect_shipment_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  -- الأعمدة الوحيدة المسموح بتعديلها أثناء سير العمل
  allowed_workflow_cols text[] := array[
    'driver_id',
    'vehicle_id',
    'status',
    'updated_at',
    'driver_delivered_at',
    'merchant_confirmed_at',
    'disputed_at',
    'dispute_reason',
    'expires_at'
  ];
begin
  -- السماح بتعديلات النظام الداخلية فقط (SQL Editor / service_role / pg_cron)
  if uid is null then
    return new;
  end if;

  -- مقارنة الصف القديم والجديد بعد استثناء أعمدة سير العمل المسموحة فقط:
  -- أي تغيير في suggested_price أو distance_km أو merchant_id أو العناوين أو المواقع
  -- أو vehicle_type أو cargo_weight_kg أو needs_loaders أو أي عمود آخر سيُرفض فوراً
  -- حتى لو لم تتغير حالة الشحنة (status)!
  if (to_jsonb(old) - allowed_workflow_cols) is distinct from (to_jsonb(new) - allowed_workflow_cols) then
    raise exception 'غير مسموح بتعديل سعر الشحنة أو بياناتها الأساسية بعد إنشائها';
  end if;

  -- منع تغيير السائق أو المركبة بعد التعيين (تعيين driver_id/vehicle_id مسموح فقط من NULL عند قبول الطلب)
  if old.driver_id is not null and new.driver_id is distinct from old.driver_id then
    raise exception 'غير مسموح بتغيير السائق المعيّن للشحنة';
  end if;

  if old.vehicle_id is not null and new.vehicle_id is distinct from old.vehicle_id then
    raise exception 'غير مسموح بتغيير المركبة المعيّنة للشحنة';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_shipment_sensitive_columns on public.shipments;
create trigger trg_protect_shipment_sensitive_columns
  before update on public.shipments
  for each row
  execute function public.protect_shipment_sensitive_columns();


-- 2) دالة BEFORE INSERT: التحقق من منطقية السعر والمسافة ونوع المركبة قبل إنشاء أي شحنة
create or replace function public.validate_shipment_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_base numeric;
  v_per_km numeric;
  v_min_fare numeric;
  v_max_kg integer;
  v_loaders_fee numeric := 120;
  v_min_expected numeric;
  v_tolerance numeric := 5; -- هامش 5 جنيه فقط لفروقات التقريب
begin
  -- حماية هوية صاحب الطلب وحالة البداية للمستخدمين المسجّلين
  if uid is not null then
    if new.merchant_id is distinct from uid then
      raise exception 'غير مسموح بإنشاء طلب باسم مستخدم آخر';
    end if;
    if new.status is distinct from 'pending' then
      raise exception 'يجب أن يبدأ كل طلب جديد بحالة في انتظار سائق';
    end if;
    if new.driver_id is not null or new.vehicle_id is not null then
      raise exception 'لا يمكن تعيين سائق أو مركبة أثناء إنشاء الطلب';
    end if;
  end if;

  -- التحقق من المسافة
  if new.distance_km is null or new.distance_km <= 0 then
    raise exception 'المسافة غير صالحة، يجب أن تكون أكبر من صفر';
  end if;
  if new.distance_km > 150 then
    raise exception 'المسافة تتجاوز النطاق المسموح به داخل محافظة الغربية';
  end if;

  -- تحديد التعريفة الأساسية حسب نوع المركبة الفعلي في التطبيق
  case new.vehicle_type
    when 'tricycle' then
      v_base := 45;
      v_per_km := 8;
      v_min_fare := 70;
      v_max_kg := 500;
    when 'quarter_truck' then
      v_base := 110;
      v_per_km := 15;
      v_min_fare := 180;
      v_max_kg := 1500;
    when 'jumbo' then
      v_base := 240;
      v_per_km := 26;
      v_min_fare := 400;
      v_max_kg := 4000;
    else
      raise exception 'نوع المركبة غير صحيح';
  end case;

  -- التحقق من وزن البضاعة (لو محدد)
  if new.cargo_weight_kg is not null then
    if new.cargo_weight_kg <= 0 then
      raise exception 'وزن البضاعة لازم يكون أكبر من صفر';
    end if;
    if new.cargo_weight_kg > v_max_kg then
      raise exception 'وزن البضاعة أكبر من الحد الأقصى لحمولة المركبة المختارة (% كجم)', v_max_kg;
    end if;
  end if;

  -- حساب الحد الأدنى المشروع للتعريفة: max(الحد الأدنى, فتح العداد + المسافة × سعر الكيلو) + العمال
  v_min_expected := greatest(v_min_fare, v_base + round((new.distance_km * v_per_km)::numeric))
    + case when coalesce(new.needs_loaders, false) then v_loaders_fee else 0 end;

  -- التحقق من السعر (suggested_price)
  if new.suggested_price is null or new.suggested_price <= 0 then
    raise exception 'السعر المقترح غير صالح، يجب أن يكون أكبر من صفر';
  end if;

  if new.suggested_price < (v_min_expected - v_tolerance) then
    raise exception 'السعر المقترح (% جنيه) أقل من الحد الأدنى المعتمد للمسافة ونوع المركبة (% جنيه)، حدّث الصفحة وحاول تاني',
      round(new.suggested_price::numeric, 0),
      round(v_min_expected::numeric, 0);
  end if;

  -- ضبط expires_at تلقائياً (ساعتان) لو مش مبعوت
  if new.expires_at is null then
    new.expires_at := now() + interval '2 hours';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_shipment_on_insert on public.shipments;
create trigger trg_validate_shipment_on_insert
  before insert on public.shipments
  for each row
  execute function public.validate_shipment_on_insert();


-- =====================================================================
-- 3) استعلامات فحص سريعة (شغّلها لوحدها للتأكد من التريجرات الحالية):
-- =====================================================================
-- أ) عرض كل التريجرات النشطة على public.shipments (tgenabled = 'O' يعني نشط):
-- select t.tgname, t.tgenabled, pg_get_triggerdef(t.oid)
-- from pg_trigger t
-- join pg_class c on c.oid = t.tgrelid
-- where c.relname = 'shipments' and not t.tgisinternal
-- order by t.tgname;
--
-- ب) مراجعة تعريف guard_shipment_update() الحالية:
-- select pg_get_functiondef(p.oid)
-- from pg_proc p
-- join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'guard_shipment_update';
