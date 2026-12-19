import { useEffect, useRef, useState } from 'react'
import {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  NavigationControl,
  LngLatBounds,
  GeoJSONSource,
  setRTLTextPlugin,
  setWorkerUrl,
  type MapMouseEvent,
} from 'maplibre-gl'
import type { Feature, Polygon, LineString } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
// ملف الـ worker لازم يتحمّل مع البيلد، وإلا الخريطة ما بتظهرش خالص
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { GHARBIA_BOUNDS, GHARBIA_CENTER } from '../../config/gharbia'
import type { PickTarget, Point } from '../../types/pricing'

/**
 * ستايل الخريطة: OpenFreeMap — مجاني، بدون مفتاح، ومسموح للاستخدام التجاري.
 * أسماء المدن والقرى بتظهر بلغة المكان نفسه (عربي في مصر).
 */
const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

// بلجن RTL لازم عشان الحروف العربية تتوصل وتتقرأ صح على الخريطة
setWorkerUrl(maplibreWorkerUrl)

void setRTLTextPlugin(
  'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/mapbox-gl-rtl-text.js',
  true,
)

const [[LAT_MIN, LON_MIN], [LAT_MAX, LON_MAX]] = GHARBIA_BOUNDS

function pinElement(color: string, label: string): HTMLDivElement {
  const el = document.createElement('div')
  el.style.cssText = [
    `background:${color}`,
    'width:30px',
    'height:30px',
    'border-radius:50% 50% 50% 0',
    'transform:rotate(-45deg)',
    'border:2px solid #fff',
    'box-shadow:0 1px 5px rgba(0,0,0,.45)',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'cursor:pointer',
  ].join(';')
  const span = document.createElement('span')
  span.textContent = label
  span.style.cssText =
    'transform:rotate(45deg);color:#fff;font-weight:700;font-size:13px;font-family:Tajawal,sans-serif'
  el.appendChild(span)
  return el
}

/** مستطيل حدود المحافظة كـ GeoJSON */
function boundsPolygon(): Feature<Polygon> {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [LON_MIN, LAT_MIN],
          [LON_MAX, LAT_MIN],
          [LON_MAX, LAT_MAX],
          [LON_MIN, LAT_MAX],
          [LON_MIN, LAT_MIN],
        ],
      ],
    },
  }
}

const emptyLine: Feature<LineString> = {
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates: [] },
}

interface Props {
  pickup: Point | null
  dropoff: Point | null
  route?: [number, number][] | null
  onPick: (p: Point) => void
  onMove?: (which: PickTarget, p: Point) => void
}

export default function GharbiaMap({ pickup, dropoff, route = null, onPick, onMove }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const pickupMarker = useRef<MapLibreMarker | null>(null)
  const dropoffMarker = useRef<MapLibreMarker | null>(null)
  const lastFitKey = useRef('')
  const [ready, setReady] = useState(false)

  // نحدّث المراجع كل مرة عشان ما نعيدش بناء الخريطة لما الأب يعمل rerender
  const onPickRef = useRef(onPick)
  onPickRef.current = onPick
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove

  useEffect(() => {
    if (!containerRef.current) return

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [GHARBIA_CENTER[1], GHARBIA_CENTER[0]],
      zoom: 11,
      minZoom: 10,
      maxBounds: [
        [LON_MIN, LAT_MIN],
        [LON_MAX, LAT_MAX],
      ],
    })
    mapRef.current = map
    map.addControl(new NavigationControl({ showCompass: false }), 'top-left')

    map.on('load', () => {
      map.addSource('gharbia-bounds', { type: 'geojson', data: boundsPolygon() })
      map.addLayer({
        id: 'gharbia-bounds',
        type: 'line',
        source: 'gharbia-bounds',
        paint: { 'line-color': '#059669', 'line-width': 2, 'line-dasharray': [2, 2] },
      })

      map.addSource('route', { type: 'geojson', data: emptyLine })
      map.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#059669', 'line-width': 4, 'line-opacity': 0.85 },
      })

      setReady(true)
    })

    map.on('click', (e: MapMouseEvent) => {
      onPickRef.current({
        lat: Number(e.lngLat.lat.toFixed(6)),
        lon: Number(e.lngLat.lng.toFixed(6)),
      })
    })

    return () => {
      pickupMarker.current = null
      dropoffMarker.current = null
      lastFitKey.current = ''
      setReady(false)
      map.remove()
      mapRef.current = null
    }
  }, [])

  // دبابيس التحميل والتفريغ
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    if (pickup) {
      if (!pickupMarker.current) {
        const marker = new MapLibreMarker({
          element: pinElement('#16a34a', 'أ'),
          anchor: 'bottom',
          draggable: Boolean(onMove),
        })
          .setLngLat([pickup.lon, pickup.lat])
          .addTo(map)

        marker.on('dragend', () => {
          const ll = marker.getLngLat()
          onMoveRef.current?.('pickup', {
            lat: Number(ll.lat.toFixed(6)),
            lon: Number(ll.lng.toFixed(6)),
          })
        })
        pickupMarker.current = marker
      } else {
        pickupMarker.current.setLngLat([pickup.lon, pickup.lat])
      }
    } else if (pickupMarker.current) {
      pickupMarker.current.remove()
      pickupMarker.current = null
    }
  }, [pickup, ready, onMove])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    if (dropoff) {
      if (!dropoffMarker.current) {
        const marker = new MapLibreMarker({
          element: pinElement('#dc2626', 'ب'),
          anchor: 'bottom',
          draggable: Boolean(onMove),
        })
          .setLngLat([dropoff.lon, dropoff.lat])
          .addTo(map)

        marker.on('dragend', () => {
          const ll = marker.getLngLat()
          onMoveRef.current?.('dropoff', {
            lat: Number(ll.lat.toFixed(6)),
            lon: Number(ll.lng.toFixed(6)),
          })
        })
        dropoffMarker.current = marker
      } else {
        dropoffMarker.current.setLngLat([dropoff.lon, dropoff.lat])
      }
    } else if (dropoffMarker.current) {
      dropoffMarker.current.remove()
      dropoffMarker.current = null
    }
  }, [dropoff, ready, onMove])

  // خط السير
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const source = map.getSource('route') as GeoJSONSource | undefined
    if (!source) return
    const coords = route && route.length >= 2 ? route.map(([lat, lon]) => [lon, lat]) : []
    source.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: coords },
    })
  }, [route, ready])

  // نوسّع الخريطة مرة واحدة لما النقط تبقى بره الشاشة
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    const line = route && route.length >= 2 ? route : null
    const key = line
      ? `r:${line.length}:${line[0].join(',')}:${line[line.length - 1].join(',')}`
      : pickup && dropoff
        ? `p:${pickup.lat},${pickup.lon},${dropoff.lat},${dropoff.lon}`
        : ''

    if (!key || key === lastFitKey.current) return
    lastFitKey.current = key

    const points: [number, number][] = line
      ? line.map(([lat, lon]) => [lon, lat] as [number, number])
      : [
          [pickup!.lon, pickup!.lat],
          [dropoff!.lon, dropoff!.lat],
        ]

    const bounds = points.reduce(
      (acc, p) => acc.extend(p),
      new LngLatBounds(points[0], points[0]),
    )

    const view = map.getBounds()
    if (points.every((p) => view.contains(p))) return
    map.fitBounds(bounds, { padding: 50, maxZoom: 15 })
  }, [pickup, dropoff, route, ready])

  return (
    // الخريطة دايماً LTR عشان أزرار التحكم تفضل شغالة صح داخل صفحة RTL
    <div dir="ltr" className="relative h-full w-full">
      {!ready && (
        <div className="absolute inset-0 z-[1000] flex items-center justify-center bg-slate-100 text-sm text-slate-500">
          بيحمّل الخريطة…
        </div>
      )}
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}
