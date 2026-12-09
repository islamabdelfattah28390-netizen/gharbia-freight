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

function arabicError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login')) return 'الإيميل أو كلمة السر غلط'
  if (m.includes('already registered')) return 'الإيميل ده مسجّل قبل كده'
  if (m.includes('email not confirmed')) return 'لازم تأكد الإيميل الأول من الرسالة اللي وصلتك'
  if (m.includes('at least')) return 'كلمة السر لازم تكون ٦ حروف أو أرقام على الأقل'
  if (m.includes('rate limit')) return 'محاولات كتير، استنى شوية وجرّب تاني'
  if (m.includes('database error')) return 'رقم الموبايل ده مسجّل قبل كده أو البيانات غير صحيحة'
  if (m.includes('invalid email') || m.includes('valid email')) return 'الإيميل مش مكتوب صح'
  return 'حصل خطأ، جرّب تاني'
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setSession(data.session)
      setReady(true)
    })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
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
      .select('id, full_name, phone, role')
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
    return error ? { error: arabicError(error.message) } : {}
  }, [])

  const signUp = useCallback(async (input: SignUpInput): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName, phone: input.phone, role: input.role },
      },
    })
    if (error) return { error: arabicError(error.message) }
    if (!data.session) {
      return { info: 'تم إنشاء الحساب. افتح بريدك واضغط على رابط التأكيد، وبعدها سجّل دخول.' }
    }
    return {}
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const loading = !ready || (!!userId && !profile && !profileError)

  return { session, profile, profileError, loading, signIn, signUp, signOut }
}