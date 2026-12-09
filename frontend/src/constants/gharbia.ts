import type { VehicleType } from '../types/pricing'

// المركز الافتراضي: مدينة طنطا [lat, lon]
export const GHARBIA_CENTER: [number, number] = [30.7865, 31.0004]

// حدود محافظة الغربية: [الجنوب الغربي] إلى [الشمال الشرقي] بترتيب [lat, lon]
export const GHARBIA_BOUNDS: [[number, number], [number, number]] = [
  [30.58, 30.78],
  [31.18, 31.32],
]

export function inGharbia(lat: number, lon: number): boolean {
  const [[latMin, lonMin], [latMax, lonMax]] = GHARBIA_BOUNDS
  return lat >= latMin && lat <= latMax && lon >= lonMin && lon <= lonMax
}

export const VEHICLES: { type: VehicleType; label: string; hint: string; maxKg: number }[] = [
  { type: 'tricycle', label: 'تروسيكل', hint: 'شحنات خفيفة وطرود', maxKg: 400 },
  { type: 'quarter_truck', label: 'ربع نقل / دبابه', hint: 'بضائع متوسطة وأجهزة', maxKg: 1500 },
  { type: 'jumbo', label: 'جامبو / نصف نقل', hint: 'حمولات كبيرة وجملة', maxKg: 4000 },
]
