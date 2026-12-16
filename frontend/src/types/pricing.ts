export type PickTarget = 'pickup' | 'dropoff'
export type VehicleType = 'tricycle' | 'quarter_truck' | 'jumbo'

export interface Point {
  lat: number
  lon: number
}

export interface QuoteRequest {
  pickup: Point
  dropoff: Point
  vehicle_type: VehicleType
  cargo_weight_kg?: number
  needs_loaders: boolean
}

export interface QuoteBreakdown {
  base_fare: number
  distance_km: number
  distance_cost: number
  load_factor: number
  load_surcharge: number
  loaders_cost?: number
  loaders_fee: number
  min_fare: number
  total: number
  minimum_applied: boolean
  is_minimum_applied?: boolean
}

export interface QuoteResponse {
  distance_km: number
  duration_min: number
  is_estimate?: boolean
  geometry: [number, number][]
  breakdown: QuoteBreakdown
  route: {
    distance_km: number
    duration_min: number
    geometry: [number, number][]
  }
  price: QuoteBreakdown
}
