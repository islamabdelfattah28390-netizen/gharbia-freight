// src/pages/MerchantPage.tsx
import { useMemo, useState } from 'react'
import AppHeader from '../components/layout/AppHeader'
import GharbiaMap from '../components/map/GharbiaMap'
import AiOrderAssistant, { type AiFilledOrder } from '../components/shipment/AiOrderAssistant'
import MyShipments from '../components/shipment/MyShipments'
import OrderPanel from '../components/shipment/OrderPanel'
import PointPicker from '../components/shipment/PointPicker'
import PriceCard from '../components/shipment/PriceCard'
import QuoteForm from '../components/shipment/QuoteForm'
import { inGharbia } from '../config/gharbia'
import { useQuote } from '../hooks/useQuote'
import type { Profile } from '../types/db'
import type { PickTarget, Point, QuoteRequest, VehicleType } from '../types/pricing'

interface Props {
  profile: Profile
  onOpenAdmin?: () => void
  onSignOut: () => void
}

export default function MerchantPage({ profile, onOpenAdmin, onSignOut }: Props) {
  const [tab, setTab] = useState<'new' | 'orders'>('new')
  const [pickup, setPickup] = useState<Point | null>(null)
  const [dropoff, setDropoff] = useState<Point | null>(null)
  const [target, setTarget] = useState<PickTarget>('pickup')
  const [vehicle, setVehicle] = useState<VehicleType>('quarter_truck')
  const [weight, setWeight] = useState('')
  const [needsLoaders, setNeedsLoaders] = useState(false)
  const [pickupAddress, setPickupAddress] = useState('')
  const [dropoffAddress, setDropoffAddress] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  function handlePick(p: Point) {
    if (!inGharbia(p.lat, p.lon)) {
      setNotice('الموقع ده خارج حدود محافظة الغربية')
      return
    }
    setNotice(null)
    if (target === 'pickup') {
      setPickup(p)
      if (!dropoff) setTarget('dropoff')
    } else {
      setDropoff(p)
      if (!pickup) setTarget('pickup')
    }
  }

  function setPoint(t: PickTarget, p: Point) {
    if (!inGharbia(p.lat, p.lon)) {
      setNotice('الموقع ده خارج حدود محافظة الغربية')
      return
    }
    setNotice(null)
    if (t === 'pickup') setPickup(p)
    else setDropoff(p)
  }

  function handleAiApply({ parsed, pickupPoint, dropoffPoint }: AiFilledOrder) {
    setNotice(null)
    if (pickupPoint && inGharbia(pickupPoint.lat, pickupPoint.lon)) {
      setPickup(pickupPoint)
    }
    if (dropoffPoint && inGharbia(dropoffPoint.lat, dropoffPoint.lon)) {
      setDropoff(dropoffPoint)
    }
    if (!pickupPoint) setTarget('pickup')
    else if (!dropoffPoint) setTarget('dropoff')

    if (parsed.vehicle_type) setVehicle(parsed.vehicle_type)
    if (parsed.cargo_weight_kg) setWeight(String(parsed.cargo_weight_kg))
    setNeedsLoaders(parsed.needs_loaders)
    if (parsed.pickup_address) setPickupAddress(parsed.pickup_address)
    if (parsed.dropoff_address) setDropoffAddress(parsed.dropoff_address)
  }

  function reset() {
    setPickup(null)
    setDropoff(null)
    setTarget('pickup')
    setPickupAddress('')
    setDropoffAddress('')
    setNotice(null)
  }

  function handleCreated() {
    reset()
    setWeight('')
    setNeedsLoaders(false)
    setTab('orders')
  }

  const request = useMemo<QuoteRequest | null>(() => {
    if (!pickup || !dropoff) return null
    const w = Math.round(Number(weight))
    return {
      pickup,
      dropoff,
      vehicle_type: vehicle,
      cargo_weight_kg: w > 0 ? w : undefined,
      needs_loaders: needsLoaders,
    }
  }, [pickup, dropoff, vehicle, weight, needsLoaders])

  const { data, loading, error } = useQuote(request)
  const quoteReady = !!data && !loading && !error

  const tabClass = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-bold transition ${
      active ? 'bg-white text-emerald-700' : 'bg-white/15 text-white hover:bg-white/25'
    }`

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      <AppHeader
        name={profile.full_name}
        roleLabel="تاجر"
        isAdmin={Boolean(profile.is_admin)}
        onOpenAdmin={onOpenAdmin}
        onSignOut={onSignOut}
      >
        <nav className="flex gap-2">
          <button type="button" className={tabClass(tab === 'new')} onClick={() => setTab('new')}>
            طلب جديد
          </button>
          <button type="button" className={tabClass(tab === 'orders')} onClick={() => setTab('orders')}>
            طلباتي
          </button>
        </nav>
      </AppHeader>

      {tab === 'orders' ? (
        <MyShipments userId={profile.id} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr]">
          <aside className="order-2 space-y-5 overflow-y-auto bg-white p-5 lg:order-1 lg:h-[calc(100vh-3.5rem)]">
            <AiOrderAssistant onApply={handleAiApply} />

            {notice && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-800">
                {notice}
              </div>
            )}

            <PointPicker
              pickup={pickup}
              dropoff={dropoff}
              target={target}
              onTarget={setTarget}
              onSetPoint={setPoint}
            />

            <QuoteForm
              vehicle={vehicle}
              onVehicle={setVehicle}
              weight={weight}
              onWeight={setWeight}
              needsLoaders={needsLoaders}
              onLoaders={setNeedsLoaders}
            />

            <PriceCard hasPoints={!!request} loading={loading} error={error} data={data} />

            <OrderPanel
              request={request}
              quote={data}
              quoteReady={quoteReady}
              pickupAddress={pickupAddress}
              dropoffAddress={dropoffAddress}
              onPickupAddress={setPickupAddress}
              onDropoffAddress={setDropoffAddress}
              onCreated={handleCreated}
            />

            {(pickup || dropoff) && (
              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl border-2 border-slate-200 p-3 font-medium text-slate-600 hover:bg-slate-50"
              >
                مسح النقاط وبدء من جديد
              </button>
            )}
          </aside>

          <main className="order-1 h-[55vh] lg:order-2 lg:h-[calc(100vh-3.5rem)]">
            <GharbiaMap
              pickup={pickup}
              dropoff={dropoff}
              route={data?.geometry ?? null}
              onPick={handlePick}
              onMove={setPoint}
            />
          </main>
        </div>
      )}
    </div>
  )
}