import { useEffect, useState } from 'react'
import { NOMINATIM_URL } from '../config/map'
import type { Point } from '../types/pricing'

const cache = new Map<string, string>()
let chain: Promise<void> = Promise.resolve()

function throttle<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => new Promise<void>((r) => setTimeout(r, 1100)),
    () => new Promise<void>((r) => setTimeout(r, 1100)),
  )
  return run
}

function cacheKey(p: Point): string {
  return `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`
}

async function reverse(p: Point): Promise<string | null> {
  const key = cacheKey(p)
  const hit = cache.get(key)
  if (hit) return hit

  const url = `${NOMINATIM_URL}?format=jsonv2&lat=${p.lat}&lon=${p.lon}&zoom=14&accept-language=ar`
  const res = await throttle(() => fetch(url, { headers: { Accept: 'application/json' } }))
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`)

  const data = (await res.json()) as {
    address?: Record<string, string>
    display_name?: string
  }
  const a = data.address ?? {}
  const name =
    a.village ??
    a.town ??
    a.city ??
    a.suburb ??
    a.hamlet ??
    a.municipality ??
    a.county ??
    a.state_district ??
    data.display_name?.split(',')[0] ??
    null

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
    return () => {
      alive = false
    }
  }, [point])

  return { name, loading }
}
