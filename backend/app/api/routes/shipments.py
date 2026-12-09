import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import CurrentUser, current_user
from app.core.config import settings
from app.schemas.pricing import Point
from app.schemas.shipments import ShipmentCreate, ShipmentCreated
from app.services.osrm import get_route
from app.services.pricing import calculate_price
from app.services.pricing_repo import get_pricing

router = APIRouter(prefix="/api", tags=["shipments"])
log = logging.getLogger("shipments")


def _ewkt(p: Point) -> str:
    # PostGIS: الترتيب (lon lat)
    return f"SRID=4326;POINT({p.lon} {p.lat})"


@router.post("/shipments", response_model=ShipmentCreated, status_code=201)
async def create_shipment(req: ShipmentCreate, user: CurrentUser = Depends(current_user)):
    """التاجر يطلب عربية: السيرفر يعيد حساب المسافة والسعر بنفسه ثم يحفظ الشحنة."""
    if user.role != "merchant":
        raise HTTPException(403, "الطلب ده للتجار بس")

    pricing, _ = await get_pricing()
    cfg = pricing.get(req.vehicle_type.value)
    if cfg is None:
        raise HTTPException(404, "نوع العربية ده مش موجود في جدول الأسعار")
    if req.cargo_weight_kg and req.cargo_weight_kg > cfg["max_load_kg"]:
        raise HTTPException(
            422,
            f"الوزن أكبر من حمولة العربية (الحد الأقصى {cfg['max_load_kg']} كجم)، اختار عربية أكبر",
        )

    route = await get_route(req.pickup, req.dropoff)
    price = calculate_price(cfg, route.distance_km, req.cargo_weight_kg, req.needs_loaders)

    row = {
        "merchant_id": user.id,
        "vehicle_type": req.vehicle_type.value,
        "pickup_address": req.pickup_address,
        "dropoff_address": req.dropoff_address,
        "pickup_location": _ewkt(req.pickup),
        "dropoff_location": _ewkt(req.dropoff),
        "distance_km": route.distance_km,
        "cargo_weight_kg": req.cargo_weight_kg,
        "needs_loaders": req.needs_loaders,
        "suggested_price": price.total,
        "status": "pending",
    }
    headers = {
        "apikey": settings.supabase_service_key,
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{settings.supabase_url}/rest/v1/shipments", json=row, headers=headers
            )
    except httpx.HTTPError:
        raise HTTPException(503, "مش قادر أحفظ الطلب دلوقتي، جرّب بعد شوية") from None

    if resp.status_code >= 400:
        log.error("فشل حفظ الشحنة: %s %s", resp.status_code, resp.text)
        raise HTTPException(500, "حصل خطأ وإحنا بنحفظ الطلب")

    saved = resp.json()[0]
    return ShipmentCreated(
        id=saved["id"],
        status=saved["status"],
        distance_km=float(saved["distance_km"]),
        suggested_price=float(saved["suggested_price"]),
    )