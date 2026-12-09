"""حدود محافظة الغربية (خط العرض lat / خط الطول lon)."""
LAT_MIN, LAT_MAX = 30.58, 31.18
LON_MIN, LON_MAX = 30.78, 31.32


def in_gharbia(lat: float, lon: float) -> bool:
    return LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX