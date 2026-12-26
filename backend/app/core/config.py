"""الإعدادات: تُقرأ من ملف .env."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    supabase_url: str = ""
    supabase_service_key: str = ""
    osrm_base_url: str = "https://router.project-osrm.org"
    osrm_timeout_seconds: float = 8.0
    pricing_cache_seconds: int = 300
    cors_origins: str = "http://localhost:5173"
    # أقصى زيادة في السعر لو الحمولة كاملة (0.20 = +20%)
    load_factor_max: float = 0.20
    # إعدادات الذكاء الاصطناعي (Gemini) لاستخراج بيانات الطلب من كلام التاجر
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()