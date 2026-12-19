import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Profile, Shipment, Vehicle } from '../types/db'

export type People = Record<string, Pick<Profile, 'full_name' | 'phone'>>
export type VehicleInfo = Pick<Vehicle, 'plate_number' | 'vehicle_type'>
export type Vehicles = Record<string, VehicleInfo>

/** أقصى وقت نستنى فيه رد السيرفر قبل ما نعرض للمستخدم إن فيه مشكلة */
const LOAD_TIMEOUT_MS = 20000
/** التحديث الاحتياطي كل دقيقة بدل 30 ثانية */
const POLL_MS = 60000

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

/** أسماء وتليفونات الطرف التاني — لو فشلت منكملش من غيرها بدل ما الصفحة كلها تفشل */
async function loadPeople(ids: string[]): Promise<People> {
  if (ids.length === 0) return {}
  try {
    const { data } = await withTimeout(
      supabase.from('profiles').select('id, full_name, phone').in('id', ids),
      LOAD_TIMEOUT_MS,
    )
    const map: People = {}
    for (const p of (data ?? []) as Profile[]) {
      map[p.id] = { full_name: p.full_name, phone: p.phone }
    }
    return map
  } catch (err) {
    console.error('Load profiles failed:', err)
    return {}
  }
}

/** عربيات السائقين — نفس الفكرة */
async function loadVehicles(ids: string[]): Promise<Vehicles> {
  if (ids.length === 0) return {}
  try {
    const { data } = await withTimeout(
      supabase.from('vehicles').select('id, plate_number, vehicle_type').in('id', ids),
      LOAD_TIMEOUT_MS,
    )
    const map: Vehicles = {}
    for (const v of (data ?? []) as (VehicleInfo & { id: string })[]) {
      map[v.id] = { plate_number: v.plate_number, vehicle_type: v.vehicle_type }
    }
    return map
  } catch (err) {
    console.error('Load vehicles failed:', err)
    return {}
  }
}

/**
 * يجيب الشحنات المسموح للمستخدم يشوفها (RLS بيفلتر لوحده):
 * التاجر ← شحناته | السائق ← الطلبات المعلّقة + شحناته.
 * بيتحدث لحظياً عند أي تغيير + تحديث احتياطي كل دقيقة (بس لو الصفحة ظاهرة).
 * لو السيرفر اتأخر أكتر من 20 ثانية بنوقف ونرجّع رسالة + زرار «جرّب تاني»
 * بدل ما المستخدم يقعد يبص على سبينر مالوش آخر.
 */
export function useShipments(userId: string) {
  const [shipments, setShipments] = useState<Shipment[]>([])
  const [people, setPeople] = useState<People>({})
  const [vehicles, setVehicles] = useState<Vehicles>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    setError(null)

    try {
      const { data, error: err } = await withTimeout(
        supabase
          .from('shipments_with_coords')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
        LOAD_TIMEOUT_MS,
      )

      if (err) throw err
      if (!alive.current) return

      const rows = (data ?? []) as Shipment[]
      setShipments(rows)

      // بيانات الطرف التاني (اسم + تليفون) وعربية السائق — بالتوازي بدل واحد ورا التاني
      const personIds = new Set<string>()
      const vehicleIds = new Set<string>()
      for (const s of rows) {
        if (s.merchant_id && s.merchant_id !== userId) personIds.add(s.merchant_id)
        if (s.driver_id && s.driver_id !== userId) personIds.add(s.driver_id)
        if (s.vehicle_id) vehicleIds.add(s.vehicle_id)
      }

      const [peopleMap, vehiclesMap] = await Promise.all([
        loadPeople([...personIds]),
        loadVehicles([...vehicleIds]),
      ])

      if (!alive.current) return

      setPeople((prev) => ({ ...prev, ...peopleMap }))
      setVehicles((prev) => ({ ...prev, ...vehiclesMap }))
      setError(null)
    } catch (err) {
      if (!alive.current) return
      console.error('Load shipments failed:', err)
      setError('السيرفر اتأخر في الرد. اتأكد من النت وجرّب تاني.')
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    alive.current = true
    let debounce: ReturnType<typeof setTimeout> | undefined

    const schedule = () => {
      clearTimeout(debounce)
      debounce = setTimeout(() => void refresh(), 300)
    }

    void refresh()

    const channel = supabase
      .channel(`shipments-${userId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shipments' }, schedule)
      .subscribe()

    // تحديث احتياطي — بس لو الصفحة ظاهرة للمستخدم
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_MS)

    // رجع للصفحة بعد ما كان في تاب تاني → حدّث فورًا
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      alive.current = false
      clearTimeout(debounce)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [refresh, userId])

  return { shipments, people, vehicles, loading, error, refresh }
}
