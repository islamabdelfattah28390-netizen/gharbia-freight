import type { QuoteResponse } from '../../types/pricing'

const num = (n: number, digits = 2) =>
  n.toLocaleString('ar-EG', { maximumFractionDigits: digits })

function fmtDuration(min: number): string {
  if (min < 60) return `${num(Math.round(min), 0)} دقيقة`
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${num(h, 0)} ساعة و${num(m, 0)} دقيقة` : `${num(h, 0)} ساعة`
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-slate-600">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

interface Props {
  hasPoints: boolean
  loading: boolean
  error: string | null
  data: QuoteResponse | null
}

export default function PriceCard({ hasPoints, loading, error, data }: Props) {
  if (!hasPoints) {
    return (
      <div className="rounded-xl bg-slate-50 p-4 text-center text-slate-500">
        حدد نقطتي التحميل والتفريغ على الخريطة وهيظهر لك السعر هنا
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>
    )
  }

  if (!data) {
    return (
      <div className="rounded-xl bg-slate-50 p-4 text-center text-slate-500">
        {loading ? 'بنحسب المسافة والسعر…' : ''}
      </div>
    )
  }

  const { route, price } = data
  const isEstimate = Boolean(data.is_estimate)
  const loadPct = Math.round((price.load_factor - 1) * 100)

  return (
    <div
      className={`rounded-xl border-2 border-emerald-600 bg-emerald-50 p-4 transition ${
        loading ? 'opacity-60' : ''
      }`}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 text-center">
        <div className="rounded-lg bg-white p-2">
          <div className="text-xs text-slate-500">
            {isEstimate ? 'مسافة تقديرية' : 'المسافة بالسيارة'}
          </div>
          <div className="text-lg font-bold">{num(route.distance_km)} كم</div>
        </div>
        <div className="rounded-lg bg-white p-2">
          <div className="text-xs text-slate-500">الوقت التقريبي</div>
          <div className="text-lg font-bold">{fmtDuration(route.duration_min)}</div>
        </div>
      </div>

      <div className="divide-y divide-emerald-100 rounded-lg bg-white px-3">
        <Row label="فتح العداد" value={`${num(price.base_fare)} جنيه`} />
        <Row label="تكلفة المسافة" value={`${num(price.distance_cost)} جنيه`} />
        {loadPct > 0 && <Row label="زيادة الحمولة" value={`+${num(loadPct, 0)}٪`} />}
        {price.minimum_applied && (
          <Row label="تم تطبيق الحد الأدنى للرحلة" value={`${num(price.min_fare)} جنيه`} />
        )}
        {price.loaders_fee > 0 && (
          <Row label="عمال التحميل والتفريغ" value={`${num(price.loaders_fee)} جنيه`} />
        )}
      </div>

      <div className="mt-3 text-center">
        <div className="text-sm text-slate-600">
          {isEstimate ? 'التسعيرة تقديرية' : 'النولون المقترح'}
        </div>
        <div className="text-3xl font-bold text-emerald-700">{num(price.total, 0)} جنيه</div>
        <div className="mt-1 text-xs text-slate-500">
          {isEstimate ? 'التسعيرة تقديرية لعدم توفر مسار الطريق حالياً' : 'السعر مقرّب لأقرب ٥ جنيه'}
        </div>
      </div>
    </div>
  )
}
