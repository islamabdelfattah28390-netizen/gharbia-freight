import { useState } from 'react'
import { VEHICLES } from '../../config/gharbia'
import { supabase } from '../../lib/supabase'
import type { Vehicle } from '../../types/db'
import type { VehicleType } from '../../types/pricing'

const DEFAULT_LOAD: Record<VehicleType, number> = {
  tricycle: 500,
  quarter_truck: 1500,
  jumbo: 4000,
}

interface Props {
  driverId: string
  onCreated: (v: Vehicle) => void
}

const inputClass =
  'w-full rounded-xl border-2 border-slate-200 p-3 outline-none focus:border-emerald-600'

export default function VehicleForm({ driverId, onCreated }: Props) {
  const [type, setType] = useState<VehicleType>('quarter_truck')
  const [plate, setPlate] = useState('')
  const [maxLoad, setMaxLoad] = useState(String(DEFAULT_LOAD.quarter_truck))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function pickType(t: VehicleType) {
    setType(t)
    setMaxLoad(String(DEFAULT_LOAD[t]))
  }

  async function submit() {
    const load = Math.round(Number(maxLoad))
    if (plate.trim().length < 3) {
      setError('اكتب رقم اللوحة')
      return
    }
    if (!(load > 0)) {
      setError('اكتب أقصى حمولة صحيحة')
      return
    }

    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('vehicles')
      .insert({
        driver_id: driverId,
        vehicle_type: type,
        plate_number: plate.trim(),
        max_load_kg: load,
      })
      .select()
      .single()
    setBusy(false)

    if (err) {
      setError(err.code === '23505' ? 'رقم اللوحة ده مسجّل قبل كده' : 'مقدرناش نسجل العربية، جرّب تاني')
      return
    }
    onCreated(data as Vehicle)
  }

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-xl font-bold">سجّل عربيتك</h2>
        <p className="text-sm text-slate-500">محتاجين بيانات العربية علشان نعرض لك الطلبات المناسبة</p>
      </div>

      <div className="grid gap-2">
        {VEHICLES.map((v) => (
          <button
            key={v.type}
            type="button"
            aria-pressed={type === v.type}
            onClick={() => pickType(v.type)}
            className={`rounded-xl border-2 p-3 text-start transition ${
              type === v.type ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <span className="block font-bold">{v.label}</span>
            <span className="block text-sm text-slate-500">{v.hint}</span>
          </button>
        ))}
      </div>

      <label className="block">
        <span className="mb-1 block font-bold">رقم اللوحة</span>
        <input
          id="plate-number"
          name="plateNumber"
          value={plate}
          onChange={(e) => setPlate(e.target.value)}
          className={inputClass}
        />
      </label>

      <label className="block">
        <span className="mb-1 block font-bold">أقصى حمولة (كجم)</span>
        <input
          id="max-load"
          name="maxLoadKg"
          type="number"
          inputMode="numeric"
          min={1}
          value={maxLoad}
          onChange={(e) => setMaxLoad(e.target.value)}
          className={inputClass}
        />
      </label>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>
      )}

      <button
        type="button"
        onClick={() => void submit()}
        disabled={busy}
        className="w-full rounded-xl bg-emerald-600 p-3.5 text-lg font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
      >
        {busy ? 'جاري الحفظ…' : 'حفظ العربية'}
      </button>
    </div>
  )
}