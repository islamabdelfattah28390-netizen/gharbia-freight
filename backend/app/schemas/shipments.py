from pydantic import BaseModel, ConfigDict, Field

from app.schemas.pricing import QuoteRequest


class ShipmentCreate(QuoteRequest):
    model_config = ConfigDict(str_strip_whitespace=True)

    pickup_address: str = Field(min_length=3, max_length=200)
    dropoff_address: str = Field(min_length=3, max_length=200)


class ShipmentCreated(BaseModel):
    id: str
    status: str
    distance_km: float
    suggested_price: float