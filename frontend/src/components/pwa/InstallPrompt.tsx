// frontend/src/components/pwa/InstallPrompt.tsx
import { useEffect, useState } from 'react'

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const KEY = 'gharbia-install-dismissed'

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** شريط يعرض على المستخدم تثبيت التطبيق على شاشة الموبايل. */
export default function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  const [dismissed, setDismissed] = useState(readDismissed)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvent(e as InstallEvent)
    }
    const onInstalled = () => setEvent(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  if (dismissed || isStandalone() || (!event && !ios)) return null

  function dismiss() {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // تجاهل
    }
    setDismissed(true)
  }

  async function install() {
    if (!event) return
    await event.prompt()
    await event.userChoice
    setEvent(null)
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-[2000] flex items-center gap-3 rounded-2xl bg-emerald-800 p-4 text-white shadow-lg">
      <div className="flex-1 text-sm">
        <div className="font-bold">ثبّت «نقلة الذكي» على موبايلك</div>
        {event ? (
          <div className="text-emerald-100">يفتح بسرعة من الشاشة الرئيسية زي أي تطبيق</div>
        ) : (
          <div className="text-emerald-100">
            اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»
          </div>
        )}
      </div>
      {event && (
        <button
          type="button"
          onClick={() => void install()}
          className="rounded-xl bg-white px-4 py-2 font-bold text-emerald-800"
        >
          تثبيت
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        className="rounded-xl bg-white/15 px-3 py-2 text-sm font-medium"
      >
        لاحقاً
      </button>
    </div>
  )
}