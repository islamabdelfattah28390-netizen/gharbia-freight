"""نماذج الطلب والرد."""
from enum import Enum

from pydantic import BaseModel, Field, model_validator

from app.core.geo import in_gharbia


class VehicleType(str, Enum):
    tricycle = "tricycle"            # تروسيكل
    quarter_truck = "quarter_truck"  # ربع نقل / دبابه
    jumbo = "jumbo"                  # جامبو / نصف نقل


class Point(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)

    @model_validator(mode="after")
    def _inside_gharbia(self):
        if not in_gharbia(self.lat, self.lon):
            raise ValueError("الموقع خارج حدود محافظة الغربية")
        return self


class RouteRequest(BaseModel):
    pickup: Point
    dropoff: Point


class RouteResult(BaseModel):
    distance_km: float
    duration_min: float


class QuoteRequest(RouteRequest):
    vehicle_type: VehicleType
    cargo_weight_kg: int | None = Field(default=None, gt=0)
    needs_loaders: bool = False


class PriceBreakdown(BaseModel):
    base_fare: float        # فتح العداد
    distance_cost: float    # المسافة × سعر الكيلو
    load_factor: float      # معامل الحمولة (1.0 = بدون زيادة)
    minimum_applied: bool   # هل اتطبق الحد الأدنى؟
    min_fare: float
    loaders_fee: float      # أجرة العمال (0 لو مش مطلوبين)
    total: float            # الإجمالي النهائي (مقرّب لأقرب 5 جنيه)


class QuoteResponse(BaseModel):
    vehicle_type: VehicleType
    route: RouteResult
    price: PriceBreakdown
    pricing_source: str     # supabase أو local_file