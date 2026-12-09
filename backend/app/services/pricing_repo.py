"""قراءة أسعار النولون من جدول pricing_config (مع كاش ونسخة احتياطية)."""
import json
import logging
import time
from pathlib import Path

import httpx

from app.core.config import settings

log = logging.getLogger("pricing")
LOCAL_FILE = Path(__file__).resolve().parents[2] / "pricing_config.json"

_cache: dict = {"expires": 0.0, "data": None, "source": ""}


async def _from_supabase() -> dict:
    if not settings.supabase_url or not settings.supabase_service_key:
        raise RuntimeError("إعدادات Supabase ناقصة")
    headers = {
        "apikey": settings.supabase_service_key,
        "Authorization": f"Bearer {settings.supabase_service_key}",
    }
    async with httpx.AsyncClient(timeout=6.0) as client:
        resp = await client.get(
            f"{settings.supabase_url}/rest/v1/pricing_config",
            params={"select": "*"},
            headers=headers,
        )
    resp.raise_for_status()
    rows = resp.json()
    if not rows:
        raise RuntimeError("جدول pricing_config فاضي")
    return {
        r["vehicle_type"]: {
            "base_fare": float(r["base_fare"]),
            "per_km": float(r["per_km"]),
            "min_fare": float(r["min_fare"]),
            "loaders_fee": float(r["loaders_fee"]),
            "max_load_kg": int(r["max_load_kg"]),
        }
        for r in rows
    }


def _from_local_file() -> dict:
    return json.loads(LOCAL_FILE.read_text(encoding="utf-8"))


async def get_pricing() -> tuple[dict, str]:
    now = time.monotonic()
    if _cache["data"] and now < _cache["expires"]:
        return _cache["data"], _cache["source"]
    try:
        data, source, ttl = await _from_supabase(), "supabase", settings.pricing_cache_seconds
    except Exception as exc:  # noqa: BLE001
        log.warning("تعذّر القراءة من Supabase (%s) — استخدام الملف المحلي", exc)
        data, source, ttl = _from_local_file(), "local_file", 30  # نعيد المحاولة بعد 30 ثانية
    _cache.update(data=data, source=source, expires=now + ttl)
    return data, source