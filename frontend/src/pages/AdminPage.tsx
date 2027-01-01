import { useCallback, useEffect, useState } from 'react'
import AppHeader from '../components/layout/AppHeader'
import PhoneBadge from '../components/common/PhoneBadge'
import { VEHICLE_LABEL, num, osmLink, shortDate, timeAgo, whatsappLink } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Profile, Shipment, TopUpPaymentMethod, WalletTopUp } from '../types/db'

type PersonMap = Record<string, Pick<Profile, 'full_name' | 'phone'>>

const METHOD_LABEL: Record<TopUpPaymentMethod, string> = {
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
}

interface Props {
  profile: Profile
  onBack: () => void
  onSignOut: () => void
}

export default function AdminPage({ profile, onBack, onSignOut }: Props) {
  const [tab, setTab] = useState<'disputes' | 'topups'>('disputes')
  const [disputes, setDisputes] = useState<Shipment[]>([])
  const [topups, setTopups] = useState<WalletTopUp[]>([])
  const [people, setPeople] = useState<PersonMap>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setError(null)
    setLoading(true)

    try {
      const [disputesRes, topupsRes] = await Promise.all([
        supabase
          .from('shipments_with_coords')
          .select('*')
          .eq('status', 'disputed')
          .order('created_at', { ascending: false }),
        supabase
          .from('wallet_topups')
          .select('id, driver_id, amount, payment_method, sender_reference, status, admin_note, created_at, reviewed_at')
          .eq('status', 'pending')
          .order('created_at', { ascending: true }),
      ])

      if (disputesRes.error) throw disputesRes.error
      if (topupsRes.error) throw topupsRes.error

      const dRows = (disputesRes.data ?? []) as Shipment[]
      const tRows = (topupsRes.data ?? []) as WalletTopUp[]

      setDisputes(dRows)
      setTopups(tRows)

      const ids = new Set<string>()
      for (const s of dRows) {
        ids.add(s.merchant_id)
        if (s.driver_id) ids.add(s.driver_id)
      }
      for (const t of tRows) ids.add(t.driver_id)

      if (ids.size > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, phone')
          .in('id', [...ids])
        const map: PersonMap = {}
        for (const p of (profs ?? []) as Profile[]) {
          map[p.id] = { full_name: p.full_name, phone: p.phone }
        }
        setPeople(map)
      }
    } catch (err) {
      console.error('Admin load error:', err)
      setError('مش قادر أحمّل بيانات لوحة الإدارة. اتأكد من تشغيل ملف الـ Migration في Supabase.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (profile.is_admin) void loadAll()
  }, [loadAll, profile.is_admin])

  async function resolveDispute(shipmentId: string, action: 'complete' | 'cancel') {
    const confirmText =
      action === 'complete'
        ? 'متأكد من اعتماد التسليم وخصم العمولة من محفظة السائق؟'
        : 'متأكد من إلغاء الرحلة لصالح التاجر بدون خصم عمولة؟'
    if (!window.confirm(confirmText)) return

    setError(null)
    setSuccess(null)
    setBusyKey(`dispute:${shipmentId}`)

    const { error: err } = await supabase.rpc('admin_resolve_dispute', {
      p_shipment_id: shipmentId,
      p_action: action,
    })

    setBusyKey(null)
    if (err) {
      console.error('admin_resolve_dispute error:', err)
      setError(err.message || 'مقدرناش ننفّذ الإجراء دلوقتي')
      return
    }

    setSuccess(
      action === 'complete'
        ? 'تم اعتماد التسليم وإقفال الرحلة وخصم العمولة بنجاح ✓'
        : 'تم إلغاء الرحلة لصالح التاجر بدون خصم عمولة ✓',
    )
    await loadAll()
  }

  async function reviewTopup(topupId: string, approve: boolean) {
    const confirmText = approve
      ? 'متأكد من اعتماد طلب الشحن وإضافة المبلغ فوراً لمحفظة السائق؟'
      : 'متأكد من رفض طلب الشحن ده؟'
    if (!window.confirm(confirmText)) return

    setError(null)
    setSuccess(null)
    setBusyKey(`topup:${topupId}`)

    const { error: err } = await supabase.rpc('admin_review_topup', {
      p_topup_id: topupId,
      p_approve: approve,
      p_note: notes[topupId]?.trim() || null,
    })

    setBusyKey(null)
    if (err) {
      console.error('admin_review_topup error:', err)
      setError(err.message || 'مقدرناش نراجع طلب الشحن دلوقتي')
      return
    }

    setSuccess(
      approve
        ? 'تم اعتماد الشحن وإضافة الرصيد لمحفظة السائق بنجاح ✓'
        : 'تم رفض طلب الشحن ✓',
    )
    await loadAll()
  }

  // حماية الواجهة لغير الأدمن (والحماية الفعلية موجودة في RLS و SECURITY DEFINER RPC)
  if (!profile.is_admin) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-800">
        <AppHeader name={profile.full_name} roleLabel="مستخدم" onSignOut={onSignOut} />
        <div className="mx-auto mt-16 max-w-md space-y-4 rounded-2xl bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-red-700">غير مصرح بالدخول</h1>
          <p className="text-sm text-slate-600">الصفحة دي مخصصة لإدارة تطبيق نقلة الذكي فقط.</p>
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 font-bold text-white hover:bg-emerald-700"
          >
            الرجوع للتطبيق
          </button>
        </div>
      </div>
    )
  }

  const tabClass = (active: boolean) =>
    `flex-1 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
      active ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'
    }`

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      <AppHeader name={profile.full_name} roleLabel="إدارة" onSignOut={onSignOut}>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium hover:bg-white/25"
        >
          الرجوع للتطبيق
        </button>
      </AppHeader>

      <main className="mx-auto max-w-4xl space-y-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">لوحة الإدارة</h1>
            <p className="text-sm text-slate-500">مراجعة اعتراضات التسليم واعتماد طلبات شحن المحافظ</p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {loading ? 'جاري التحديث…' : 'تحديث البيانات'}
          </button>
        </div>

        <div className="flex gap-2 rounded-2xl bg-slate-200/80 p-1.5">
          <button
            type="button"
            onClick={() => setTab('disputes')}
            className={tabClass(tab === 'disputes')}
          >
            الاعتراضات المعلقة
            <span className="ms-2 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700">
              {num(disputes.length, 0)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('topups')}
            className={tabClass(tab === 'topups')}
          >
            طلبات شحن المحافظ
            <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
              {num(topups.length, 0)}
            </span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {success}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm">
            جاري تحميل البيانات…
          </div>
        ) : tab === 'disputes' ? (
          <section className="space-y-4">
            {disputes.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm">
                مفيش اعتراضات معلقة حالياً 🎉
              </div>
            ) : (
              disputes.map((s) => {
                const merchant = people[s.merchant_id]
                const driver = s.driver_id ? people[s.driver_id] : undefined
                const busy = busyKey === `dispute:${s.id}`
                return (
                  <article
                    key={s.id}
                    className="space-y-3 rounded-2xl border-2 border-red-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">
                        اعتراض معلق
                      </span>
                      <span className="text-xs text-slate-500">{timeAgo(s.created_at)}</span>
                    </div>

                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                      <span className="font-bold">سبب اعتراض التاجر: </span>
                      {s.dispute_reason ?? 'غير مذكور'}
                    </div>

                    <div className="space-y-1 text-sm">
                      <div>
                        <span className="font-bold text-green-700">من: </span>
                        {s.pickup_address}{' '}
                        <a
                          href={osmLink(s.pickup_lat, s.pickup_lon)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 underline"
                        >
                          الخريطة
                        </a>
                      </div>
                      <div>
                        <span className="font-bold text-red-700">إلى: </span>
                        {s.dropoff_address}{' '}
                        <a
                          href={osmLink(s.dropoff_lat, s.dropoff_lon)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 underline"
                        >
                          الخريطة
                        </a>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-slate-600">
                        <span>{VEHICLE_LABEL[s.vehicle_type]}</span>
                        {s.distance_km != null && <span>{num(s.distance_km)} كم</span>}
                        {s.cargo_weight_kg && <span>{num(s.cargo_weight_kg, 0)} كجم</span>}
                        <span className="font-bold text-emerald-700">
                          {num(s.suggested_price ?? 0, 0)} جنيه
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                      <div className="rounded-xl bg-sky-50 p-3">
                        <div className="text-xs text-slate-500">التاجر</div>
                        <div className="font-bold">{merchant?.full_name ?? 'غير معروف'}</div>
                        {merchant?.phone && (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <a href={`tel:${merchant.phone}`} className="font-bold text-sky-700 underline">
                              {merchant.phone}
                            </a>
                            <PhoneBadge phone={merchant.phone} />
                            <a
                              href={whatsappLink(merchant.phone, 'أهلاً، معاك إدارة تطبيق نقلة الذكي بخصوص اعتراض الشحنة.')}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white"
                            >
                              واتساب
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-amber-50 p-3">
                        <div className="text-xs text-slate-500">السائق</div>
                        <div className="font-bold">{driver?.full_name ?? 'غير معروف'}</div>
                        {driver?.phone && (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <a href={`tel:${driver.phone}`} className="font-bold text-sky-700 underline">
                              {driver.phone}
                            </a>
                            <PhoneBadge phone={driver.phone} />
                            <a
                              href={whatsappLink(driver.phone, 'أهلاً، معاك إدارة تطبيق نقلة الذكي بخصوص اعتراض الشحنة.')}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white"
                            >
                              واتساب
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void resolveDispute(s.id, 'complete')}
                        className="rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
                      >
                        {busy ? 'لحظة…' : 'اعتماد التسليم وخصم العمولة'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void resolveDispute(s.id, 'cancel')}
                        className="rounded-xl border-2 border-red-300 bg-white p-3 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {busy ? 'لحظة…' : 'إلغاء الرحلة لصالح التاجر'}
                      </button>
                    </div>
                  </article>
                )
              })
            )}
          </section>
        ) : (
          <section className="space-y-4">
            {topups.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm">
                مفيش طلبات شحن معلقة حالياً
              </div>
            ) : (
              topups.map((t) => {
                const driver = people[t.driver_id]
                const busy = busyKey === `topup:${t.id}`
                return (
                  <article
                    key={t.id}
                    className="space-y-3 rounded-2xl border-2 border-amber-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-800">
                          {driver?.full_name ?? 'سائق'}
                        </div>
                        {driver?.phone && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <a href={`tel:${driver.phone}`} className="text-xs font-bold text-sky-700 underline">
                              {driver.phone}
                            </a>
                            <PhoneBadge phone={driver.phone} />
                          </div>
                        )}
                      </div>
                      <div className="text-end">
                        <div className="text-2xl font-bold text-emerald-700">
                          {num(t.amount, 2)} جنيه
                        </div>
                        <div className="text-xs text-slate-500">{shortDate(t.created_at)}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-slate-500">طريقة التحويل: </span>
                        <b>{METHOD_LABEL[t.payment_method]}</b>
                      </div>
                      <div>
                        <span className="text-slate-500">المرجع / الرقم: </span>
                        <b dir="ltr" className="inline-block">
                          {t.sender_reference}
                        </b>
                      </div>
                    </div>

                    <input
                      id={`admin-note-${t.id}`}
                      name={`adminNote-${t.id}`}
                      type="text"
                      value={notes[t.id] ?? ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="ملاحظة اختيارية للسائق (مثال: سبب الرفض إن وجد)"
                      className="w-full rounded-xl border-2 border-slate-200 p-2.5 text-sm outline-none focus:border-emerald-600"
                    />

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void reviewTopup(t.id, true)}
                        className="rounded-xl bg-emerald-600 p-3 font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
                      >
                        {busy ? 'لحظة…' : 'اعتماد وإضافة الرصيد'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void reviewTopup(t.id, false)}
                        className="rounded-xl border-2 border-red-300 bg-white p-3 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {busy ? 'لحظة…' : 'رفض'}
                      </button>
                    </div>
                  </article>
                )
              })
            )}
          </section>
        )}
      </main>
    </div>
  )
}
