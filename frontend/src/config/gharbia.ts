import type { VehicleType } from '../types/pricing'

export const GHARBIA_CENTER: [number, number] = [30.7865, 31.0004]

export const GHARBIA_BOUNDS: [[number, number], [number, number]] = [
  [30.58, 30.78],
  [31.18, 31.32],
]

export function inGharbia(lat: number, lon: number): boolean {
  const [[latMin, lonMin], [latMax, lonMax]] = GHARBIA_BOUNDS
  return lat >= latMin && lat <= latMax && lon >= lonMin && lon <= lonMax
}

export const SHIPMENT_TTL_HOURS = 2
export const SHIPMENT_TTL_MS = SHIPMENT_TTL_HOURS * 60 * 60 * 1000

export const VEHICLES: { type: VehicleType; label: string; hint: string }[] = [
  { type: 'tricycle', label: 'تروسيكل', hint: 'حمولة حتى ٥٠٠ كجم' },
  { type: 'quarter_truck', label: 'ربع نقل / دبابه', hint: 'حمولة حتى ١٫٥ طن' },
  { type: 'jumbo', label: 'جامبو / نصف نقل', hint: 'حمولة حتى ٤ طن' },
]
