import { useState } from 'react'
import type { FormEvent } from 'react'
import type { AuthResult } from '../hooks/useAuth'

const inputClass =
  'w-full rounded-xl border-2 border-slate-200 p-3 outline-none focus:border-emerald-600'

interface Props {
  onUpdatePassword: (newPassword: string) => Promise<AuthResult>
  onDone: () => void
  onCancel: () => void
}

export default function ResetPasswordPage({ onUpdatePassword, onDone, onCancel }: Props) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError('كلمة السر لازم تكون ٦ حروف أو أرقام على الأقل')
      return
    }
    if (password !== confirmPassword) {
      setError('كلمتين السر مش متطابقين')
      return
    }

    setBusy(true)
    const result = await onUpdatePassword(password)
    setBusy(false)

    if (result.error) {
      setError(result.error)
      return
    }
    setDone(true)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-slate-800">
      <div className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-sm">
        <header className="text-center">
          <h1 className="text-3xl font-bold text-emerald-700">نقلة الذكي</h1>
          <p className="text-slate-500">تعيين كلمة سر جديدة</p>
        </header>

        {done ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-emerald-800">
              تم تغيير كلمة السر بنجاح!
            </div>
            <button
              type="button"
              onClick={onDone}
              className="w-full rounded-xl bg-emerald-600 p-3.5 text-lg font-bold text-white hover:bg-emerald-700"
            >
              الدخول للتطبيق
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="space-y-3">
            <input
              id="new-password"
              name="newPassword"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة السر الجديدة"
              autoComplete="new-password"
              className={inputClass}
              dir="ltr"
            />
            <input
              id="confirm-password"
              name="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="تأكيد كلمة السر الجديدة"
              autoComplete="new-password"
              className={inputClass}
              dir="ltr"
            />

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-600 p-3.5 text-lg font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
            >
              {busy ? 'لحظة…' : 'حفظ كلمة السر الجديدة'}
            </button>

            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-xl p-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              إلغاء والرجوع لتسجيل الدخول
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
