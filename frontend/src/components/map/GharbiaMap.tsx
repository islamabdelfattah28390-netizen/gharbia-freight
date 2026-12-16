import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MapContainer,
  Marker,
  Rectangle,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { GHARBIA_BOUNDS, GHARBIA_CENTER } from '../../config/gharbia'
import { TILE_ATTRIBUTION, TILE_URL } from '../../config/map'
import type { Point } from '../../types/pricing'

function pin(color: string, label: string) {
  return L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    html: `<div style="background:${color};width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-weight:700;font-size:13px;font-family:Tajawal,sans-serif">${label}</span></div>`,
  })
}
const pickupIcon = pin('#16a34a', 'أ')
const dropoffIcon = pin('#dc2626', 'ب')

function ClickHandler({ onPick }: { onPick: (p: Point) => void }) {
  useMapEvents({
    click(e) {
      onPick({
        lat: Number(e.latlng.lat.toFixed(6)),
        lon: Number(e.latlng.lng.toFixed(6)),
      })
    },
  })
  return null
}

function pairKey(pickup: Point | null, dropoff: Point | null): string {
  if (!pickup || !dropoff) return ''
  return `${pickup.lat.toFixed(4)},${pickup.lon.toFixed(4)}|${dropoff.lat.toFixed(4)},${dropoff.lon.toFixed(4)}`
}

function FitToPoints({ pickup, dropoff }: { pickup: Point | null; dropoff: Point | null }) {
  const map = useMap()
  const lastKey = useRef('')

  useEffect(() => {
    const key = pairKey(pickup, dropoff)
    if (!key || key === lastKey.current) return
    if (!pickup || !dropoff) return

    const bounds = L.latLngBounds([pickup.lat, pickup.lon], [dropoff.lat, dropoff.lon])
    lastKey.current = key
    if (map.getBounds().contains(bounds)) return

    map.fitBounds(bounds, { padding: [60, 60], maxZoom: 14 })
  }, [map, pickup, dropoff])

  return null
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  onPick: (p: Point) => void
}

export default function GharbiaMap({ pickup, dropoff, onPick }: Props) {
  const [tilesReady, setTilesReady] = useState(false)

  return (
    <div dir="ltr" className="relative h-full w-full">
      {!tilesReady && (
        <div className="absolute inset-0 z-[1000] flex items-center justify-center bg-slate-100 text-sm text-slate-500">
          بيحمّل الخريطة…
        </div>
      )}
      <MapContainer
        center={GHARBIA_CENTER}
        zoom={11}
        minZoom={10}
        maxBounds={GHARBIA_BOUNDS}
        maxBoundsViscosity={1.0}
        className="h-full w-full"
      >
        <TileLayer
          url={TILE_URL}
          attribution={TILE_ATTRIBUTION}
          eventHandlers={{ load: () => setTilesReady(true) }}
        />
        <Rectangle
          bounds={GHARBIA_BOUNDS}
          pathOptions={{ color: '#059669', weight: 2, dashArray: '6 6', fill: false }}
          interactive={false}
        />
        <ClickHandler onPick={onPick} />
        <FitToPoints pickup={pickup} dropoff={dropoff} />
        {pickup && <Marker position={[pickup.lat, pickup.lon]} icon={pickupIcon} />}
        {dropoff && <Marker position={[dropoff.lat, dropoff.lon]} icon={dropoffIcon} />}
      </MapContainer>
    </div>
  )
}
