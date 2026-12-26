import os
import json
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel

load_dotenv()
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

class ShipmentRequest(BaseModel):
    pickup_area: str
    dropoff_area: str
    vehicle_type: str  # tricycle | pickup | jumbo | heavy
    cargo_weight_kg: int | None
    needs_loaders: bool

prompt = """
أنت مساعد ذكي لتطبيق نقل بضائع في محافظة الغربية (مصر).
استخرج بيانات الشحنة من رسالة التاجر التالية بدقة:
- vehicle_type: اختر واحد فقط من (tricycle للتروسيكل، pickup للربع نقل، jumbo للجامبو، heavy للنقل الثقيل).
- cargo_weight_kg: الوزن بالكيلوجرام (مثلاً طن ونص = 1500).
- needs_loaders: true إذا طلب عمال تحميل أو تنزيل، وإلا false.

رسالة التاجر:
"عايز عربية ربع نقل بكرة الصبح تشيل طن ونص أعلاف من ميت حبيش طنطا توديهم المحلة الكبرى ومحتاج عمال تحميل"
"""

response = client.models.generate_content(
    model="gemini-3.5-flash-lite",

    contents=prompt,
    config=types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=ShipmentRequest,
    ),
)

print(json.dumps(json.loads(response.text), ensure_ascii=False, indent=2))
