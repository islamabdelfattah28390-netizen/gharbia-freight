"""التحقق من هوية المستخدم عبر Supabase Auth (من الـ Bearer token)."""
from dataclasses import dataclass

import httpx
from fastapi import Header, HTTPException

from app.core.config import settings


@dataclass
class CurrentUser:
    id: str
    role: str  # merchant | driver


async def current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "لازم تسجّل دخول الأول")
    token = authorization[7:].strip()

    key = settings.supabase_service_key
    base = settings.supabase_url
    service_headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            who = await client.get(
                f"{base}/auth/v1/user",
                headers={"apikey": key, "Authorization": f"Bearer {token}"},
            )
            if who.status_code != 200:
                raise HTTPException(401, "الجلسة منتهية، سجّل دخول تاني")
            user_id = who.json()["id"]

            prof = await client.get(
                f"{base}/rest/v1/profiles",
                params={"id": f"eq.{user_id}", "select": "id,role"},
                headers=service_headers,
            )
            prof.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "مش قادر أوصل لقاعدة البيانات دلوقتي") from None

    rows = prof.json()
    if not rows:
        raise HTTPException(403, "الحساب ده ملوش ملف شخصي")
    return CurrentUser(id=user_id, role=rows[0]["role"])