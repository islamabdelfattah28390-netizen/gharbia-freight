import { useEffect, useState } from 'react'
import { useShipments } from '../../hooks/useShipments'
import {
  VEHICLE_LABEL,
  expiryCountdown,
  isShipmentExpired,
  num,
  timeAgo,
  whatsappLink,
} from '../../lib/format'
import { supabase } from '../../lib/supabase'
import type { Shipment } from '../../types/db'
import PhoneBadge from '../common/PhoneBadge'
import StatusBadge from './StatusBadge'

const DISPUTE_PRESETS = ['لم أستلم البضاعة', 'البضاعة ناقصة أو تالفة', 'اختلاف على السعر المتفق عليه']

export default function MyShipments({ userId }: { userId: string }) {
  const { shipments, people, vehicles, loading, error, refresh } = useShipments(userId)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionOk, setActionOk] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [disputeForId, setDisputeForId] = useState<string | null>(null)
  const [disputeReason, setDisputeReason] = useState('')
  const [slow, setSlow] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  // لو التحميل طال، منسيبش المستخدم قاعد على سبينر من غير أي حاجة يعملها
  useEffect(() => {
    if (!loading) {
      setSlow(false)
      return
    }
    const timer = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(timer)
  }, [loading])

  async function cancel(id: string, isExpired: boolean) {
    if (!isExpired && !window.confirm('متأكد إنك عايز تلغي الطلب ده؟')) return
    setActionError(null)
    setActionOk(null)
    setBusyId(id)

    try {
      const { data, error: err } = await supabase
        .from('shipments')
        .update({ status: 'cancelled' })
        .eq('id', id)
        .eq('merchant_id', userId)
        .eq('status', 'pending')
        .select('id')

      if (err) {
        console.error('Cancel shipment error:', err)
        const msg = err.message?.toLowerCase() ?? ''
        if (msg.includes('fetch') || msg.includes('network')) {
          setActionError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
        } else {
          setActionError('غير مسموح بإلغاء الطلب ده دلوقتي')
        }
      } else if (!data || data.length === 0) {
        setActionError('غير مسموح بإلغاء الطلب ده (ممكن يكون سائق قبله بالفعل)')
      } else {
        await refresh()
      }
    } catch (networkErr) {
      console.error('Cancel shipment network failure:', networkErr)
      setActionError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelivery(s: Shipment) {
    if (!window.confirm('متأكد إنك استلمت البضاعة سليمة؟ هيتم إقفال الطلب وخصم عمولة السائق.')) return
    setActionError(null)
    setActionOk(null)
    setBusyId(s.id)

    try {
      const { data, error: err } = await supabase
        .from('shipments')
        .update({ status: 'completed' })
        .eq('id', s.id)
        .eq('merchant_id', userId)
        .eq('status', 'awaiting_confirmation')
        .select('id')

      if (err) {
        console.error('Confirm delivery error:', err)
        setActionError('مقدرناش نأكد الاستلام دلوقتي، جرّب تاني')
      } else if (!data || data.length === 0) {
        setActionError('حالة الطلب اتغيرت، حدّث الصفحة وجرّب تاني')
      } else {
        setActionOk('تم تأكيد الاستلام وإقفال الطلب بنجاح ✓')
        setDisputeForId(null)
        await refresh()
      }
    } catch {
      setActionError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
    } finally {
      setBusyId(null)
    }
  }

  async function submitDispute(s: Shipment) {
    const reason = disputeReason.trim()
    if (reason.length < 3) {
      setActionError('اكتب سبب الاعتراض الأول عشان الإدارة تراجع المشكلة')
      return
    }
    setActionError(null)
    setActionOk(null)
    setBusyId(s.id)

    try {
      const { data, error: err } = await supabase
        .from('shipments')
        .update({ status: 'disputed', dispute_reason: reason })
        .eq('id', s.id)
        .eq('merchant_id', userId)
        .eq('status', 'awaiting_confirmation')
        .select('id')

      if (err) {
        console.error('Submit dispute error:', err)
        setActionError(
          err.code === '23514'
            ? 'لازم تحديث إعدادات قاعدة البيانات الأول لتفعيل تسجيل الاعتراضات'
            : 'مقدرناش نبعت الاعتراض دلوقتي، جرّب تاني',
        )
      } else if (!data || data.length === 0) {
        setActionError('حالة الطلب اتغيرت، حدّث الصفحة وجرّب تاني')
      } else {
        setActionOk('تم تسجيل اعتراضك ومش هتتخصم عمولة قبل مراجعة الإدارة')
        setDisputeForId(null)
        setDisputeReason('')
        await refresh()
      }
    } catch {
      setActionError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 p-6 text-center text-slate-500">
        <p>جاري تحميل طلباتك…</p>
        {slow && (
          <>
            <p className="text-sm text-slate-400">النت بطيء شوية، استنى لحظة…</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-xl border-2 border-emerald-200 px-4 py-2 font-medium text-emerald-700 hover:bg-emerald-50"
            >
              جرّب تاني
            </button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h2 className="text-xl font-bold">طلباتي</h2>

      {actionOk && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
          {actionOk}
        </div>
      )}

      {(error || actionError) && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
          <p>{error ?? actionError}</p>
          {error && (
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-xl border-2 border-red-300 bg-white px-4 py-2 font-medium text-red-700"
            >
              جرّب تاني
            </button>
          )}
        </div>
      )}

      {shipments.length === 0 && !error && (
        <p className="rounded-xl bg-white p-6 text-center text-slate-500">
          لسه معملتش أي طلب. ارجع لتبويب «طلب جديد» وحدد الرحلة على الخريطة.
        </p>
      )}

      {shipments.map((s) => {
        const driver = s.driver_id ? people[s.driver_id] : undefined
        const car = s.vehicle_id ? vehicles[s.vehicle_id] : undefined
        const expired = isShipmentExpired(s, now)
        const effectiveStatus = expired ? 'expired' : s.status
        const dimmed = s.status === 'cancelled' || s.status === 'expired' || expired
        const awaiting = s.status === 'awaiting_confirmation'
        const disputed = s.status === 'disputed'
        const disputeOpen = disputeForId === s.id

        return (
          <div
            key={s.id}
            className={`space-y-3 rounded-2xl bg-white p-4 shadow-sm ${
              awaiting
                ? 'border-2 border-purple-400'
                : disputed
                  ? 'border-2 border-red-300'
                  : dimmed
                    ? 'opacity-65'
                    : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <StatusBadge status={effectiveStatus} />
              <span className="text-xs text-slate-500">{timeAgo(s.created_at)}</span>
            </div>

            <div className="space-y-1 text-sm">
              <div>
                <span className="font-bold text-green-700">من: </span>
                {s.pickup_address}
              </div>
              <div>
                <span className="font-bold text-red-700">إلى: </span>
                {s.dropoff_address}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <span>{VEHICLE_LABEL[s.vehicle_type]}</span>
              {s.distance_km != null && <span>{num(s.distance_km)} كم</span>}
              {s.cargo_weight_kg && <span>{num(s.cargo_weight_kg, 0)} كجم</span>}
              {s.needs_loaders && <span>مع عمال</span>}
              <span className="font-bold text-emerald-700">
                {num(s.suggested_price ?? 0, 0)} جنيه
              </span>
            </div>

            {driver && (
              <div className="space-y-1.5 rounded-xl bg-sky-50 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    السائق: <b>{driver.full_name}</b>
                  </span>
                  {driver.phone && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={`tel:${driver.phone}`} className="font-bold text-sky-700 underline">
                        {driver.phone}
                      </a>
                      <PhoneBadge phone={driver.phone} />
                      <a
                        href={whatsappLink(driver.phone, 'أهلاً، أنا التاجر صاحب طلب الشحنة على نقلة الذكي.')}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        واتساب
                      </a>
                    </div>
                  )}
                </div>
                {car && (
                  <div className="text-slate-700">
                    العربية: {VEHICLE_LABEL[car.vehicle_type]} — لوحة رقم <b>{car.plate_number}</b>
                  </div>
                )}
              </div>
            )}

            {awaiting && (
              <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50 p-3">
                <p className="text-sm text-purple-950">
                  السائق سجّل إنه سلّم الشحنة. لو استلمت البضاعة تمام أكّد الاستلام، ولو فيه مشكلة ابعت
                  اعتراض ومش هتتخصم عمولة قبل المراجعة.
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => void confirmDelivery(s)}
                    className="rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
                  >
                    {busyId === s.id ? 'لحظة…' : 'تأكيد الاستلام'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => {
                      setDisputeForId(disputeOpen ? null : s.id)
                      setActionError(null)
                    }}
                    className="rounded-xl border-2 border-red-300 bg-white p-3 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {disputeOpen ? 'إخفاء نموذج الاعتراض' : 'في مشكلة / اعتراض'}
                  </button>
                </div>

                {disputeOpen && (
                  <div className="space-y-2 border-t border-purple-200 pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {DISPUTE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setDisputeReason(preset)}
                          className="rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id={`dispute-reason-${s.id}`}
                      name="disputeReason"
                      rows={2}
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="اشرح المشكلة باختصار…"
                      className="w-full rounded-xl border-2 border-red-200 bg-white p-2.5 text-sm outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      disabled={busyId === s.id || disputeReason.trim().length < 3}
                      onClick={() => void submitDispute(s)}
                      className="w-full rounded-xl bg-red-600 p-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:bg-slate-300"
                    >
                      {busyId === s.id ? 'جاري الإرسال…' : 'إرسال الاعتراض للإدارة'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {disputed && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <p className="font-bold">تم تسجيل اعتراضك والطلب تحت مراجعة الإدارة</p>
                {s.dispute_reason && <p className="mt-1">السبب: {s.dispute_reason}</p>}
              </div>
            )}

            {s.status === 'pending' && !expired && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void cancel(s.id, false)}
                  className="w-full rounded-xl border-2 border-red-200 p-2.5 font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {busyId === s.id ? 'لحظة…' : 'إلغاء الطلب'}
                </button>
                <p className="text-center text-xs text-slate-500">
                  تقدر تلغي الطلب طول ما مفيش سائق قبله · {expiryCountdown(s, now)}
                </p>
              </div>
            )}

            {expired && (
              <div className="space-y-1.5">
                <p className="text-center text-xs text-slate-600">
                  الطلب ده عدّى عليه أكتر من ساعتين وانتهت صلاحيته، تقدر تعمل طلب جديد.
                </p>
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void cancel(s.id, true)}
                  className="w-full rounded-xl border border-slate-300 p-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busyId === s.id ? 'لحظة…' : 'إزالة من الطلبات النشطة'}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
