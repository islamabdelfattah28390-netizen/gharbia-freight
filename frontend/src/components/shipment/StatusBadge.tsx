import { STATUS_LABEL } from '../../lib/format'
import type { ShipmentStatus } from '../../types/db'

const COLORS: Record<ShipmentStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  accepted: 'bg-sky-100 text-sky-800',
  in_transit: 'bg-indigo-100 text-indigo-800',
  awaiting_confirmation: 'bg-purple-100 text-purple-800',
  completed: 'bg-emerald-100 text-emerald-800',
  disputed: 'bg-red-100 text-red-800',
  cancelled: 'bg-slate-200 text-slate-600',
  expired: 'bg-slate-200 text-slate-600',
}

export default function StatusBadge({ status }: { status: ShipmentStatus }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-bold ${COLORS[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
}