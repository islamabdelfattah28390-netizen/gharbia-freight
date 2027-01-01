import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { num, shortDate } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import type { TopUpPaymentMethod, TopUpStatus, WalletTopUp } from '../../types/db'

const VODAFONE_CASH_NUMBER = '01017076777'
const INSTAPAY_ADDRESS = 'islam.0269@instapay'

const METHOD_LABEL: Record<TopUpPaymentMethod, string> = {
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
}

const STATUS_STYLE: Record<TopUpStatus, { label: string; className: string }> = {
  pending: { label: 'قيد المراجعة', className: 'bg-amber-100 text-amber-800' },
  approved: { label: 'تمت الموافقة', className: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'مرفوض', className: 'bg-red-100 text-red-700' },
}

interface Props {
  driverId: string
  onClose: () => void
  onSubmitted?: () => void
}

export default function TopUpModal({ driverId, onClose, onSubmitted }: Props) {
  const [method, setMethod] = useState<TopUpPaymentMethod>('vodafone_cash')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [history, setHistory] = useState<WalletTopUp[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true)
    const { data, error: err } = await supabase
      .from('wallet_topups')
      .select('id, driver_id, amount, payment_method, sender_reference, status, admin_note, created_at, reviewed_at')
      .eq('driver_id', driverId)
      .order('created_at', { ascending: false })
      .limit(15)
    if (!err && data) {
      setHistory(data as WalletTopUp[])
    }
    setLoadingHistory(false)
  }, [driverId])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      setTimeout(() => setCopied((prev) => (prev === key ? null : prev)), 2000)
    } catch {
      setCopied(null)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const numericAmount = Number(amount)
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('اكتب مبلغ صحيح أكبر من صفر')
      return
    }
    const cleanRef = reference.trim()
    if (cleanRef.length < 3) {
      setError('اكتب رقم الموبايل المحوّل منه أو مرجع العملية')
      return
    }

    setSubmitting(true)
    const { error: err } = await supabase.from('wallet_topups').insert({
      driver_id: driverId,
      amount: Math.round(numericAmount * 100) / 100,
      payment_method: method,
      sender_reference: cleanRef,
    })
    setSubmitting(false)

    if (err) {
      console.error('Insert topup error:', err)
      setError(
        err.code === '42P01'
          ? 'جدول طلبات الشحن لسه ماتفعّلش في قاعدة البيانات'
          : 'مقدرناش نبعت طلب الشحن دلوقتي، جرّب تاني',
      )
      return
    }

    setAmount('')
    setReference('')
    setSuccess('تم إرسال طلب الشحن ✓ هتتم مراجعته وإضافة الرصيد لمحفظتك قريباً.')
    await loadHistory()
    onSubmitted?.()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="شحن المحفظة وتسديد العمولة"
    >
      <div className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">شحن المحفظة / تسديد العمولة</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg px-2.5 py-1 text-lg font-bold text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        {/* بيانات التحويل مع نسخ سريع */}
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <p className="font-medium text-emerald-950">حوّل المبلغ على أي حساب من دول وبعدها سجّل بيانات التحويل:</p>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-white p-2.5">
            <div>
              <div className="text-xs text-slate-500">فودافون كاش</div>
              <div className="font-bold text-slate-800" dir="ltr">
                {VODAFONE_CASH_NUMBER}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyText('vc', VODAFONE_CASH_NUMBER)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {copied === 'vc' ? 'تم النسخ ✓' : 'نسخ'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-white p-2.5">
            <div>
              <div className="text-xs text-slate-500">إنستاباي (InstaPay)</div>
              <div className="font-bold text-slate-800" dir="ltr">
                {INSTAPAY_ADDRESS}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyText('ip', INSTAPAY_ADDRESS)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {copied === 'ip' ? 'تم النسخ ✓' : 'نسخ'}
            </button>
          </div>
        </div>

        {/* نموذج إرسال طلب الشحن */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(['vodafone_cash', 'instapay'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
                className={`rounded-xl border-2 p-2.5 text-sm font-bold transition ${
                  method === m
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>

          <label className="block">
            <span className="mb-1 block text-sm font-bold">المبلغ المحوّل (جنيه)</span>
            <input
              id="topup-amount"
              name="topupAmount"
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 200"
              className="w-full rounded-xl border-2 border-slate-200 p-2.5 outline-none focus:border-emerald-600"
              dir="ltr"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-bold">
              {method === 'vodafone_cash' ? 'رقم الموبايل المحوّل منه' : 'عنوان إنستاباي أو مرجع العملية'}
            </span>
            <input
              id="topup-reference"
              name="topupReference"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={method === 'vodafone_cash' ? '01012345678' : 'مثال: ahmed@instapay أو رقم المرجع'}
              className="w-full rounded-xl border-2 border-slate-200 p-2.5 outline-none focus:border-emerald-600"
              dir="ltr"
            />
          </label>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-sm text-red-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-sm text-emerald-800">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
          >
            {submitting ? 'جاري الإرسال…' : 'إرسال طلب الشحن'}
          </button>
        </form>

        {/* سجل طلبات الشحن */}
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <h4 className="text-sm font-bold text-slate-700">سجل طلبات الشحن</h4>
          {loadingHistory ? (
            <p className="text-center text-xs text-slate-500">جاري تحميل السجل…</p>
          ) : history.length === 0 ? (
            <p className="text-center text-xs text-slate-500">مفيش طلبات شحن سابقة لسه.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {history.map((item) => {
                const st = STATUS_STYLE[item.status]
                return (
                  <li key={item.id} className="space-y-1 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">{num(item.amount, 2)} جنيه</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                      <span>
                        {METHOD_LABEL[item.payment_method]} · <span dir="ltr">{item.sender_reference}</span>
                      </span>
                      <span>{shortDate(item.created_at)}</span>
                    </div>
                    {item.admin_note && (
                      <p className="text-xs text-slate-600">ملاحظة الإدارة: {item.admin_note}</p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
