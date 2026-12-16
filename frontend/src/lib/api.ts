import type { QuoteRequest, QuoteResponse, VehicleType } from '../types/pricing'
import { getDrivingRoute } from './routing'
import { supabase } from './supabase'

export class ApiError extends Error {}

const RATES: Record<VehicleType, { base: number; perKm: number; minFare: number; maxKg: number }> = {
  tricycle: { base: 45, perKm: 8, minFare: 70, maxKg: 400 },
  quarter_truck: { base: 110, perKm: 15, minFare: 180, maxKg: 1500 },
  jumbo: { base: 240, perKm: 26, minFare: 400, maxKg: 4000 },
}

export async function fetchQuote(req: QuoteRequest, signal?: AbortSignal): Promise<QuoteResponse> {
  const { distanceKm, durationMin, isEstimate } = await getDrivingRoute(
    req.pickup.lat,
    req.pickup.lon,
    req.dropoff.lat,
    req.dropoff.lon,
    req.vehicle_type,
    signal,
  )

  const geometry: [number, number][] = [
    [req.pickup.lat, req.pickup.lon],
    [req.dropoff.lat, req.dropoff.lon],
  ]

  const rate = RATES[req.vehicle_type]
  const weight = req.cargo_weight_kg ?? 0
  const load_ratio = weight > 0 ? Math.min(0.2, (weight / rate.maxKg) * 0.2) : 0
  const load_factor = Math.round((1 + load_ratio) * 100) / 100
  const distance_cost = Math.round(distanceKm * rate.perKm)
  const raw_subtotal = rate.base + distance_cost
  const load_surcharge = Math.round(raw_subtotal * load_ratio)
  const loaders_fee = req.needs_loaders ? 120 : 0
  const before_min = raw_subtotal + load_surcharge + loaders_fee
  const minimum_applied = before_min < rate.minFare
  const total = Math.max(rate.minFare, Math.round(before_min / 5) * 5)

  const breakdown = {
    base_fare: rate.base,
    distance_km: distanceKm,
    distance_cost,
    load_factor,
    load_surcharge,
    loaders_cost: loaders_fee,
    loaders_fee,
    min_fare: rate.minFare,
    total,
    minimum_applied,
    is_minimum_applied: minimum_applied,
  }

  return {
    distance_km: distanceKm,
    duration_min: durationMin,
    is_estimate: isEstimate,
    geometry,
    breakdown,
    route: { distance_km: distanceKm, duration_min: durationMin, geometry },
    price: breakdown,
  } as QuoteResponse
}

export interface CreateShipmentBody extends QuoteRequest {
  pickup_address: string
  dropoff_address: string
  distance_km?: number
  suggested_price?: number
}

export interface ShipmentCreated {
  id: string
  status: string
  distance_km: number
  suggested_price: number
}

export async function createShipment(body: CreateShipmentBody): Promise<ShipmentCreated> {
  let distance_km = body.distance_km
  let suggested_price = body.suggested_price

  if (distance_km === undefined || suggested_price === undefined) {
    const quote = await fetchQuote(body)
    distance_km = quote.distance_km
    suggested_price = quote.breakdown.total
  }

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
      distance_km,
      cargo_weight_kg: normalizedWeight,
      needs_loaders: body.needs_loaders ?? false,
      suggested_price,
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
