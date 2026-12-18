import { useState } from 'react'
import { useShipments } from '../../hooks/useShipments'
import { VEHICLE_LABEL, num, osmLink, timeAgo } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import StatusBadge from './StatusBadge'

export default function MyShipments({ userId }: { userId: string }) {
  const { shipments, people, vehicles, loading, error, refresh } = useShipments(userId)
  const [actionError, setActionError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<string | null>(null)

    async function cancel(id: string) {
    if (!window.confirm('متأكد إنك عايز تلغي الطلب ده؟')) return
    setActionError(null)
    setCancelling(id)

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
        console.error('Cancel shipment returned 0 rows:', { id, userId })
        setActionError('غير مسموح بإلغاء الطلب ده (ممكن يكون سائق قبله بالفعل)')
      } else {
        await refresh()
      }
    } catch (networkErr) {
      console.error('Cancel shipment network failure:', networkErr)
      setActionError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
    } finally {
      setCancelling(null)
    }
  }


  if (loading) return <p className="p-6 text-center text-slate-500">جاري تحميل طلباتك…</p>

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h2 className="text-xl font-bold">طلباتي</h2>

      {(error || actionError) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
          {error ?? actionError}
        </div>
      )}

      {shipments.length === 0 && (
        <p className="rounded-xl bg-white p-6 text-center text-slate-500">
          لسه معملتش أي طلب. ارجع لتبويب «طلب جديد» وحدد الرحلة على الخريطة.
        </p>
      )}

      {shipments.map((s) => {
        const driver = s.driver_id ? people[s.driver_id] : undefined
        const car = s.vehicle_id ? vehicles[s.vehicle_id] : undefined
        const cancelled = s.status === 'cancelled'

        return (
          <div
            key={s.id}
            className={`space-y-3 rounded-2xl bg-white p-4 shadow-sm ${cancelled ? 'opacity-60' : ''}`}
          >
            <div className="flex items-center justify-between">
              <StatusBadge status={s.status} />
              <span className="text-xs text-slate-500">{timeAgo(s.created_at)}</span>
            </div>

            <div className="space-y-1 text-sm">
              <div>
                <span className="font-bold text-green-700">من: </span>
                {s.pickup_address}
                <a
                  href={osmLink(s.pickup_lat, s.pickup_lon)}
                  target="_blank"
                  rel="noreferrer"
                  className="ms-2 text-xs text-sky-700 underline"
                >
                  الخريطة
                </a>
              </div>
              <div>
                <span className="font-bold text-red-700">إلى: </span>
                {s.dropoff_address}
                <a
                  href={osmLink(s.dropoff_lat, s.dropoff_lon)}
                  target="_blank"
                  rel="noreferrer"
                  className="ms-2 text-xs text-sky-700 underline"
                >
                  الخريطة
                </a>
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
                <div className="flex items-center justify-between">
                  <span>
                    السائق: <b>{driver.full_name}</b>
                  </span>
                  {driver.phone && (
                    <a href={`tel:${driver.phone}`} className="font-bold text-sky-700 underline">
                      {driver.phone}
                    </a>
                  )}
                </div>
                {car && (
                  <div className="text-slate-700">
                    العربية: {VEHICLE_LABEL[car.vehicle_type]} — لوحة رقم <b>{car.plate_number}</b>
                  </div>
                )}
              </div>
            )}

            {s.status === 'pending' && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={cancelling === s.id}
                  onClick={() => void cancel(s.id)}
                  className="w-full rounded-xl border-2 border-red-200 p-2.5 font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {cancelling === s.id ? 'لحظة…' : 'إلغاء الطلب'}
                </button>
                <p className="text-center text-xs text-slate-500">
                  تقدر تلغي الطلب طول ما مفيش سائق قبله
                </p>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}