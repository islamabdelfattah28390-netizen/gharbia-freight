"""تحليل رسالة التاجر بالعامية المصرية باستخدام Gemini لإخراج بيانات الشحنة."""
import json
import logging

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.core.config import settings
from app.schemas.ai import ParsedShipmentResponse
from app.schemas.pricing import VehicleType

log = logging.getLogger("ai_parser")


class AIParserError(Exception):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message
        super().__init__(message)


class _RawShipmentParse(BaseModel):
    pickup_area: str | None = None
    dropoff_area: str | None = None
    pickup_address: str | None = None
    dropoff_address: str | None = None
    vehicle_type: str | None = None  # tricycle | quarter_truck | jumbo
    cargo_weight_kg: int | None = None
    needs_loaders: bool = False
    summary_ar: str = ""


_SYSTEM_INSTRUCTIONS = """أنت مساعد ذكي لتطبيق «نقلة الذكي» لنقل البضائع داخل محافظة الغربية (مصر) فقط.
مراكز محافظة الغربية الرئيسية: طنطا، المحلة الكبرى، كفر الزيات، زفتى، السنطة، قطور، بسيون، سمنود.

استخرج بيانات الشحنة من رسالة التاجر بالعامية المصرية بدقة والتزم بالقواعد التالية:
- pickup_area: اسم القرية أو المدينة لنقطة التحميل للبحث على الخريطة (مثال: "ميت حبيش، طنطا" أو "طنطا"). null لو مش مذكور.
- dropoff_area: اسم القرية أو المدينة لنقطة التفريغ للبحث على الخريطة (مثال: "المحلة الكبرى"). null لو مش مذكور.
- pickup_address: وصف قصير وواضح لمكان التحميل كما ذكره التاجر (أو اسم المنطقة لو مفيش تفاصيل). null لو مش مذكور.
- dropoff_address: وصف قصير وواضح لمكان التفريغ كما ذكره التاجر. null لو مش مذكور.
- vehicle_type: اختر قيمة واحدة فقط من الثلاثة:
  * "tricycle" (تروسيكل / مكنة شحن / حمولة خفيفة حتى 500 كجم)
  * "quarter_truck" (ربع نقل / دبابة / بيك اب / سوزوكي / حمولة حتى 1500 كجم)
  * "jumbo" (جامبو / نصف نقل / نقل كبير / ثقيل / حمولة حتى 4000 كجم)
  * لو التاجر ماذكرش نوع العربية، استنتجها من الوزن لو مذكور، وإلا ارجع null.
- cargo_weight_kg: الوزن بالكيلوجرام كعدد صحيح موجب (مثال: "نص طن" = 500، "طن ونص" = 1500، "اتنين طن" = 2000، "ربع طن" = 250). null لو مش مذكور.
- needs_loaders: true لو طلب عمال تحميل أو تفريغ أو تنزيل أو شيالين، وإلا false.
- summary_ar: جملة قصيرة وودودة بالعامية المصرية تلخص اللي فهمته من الطلب (سطر واحد)."""


def _normalize_vehicle(raw: str | None, weight_kg: int | None) -> VehicleType | None:
    if raw:
        v = raw.strip().lower()
        if v == "tricycle":
            return VehicleType.tricycle
        if v in ("quarter_truck", "pickup"):
            return VehicleType.quarter_truck
        if v in ("jumbo", "heavy"):
            return VehicleType.jumbo
    if weight_kg is not None:
        if weight_kg <= 500:
            return VehicleType.tricycle
        if weight_kg <= 1500:
            return VehicleType.quarter_truck
        return VehicleType.jumbo
    return None


def _clean_text(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


def parse_merchant_message(text: str) -> ParsedShipmentResponse:
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        raise AIParserError(503, "خدمة الذكاء الاصطناعي لسه مش متفعلة على السيرفر")

    prompt = f'{_SYSTEM_INSTRUCTIONS}\n\nرسالة التاجر:\n"{text.strip()}"'

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_RawShipmentParse,
                temperature=0.1,
            ),
        )
        raw_text = response.text or ""
        parsed = _RawShipmentParse.model_validate(json.loads(raw_text))
    except Exception as exc:
        msg = str(exc).lower()
        log.error("Gemini parse failed: %s", exc)
        if "429" in msg or "quota" in msg or "rate" in msg:
            raise AIParserError(429, "عدد الطلبات زاد دلوقتي، استنى دقيقة وجرّب تاني") from None
        raise AIParserError(502, "مقدرتش أفهم الرسالة دلوقتي، جرّب تكتبها بشكل أوضح أو املأ الطلب يدوياً") from None

    weight = parsed.cargo_weight_kg if parsed.cargo_weight_kg and parsed.cargo_weight_kg > 0 else None
    vehicle = _normalize_vehicle(parsed.vehicle_type, weight)
    pickup_area = _clean_text(parsed.pickup_area)
    dropoff_area = _clean_text(parsed.dropoff_area)
    pickup_address = _clean_text(parsed.pickup_address) or pickup_area
    dropoff_address = _clean_text(parsed.dropoff_address) or dropoff_area
    summary = _clean_text(parsed.summary_ar) or "تم استخراج بيانات الطلب بنجاح"

    return ParsedShipmentResponse(
        pickup_area=pickup_area,
        dropoff_area=dropoff_area,
        pickup_address=pickup_address,
        dropoff_address=dropoff_address,
        vehicle_type=vehicle,
        cargo_weight_kg=weight,
        needs_loaders=bool(parsed.needs_loaders),
        summary_ar=summary,
    )
