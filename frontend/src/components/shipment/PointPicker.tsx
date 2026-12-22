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
          id="area-search"
          name="areaSearch"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void search()
          }}
          placeholder="دوّر على قرية أو منطقة"
          aria-label="دوّر على قرية أو منطقة"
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
