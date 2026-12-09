import { useEffect } from 'react'
import type { ReactNode } from 'react'
import InstallPrompt from './components/pwa/InstallPrompt'
import { useAuth } from './hooks/useAuth'
import AuthPage from './pages/AuthPage'
import DriverDashboard from './pages/DriverDashboard'
import MerchantPage from './pages/MerchantPage'

const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100 p-6 text-slate-700">
      {children}
    </div>
  )
}

export default function App() {
  const { session, profile, profileError, loading, signIn, signUp, signOut } = useAuth()

  // سيرفر Render المجاني بينام لو مفيش استخدام، فنصحّيه بدري أول ما التطبيق يفتح
  useEffect(() => {
    fetch(`${API_URL}/health`).catch(() => undefined)
  }, [])

  const handleSignOut = () => void signOut()

  let screen: ReactNode
  if (loading) {
    screen = <Centered>جاري التحميل…</Centered>
  } else if (!session) {
    screen = <AuthPage onSignIn={signIn} onSignUp={signUp} />
  } else if (!profile) {
    screen = (
      <Centered>
        <p className="text-red-700">{profileError ?? 'حصل خطأ في تحميل الحساب'}</p>
        <button
          type="button"
          onClick={handleSignOut}
          className="rounded-xl bg-emerald-600 px-5 py-2.5 font-bold text-white"
        >
          تسجيل الخروج
        </button>
      </Centered>
    )
  } else if (profile.role === 'driver') {
    screen = <DriverDashboard profile={profile} onSignOut={handleSignOut} />
  } else {
    screen = <MerchantPage profile={profile} onSignOut={handleSignOut} />
  }

  return (
    <>
      {screen}
      <InstallPrompt />
    </>
  )
}
