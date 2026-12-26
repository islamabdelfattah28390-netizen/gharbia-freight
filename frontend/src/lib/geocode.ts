import { useEffect, useState } from 'react'
import { GHARBIA_BOUNDS } from '../config/gharbia'
import { NOMINATIM_URL } from '../config/map'
import type { Point } from '../types/pricing'

const cache = new Map<string, string>()
const searchCache = new Map<string, { point: Point; displayName: string }>()
let chain: Promise<void> = Promise.resolve()

const [[latMin, lonMin], [latMax, lonMax]] = GHARBIA_BOUNDS
const VIEWBOX = `${lonMin},${latMax},${lonMax},${latMin}`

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

function buildSearchCandidates(raw: string): string[] {
  const normalized = raw.replace(/[،,]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!normalized) return []

  const candidates = [normalized]
  // لو التاجر قال مثلاً "ميت حبيش، طنطا"، نجرب كل جزء لوحده لو البحث الكامل مرجعش نتيجة
  const parts = raw
    .split(/[،,]/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2)
  for (const part of parts) {
    if (!candidates.includes(part)) candidates.push(part)
  }

  const words = normalized.split(' ').filter((w) => w.length >= 2)
  if (words.length >= 3) {
    const firstTwo = words.slice(0, 2).join(' ')
    const lastWord = words[words.length - 1]
    if (!candidates.includes(firstTwo)) candidates.push(firstTwo)
    if (!candidates.includes(lastWord)) candidates.push(lastWord)
  }
  return candidates
}

/** البحث عن منطقة أو قرية داخل نطاق محافظة الغربية باستخدام Nominatim */
export async function searchAreaPoint(
  query: string,
): Promise<{ point: Point; displayName: string } | null> {
  const base = NOMINATIM_URL.replace('/reverse', '/search')
  const candidates = buildSearchCandidates(query)

  for (const term of candidates) {
    const key = term.toLowerCase()
    const cached = searchCache.get(key)
    if (cached) return cached

    const url = `${base}?format=jsonv2&q=${encodeURIComponent(
      term,
    )}&countrycodes=eg&viewbox=${VIEWBOX}&bounded=1&limit=1&accept-language=ar`
    const res = await nominatimFetch(url)
    if (!res.ok) continue

    const list = (await res.json()) as { lat: string; lon: string; display_name: string }[]
    if (list.length > 0) {
      const hit = {
        point: { lat: Number(list[0].lat), lon: Number(list[0].lon) },
        displayName: list[0].display_name,
      }
      searchCache.set(key, hit)
      return hit
    }
  }
  return null
}