"""نماذج طلب ورد تحليل رسالة التاجر بالذكاء الاصطناعي."""
from pydantic import BaseModel, Field

from app.schemas.pricing import VehicleType


class ParseShipmentRequest(BaseModel):
    text: str = Field(min_length=3, max_length=600)


class ParsedShipmentResponse(BaseModel):
    pickup_area: str | None = None
    dropoff_area: str | None = None
    pickup_address: str | None = None
    dropoff_address: str | None = None
    vehicle_type: VehicleType | None = None
    cargo_weight_kg: int | None = Field(default=None, gt=0)
    needs_loaders: bool = False
    summary_ar: str
