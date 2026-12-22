import { VEHICLES } from '../../config/gharbia'
import type { VehicleType } from '../../types/pricing'

interface Props {
  vehicle: VehicleType
  onVehicle: (v: VehicleType) => void
  weight: string
  onWeight: (w: string) => void
  needsLoaders: boolean
  onLoaders: (b: boolean) => void
}

export default function QuoteForm({
  vehicle,
  onVehicle,
  weight,
  onWeight,
  needsLoaders,
  onLoaders,
}: Props) {
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 font-bold">نوع العربية</p>
        <div className="grid gap-2">
          {VEHICLES.map((v) => (
            <button
              key={v.type}
              type="button"
              aria-pressed={vehicle === v.type}
              onClick={() => onVehicle(v.type)}
              className={`rounded-xl border-2 p-3 text-start transition ${
                vehicle === v.type
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <span className="block font-bold">{v.label}</span>
              <span className="block text-sm text-slate-500">{v.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="mb-2 block font-bold">وزن البضاعة التقريبي (كجم)</span>
        <input
          id="cargo-weight"
          name="cargoWeight"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={weight}
          onChange={(e) => onWeight(e.target.value)}
          placeholder="اختياري — مثال: 800"
          className="w-full rounded-xl border-2 border-slate-200 p-3 outline-none focus:border-emerald-600"
        />
      </label>

      <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-slate-200 p-3">
        <input
          id="needs-loaders"
          name="needsLoaders"
          type="checkbox"
          checked={needsLoaders}
          onChange={(e) => onLoaders(e.target.checked)}
          className="h-5 w-5 accent-emerald-600"
        />
        <span className="font-medium">محتاج عمال تحميل وتفريغ</span>
      </label>
    </div>
  )
}