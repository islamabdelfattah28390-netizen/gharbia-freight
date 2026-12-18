import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MapContainer,
  Marker,
  Polyline,
  Rectangle,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { GHARBIA_BOUNDS, GHARBIA_CENTER } from '../../config/gharbia'
import { TILE_ATTRIBUTION, TILE_URL } from '../../config/map'
import type { PickTarget, Point } from '../../types/pricing'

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

/** بيوسّع الخريطة مرة واحدة بس لما النقط تبقى بره الشاشة، مش مع كل ضغطة */
function FitToPoints({
  pickup,
  dropoff,
  route,
}: {
  pickup: Point | null
  dropoff: Point | null
  route: [number, number][] | null
}) {
  const map = useMap()
  const lastKey = useRef('')

  useEffect(() => {
    const line = route && route.length >= 2 ? route : null
    const key = line
      ? `r:${line.length}:${line[0].join(',')}:${line[line.length - 1].join(',')}`
      : pickup && dropoff
        ? `p:${pickup.lat},${pickup.lon},${dropoff.lat},${dropoff.lon}`
        : ''

    if (!key || key === lastKey.current) return
    lastKey.current = key

    const bounds = line
      ? L.latLngBounds(line.map(([lat, lon]) => [lat, lon] as [number, number]))
      : L.latLngBounds(
          [pickup!.lat, pickup!.lon],
          [dropoff!.lat, dropoff!.lon],
        )

    if (map.getBounds().contains(bounds)) return
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 })
  }, [map, pickup, dropoff, route])

  return null
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  route?: [number, number][] | null
  onPick: (p: Point) => void
  onMove?: (which: PickTarget, p: Point) => void
}

export default function GharbiaMap({ pickup, dropoff, route = null, onPick, onMove }: Props) {
  const [tilesReady, setTilesReady] = useState(false)

  function handleDrag(which: PickTarget, e: L.LeafletEvent) {
    if (!onMove) return
    const ll = (e.target as L.Marker).getLatLng()
    onMove(which, { lat: Number(ll.lat.toFixed(6)), lon: Number(ll.lng.toFixed(6)) })
  }

  return (
    // الخريطة دايماً LTR عشان أزرار Leaflet تفضل شغالة صح داخل صفحة RTL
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
          eventHandlers={{ tileload: () => setTilesReady(true) }}
        />
        <Rectangle
          bounds={GHARBIA_BOUNDS}
          pathOptions={{ color: '#059669', weight: 2, dashArray: '6 6', fill: false }}
          interactive={false}
        />
        <ClickHandler onPick={onPick} />
        <FitToPoints pickup={pickup} dropoff={dropoff} route={route} />

        {route && route.length >= 2 && (
          <Polyline
            positions={route}
            pathOptions={{ color: '#059669', weight: 4, opacity: 0.85 }}
          />
        )}

        {pickup && (
          <Marker
            position={[pickup.lat, pickup.lon]}
            icon={pickupIcon}
            draggable={Boolean(onMove)}
            eventHandlers={{ dragend: (e) => handleDrag('pickup', e) }}
          />
        )}
        {dropoff && (
          <Marker
            position={[dropoff.lat, dropoff.lon]}
            icon={dropoffIcon}
            draggable={Boolean(onMove)}
            eventHandlers={{ dragend: (e) => handleDrag('dropoff', e) }}
          />
        )}
      </MapContainer>
    </div>
  )
}
