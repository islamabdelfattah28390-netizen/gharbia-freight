import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile, UserRole } from '../types/db'

export interface AuthResult {
  error?: string
  info?: string
}

export interface SignUpInput {
  fullName: string
  phone: string
  email: string
  password: string
  role: UserRole
}

function arabicError(message: string, code?: string): string {
  const m = message.toLowerCase()
  const c = (code ?? '').toLowerCase()
  if (m.includes('invalid login') || c === 'invalid_credentials') return 'الإيميل أو كلمة السر غلط'
  if (
    m.includes('already registered') ||
    c === 'user_already_exists' ||
    c === 'email_exists' ||
    (c === '23505' && m.includes('email'))
  ) {
    return 'الإيميل ده مسجّل قبل كده'
  }
  if (m.includes('email not confirmed') || c === 'email_not_confirmed') {
    return 'لازم تأكد الإيميل الأول من الرسالة اللي وصلتك'
  }
  if (m.includes('same password') || m.includes('should be different') || c === 'same_password') {
    return 'كلمة السر الجديدة لازم تكون مختلفة عن القديمة'
  }
  if (m.includes('at least') || c === 'weak_password') {
    return 'كلمة السر لازم تكون ٦ حروف أو أرقام على الأقل'
  }
  if (m.includes('rate limit') || c.includes('rate_limit')) {
    return 'محاولات كتير، استنى شوية وجرّب تاني'
  }
  if (
    c === '23505' ||
    m.includes('23505') ||
    m.includes('phone') ||
    m.includes('idx_profiles_phone_unique') ||
    m.includes('duplicate key')
  ) {
    return 'الرقم ده مسجّل قبل كده، سجّل دخولك أو استخدم رقم تاني'
  }
  if (m.includes('database error')) {
    return 'حصلت مشكلة في حفظ بيانات الحساب دلوقتي، اتأكد من بياناتك وجرّب تاني. لو المشكلة اتكررت ابعتلنا رسالة.'
  }
  if (m.includes('invalid email') || m.includes('valid email')) return 'الإيميل مش مكتوب صح'
  if (m.includes('expired') || m.includes('session missing') || m.includes('invalid_token')) {
    return 'الرابط انتهت صلاحيته أو غير صالح، اطلب رابط جديد'
  }
  return 'حصل خطأ، جرّب تاني'
}

// قراءة أخطاء الروابط المنتهية (مثل رابط استعادة كلمة السر) من الرابط عند فتح الصفحة
function readUrlAuthError(): string | null {
  if (typeof window === 'undefined') return null
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
  const search = window.location.search.startsWith('?') ? window.location.search.slice(1) : ''
  const params = new URLSearchParams(hash || search)
  const code = params.get('error_code') || ''
  const desc = params.get('error_description') || params.get('error') || ''
  if (!code && !desc) return null
  window.history.replaceState(null, '', window.location.pathname)
  if (code === 'otp_expired' || desc.toLowerCase().includes('expired')) {
    return 'الرابط انتهت صلاحيته أو اتستخدم قبل كده، اطلب رابط جديد'
  }
  return 'الرابط غير صالح، اطلب رابط جديد'
}

function isRecoveryUrl(): boolean {
  if (typeof window === 'undefined') return false
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
  const search = window.location.search.startsWith('?') ? window.location.search.slice(1) : ''
  return (
    new URLSearchParams(hash).get('type') === 'recovery' ||
    new URLSearchParams(search).get('type') === 'recovery'
  )
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [recoveryMode, setRecoveryMode] = useState<boolean>(() => isRecoveryUrl())
  const [authError, setAuthError] = useState<string | null>(() => readUrlAuthError())

  useEffect(() => {
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setSession(data.session)
      setReady(true)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') {
        setAuthError(null)
        setRecoveryMode(true)
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false)
      }
    })
    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id

  useEffect(() => {
    if (!userId) {
      setProfile(null)
      setProfileError(null)
      return
    }
    let cancelled = false
    setProfileError(null)
    void supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setProfile(null)
          setProfileError('مش قادر أحمّل بيانات حسابك')
        } else {
          setProfile(data as Profile)
        }
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      console.error('Auth signIn error:', { message: error.message, code: error.code, status: error.status })
      return { error: arabicError(error.message, error.code) }
    }
    return {}
  }, [])

  const signUp = useCallback(async (input: SignUpInput): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName, phone: input.phone, role: input.role },
      },
    })
    if (error) {
      console.error('Auth signUp error:', { message: error.message, code: error.code, status: error.status })
      return { error: arabicError(error.message, error.code) }
    }
    if (!data.session) {
      return { info: 'تم إنشاء الحساب. افتح بريدك واضغط على رابط التأكيد، وبعدها سجّل دخول.' }
    }
    return {}
  }, [])

  const resetPassword = useCallback(async (email: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    if (error) {
      console.error('Auth resetPassword error:', { message: error.message, code: error.code, status: error.status })
      return { error: arabicError(error.message, error.code) }
    }
    return {
      info: 'لو الإيميل ده مسجّل عندنا، هيوصلك رابط إعادة تعيين كلمة السر (وشوف الـ Spam لو مش ظاهر).',
    }
  }, [])

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) {
      console.error('Auth updatePassword error:', { message: error.message, code: error.code, status: error.status })
      return { error: arabicError(error.message, error.code) }
    }
    // تنظيف الرابط من أي رموز استعادة بعد النجاح
    window.history.replaceState(null, '', window.location.pathname)
    return { info: 'تم تغيير كلمة السر بنجاح' }
  }, [])

  const exitRecovery = useCallback(() => {
    setRecoveryMode(false)
  }, [])

  const clearAuthError = useCallback(() => {
    setAuthError(null)
  }, [])

  const signOut = useCallback(async () => {
    setRecoveryMode(false)
    await supabase.auth.signOut()
  }, [])

  const loading = !ready || (!!userId && !profile && !profileError && !recoveryMode)

  return {
    session,
    profile,
    profileError,
    loading,
    recoveryMode,
    authError,
    clearAuthError,
    signIn,
    signUp,
    resetPassword,
    updatePassword,
    exitRecovery,
    signOut,
  }
}