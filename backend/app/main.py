from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import ai, pricing, shipments
from app.core.config import settings
from app.services.osrm import RoutingError


def _origins() -> list[str]:
    # نشيل أي "/" في الآخر لأن المتصفح بيبعت الـ Origin من غيره
    return [o.strip().rstrip("/") for o in settings.cors_origins.split(",") if o.strip()]


app = FastAPI(title="Gharbia Freight API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RoutingError)
async def routing_error_handler(_: Request, exc: RoutingError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


# GET و HEAD: خدمات المراقبة المجانية أحياناً بتستخدم HEAD
@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"status": "ok"}


app.include_router(pricing.router)
app.include_router(shipments.router)
app.include_router(ai.router)