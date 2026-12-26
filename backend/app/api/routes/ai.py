import asyncio

from fastapi import APIRouter, Depends, HTTPException

from app.core.auth import CurrentUser, current_user
from app.schemas.ai import ParseShipmentRequest, ParsedShipmentResponse
from app.services.ai_parser import AIParserError, parse_merchant_message

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post("/parse-shipment", response_model=ParsedShipmentResponse)
async def parse_shipment(
    req: ParseShipmentRequest,
    user: CurrentUser = Depends(current_user),
):
    """يحوّل رسالة التاجر بالعامية المصرية إلى بيانات شحنة منظمة لملء الخريطة والنموذج."""
    if user.role != "merchant":
        raise HTTPException(403, "الخدمة دي للتجار بس")

    try:
        return await asyncio.to_thread(parse_merchant_message, req.text)
    except AIParserError as exc:
        raise HTTPException(exc.status_code, exc.message) from None
