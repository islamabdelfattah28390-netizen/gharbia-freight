import { useEffect, useState } from 'react'
import type { QuoteRequest, QuoteResponse, VehicleType } from '../types/pricing'

const RATES: Record<VehicleType, { base: number; perKm: number; minFare: number; maxKg: number; speedKmh: number }> = {
  tricycle: { base: 45, perKm: 8, minFare: 70, maxKg: 400, speedKmh: 28 },
  quarter_truck: { base: 110, perKm: 15, minFare: 180, maxKg: 1500, speedKmh: 38 },
  jumbo: { base: 240, perKm: 26, minFare: 400, maxKg: 4000, speedKmh: 42 },
}

const LOADERS_FEE = 120
const LOAD_FACTOR_MAX = 0.2

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25
}

async function computeQuote(request: QuoteRequest, signal: AbortSignal): Promise<QuoteResponse> {
  let distance_km = 0
  let duration_min = 0
  let geometry: [number, number][] = [
    [request.pickup.lat, request.pickup.lon],
    [request.dropoff.lat, request.dropoff.lon],
  ]

  try {
    const url = `https://project-osrm.org{request.pickup.lon},${request.pickup.lat};${request.dropoff.lon},${request.dropoff.lat}?overview=full&geometries=geojson`
    const res = await fetch(url, { signal })
    if (res.ok) {
      const json = await res.json()
      const route = json.routes?.[0]
      if (route) {
        distance_km = Math.round((route.distance / 1000) * 10) / 10
        duration_min = Math.max(5, Math.round(route.duration / 60))
        geometry = route.geometry.coordinates.map(([lon, lat]: [number, number]) => [lat, lon])
      }
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
  }

  if (distance_km <= 0) {
    distance_km = Math.max(
      1,
      Math.round(haversineKm(request.pickup.lat, request.pickup.lon, request.dropoff.lat, request.dropoff.lon) * 10) / 10
    )
    duration_min = Math.max(5, Math.round((distance_km / RATES[request.vehicle_type].speedKmh) * 60))
  }

  const rate = RATES[request.vehicle_type]
  const weight = request.cargo_weight_kg ?? 0
  const load_factor = weight > 0 ? Math.min(LOAD_FACTOR_MAX, (weight / rate.maxKg) * LOAD_FACTOR_MAX) : 0
  const distance_cost = Math.round(distance_km * rate.perKm)
  const raw_subtotal = rate.base + distance_cost
  const load_surcharge = Math.round(raw_subtotal * load_factor)
  const loaders_fee = request.needs_loaders ? LOADERS_FEE : 0
  const before_min = raw_subtotal + load_surcharge + loaders_fee
  const minimum_applied = before_min < rate.minFare
  const total = Math.max(rate.minFare, Math.round(before_min / 5) * 5)

  const breakdown = {
    base_fare: rate.base,
    distance_km,
    distance_cost,
    load_factor: Math.round(load_factor * 100) / 100,
    load_surcharge,
    loaders_cost: loaders_fee,
    loaders_fee,
    min_fare: rate.minFare,
    total,
    minimum_applied,
    is_minimum_applied: minimum_applied,
  }

  return {
    distance_km,
    duration_min,
    geometry,
    breakdown,
    route: { distance_km, duration_min, geometry },
    price: breakdown,
  }
}

export function useQuote(request: QuoteRequest | null) {
  const [data, setData] = useState<QuoteResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!request) {
      setData(null)
      setError(null)
      return
    }

    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const quote = await computeQuote(request, ctrl.signal)
        setData(quote)
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('تعذر حساب السعر حالياً، حاول مرة أخرى')
        }
      } finally {
        setLoading(false)
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [request])

  return { data, loading, error }
}
