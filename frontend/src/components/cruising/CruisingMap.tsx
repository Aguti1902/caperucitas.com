import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import {
  AGE_COLORS,
  ROLE_COLORS,
  PARTY_COLOR,
  type CruisingMarker,
} from '@/services/cruising.api'

/** Círculo partido: mitad izquierda = edad, mitad derecha = rol. Naranja completo = Sex Party. */
export function markerSvg(m: Pick<CruisingMarker, 'ageBand' | 'role' | 'mode'>, size = 34, exact = false) {
  const r = size / 2 - 2
  const c = size / 2
  const ring = exact ? '#facc15' : 'rgba(255,255,255,0.85)'
  if (m.mode === 'party' || !m.role) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${c}" cy="${c}" r="${r}" fill="${PARTY_COLOR}" stroke="${ring}" stroke-width="2.5"/>
      <text x="${c}" y="${c + 4}" text-anchor="middle" font-size="${size * 0.32}" font-weight="900" fill="#fff" font-family="sans-serif">SP</text>
    </svg>`
  }
  const left = AGE_COLORS[m.ageBand]
  const right = ROLE_COLORS[m.role]
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <path d="M ${c} ${c - r} A ${r} ${r} 0 0 0 ${c} ${c + r} Z" fill="${left}"/>
    <path d="M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r} Z" fill="${right}"/>
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${ring}" stroke-width="2.5"/>
  </svg>`
}

function iconFor(m: CruisingMarker) {
  const size = 34
  return L.divIcon({
    className: 'cruising-marker',
    html: markerSvg(m, size, !!m.exact),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

interface Props {
  myPosition: { lat: number; lng: number } | null
  radiusKm: number
  markers: CruisingMarker[]
  onSelect: (id: string) => void
  /** Cambia este número para volver a centrar el mapa en mi posición */
  recenterSignal?: number
}

export default function CruisingMap({ myPosition, radiusKm, markers, onSelect, recenterSignal = 0 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null)
  const meRef = useRef<L.CircleMarker | null>(null)
  const radiusRef = useRef<L.Circle | null>(null)
  const centeredRef = useRef(false)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      center: [40.4168, -3.7038],
      zoom: 12,
      minZoom: 9,
      maxZoom: 17, // sin zoom extremo: las posiciones son aproximadas
    })
    L.control.zoom({ position: 'topright' }).addTo(map)
    // Mapa gratuito de OpenStreetMap (con su atribución obligatoria). Se oscurece con un filtro CSS
    // (clase cruising-tiles en index.css) para que combine con el diseño.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxZoom: 19,
      className: 'cruising-tiles',
    }).addTo(map)
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      maxClusterRadius: 45,
      iconCreateFunction: (c) =>
        L.divIcon({
          className: 'cruising-cluster',
          html: `<div style="width:40px;height:40px;border-radius:12px;background:rgba(22,163,74,.9);border:3px solid #dcfce7;color:#fff;font-weight:900;display:flex;align-items:center;justify-content:center;font-family:sans-serif">+${c.getChildCount()}</div>`,
          iconSize: [40, 40],
        }),
    })
    map.addLayer(cluster)
    mapRef.current = map
    clusterRef.current = cluster
    setTimeout(() => map.invalidateSize(), 50)
    return () => {
      map.remove()
      mapRef.current = null
      clusterRef.current = null
      meRef.current = null
      radiusRef.current = null
      centeredRef.current = false
    }
  }, [])

  // Mi posición (solo la veo yo) y el radio de 20 km
  useEffect(() => {
    const map = mapRef.current
    if (!map || !myPosition) return
    const ll = L.latLng(myPosition.lat, myPosition.lng)
    if (!meRef.current) {
      meRef.current = L.circleMarker(ll, {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#3b82f6',
        fillOpacity: 1,
      })
        .bindTooltip('Tú', { direction: 'top' })
        .addTo(map)
      radiusRef.current = L.circle(ll, {
        radius: radiusKm * 1000,
        color: '#22c55e',
        weight: 1,
        opacity: 0.5,
        fillOpacity: 0.03,
        interactive: false,
      }).addTo(map)
    } else {
      meRef.current.setLatLng(ll)
      radiusRef.current?.setLatLng(ll)
    }
    if (!centeredRef.current) {
      map.setView(ll, 13)
      centeredRef.current = true
    }
  }, [myPosition, radiusKm])

  // Volver a centrar al pulsar el botón
  useEffect(() => {
    if (!recenterSignal || !mapRef.current || !meRef.current) return
    mapRef.current.setView(meRef.current.getLatLng(), Math.max(mapRef.current.getZoom(), 13))
  }, [recenterSignal])

  // Marcadores de los demás
  useEffect(() => {
    const cluster = clusterRef.current
    if (!cluster) return
    cluster.clearLayers()
    const layers = markers.map((m) => {
      const pos = m.exact ? [m.exact.lat, m.exact.lng] : [m.lat, m.lng]
      const marker = L.marker(pos as L.LatLngTuple, { icon: iconFor(m), keyboard: true, title: m.nickname })
      marker.on('click', () => onSelectRef.current(m.id))
      return marker
    })
    cluster.addLayers(layers)
  }, [markers])

  return <div ref={containerRef} className="absolute inset-0 z-0 bg-gray-900" />
}
