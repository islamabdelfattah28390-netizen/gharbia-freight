from fastapi import APIRouter, HTTPException

from app.schemas.pricing import QuoteRequest, QuoteResponse, RouteRequest, RouteResult
from app.services.osrm import get_route
from app.services.pricing import calculate_price
from app.services.pricing_repo import get_pricing

router = APIRouter(prefix="/api", tags=["pricing"])


@router.post("/distance", response_model=RouteResult)
async def distance(req: RouteRequest):
    """المسافة والوقت الفعليين بالسيارة بين نقطتين."""
    return await get_route(req.pickup, req.dropoff)


@router.post("/quote", response_model=QuoteResponse)
async def quote(req: QuoteRequest):
    """المسافة + النولون التقديري."""
    pricing, source = await get_pricing()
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
    return QuoteResponse(
        vehicle_type=req.vehicle_type, route=route, price=price, pricing_source=source
    )


@router.get("/pricing-config")
async def pricing_config():
    """الأسعار الحالية (للعرض في الواجهة)."""
    pricing, source = await get_pricing()
    return {"source": source, "pricing": pricing}