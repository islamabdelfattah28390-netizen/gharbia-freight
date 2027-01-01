import { isValidEgyptPhone } from '../../lib/format'

/** شارة بصرية توضح أن رقم الموبايل مطابق لصيغة الأرقام المصرية الصحيحة */
export default function PhoneBadge({ phone }: { phone: string | null | undefined }) {
  if (!phone || !isValidEgyptPhone(phone)) return null
  return (
    <span
      title="رقم موبايل مصري مطابق للصيغة الصحيحة"
      className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800"
    >
      <span aria-hidden="true">✓</span>
      <span>رقم مصري صحيح</span>
    </span>
  )
}
