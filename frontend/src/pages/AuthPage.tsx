import { useState } from 'react'
import type { FormEvent } from 'react'
import type { AuthResult, SignUpInput } from '../hooks/useAuth'
import { normalizeEgyptPhone, validateEgyptPhone } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { UserRole } from '../types/db'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const inputClass =
  'w-full rounded-xl border-2 border-slate-200 p-3 outline-none focus:border-emerald-600'

interface Props {
  onSignIn: (email: string, password: string) => Promise<AuthResult>
  onSignUp: (input: SignUpInput) => Promise<AuthResult>
  onResetPassword: (email: string) => Promise<AuthResult>
  initialError?: string | null
  onClearInitialError?: () => void
}

export default function AuthPage({
  onSignIn,
  onSignUp,
  onResetPassword,
  initialError,
  onClearInitialError,
}: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login')
  const [role, setRole] = useState<UserRole>('merchant')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneConfirm, setPhoneConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  function switchMode(next: 'login' | 'signup' | 'forgot') {
    setMode(next)
    setError(null)
    setInfo(null)
    onClearInitialError?.()
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    onClearInitialError?.()

    if (mode === 'forgot') {
      if (!EMAIL_RE.test(email.trim())) {
        setError('اكتب الإيميل بشكل صحيح')
        return
      }
      setBusy(true)
      const result = await onResetPassword(email.trim())
      setBusy(false)
      if (result.error) setError(result.error)
      if (result.info) setInfo(result.info)
      return
    }

    const normalizedPhone = normalizeEgyptPhone(phone)
    if (mode === 'signup') {
      if (fullName.trim().length < 3) {
        setError('اكتب اسمك بالكامل')
        return
      }
      const phoneError = validateEgyptPhone(normalizedPhone)
      if (phoneError) {
        setError(phoneError)
        return
      }
      if (normalizedPhone !== normalizeEgyptPhone(phoneConfirm)) {
        setError('رقمين الموبايل مش متطابقين — راجع الرقم كويس')
        return
      }
    }
    if (password.length < 6) {
      setError('كلمة السر لازم تكون ٦ حروف أو أرقام على الأقل')
      return
    }

    setBusy(true)
    if (mode === 'signup') {
      // التحقق الفوري من عدم استخدام رقم الموبايل لحساب آخر قبل إنشاء الحساب
      const { data: available, error: checkErr } = await supabase.rpc('check_phone_available', {
        p_phone: normalizedPhone,
      })
      if (checkErr) {
        if (checkErr.code !== '42883') {
          console.error('check_phone_available error:', checkErr)
        }
      } else if (available === false) {
        setBusy(false)
        setError('الرقم ده مسجّل قبل كده، سجّل دخولك أو استخدم رقم تاني')
        return
      }
    }

    const result =
      mode === 'login'
        ? await onSignIn(email.trim(), password)
        : await onSignUp({
            fullName: fullName.trim(),
            phone: normalizedPhone,
            email: email.trim(),
            password,
            role,
          })
    setBusy(false)

    if (result.error) setError(result.error)
    if (result.info) setInfo(result.info)
  }

  const visibleError = error ?? initialError ?? null

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-slate-800">
      <div className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-sm">
        <header className="text-center">
          <h1 className="text-3xl font-bold text-emerald-700">نقلة الذكي</h1>
          <p className="text-slate-500">
            {mode === 'forgot' ? 'استعادة كلمة السر' : 'نقل البضائع داخل محافظة الغربية'}
          </p>
        </header>

        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            {(['login', 'signup'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-lg p-2.5 font-bold transition ${
                  mode === m ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
                }`}
              >
                {m === 'login' ? 'تسجيل الدخول' : 'حساب جديد'}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          {mode === 'forgot' && (
            <p className="text-sm leading-relaxed text-slate-600">
              اكتب الإيميل اللي سجّلت بيه، وهنبعتلك رابط تعمل منه كلمة سر جديدة.
            </p>
          )}

          {mode === 'signup' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['merchant', 'تاجر / عميل', 'عايز أنقل بضاعة'],
                    ['driver', 'سائق', 'عندي عربية نقل'],
                  ] as const
                ).map(([value, title, hint]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={role === value}
                    onClick={() => setRole(value)}
                    className={`rounded-xl border-2 p-3 text-start transition ${
                      role === value
                        ? 'border-emerald-600 bg-emerald-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="block font-bold">{title}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>

              <input
                id="full-name"
                name="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="الاسم بالكامل"
                autoComplete="name"
                className={inputClass}
              />
              <div className="space-y-2">
                <input
                  id="phone"
                  name="phone"
                  value={phone}
                  onChange={(e) => setPhone(normalizeEgyptPhone(e.target.value))}
                  inputMode="tel"
                  maxLength={14}
                  placeholder="رقم الموبايل (01012345678)"
                  autoComplete="tel"
                  className={inputClass}
                  dir="ltr"
                />
                <input
                  id="phone-confirm"
                  name="phoneConfirm"
                  value={phoneConfirm}
                  onChange={(e) => setPhoneConfirm(normalizeEgyptPhone(e.target.value))}
                  inputMode="tel"
                  maxLength={14}
                  placeholder="أكّد رقم الموبايل"
                  autoComplete="off"
                  className={inputClass}
                  dir="ltr"
                />
                <p className="text-xs text-slate-500">
                  الرقم ده هو الوسيلة الوحيدة للتواصل بين التاجر والسائق — تأكد إنه شغّال وعليه واتساب.
                </p>
              </div>
            </>
          )}

          <input
            id="email"
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="الإيميل"
            autoComplete="email"
            className={inputClass}
            dir="ltr"
          />

          {mode !== 'forgot' && (
            <input
              id="password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة السر"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className={inputClass}
              dir="ltr"
            />
          )}

          {mode === 'login' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-sm font-medium text-emerald-700 hover:underline"
              >
                نسيت كلمة السر؟
              </button>
            </div>
          )}

          {visibleError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">
              {visibleError}
            </div>
          )}
          {info && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-600 p-3.5 text-lg font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
          >
            {busy
              ? 'لحظة…'
              : mode === 'login'
                ? 'دخول'
                : mode === 'signup'
                  ? 'إنشاء الحساب'
                  : 'إرسال رابط الاستعادة'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full rounded-xl p-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              الرجوع لتسجيل الدخول
            </button>
          )}
        </form>
      </div>
    </div>
  )
}