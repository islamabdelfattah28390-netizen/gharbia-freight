import type { VehicleType } from './pricing'

export type UserRole = 'merchant' | 'driver'
export type ShipmentStatus =
  | 'pending'
  | 'accepted'
  | 'in_transit'
  | 'awaiting_confirmation'
  | 'completed'
  | 'disputed'
  | 'cancelled'
  | 'expired'

export interface Profile {
  id: string
  full_name: string
  phone: string | null
  role: UserRole
  is_admin?: boolean
}

export interface Vehicle {
  id: string
  driver_id: string
  vehicle_type: VehicleType
  plate_number: string
  max_load_kg: number
  status: 'available' | 'busy'
}

export interface Shipment {
  id: string
  merchant_id: string
  driver_id: string | null
  vehicle_id: string | null
  vehicle_type: VehicleType
  pickup_address: string
  dropoff_address: string
  pickup_lat: number
  pickup_lon: number
  dropoff_lat: number
  dropoff_lon: number
  distance_km: number | null
  cargo_weight_kg: number | null
  needs_loaders: boolean
  suggested_price: number | null
  status: ShipmentStatus
  created_at: string
  expires_at?: string | null
  driver_delivered_at?: string | null
  merchant_confirmed_at?: string | null
  disputed_at?: string | null
  dispute_reason?: string | null
}

export interface Wallet {
  driver_id: string
  balance: number
}

export type WalletTxType = 'welcome_bonus' | 'commission' | 'topup' | 'adjustment'

export interface WalletTransaction {
  id: string
  type: WalletTxType
  amount: number
  balance_after: number
  note: string | null
  created_at: string
}

export interface WalletSettings {
  commissionRate: number
  minBalance: number
}

export type TopUpPaymentMethod = 'vodafone_cash' | 'instapay'
export type TopUpStatus = 'pending' | 'approved' | 'rejected'

export interface WalletTopUp {
  id: string
  driver_id: string
  amount: number
  payment_method: TopUpPaymentMethod
  sender_reference: string
  status: TopUpStatus
  admin_note: string | null
  created_at: string
  reviewed_at: string | null
}
