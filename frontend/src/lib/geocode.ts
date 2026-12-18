import { useEffect, useState } from 'react'
import { NOMINATIM_URL } from '../config/map'
import type { Point } from '../types/pricing'

const cache = new Map<string, string>()
let chain: Promise<void> = Promise.resolve()

/** طلب واحد كل ١٫١ ثانية، حسب سياسة استخدام Nominatim */
export function nominatimFetch(url: string): Promise<Response> {
  const call = () => fetch(url, { headers: { Accept: 'application/json' } })
  const run = chain.then(call, call)
  chain = run.then(
    () => new Promise<void>((r) => setTimeout(r, 1100)),
    () => new Promise<void>((r) => setTimeout(r, 1100)),
  )
  return run
}

/** بنبعت الإحداثيات مقرّبة لمستوى القرية، مش مكان التاجر بالظبط */
function roundedKey(p: Point): string {
  return `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`
}

async function reverse(p: Point): Promise<string | null> {
  const key = roundedKey(p)
  const hit = cache.get(key)
  if (hit) return hit

  const lat = Number(p.lat.toFixed(2))
  const lon = Number(p.lon.toFixed(2))
  const url = `${NOMINATIM_URL}?format=jsonv2&lat=${lat}&lon=${lon}&zoom=14&accept-language=ar`
  const res = await nominatimFetch(url)
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`)

  const data = (await res.json()) as { address?: Record<string, string> }
  const a = data.address ?? {}

  const city = a.city ?? a.town ?? a.municipality ?? null
  const village = a.village ?? a.hamlet ?? a.suburb ?? a.neighbourhood ?? null

  let name: string | null = null
  if (city && village && city !== village) name = `${village}، ${city}`
  else name = city ?? village ?? null

  // ممنوع نرجع اسم المحافظة أو الدولة — مش مفيد للتاجر
  if (name) cache.set(key, name)
  return name
}

export function useAreaName(point: Point | null): { name: string | null; loading: boolean } {
  const [name, setName] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!point) {
      setName(null)
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    const timer = setTimeout(() => {
      reverse(point)
        .then((n) => {
          if (alive) setName(n)
        })
        .catch(() => {
          if (alive) setName(null)
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, 400)

    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [point])

  return { name, loading }
}