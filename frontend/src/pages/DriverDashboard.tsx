import { useEffect, useState } from 'react'
import AppHeader from '../components/layout/AppHeader'
import PhoneBadge from '../components/common/PhoneBadge'
import TopUpModal from '../components/driver/TopUpModal'
import VehicleForm from '../components/driver/VehicleForm'
import WalletCard from '../components/driver/WalletCard'
import StatusBadge from '../components/shipment/StatusBadge'
import { SHIPMENT_TTL_MS } from '../config/gharbia'
import { useShipments } from '../hooks/useShipments'
import { useWallet } from '../hooks/useWallet'
import {
  VEHICLE_LABEL,
  expiryCountdown,
  isShipmentExpired,
  num,
  osmLink,
  timeAgo,
  whatsappLink,
} from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Profile, Shipment, Vehicle } from '../types/db'

interface Props {
  profile: Profile
  onOpenAdmin?: () => void
  onSignOut: () => void
}

type Message = { type: 'ok' | 'error'; text: string }

function TripDetails({ s }: { s: Shipment }) {
  const link = 'text-emerald-700 underline'
  return (
    <div className="space-y-2 text-sm">
      <div>
        <span className="font-bold text-green-700">من: </span>
        {s.pickup_address}{' '}
        <a href={osmLink(s.pickup_lat, s.pickup_lon)} target="_blank" rel="noreferrer" className={link}>
          الخريطة
        </a>
      </div>
      <div>
        <span className="font-bold text-red-700">إلى: </span>
        {s.dropoff_address}{' '}
        <a href={osmLink(s.dropoff_lat, s.dropoff_lon)} target="_blank" rel="noreferrer" className={link}>
          الخريطة
        </a>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
        <span>المسافة: {s.distance_km != null ? `${num(s.distance_km)} كم` : '—'}</span>
        <span>الوزن: {s.cargo_weight_kg ? `${num(s.cargo_weight_kg, 0)} كجم` : 'غير محدد'}</span>
        {s.needs_loaders && <span className="font-bold">محتاج عمال تحميل/تفريغ</span>}
      </div>
    </div>
  )
}

type PushState = 'loading' | 'unsupported' | 'blocked' | 'off' | 'on'

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim()

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** كارت تفعيل الإشعارات — بيظهر للسائق بس لو الإشعارات مش مفعّلة */
function NotificationsCard({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState>('loading')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function check() {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (!cancelled) setState('unsupported')
        return
      }
      if (Notification.permission === 'denied') {
        if (!cancelled) setState('blocked')
        return
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration()
        const sub = reg ? await reg.pushManager.getSubscription() : null
        if (!cancelled) setState(sub && Notification.permission === 'granted' ? 'on' : 'off')
      } catch {
        if (!cancelled) setState('off')
      }
    }

    void check()
    return () => {
      cancelled = true
    }
  }, [])

  async function enable() {
    setNote(null)
    if (!VAPID_PUBLIC_KEY) {
      setNote('مفتاح الإشعارات مش متظبط على السيرفر')
      return
    }
    setBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY).buffer as ArrayBuffer,
      })
      const json = sub.toJSON()
      const { error: err } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: userId,
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? '',
          auth: json.keys?.auth ?? '',
        },
        { onConflict: 'endpoint' },
      )
      if (err) throw err
      setState('on')
      setNote('تمام، هيوصلك إشعار أول ما ينزل طلب مناسب.')
    } catch (err) {
      console.error('push subscribe failed:', err)
      setNote('مش قادر أفعّل الإشعارات، جرّب تاني')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'loading' || state === 'on' || state === 'unsupported') return null

  if (state === 'blocked') {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع من علامة القفل جنب العنوان،
        وخلي الإشعارات «مسموح»، وبعدها اعمل تحديث للصفحة.
      </div>
    )
  }

  return (
    <div className="space-y-2 rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4">
      <p className="text-sm text-emerald-900">
        فعّل الإشعارات عشان تعرف بالطلبات الجديدة أول ما تنزل، من غير ما تسيب الصفحة مفتوحة.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void enable()}
        className="w-full rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
      >
        {busy ? 'لحظة…' : 'فعّل الإشعارات'}
      </button>
      {note && <p className="text-xs text-red-700">{note}</p>}
    </div>
  )
}

export default function DriverDashboard({ profile, onOpenAdmin, onSignOut }: Props) {
  // undefined = لسه بيحمّل | null = مفيش عربية مسجلة
  const [vehicle, setVehicle] = useState<Vehicle | null | undefined>(undefined)
  const [vehicleError, setVehicleError] = useState<string | null>(null)
  const [topUpOpen, setTopUpOpen] = useState(false)
  const { shipments, people, loading, error, refresh } = useShipments(profile.id)
  const {
    wallet,
    transactions,
    settings,
    blocked,
    loading: walletLoading,
    refresh: refreshWallet,
  } = useWallet(profile.id)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    void supabase
      .from('vehicles')
      .select('*')
      .eq('driver_id', profile.id)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (cancelled) return
        if (err) setVehicleError('مش قادر أحمّل بيانات عربيتك')
        else setVehicle((data as Vehicle | null) ?? null)
      })
    return () => {
      cancelled = true
    }
  }, [profile.id])

  const mine = shipments.filter((s) => s.driver_id === profile.id)
  const active = mine.find((s) => s.status === 'accepted' || s.status === 'in_transit')
  const waitingTrips = mine.filter(
    (s) => s.status === 'awaiting_confirmation' || s.status === 'disputed',
  )
  const completed = mine.filter((s) => s.status === 'completed')
  const tripsValue = completed.reduce((sum, s) => sum + (s.suggested_price ?? 0), 0)
  const available = vehicle
    ? shipments.filter(
        (s) =>
          s.status === 'pending' &&
          !isShipmentExpired(s, now) &&
          s.vehicle_type === vehicle.vehicle_type &&
          (!s.cargo_weight_kg || s.cargo_weight_kg <= vehicle.max_load_kg),
      )
    : []

  async function accept(s: Shipment) {
    if (!vehicle) return
    if (blocked) {
      setMessage({ type: 'error', text: 'رصيدك وصل للحد الأدنى، اشحن محفظتك علشان تقبل طلبات جديدة' })
      return
    }
    if (isShipmentExpired(s)) {
      setMessage({ type: 'error', text: 'الطلب ده انتهت صلاحيته' })
      await refresh()
      return
    }
    setBusyId(s.id)
    setMessage(null)
    const minCreatedAt = new Date(Date.now() - SHIPMENT_TTL_MS).toISOString()
    const { data, error: err } = await supabase
      .from('shipments')
      .update({ status: 'accepted', driver_id: profile.id, vehicle_id: vehicle.id })
      .eq('id', s.id)
      .eq('status', 'pending')
      .is('driver_id', null)
      .gte('created_at', minCreatedAt)
      .select('id')

    if (err) setMessage({ type: 'error', text: err.message })
    else if (!data || data.length === 0)
      setMessage({ type: 'error', text: 'الطلب ده انتهت صلاحيته أو اتقبل من سائق تاني أو التاجر لغاه' })
    else setMessage({ type: 'ok', text: 'تم قبول الطلب ✓ تواصل مع التاجر وابدأ الرحلة' })

    setBusyId(null)
    await refresh()
  }

  async function advance(s: Shipment, next: 'in_transit' | 'awaiting_confirmation') {
    if (
      next === 'awaiting_confirmation' &&
      !window.confirm(
        `متأكد إنك سلّمت الشحنة؟ هيوصل للتاجر إشعار لتأكيد الاستلام، وعمولة التطبيق (${num(settings.commissionRate * 100, 0)}٪) هتتخصم بعد تأكيده (أو تلقائياً بعد ٢٤ ساعة لو مفيش اعتراض).`,
      )
    )
      return
    setBusyId(s.id)
    setMessage(null)
    const { data, error: err } = await supabase
      .from('shipments')
      .update({ status: next })
      .eq('id', s.id)
      .eq('driver_id', profile.id)
      .eq('status', s.status)
      .select('id')

    if (err) {
      console.error('Advance shipment error:', err)
      setMessage({
        type: 'error',
        text:
          err.code === '23514'
            ? 'لازم تحديث إعدادات قاعدة البيانات الأول لتفعيل تأكيد التسليم'
            : err.message,
      })
    } else if (!data || data.length === 0)
      setMessage({ type: 'error', text: 'مقدرناش نحدّث الحالة، جرّب تاني' })
    else if (next === 'awaiting_confirmation')
      setMessage({
        type: 'ok',
        text: 'تم تسجيل التسليم ✓ في انتظار تأكيد التاجر لاستكمال الرحلة وخصم العمولة',
      })

    setBusyId(null)
    await Promise.all([refresh(), refreshWallet()])
  }

  const header = (
    <AppHeader
      name={profile.full_name}
      roleLabel="سائق"
      isAdmin={Boolean(profile.is_admin)}
      onOpenAdmin={onOpenAdmin}
      onSignOut={onSignOut}
    />
  )

  if (vehicleError) {
    return (
      <div className="min-h-screen bg-slate-100">
        {header}
        <p className="p-6 text-center text-red-700">{vehicleError}</p>
      </div>
    )
  }

  if (vehicle === undefined) {
    return (
      <div className="min-h-screen bg-slate-100">
        {header}
        <p className="p-6 text-center text-slate-500">جاري التحميل…</p>
      </div>
    )
  }

  if (vehicle === null) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-800">
        {header}
        <div className="p-4">
          <VehicleForm driverId={profile.id} onCreated={setVehicle} />
        </div>
      </div>
    )
  }

  const merchant = active ? people[active.merchant_id] : undefined

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      {header}

      <div className="mx-auto max-w-3xl space-y-6 p-4">
        {/* المحفظة */}
        <div className="space-y-2">
          <WalletCard
            wallet={wallet}
            transactions={transactions}
            settings={settings}
            blocked={blocked}
            loading={walletLoading}
          />
          <button
            type="button"
            onClick={() => setTopUpOpen(true)}
            className="w-full rounded-xl bg-emerald-600 p-3 font-bold text-white shadow-sm hover:bg-emerald-700"
          >
            شحن المحفظة / تسديد العمولة
          </button>
        </div>

        {topUpOpen && (
          <TopUpModal
            driverId={profile.id}
            onClose={() => setTopUpOpen(false)}
            onSubmitted={() => void refreshWallet()}
          />
        )}

        {/* ملخص */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="text-xs text-slate-500">عربيتك</div>
            <div className="font-bold">{VEHICLE_LABEL[vehicle.vehicle_type]}</div>
            <div className="text-xs text-slate-500">{vehicle.plate_number}</div>
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="text-xs text-slate-500">الحالة</div>
            <div className={`font-bold ${active ? 'text-indigo-700' : 'text-emerald-700'}`}>
              {active ? 'في رحلة' : 'متاح'}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="text-xs text-slate-500">رحلات مكتملة</div>
            <div className="font-bold">{num(completed.length, 0)}</div>
            <div className="text-xs text-slate-500">بقيمة {num(tripsValue, 0)} جنيه</div>
          </div>
        </div>

        <NotificationsCard userId={profile.id} />

        {message && (
          <div
            className={`rounded-xl border p-3 ${
              message.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {message.text}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>
        )}

        {/* الرحلة الحالية */}
        {active && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold">رحلتك الحالية</h2>
            <div className="space-y-3 rounded-2xl border-2 border-indigo-500 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <StatusBadge status={active.status} />
                <span className="text-xl font-bold text-emerald-700">
                  {num(active.suggested_price ?? 0, 0)} جنيه
                </span>
              </div>

              <TripDetails s={active} />

              {merchant && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-3 text-sm">
                  <span>
                    التاجر: <b>{merchant.full_name}</b>
                  </span>
                  {merchant.phone && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={`tel:${merchant.phone}`} className="font-bold text-sky-700 underline">
                        {merchant.phone}
                      </a>
                      <PhoneBadge phone={merchant.phone} />
                      <a
                        href={whatsappLink(merchant.phone, 'أهلاً، أنا سائق نقلة الذكي بخصوص طلب الشحنة.')}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        واتساب
                      </a>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={busyId === active.id}
                onClick={() =>
                  void advance(active, active.status === 'accepted' ? 'in_transit' : 'awaiting_confirmation')
                }
                className="w-full rounded-xl bg-indigo-600 p-3.5 text-lg font-bold text-white hover:bg-indigo-700 disabled:bg-slate-300"
              >
                {active.status === 'accepted'
                  ? 'ابدأ الرحلة (تم التحميل)'
                  : 'تم التسليم (بانتظار تأكيد التاجر)'}
              </button>
            </div>
          </section>
        )}

        {/* رحلات بانتظار تأكيد التاجر أو المراجعة */}
        {waitingTrips.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold">رحلات بانتظار التأكيد / المراجعة</h2>
            {waitingTrips.map((s) => {
              const m = people[s.merchant_id]
              const disputed = s.status === 'disputed'
              return (
                <div
                  key={s.id}
                  className={`space-y-3 rounded-2xl border-2 bg-white p-4 shadow-sm ${
                    disputed ? 'border-red-300' : 'border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <StatusBadge status={s.status} />
                    <span className="text-lg font-bold text-emerald-700">
                      {num(s.suggested_price ?? 0, 0)} جنيه
                    </span>
                  </div>

                  <TripDetails s={s} />

                  {disputed ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      <p className="font-bold">التاجر سجّل اعتراض على التسليم</p>
                      {s.dispute_reason && <p className="mt-1">السبب: {s.dispute_reason}</p>}
                      <p className="mt-1 text-xs">لم تُخصم عمولة على الرحلة حتى مراجعة الإدارة.</p>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-purple-200 bg-purple-50 p-3 text-sm text-purple-900">
                      تم تسجيل التسليم من جهتك — بلّغ التاجر يأكد الاستلام من تطبيقه عشان تتقفل الرحلة.
                      لو مردّش خلال ٢٤ ساعة هتتأكد تلقائياً.
                    </p>
                  )}

                  {m?.phone && (
                    <div className="flex items-center justify-between rounded-xl bg-sky-50 p-2.5 text-sm">
                      <span>
                        التاجر: <b>{m.full_name}</b>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={`tel:${m.phone}`} className="font-bold text-sky-700 underline">
                          {m.phone}
                        </a>
                        <PhoneBadge phone={m.phone} />
                        <a
                          href={whatsappLink(m.phone, 'أهلاً، تم تسليم الشحنة — برجاء تأكيد الاستلام من تطبيق نقلة الذكي.')}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          واتساب
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )}

        {/* الطلبات المتاحة */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold">
            طلبات متاحة في الغربية
            <span className="ms-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-sm text-amber-800">
              {num(available.length, 0)}
            </span>
          </h2>

          {loading && <p className="text-center text-slate-500">جاري تحميل الطلبات…</p>}

          {!loading && available.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-slate-500">
              مفيش طلبات مناسبة لعربيتك دلوقتي. الصفحة بتتحدث لوحدها أول ما يوصل طلب جديد.
            </p>
          )}

          {available.map((s) => (
            <div key={s.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">{timeAgo(s.created_at)}</span>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                    {expiryCountdown(s, now)}
                  </span>
                </div>
                <span className="text-xl font-bold text-emerald-700">
                  {num(s.suggested_price ?? 0, 0)} جنيه
                </span>
              </div>

              <TripDetails s={s} />

              <button
                type="button"
                disabled={!!active || blocked || busyId === s.id}
                onClick={() => void accept(s)}
                className="w-full rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {blocked
                  ? 'اشحن محفظتك علشان تقبل طلبات'
                  : active
                    ? 'خلّص رحلتك الحالية الأول'
                    : busyId === s.id
                      ? 'لحظة…'
                      : 'اقبل الطلب'}
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
