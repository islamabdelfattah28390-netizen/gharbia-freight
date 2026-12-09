"""حساب المسافة الفعلية بالسيارة من OSRM (مجاني)."""
import httpx

from app.core.config import settings
from app.schemas.pricing import Point, RouteResult


class RoutingError(Exception):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


async def get_route(pickup: Point, dropoff: Point) -> RouteResult:
    # OSRM يتوقع الترتيب: lon,lat
    coords = f"{pickup.lon},{pickup.lat};{dropoff.lon},{dropoff.lat}"
    url = f"{settings.osrm_base_url}/route/v1/driving/{coords}"
    params = {"overview": "false", "alternatives": "false"}
    headers = {"User-Agent": "gharbia-freight/0.1"}

    data = None
    for _ in range(2):  # محاولتين لو السيرفر تأخر
        try:
            async with httpx.AsyncClient(timeout=settings.osrm_timeout_seconds) as client:
                resp = await client.get(url, params=params, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            break
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError):
            continue

    if data is None:
        raise RoutingError("خدمة حساب المسافة مش متاحة دلوقتي، جرّب بعد شوية")

    if data.get("code") != "Ok" or not data.get("routes"):
        raise RoutingError("مفيش طريق بالسيارة بين النقطتين دول", status_code=404)

    route = data["routes"][0]
    return RouteResult(
        distance_km=round(route["distance"] / 1000, 2),
        duration_min=round(route["duration"] / 60, 1),
    )