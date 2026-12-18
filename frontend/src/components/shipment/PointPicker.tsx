import { useState } from 'react'
import { GHARBIA_BOUNDS } from '../../config/gharbia'
import { NOMINATIM_URL } from '../../config/map'
import { nominatimFetch, useAreaName } from '../../lib/geocode'
import type { PickTarget, Point } from '../../types/pricing'

interface ButtonProps {
  active: boolean
  badge: string
  badgeClass: string
  title: string
  point: Point | null
  onClick: () => void
}

function PointButton({ active, badge, badgeClass, title, point, onClick }: ButtonProps) {
  const area = useAreaName(point)

  const coords = point ? `${point.lat.toFixed(4)} ، ${point.lon.toFixed(4)}` : ''
  const subtitle = point
    ? area.loading
      ? 'بنجيب اسم المكان…'
      : (area.name ?? 'مكان غير محدد، كبّر الخريطة')
    : active
      ? 'اضغط على الخريطة للتحديد'
      : 'لم يتم التحديد'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-start transition ${
        active
          ? 'border-emerald-600 bg-emerald-50'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-white ${badgeClass}`}
      >
        {badge}
      </span>
      <span className="min-w-0">
        <span className="block font-bold">{title}</span>
        <span className="block text-sm text-slate-500">{subtitle}</span>
        {point && area.name && (
          <span className="block text-[11px] text-slate-400" dir="ltr">
            {coords}
          </span>
        )}
      </span>
    </button>
  )
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  target: PickTarget
  onTarget: (t: PickTarget) => void
  onSetPoint: (t: PickTarget, p: Point) => void
}

interface SearchHit {
  lat: string
  lon: string
  display_name: string
}

const [[latMin, lonMin], [latMax, lonMax]] = GHARBIA_BOUNDS
const VIEWBOX = `${lonMin},${latMax},${lonMax},${latMin}`

export default function PointPicker({ pickup, dropoff, target, onTarget, onSetPoint }: Props) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)

  async function search() {
    const term = q.trim()
    if (term.length < 2) return
    setSearching(true)
    setSearchError(null)
    setHits(null)
    try {
      const base = NOMINATIM_URL.replace('/reverse', '/search')
      const url = `${base}?format=jsonv2&q=${encodeURIComponent(
        term,
      )}&countrycodes=eg&viewbox=${VIEWBOX}&bounded=1&limit=5&accept-language=ar`
      const res = await nominatimFetch(url)
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`)
      const list = (await res.json()) as SearchHit[]
      setHits(list)
      if (list.length === 0) setSearchError('مفيش نتايج، جرب اسم تاني')
    } catch {
      setSearchError('البحث مش شغال دلوقتي، جرب تاني')
    } finally {
      setSearching(false)
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setSearchError('مش قادر أجيب موقعك، اختار من الخريطة')
      return
    }
    setLocating(true)
    setSearchError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        onSetPoint(target, {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
        })
      },
      () => {
        setLocating(false)
        setSearchError('مش قادر أجيب موقعك، اختار من الخريطة')
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void search()
          }}
          placeholder="دوّر على قرية أو منطقة"
          className="min-w-0 flex-1 rounded-xl border-2 border-slate-200 p-2.5 text-sm outline-none focus:border-emerald-600"
        />
        <button
          type="button"
          onClick={() => void search()}
          disabled={searching || q.trim().length < 2}
          className="rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:bg-slate-300"
        >
          {searching ? 'بيدوّر…' : 'دوّر'}
        </button>
      </div>

      <button
        type="button"
        onClick={useMyLocation}
        disabled={locating}
        className="w-full rounded-xl border-2 border-slate-200 p-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:text-slate-400"
      >
        {locating ? 'بجيب موقعك…' : 'موقعي الحالي'}
      </button>

      {searchError && <p className="text-sm text-amber-700">{searchError}</p>}

      {hits && hits.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border-2 border-slate-200">
          {hits.map((h) => (
            <li key={`${h.lat},${h.lon}`}>
              <button
                type="button"
                onClick={() => {
                  onSetPoint(target, { lat: Number(h.lat), lon: Number(h.lon) })
                  setHits(null)
                  setQ('')
                }}
                className="block w-full p-2.5 text-start text-sm hover:bg-emerald-50"
              >
                {h.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <PointButton
        active={target === 'pickup'}
        badge="أ"
        badgeClass="bg-green-600"
        title="نقطة التحميل"
        point={pickup}
        onClick={() => onTarget('pickup')}
      />
      <PointButton
        active={target === 'dropoff'}
        badge="ب"
        badgeClass="bg-red-600"
        title="نقطة التفريغ"
        point={dropoff}
        onClick={() => onTarget('dropoff')}
      />
    </div>
  )
}

########## نهاية الملف ##########


########## الملف: frontend/src/components/shipment/MyShipments.tsx ##########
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