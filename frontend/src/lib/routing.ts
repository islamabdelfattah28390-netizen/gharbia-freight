import type { VehicleType } from '../types/pricing'

export const ROUTING_BASE_URL = 'https://router.project-osrm.org'

export interface RouteMetrics {
  distanceKm: number
  durationMin: number
  isEstimate: boolean
  /** نقاط الطريق [lat, lon] جاهزة للرسم على Leaflet */
  geometry: [number, number][]
}

const SPEED_KMH: Record<VehicleType, number> = {
  tricycle: 28,
  quarter_truck: 38,
  jumbo: 42,
}

const routeCache = new Map<string, RouteMetrics>()

function buildCacheKey(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  vehicleType?: VehicleType,
): string {
  return `${lat1.toFixed(4)},${lon1.toFixed(4)}->${lat2.toFixed(4)},${lon2.toFixed(4)}:${vehicleType ?? 'any'}`
}

function haversineFallbackKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25
}

export async function getDrivingRoute(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  vehicleType: VehicleType = 'quarter_truck',
  externalSignal?: AbortSignal,
): Promise<RouteMetrics> {
  const key = buildCacheKey(lat1, lon1, lat2, lon2, vehicleType)
  const cached = routeCache.get(key)
  if (cached) return cached

  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => timeoutController.abort(), 5000)

  const onExternalAbort = () => timeoutController.abort()
  externalSignal?.addEventListener('abort', onExternalAbort)

  try {
    const url = `${ROUTING_BASE_URL}/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`
    const res = await fetch(url, { signal: timeoutController.signal })
    if (!res.ok) {
      throw new Error(`OSRM HTTP ${res.status}`)
    }

    const json = await res.json()
    const route = json.routes?.[0]
    if (!route || typeof route.distance !== 'number' || typeof route.duration !== 'number') {
      throw new Error('OSRM invalid route payload')
    }

    const raw = route.geometry?.coordinates
    const line: [number, number][] = Array.isArray(raw)
      ? (raw as [number, number][]).map(([lon, lat]) => [lat, lon])
      : []
    const geometry: [number, number][] =
      line.length >= 2 ? line : [[lat1, lon1], [lat2, lon2]]

    const result: RouteMetrics = {
      distanceKm: Math.round((route.distance / 1000) * 10) / 10,
      durationMin: Math.max(5, Math.round(route.duration / 60)),
      isEstimate: false,
      geometry,
    }
    routeCache.set(key, result)
    return result
  } catch (err) {
    if (externalSignal?.aborted) throw err
    console.error('Routing failed, using straight-line x1.25 estimate:', err)

    const fallbackKm = Math.max(1, Math.round(haversineFallbackKm(lat1, lon1, lat2, lon2) * 10) / 10)
    const fallbackMin = Math.max(5, Math.round((fallbackKm / SPEED_KMH[vehicleType]) * 60))
    const fallback: RouteMetrics = {
      distanceKm: fallbackKm,
      durationMin: fallbackMin,
      isEstimate: true,
      geometry: [
        [lat1, lon1],
        [lat2, lon2],
      ],
    }
    routeCache.set(key, fallback)
    return fallback
  } finally {
    clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}
