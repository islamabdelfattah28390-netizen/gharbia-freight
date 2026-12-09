import { useState } from 'react'
import { ApiError, createShipment } from '../../lib/api'
import type { QuoteRequest } from '../../types/pricing'

interface Props {
  request: QuoteRequest | null
  quoteReady: boolean
  onCreated: () => void
}

const inputClass =
  'w-full rounded-xl border-2 border-slate-200 p-3 outline-none focus:border-emerald-600'

export default function OrderPanel({ request, quoteReady, onCreated }: Props) {
  const [pickupAddress, setPickupAddress] = useState('')
  const [dropoffAddress, setDropoffAddress] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!request) return null

  const valid = pickupAddress.trim().length >= 3 && dropoffAddress.trim().length >= 3
  const canSubmit = quoteReady && valid && !submitting

  async function submit() {
    if (!request) return
    setSubmitting(true)
    setError(null)
    try {
      await createShipment({
        ...request,
        pickup_address: pickupAddress.trim(),
        dropoff_address: dropoffAddress.trim(),
      })
      onCreated()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'حصل خطأ غير متوقع')
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-3 rounded-xl border-2 border-slate-200 p-4">
      <p className="font-bold">بيانات الطلب</p>

      <label className="block">
        <span className="mb-1 block text-sm text-slate-600">وصف مكان التحميل (القرية / الشارع / علامة مميزة)</span>
        <input
          value={pickupAddress}
          onChange={(e) => setPickupAddress(e.target.value)}
          placeholder="مثال: سوق الخضار، شارع البحر، طنطا"
          className={inputClass}
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm text-slate-600">وصف مكان التفريغ</span>
        <input
          value={dropoffAddress}
          onChange={(e) => setDropoffAddress(e.target.value)}
          placeholder="مثال: مخزن أمام مسجد الرحمن، المحلة"
          className={inputClass}
        />
      </label>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>
      )}

      <button
        type="button"
        onClick={() => void submit()}
        disabled={!canSubmit}
        className="w-full rounded-xl bg-emerald-600 p-3.5 text-lg font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        {submitting ? 'جاري إرسال الطلب…' : 'اطلب العربية الآن'}
      </button>
      {!valid && (
        <p className="text-center text-xs text-slate-500">اكتب وصف مكان التحميل والتفريغ علشان السائق يوصل لك</p>
      )}
    </div>
  )
}