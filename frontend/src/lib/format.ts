import type { ShipmentStatus, WalletTxType } from '../types/db'
import type { VehicleType } from '../types/pricing'

export const num = (n: number, digits = 2) =>
  n.toLocaleString('ar-EG', { maximumFractionDigits: digits })

/** مبلغ بعلامة سالب صريحة (استخدمه داخل عنصر dir="ltr") */
export const money = (n: number) => `${n < 0 ? '-' : ''}${num(Math.abs(n))}`

export const VEHICLE_LABEL: Record<VehicleType, string> = {
  tricycle: 'تروسيكل',
  quarter_truck: 'ربع نقل / دبابه',
  jumbo: 'جامبو / نصف نقل',
}

export const STATUS_LABEL: Record<ShipmentStatus, string> = {
  pending: 'في انتظار سائق',
  accepted: 'تم قبول الطلب',
  in_transit: 'في الطريق',
  completed: 'تم التسليم',
  cancelled: 'تم إلغاء الطلب',
}

export const TX_LABEL: Record<WalletTxType, string> = {
  welcome_bonus: 'رصيد ترحيبي',
  commission: 'عمولة التطبيق',
  topup: 'شحن رصيد',
  adjustment: 'تعديل من الإدارة',
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'دلوقتي'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `من ${num(minutes, 0)} دقيقة`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `من ${num(hours, 0)} ساعة`
  return `من ${num(Math.floor(hours / 24), 0)} يوم`
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })
}

export function osmLink(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`
}
