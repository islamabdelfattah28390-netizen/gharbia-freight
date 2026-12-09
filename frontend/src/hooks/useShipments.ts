import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Profile, Shipment, Vehicle } from '../types/db'

export type People = Record<string, Pick<Profile, 'full_name' | 'phone'>>
export type VehicleInfo = Pick<Vehicle, 'plate_number' | 'vehicle_type'>
export type Vehicles = Record<string, VehicleInfo>

/**
 * يجيب الشحنات المسموح للمستخدم يشوفها (RLS بيفلتر لوحده):
 * التاجر ← شحناته | السائق ← الطلبات المعلّقة + شحناته.
 * بيتحدث لحظياً عند أي تغيير + تحديث احتياطي كل 30 ثانية.
 */
export function useShipments(userId: string) {
  const [shipments, setShipments] = useState<Shipment[]>([])
  const [people, setPeople] = useState<People>({})
  const [vehicles, setVehicles] = useState<Vehicles>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('shipments_with_coords')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (err) {
      setError('مش قادر أحمّل الطلبات، جرّب تاني')
      setLoading(false)
      return
    }

    const rows = (data ?? []) as Shipment[]
    setShipments(rows)
    setError(null)

    // بيانات الطرف التاني (اسم + تليفون) وعربية السائق للشحنات اللي اتقبلت
    const personIds = new Set<string>()
    const vehicleIds = new Set<string>()
    for (const s of rows) {
      if (s.merchant_id !== userId) personIds.add(s.merchant_id)
      if (s.driver_id && s.driver_id !== userId) personIds.add(s.driver_id)
      if (s.vehicle_id) vehicleIds.add(s.vehicle_id)
    }

    if (personIds.size > 0) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', [...personIds])
      const map: People = {}
      for (const p of (profs ?? []) as Profile[]) {
        map[p.id] = { full_name: p.full_name, phone: p.phone }
      }
      setPeople(map)
    }

    if (vehicleIds.size > 0) {
      const { data: cars } = await supabase
        .from('vehicles')
        .select('id, plate_number, vehicle_type')
        .in('id', [...vehicleIds])
      const map: Vehicles = {}
      for (const v of (cars ?? []) as (VehicleInfo & { id: string })[]) {
        map[v.id] = { plate_number: v.plate_number, vehicle_type: v.vehicle_type }
      }
      setVehicles(map)
    }

    setLoading(false)
  }, [userId])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refresh(), 300)
    }

    void refresh()

    const channel = supabase
      .channel(`shipments-${userId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shipments' }, schedule)
      .subscribe()
    const poll = setInterval(() => void refresh(), 30000)

    return () => {
      clearTimeout(timer)
      clearInterval(poll)
      void supabase.removeChannel(channel)
    }
  }, [refresh, userId])

  return { shipments, people, vehicles, loading, error, refresh }
}