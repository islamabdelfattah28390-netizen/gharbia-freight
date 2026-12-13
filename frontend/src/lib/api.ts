import type { QuoteRequest, QuoteResponse, VehicleType } from '../types/pricing'
import { supabase } from './supabase'

export class ApiError extends Error {}

const RATES: Record<VehicleType, { base: number; perKm: number; minFare: number; maxKg: number; speedKmh: number }> = {
  tricycle: { base: 45, perKm: 8, minFare: 70, maxKg: 400, speedKmh: 28 },
  quarter_truck: { base: 110, perKm: 15, minFare: 180, maxKg: 1500, speedKmh: 38 },
  jumbo: { base: 240, perKm: 26, minFare: 400, maxKg: 4000, speedKmh: 42 },
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25
}

export async function fetchQuote(req: QuoteRequest, signal?: AbortSignal): Promise<QuoteResponse> {
  let distance_km = 0
  let duration_min = 0
  let geometry: [number, number][] = [
    [req.pickup.lat, req.pickup.lon],
    [req.dropoff.lat, req.dropoff.lon],
  ]

  try {
    const url =
      'https://project-osrm.org' +
      `/route/v1/driving/${req.pickup.lon},${req.pickup.lat};${req.dropoff.lon},${req.dropoff.lat}?overview=full&geometries=geojson`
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
    if (signal?.aborted) throw err
  }

  if (distance_km <= 0) {
    distance_km = Math.max(1, Math.round(haversineKm(req.pickup.lat, req.pickup.lon, req.dropoff.lat, req.dropoff.lon) * 10) / 10)
    duration_min = Math.max(5, Math.round((distance_km / RATES[req.vehicle_type].speedKmh) * 60))
  }

  const rate = RATES[req.vehicle_type]
  const weight = req.cargo_weight_kg ?? 0
  const load_factor = weight > 0 ? Math.min(0.2, (weight / rate.maxKg) * 0.2) : 0
  const distance_cost = Math.round(distance_km * rate.perKm)
  const raw_subtotal = rate.base + distance_cost
  const load_surcharge = Math.round(raw_subtotal * load_factor)
  const loaders_fee = req.needs_loaders ? 120 : 0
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

export interface CreateShipmentBody extends QuoteRequest {
  pickup_address: string
  dropoff_address: string
}

export interface ShipmentCreated {
  id: string
  status: string
  distance_km: number
  suggested_price: number
}

export async function createShipment(body: CreateShipmentBody): Promise<ShipmentCreated> {
  const quote = await fetchQuote(body)
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id

  if (!userId) {
    throw new ApiError('من فضلك سجّل دخول بحسابك الأول أو أنشئ حساب جديد لإرسال الطلب')
  }

  const normalizedWeight =
    body.cargo_weight_kg === undefined ||
    body.cargo_weight_kg === null ||
    Number(body.cargo_weight_kg) <= 0
      ? null
      : Number(body.cargo_weight_kg)

  const { data, error } = await supabase
    .from('shipments')
    .insert({
      merchant_id: userId,
      vehicle_type: body.vehicle_type,
      pickup_address: body.pickup_address,
      dropoff_address: body.dropoff_address,
      pickup_location: `SRID=4326;POINT(${body.pickup.lon} ${body.pickup.lat})`,
      dropoff_location: `SRID=4326;POINT(${body.dropoff.lon} ${body.dropoff.lat})`,
      distance_km: quote.distance_km,
      cargo_weight_kg: normalizedWeight,
      needs_loaders: body.needs_loaders ?? false,
      suggested_price: quote.breakdown.total,
      status: 'pending',
    })
    .select('id, status, distance_km, suggested_price')
    .single()

  if (error || !data) {
    console.error('Supabase insert shipment error:', error)
    throw new ApiError('مش قادر أبعت الطلب، جرب تاني')
  }

  return data as ShipmentCreated
}

export async function cancelShipment(shipmentId: string): Promise<void> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id

  if (sessionError || !userId) {
    console.error('Cancel shipment auth error:', sessionError)
    throw new ApiError('الجلسة منتهية، سجّل دخول تاني عشان تلغي الطلب')
  }

  let res
  try {
    res = await supabase
      .from('shipments')
      .update({ status: 'cancelled' })
      .eq('id', shipmentId)
      .eq('merchant_id', userId)
      .eq('status', 'pending')
      .select('id, status')
  } catch (err) {
    console.error('Cancel shipment network exception:', err)
    throw new ApiError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
  }

  if (res.error) {
    console.error('Cancel shipment Supabase error:', res.error)
    const msg = res.error.message?.toLowerCase() ?? ''
    if (msg.includes('fetch') || msg.includes('network')) {
      throw new ApiError('مفيش اتصال بالإنترنت، تأكد من الشبكة وجرب تاني')
    }
    throw new ApiError('غير مسموح بإلغاء الطلب ده دلوقتي')
  }

  if (!res.data || res.data.length === 0) {
    console.error('Cancel shipment returned 0 rows (not pending, not owner, or RLS blocked):', {
      shipmentId,
      userId,
    })
    throw new ApiError('غير مسموح بإلغاء الطلب ده (ممكن يكون سائق قبله بالفعل)')
  }
}
