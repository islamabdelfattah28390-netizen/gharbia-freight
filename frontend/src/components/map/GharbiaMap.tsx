import { useEffect } from 'react'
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
import type { Point } from '../../types/pricing'

const TILE_URL: string =
  import.meta.env.VITE_TILE_URL || 'https://openstreetmap.org{z}/{x}/{y}.png'

const TILE_ATTRIBUTION: string =
  import.meta.env.VITE_TILE_ATTRIBUTION ||
  '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors'

// أيقونات بدبوس مرسوم بـ CSS (من غير صور خارجية)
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

function FitToPoints({ pickup, dropoff }: { pickup: Point | null; dropoff: Point | null }) {
  const map = useMap()
  useEffect(() => {
    if (pickup && dropoff) {
      map.fitBounds(
        [
          [pickup.lat, pickup.lon],
          [dropoff.lat, dropoff.lon],
        ],
        { padding: [60, 60], maxZoom: 14 },
      )
    }
  }, [map, pickup, dropoff])
  return null
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  onPick: (p: Point) => void
}

export default function GharbiaMap({ pickup, dropoff, onPick }: Props) {
  return (
    // الخريطة دايماً LTR عشان أزرار Leaflet تفضل شغالة صح داخل صفحة RTL
    <div dir="ltr" className="h-full w-full">
      <MapContainer
        center={GHARBIA_CENTER}
        zoom={11}
        minZoom={10}
        maxBounds={GHARBIA_BOUNDS}
        maxBoundsViscosity={1.0}
        className="h-full w-full"
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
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
