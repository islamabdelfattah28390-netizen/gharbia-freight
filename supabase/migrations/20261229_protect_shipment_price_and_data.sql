-- =====================================================================
-- نقلة الذكي (Gharbia Freight)
-- حماية أسعار الشحنات، المسافات، البيانات الحساسة، ومنع التلاعب بالتسعير
-- =====================================================================

-- 1) دالة وتريجر لحماية بيانات الشحنة الحساسة ضد أي تعديل غير مصرح به
create or replace function public.guard_shipment_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- السماح بنظام النظام الداخلي (cron أو service_role بدون auth.uid)
  if auth.uid() is null then
    return new;
  end if;

  -- منع التلاعب بالأسعار أو المسافات أو تفاصيل الموقع الأساسية أو التاجر بعد الإنشاء
  if new.suggested_price is distinct from old.suggested_price then
    raise exception 'غير مسموح بتعديل سعر الشحنة بعد إنشائها';
  end if;

  if new.distance_km is distinct from old.distance_km then
    raise exception 'غير مسموح بتعديل مسافة الشحنة';
  end if;

  if new.merchant_id is distinct from old.merchant_id then
    raise exception 'غير مسموح بتغيير تاجر الشحنة';
  end if;

  if new.vehicle_type is distinct from old.vehicle_type then
    raise exception 'غير مسموح بتغيير نوع المركبة المطلوبة للشحنة';
  end if;

  if new.cargo_weight_kg is distinct from old.cargo_weight_kg then
    raise exception 'غير مسموح بتعديل وزنیات الشحنة';
  end if;

  if new.needs_loaders is distinct from old.needs_loaders then
    raise exception 'غير مسموح بتعديل متطلبات العمال';
  end if;

  if new.pickup_address is distinct from old.pickup_address
     or new.dropoff_address is distinct from old.dropoff_address
     or new.pickup_area is distinct from old.pickup_area
     or new.dropoff_area is distinct from old.dropoff_area
     or new.pickup_lat is distinct from old.pickup_lat
     or new.pickup_lng is distinct from old.pickup_lng
     or new.dropoff_lat is distinct from old.dropoff_lat
     or new.dropoff_lng is distinct from old.dropoff_lng then
    raise exception 'غير مسموح بتعديل عناوين أو إداثيات التحميل والتفريغ بعد إنشاء الطلب';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_shipment_update on public.shipments;
create trigger trg_guard_shipment_update
  before update on public.shipments
  for each row
  execute function public.guard_shipment_update();


-- 2) دالة وتريجر للتحقق من سلامة البيانات والحد الأدنى للأسعار عند إنشاء طلب جديد (INSERT)
create or replace function public.guard_shipment_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  min_price numeric;
begin
  -- التحقق من وجود المسافة والسعر بشكل موجب
  if coalesce(new.distance_km, 0) <= 0 then
    raise exception 'مسافة الرحلة غير صالحة أو غير مسجلة';
  end if;

  if coalesce(new.suggested_price, 0) <= 0 then
    raise exception 'سعر الشحنة غير صالح';
  end if;

  -- تحديد الحد الأدنى حسب نوع المركبة في محافظة الغربية
  -- tricycle: الحد الأدنى 30 جنيه
  -- quarter_truck: الحد الأدنى 60 جنيه
  -- jumbo: الحد الأدنى 100 جنيه
  -- heavy: الحد الأدنى 150 جنيه
  case new.vehicle_type
    when 'tricycle' then min_price := 30;
    when 'quarter_truck' then min_price := 60;
    when 'jumbo' then min_price := 100;
    when 'heavy' then min_price := 150;
    else min_price := 30;
  end case;

  if new.suggested_price < min_price then
    raise exception 'سعر الشحنة أقل من الحد الأدنى المسموح به لهذه الفئة (%)', min_price;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_shipment_insert on public.shipments;
create trigger trg_guard_shipment_insert
  before insert on public.shipments
  for each row
  execute function public.guard_shipment_insert();
