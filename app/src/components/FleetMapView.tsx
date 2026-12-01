import { ZoomHint } from './ZoomHint'
import { useEffect, useMemo } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import { getWorld, scannerAt, SCANNERS } from '../sim/engine'
import { ROUTES, SITES, VEH_BY_ID } from '../sim/world'
import { useSnap } from '../sim/snap'
import { useStore } from '../store'
import type { LL } from '../lib/geo'
import { isRestricted, KIND_COLOR, KIND_GLYPH, type NetSite } from '../sim/registry'

const vehIcon = (color: string, heading: number, reg: string, selected: boolean, dark: boolean) => L.divIcon({
  className: 'veh-icon', iconSize: [0, 0],
  html: `<div style="position:relative;transform:translate(-50%,-50%)"><div style="width:${selected ? 38 : 32}px;height:${selected ? 38 : 32}px;border-radius:50%;background:${dark ? '#94a3b8' : color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:grid;place-items:center;${selected ? `outline:3px solid ${color}55;` : ''}"><svg width="16" height="16" viewBox="0 0 24 24" style="transform:rotate(${heading}deg)"><path d="M12 2 20 21l-8-4-8 4z" fill="#fff"/></svg></div><div style="position:absolute;left:50%;top:40px;transform:translateX(-50%);background:#0b1f33;color:#fff;font:600 10px 'Inter Variable',Inter,sans-serif;padding:1px 6px;border-radius:5px;white-space:nowrap">${reg}${dark ? ' · NO SIGNAL' : ''}</div></div>`,
})
const scIcon = (color: string, label: string) => L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center"><div style="width:14px;height:14px;border-radius:4px;background:${color};border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4);transform:rotate(45deg)"></div><span style="margin-top:3px;background:#fff;border:1px solid #d6dee8;border-radius:4px;padding:0 4px;font:600 9px 'Inter Variable',Inter,sans-serif;color:#0b1f33">${label}</span></div>` })
const siteIcon = (name: string, kind: string, dim = false) => {
  const c = KIND_COLOR[kind] ?? '#475a75'
  if (!name) return L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);display:grid;place-items:center;width:${isRestricted(kind) || kind === 'recycler' ? 28 : 22}px;height:${isRestricted(kind) || kind === 'recycler' ? 28 : 22}px;border-radius:99px;background:${c};color:#fff;font:700 ${isRestricted(kind) || kind === 'recycler' ? 14 : 11}px 'Inter Variable',Inter,sans-serif;border:2px solid #fff;box-shadow:0 2px 8px rgba(11,27,51,.4);opacity:${dim ? 0.75 : 1}">${KIND_GLYPH[kind]}</div>` })
  const big = kind === 'port' || kind === 'incinerator' || kind === 'recycler'
  return L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:5px;background:${c};color:#fff;font:700 ${big ? 11 : 10}px 'Inter Variable',Inter,sans-serif;padding:${big ? '3px 9px 3px 4px' : '2px 7px'};border-radius:99px;white-space:nowrap;box-shadow:0 2px 8px rgba(11,27,51,.35);border:2px solid #fff;opacity:${dim ? 0.8 : 1}">${big ? `<span style="display:grid;place-items:center;width:18px;height:18px;border-radius:99px;background:#fff;color:${c};font-size:12px">${KIND_GLYPH[kind]}</span>` : ''}${name}${isRestricted(kind) ? ' ⚠' : ''}</div>` })
}

/** Page scroll wins until the map is clicked once; it goes back to page-scroll when the pointer leaves. */
export function ClickToActivate() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer(); const touch = L.Browser.mobile
    const off = () => { map.scrollWheelZoom.disable(); if (touch) map.dragging.disable() }
    const on = () => { map.scrollWheelZoom.enable(); if (touch) map.dragging.enable() }
    off(); map.on('click', on); el.addEventListener('mouseleave', off); document.addEventListener('touchstart', (e) => { if (!el.contains(e.target as Node)) off() }, { passive: true })
    return () => { map.off('click', on); el.removeEventListener('mouseleave', off) }
  }, [map])
  return null
}

function Follow({ pos, on }: { pos: LL | null; on: boolean }) {
  const map = useMap()
  useEffect(() => { if (on && pos) map.panTo(pos, { animate: true, duration: 0.25 }) }, [pos?.[0], pos?.[1], on])
  return null
}
const UK_BOUNDS = L.latLngBounds([49.9, -8.2], [60.9, 1.8])
function Fit({ bounds }: { bounds: L.LatLngBoundsExpression | null }) {
  const map = useMap()
  useEffect(() => { if (!bounds) return; const b = L.latLngBounds(bounds as L.LatLngBoundsLiteral); map.fitBounds(b.isValid() ? b : UK_BOUNDS, { padding: [40, 40], maxZoom: 12 }) }, [JSON.stringify(bounds)])
  useEffect(() => { setTimeout(() => map.invalidateSize(), 50) }, [])
  return null
}

export function FleetMapView({ vehIds, height = 480, selected, onSelect, follow = false, scanners = false, sites, bounds, network }: { vehIds: string[]; height?: number | string; selected?: string; onSelect?: (id: string) => void; follow?: boolean; scanners?: boolean; sites?: string[]; bounds?: L.LatLngBoundsExpression; network?: NetSite[] }) {
  const snap = useSnap(); const t = snap.t; const w = getWorld();
  const siteList = sites ?? Object.keys(SITES)
  const autoBounds = useMemo(() => {
    if (bounds) return bounds
    if (network) return L.latLngBounds(network.map((n) => n.pos) as L.LatLngTuple[])
    const pts: LL[] = siteList.map((s) => SITES[s].pos)
    return L.latLngBounds(pts as L.LatLngTuple[])
  }, [bounds, siteList.join(), network?.length])

  const els = vehIds.map((id) => {
    const v = VEH_BY_ID[id], st = snap.veh[id]
    const mine = w.legs.filter((l) => l.veh === id)
    const leg = st.leg ?? [...mine].reverse().find((l) => l.arrive <= t) ?? mine[0]
    const next = !st.leg ? mine.find((l) => l.depart > t) : null
    const showLeg = st.leg ?? next ?? leg
    const planned = ROUTES[showLeg.planKey].pts
    const actualDiffers = showLeg.planKey !== showLeg.routeKey
    const done = leg ? (leg.arrive <= t ? leg.pts : (() => { const k = leg.cum.findIndex((c) => c > leg.meters * st.progress); return [...leg.pts.slice(0, Math.max(1, k)), st.pos] })()) : []
    return { v, st, leg, planned, actualDiffers, done, showLeg }
  })
  const fol = follow && selected ? snap.veh[selected] : null
  return (
    <MapContainer center={[51.53, -0.1]} zoom={11} style={{ height, width: '100%' }} zoomControl={true} scrollWheelZoom={false}>
      <ZoomHint />
      <ClickToActivate />
      <TileLayer attribution='&copy; OpenStreetMap contributors' url={import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} />
      <Fit bounds={follow ? null : autoBounds} />
      <Follow pos={fol ? fol.pos : null} on={!!fol} />
      {!network && siteList.map((id) => { const s = SITES[id]; const bad = !!s.restricted; const rec = s.kind === 'recycler'; return (
        <span key={id}>
          <Circle center={s.pos} radius={s.radius} pathOptions={{ color: bad ? '#e11d48' : rec ? '#16a34a' : KIND_COLOR[s.kind], weight: bad || rec ? 2.5 : 1.5, fillOpacity: bad ? 0.16 : rec ? 0.2 : 0.12, dashArray: bad ? '6 5' : undefined }} />
          <Marker position={s.pos} icon={siteIcon(s.short, s.kind)} interactive={false} zIndexOffset={bad || rec ? 500 : 0} />
        </span>) })}
      {network && network.map((n) => { const bad = isRestricted(n.kind), rec = n.kind === 'recycler'; return (
        <span key={n.id}>
          {(bad || rec) && <Circle center={n.pos} radius={n.radius * 2.2} pathOptions={{ color: bad ? '#e11d48' : '#16a34a', weight: 2, fillOpacity: bad ? 0.16 : 0.2, dashArray: bad ? '6 5' : undefined }} />}
          <Marker position={n.pos} icon={siteIcon('', n.kind, n.state !== 'live' && n.sim === false && !bad && !rec)} zIndexOffset={bad || rec ? 500 : 0}>
            <Tooltip direction="top" offset={[0, -10]}>{n.name}<br />{n.region}{n.readers ? ` · ${n.readers} RFID readers` : ''}</Tooltip>
          </Marker>
        </span>) })}
      {els.map(({ v, planned, done, actualDiffers, showLeg }) => (
        <span key={v.id}>
          <Polyline positions={planned} pathOptions={{ color: '#64748b', weight: 3, dashArray: '2 8', opacity: 0.7 }} />
          {actualDiffers && <Polyline positions={showLeg.pts} pathOptions={{ color: v.color, weight: 2, opacity: 0.25 }} />}
          <Polyline positions={done} pathOptions={{ color: v.color, weight: 5, opacity: 0.9 }} />
        </span>
      ))}
      {els.map(({ v, st }) => (
        <span key={v.id + 'm'}>
          {st.dark && <Circle center={st.pos} radius={400 + Math.max(0, t - st.lastFixT) * 60} pathOptions={{ color: '#e11d48', weight: 1, dashArray: '4 4', fillOpacity: 0.08 }} />}
          <Marker position={st.pos} icon={vehIcon(v.color, st.heading, v.reg, selected === v.id, st.dark)} eventHandlers={{ click: () => onSelect?.(v.id) }} zIndexOffset={1000}>
            <Tooltip direction="top" offset={[0, -18]}>{v.reg} · {v.role}</Tooltip>
          </Marker>
        </span>
      ))}
      {scanners && SCANNERS.map((sc) => { const s = scannerAt(w.legs, sc, t); if (s.veh) return null
        return <span key={sc.id}><Circle center={sc.id === 'SC-004' && s.mode !== 'at_hub' ? SITES.COMM.pos : sc.pos} radius={sc.geofence} pathOptions={{ color: '#7c3aed', weight: 1, fillOpacity: 0.06 }} />
          <Marker position={s.pos} icon={scIcon(s.outside ? '#e11d48' : '#7c3aed', sc.id)}><Tooltip>{sc.name}<br />{sc.holder}</Tooltip></Marker></span> })}
    </MapContainer>
  )
}
