import { useAreaName } from '../../lib/geocode'
import type { PickTarget, Point } from '../../types/pricing'

interface ButtonProps {
  active: boolean
  badge: string
  badgeClass: string
  title: string
  point: Point | null
  onClick: () => void
}

function PointButton({ active, badge, badgeClass, title, point, onClick }: ButtonProps) {
  const area = useAreaName(point)

  const coords = point ? `${point.lat.toFixed(4)} ، ${point.lon.toFixed(4)}` : ''
  const subtitle = point
    ? area.loading
      ? 'بنجيب اسم المكان…'
      : (area.name ?? coords)
    : active
      ? 'اضغط على الخريطة للتحديد'
      : 'لم يتم التحديد'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-start transition ${
        active
          ? 'border-emerald-600 bg-emerald-50'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-white ${badgeClass}`}
      >
        {badge}
      </span>
      <span className="min-w-0">
        <span className="block font-bold">{title}</span>
        <span className="block text-sm text-slate-500">{subtitle}</span>
        {point && area.name && (
          <span className="block text-[11px] text-slate-400" dir="ltr">
            {coords}
          </span>
        )}
      </span>
    </button>
  )
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  target: PickTarget
  onTarget: (t: PickTarget) => void
}

export default function PointPicker({ pickup, dropoff, target, onTarget }: Props) {
  return (
    <div className="space-y-2">
      <PointButton
        active={target === 'pickup'}
        badge="أ"
        badgeClass="bg-green-600"
        title="نقطة التحميل"
        point={pickup}
        onClick={() => onTarget('pickup')}
      />
      <PointButton
        active={target === 'dropoff'}
        badge="ب"
        badgeClass="bg-red-600"
        title="نقطة التفريغ"
        point={dropoff}
        onClick={() => onTarget('dropoff')}
      />
    </div>
  )
}
