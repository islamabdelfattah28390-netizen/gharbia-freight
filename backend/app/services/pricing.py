"""معادلة النولون (دالة بسيطة وسهلة الاختبار).

النولون = max( (فتح العداد + المسافة × سعر الكيلو) × معامل الحمولة , الحد الأدنى )
          + أجرة العمال (لو مطلوبين)
ثم التقريب لأعلى لأقرب 5 جنيه.
"""
import math

from app.core.config import settings
from app.schemas.pricing import PriceBreakdown


def calculate_price(
    cfg: dict,
    distance_km: float,
    cargo_weight_kg: int | None,
    needs_loaders: bool,
) -> PriceBreakdown:
    distance_cost = distance_km * cfg["per_km"]

    # معامل الحمولة: كل ما الوزن يقرّب من أقصى حمولة العربية يزيد السعر لحد load_factor_max
    load_factor = 1.0
    if cargo_weight_kg:
        load_factor += settings.load_factor_max * min(cargo_weight_kg / cfg["max_load_kg"], 1.0)

    raw = (cfg["base_fare"] + distance_cost) * load_factor
    minimum_applied = raw < cfg["min_fare"]
    transport = max(raw, cfg["min_fare"])

    loaders_fee = cfg["loaders_fee"] if needs_loaders else 0.0
    total = math.ceil((transport + loaders_fee) / 5) * 5

    return PriceBreakdown(
        base_fare=round(cfg["base_fare"], 2),
        distance_cost=round(distance_cost, 2),
        load_factor=round(load_factor, 3),
        minimum_applied=minimum_applied,
        min_fare=round(cfg["min_fare"], 2),
        loaders_fee=round(loaders_fee, 2),
        total=float(total),
    )