import { SHIPMENT_TTL_MS } from '../config/gharbia'
import type { Shipment, ShipmentStatus, WalletTxType } from '../types/db'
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
  awaiting_confirmation: 'في انتظار تأكيد التاجر',
  completed: 'تم التسليم والتأكيد',
  disputed: 'اعتراض — تحت مراجعة الإدارة',
  cancelled: 'تم إلغاء الطلب',
  expired: 'انتهت صلاحية الطلب',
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

/** موعد انتهاء صلاحية الطلب المعلّق (ساعتان من الإنشاء افتراضياً) */
export function getShipmentExpiryMs(s: Pick<Shipment, 'created_at' | 'expires_at'>): number {
  if (s.expires_at) return new Date(s.expires_at).getTime()
  return new Date(s.created_at).getTime() + SHIPMENT_TTL_MS
}

export function isShipmentExpired(
  s: Pick<Shipment, 'status' | 'created_at' | 'expires_at'>,
  nowMs = Date.now(),
): boolean {
  return s.status === 'pending' && nowMs >= getShipmentExpiryMs(s)
}

export function expiryCountdown(
  s: Pick<Shipment, 'created_at' | 'expires_at'>,
  nowMs = Date.now(),
): string {
  const diffMin = Math.max(0, Math.ceil((getShipmentExpiryMs(s) - nowMs) / 60000))
  if (diffMin <= 0) return 'انتهت صلاحية الطلب'
  if (diffMin < 60) return `متبقي ${num(diffMin, 0)} دقيقة`
  const h = Math.floor(diffMin / 60)
  const m = diffMin % 60
  if (m === 0) return `متبقي ${h === 1 ? 'ساعة' : `${num(h, 0)} ساعة`}`
  return `متبقي ${h === 1 ? 'ساعة' : `${num(h, 0)} ساعة`} و${num(m, 0)} دقيقة`
}

/** تحويل الأرقام العربية والفارسية إلى إنجليزية وتنظيف المسافات والشرطات وكود الدولة +20 */
export function normalizeEgyptPhone(raw: string): string {
  const western = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-()]+/g, '')
  if (western.startsWith('+20')) return `0${western.slice(3)}`
  if (western.startsWith('0020')) return `0${western.slice(4)}`
  if (western.startsWith('20') && western.length === 12) return `0${western.slice(2)}`
  return western
}

const EGYPT_PHONE_RE = /^01[0125][0-9]{8}$/
const REPEATED_SUFFIX_RE = /^01[0125](\d)\1{7}$/
const OBVIOUS_FAKE_SUFFIXES = new Set([
  '12345678',
  '87654321',
  '01234567',
  '76543210',
  '11223344',
  '00112233',
])

export function isValidEgyptPhone(raw: string): boolean {
  return EGYPT_PHONE_RE.test(normalizeEgyptPhone(raw))
}

export function validateEgyptPhone(normalized: string): string | null {
  if (!EGYPT_PHONE_RE.test(normalized)) {
    return 'أدخل رقم موبايل مصري صحيح مكون من 11 رقماً يبدأ بـ 010 أو 011 أو 012 أو 015'
  }
  const suffix = normalized.slice(3)
  if (REPEATED_SUFFIX_RE.test(normalized) || OBVIOUS_FAKE_SUFFIXES.has(suffix)) {
    return 'الرقم ده باين إنه غير حقيقي — اكتب رقم موبايلك الفعلي عشان السائق أو التاجر يعرف يتواصل معاك'
  }
  return null
}

export function whatsappLink(phone: string, text?: string): string {
  const cleaned = normalizeEgyptPhone(phone)
  const intl = cleaned.startsWith('0') ? `2${cleaned}` : cleaned
  const base = `https://wa.me/${intl}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}
