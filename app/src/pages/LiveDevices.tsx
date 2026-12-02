import { ZoomHint } from '../components/ZoomHint'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Circle, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { Check, ChevronLeft, ChevronRight, Download, Laptop, LocateFixed, MapPinPlus, Maximize2, Radio, Smartphone, Truck, UserRound } from 'lucide-react'
import { Card, CardHead } from '../components/ui'
import { ClickToActivate } from '../components/FleetMapView'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ago, ageMin, describeDevice, volts, type DeviceNote } from '../lib/status'
import { useStore } from '../store'
import { useInfra } from '../lib/infra'
import { KIND_COLOR, KIND_GLYPH, KIND_LABEL } from '../sim/registry'
import { FullMapDialog } from '../components/FullMapDialog'
import { SiteSheet } from '../components/SiteForm'
import { openPlace, useSiteOrg } from '../lib/sites'
import { fill, useQr } from '../qr/store'
import { ExportButtons } from '../components/FileButtons'
import { canSeeCurtains } from './PlaceDashboard'
import { Notice, useFlash } from '../qr/ui'
import { usePhone } from '../lib/usePhone'
import { ukAddDays, ukDayKey, ukStartOf } from '../lib/tz'

interface Dev { imei: string; name: string; kind: 'tracker' | 'phone'; model: string; org_id: string | null; active: boolean; on_now?: boolean; battery_pct: number | null; last_seen: string | null }
interface Latest { imei: string; seen_at: string | null; fix_valid: boolean | null; satellites: number | null; battery_mv: number | null; gsm_signal: number | null; lat: number | null; lng: number | null; fix_ts: string | null; speed_kmh: number | null }
type Day = { count: number; distance_m: number; moving_s: number; first_ts: string | null; last_ts: string | null; max_speed_kmh: number; points: [string, number, number, number][] }
const colour = (age: number) => (age < 10 ? '#16a34a' : age < 60 ? '#e0a030' : '#94a3b8')
const dayKey = (d: Date) => ukDayKey(d)
const startOf = (key: string) => ukStartOf(key)
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '–')
const dur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`)
const HISTORY_DAYS = 30
const COLORS = ['#2563eb', '#0e8f7e', '#e0a030', '#e5586b', '#3b82f6', '#8b5cf6', '#14b8a6', '#f97316']
type Cat = 'tracker' | 'vehicle' | 'person'
type Gear = 'phone' | 'laptop'
const SVG: Record<Cat | Gear, string> = {
  tracker: '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/>',
  vehicle: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  laptop: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
  person: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
}
/** Each kind of thing has its own colour, shape and picture, so they can never be mistaken for one another. */
const CAT: Record<Cat, { label: string; one: string; color: string; radius: string; Icon: typeof Radio; empty: string }> = {
  tracker: { label: 'GNSS trackers', one: 'tracker', color: '#0e8f7e', radius: '50%', Icon: Radio, empty: 'No stand-alone GNSS trackers yet. Trackers are added under Super Admin.' },
  vehicle: { label: 'Vehicles', one: 'vehicle', color: '#2563eb', radius: '9px', Icon: Truck, empty: 'No vehicles yet. Vehicles are added under Super Admin, with the tracker fitted to each.' },
  person: { label: 'People', one: 'person', color: '#e5586b', radius: '50%', Icon: UserRound, empty: 'No people yet. People appear when they sign in on a phone or browser and allow location.' },
}
const CATS: Cat[] = ['tracker', 'vehicle', 'person']
const gearOf = (model: string | null | undefined): Gear => (/web browser/i.test(model ?? '') ? 'laptop' : 'phone')
const GEAR_LABEL: Record<Gear, string> = { phone: 'phone', laptop: 'browser on a computer' }
const SAVED = 'map-show'
const saved = (): Cat[] | null => { try { const v = JSON.parse(localStorage.getItem(SAVED) ?? 'null'); return Array.isArray(v) ? v.filter((k): k is Cat => CATS.includes(k)) : null } catch { return null } }
const icon = (name: string, ring: string, cat: Cat, sel: boolean, gear?: Gear) => { const z = sel ? 42 : 34; const k = CAT[cat]; const badge = gear ? `<div style="position:absolute;right:-7px;bottom:-5px;width:20px;height:20px;border-radius:50%;background:#fff;border:2px solid ${k.color};display:grid;place-items:center;box-shadow:0 1px 3px rgba(0,0,0,.35)"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#1c2236" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${SVG[gear]}</svg></div>` : ''; return L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center"><div style="position:relative"><div style="width:${z}px;height:${z}px;border-radius:${k.radius};background:${k.color};border:4px solid ${ring};box-shadow:0 2px 8px rgba(0,0,0,.35);display:grid;place-items:center"><svg width="${Math.round(z * 0.5)}" height="${Math.round(z * 0.5)}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${SVG[cat]}</svg></div>${badge}</div><span style="margin-top:3px;background:#1c2236;color:#fff;font:500 10.5px 'Inter Variable',Inter,sans-serif;padding:1px 7px;border-radius:5px;white-space:nowrap">${name.replace(/[<>&"]/g, '')}</span></div>` }) }

/** A pin large enough to tap. `badge` is the number of overdue curtains there. */
const siteIcon = (kind: string, badge = 0) => L.divIcon({ className: '', iconSize: [0, 0], html: `<div style="transform:translate(-50%,-50%);position:relative;width:34px;height:34px;border-radius:11px;background:${KIND_COLOR[kind] ?? '#2563eb'};border:3px solid #fff;box-shadow:0 2px 7px rgba(0,0,0,.35);display:grid;place-items:center;color:#fff;font-size:16px;line-height:1">${KIND_GLYPH[kind] ?? '●'}${badge ? `<span style="position:absolute;top:-10px;right:-12px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#e11d48;border:2px solid #fff;color:#fff;font:700 11px/16px 'Inter Variable',Inter,sans-serif;text-align:center">${badge}</span>` : ''}</div>` })
/** While a client administrator is adding a place, the next click on the map says where it is. */
function PickPoint({ on, onPick }: { on: boolean; onPick: (p: [number, number]) => void }) {
  const map = useMapEvents({ click: (e) => { if (!on) return; const w = e.latlng.wrap(); onPick([w.lat, w.lng]) } })
  useEffect(() => { map.getContainer().style.cursor = on ? 'crosshair' : '' }, [on, map])
  return null
}
function Fit({ pts, sel }: { pts: [number, number][]; sel: [number, number] | null }) {
  const map = useMap()
  useEffect(() => { setTimeout(() => map.invalidateSize(), 50) }, [map])
  useEffect(() => { if (sel) map.setView(sel, Math.max(map.getZoom(), 14)) }, [sel?.[0], sel?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!sel && pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 15 }) }, [pts.length]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Moves the map to a place chosen in the list. */
function Look({ to }: { to: { pos: [number, number]; n: number } | null }) {
  const map = useMap()
  useEffect(() => { if (to) { map.setView(to.pos, 15); map.getContainer().scrollIntoView({ behavior: 'smooth', block: 'center' }) } }, [to?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function LiveDevices() {
  const role = useStore((s) => s.role); const orgs = useAuth((s) => s.orgs); const focus = useStore((s) => s.focusDevice)
  const infra = useInfra(); useEffect(() => { void infra.load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const sites = useMemo(() => infra.sites.filter((x) => role === 'superadmin' || x.org_id === role || x.org_id === null), [infra.sites, role])
  const [rhythm, setRhythm] = useState<Record<string, number>>({}); const [chosen, setChosen] = useState<Cat[] | null>(saved); const [devs, setDevs] = useState<Dev[]>([]); const [latest, setLatest] = useState<Record<string, Latest>>({}); const [sel, setSel] = useState<string | null>(focus); const [loaded, setLoaded] = useState(false)
  const today = dayKey(new Date()); const [day, setDay] = useState(today); const [data, setData] = useState<Day | null>(null); const [dayBusy, setDayBusy] = useState(false); const [dayErr, setDayErr] = useState('')
  useEffect(() => { if (focus) useStore.getState().set({ focusDevice: null }) }, [focus])
  const oldest = dayKey(new Date(Date.now() - (HISTORY_DAYS - 1) * 86400e3))

  const load = useCallback(async () => {
    const [d, l, rh] = await Promise.all([supabase.from('trackers').select('*').order('name'), supabase.rpc('device_latest'), supabase.rpc('device_rhythm')])
    setRhythm(Object.fromEntries(((rh.data ?? []) as { imei: string; interval_min: string }[]).map((x) => [x.imei, Number(x.interval_min)])))
    setDevs(((d.data ?? []) as Dev[]).filter((x) => x.active && x.on_now !== false && !(gearOf(x.model) === 'laptop' && (!x.last_seen || Date.now() - new Date(x.last_seen).getTime() > 20 * 60000)) && (role === 'superadmin' || x.org_id === role)))
    setLatest(Object.fromEntries(((l.data ?? []) as Latest[]).map((x) => [x.imei, x]))); setLoaded(true)
  }, [role])
  useEffect(() => { void load(); const id = setInterval(() => void load(), 10000); return () => clearInterval(id) }, [load])

  const loadDay = useCallback(async () => {
    if (!sel) { setData(null); return }
    setDayBusy(true); const from = startOf(day); const to = startOf(ukAddDays(day, 1))
    const { data: r, error } = await supabase.rpc('tracker_day', { p_imei: sel, p_from: from.toISOString(), p_to: to.toISOString() })
    setDayBusy(false); if (error) { setDayErr(error.message); setData(null) } else { setDayErr(''); setData(r as Day) }
  }, [sel, day])
  useEffect(() => { void loadDay(); if (day !== today) return; const id = setInterval(() => void loadDay(), 30000); return () => clearInterval(id) }, [loadDay, day, today])

  const vehicles = useMemo(() => infra.vehicles.filter((v) => v.active && (role === 'superadmin' || v.org_id === role || v.org_id === null)), [infra.vehicles, role])
  const people = useAuth((a) => a.people)
  const fitted = useMemo(() => new Map(vehicles.filter((v) => v.tracker_imei).map((v) => [v.tracker_imei as string, v])), [vehicles])
  const catOf = useCallback((d: Dev): Cat => (d.kind === 'phone' ? 'person' : fitted.has(d.imei) ? 'vehicle' : 'tracker'), [fitted])
  interface Row { key: string; d?: Dev; label: string; sub: string; l?: Latest; hasPos: boolean; c: string; age: number; cat: Cat; gear?: Gear; gears?: Gear[]; note?: DeviceNote }
  const allRows = useMemo(() => {
    const mk = (key: string, d: Dev | undefined, label: string, sub: string, c: Cat, i: number): Row => { const l = d ? latest[d.imei] : undefined; const hasPos = !!l && l.lat != null && l.lng != null; return { key, d, label, sub, l, hasPos, c: COLORS[i % COLORS.length], age: ageMin(l?.fix_ts), cat: c, note: d ? describeDevice({ kind: d.kind, lastSeen: d.last_seen, intervalMin: rhythm[d.imei], fixTs: l?.fix_ts, hasPosition: hasPos }) : undefined } }
    const out: Record<Cat, Row[]> = { tracker: [], vehicle: [], person: [] }
    devs.forEach((d, i) => { if (catOf(d) === 'tracker') out.tracker.push(mk(d.imei, d, d.name || d.imei, d.model || 'GNSS tracker', 'tracker', i)) })
    vehicles.forEach((v, i) => { const d = v.tracker_imei ? devs.find((x) => x.imei === v.tracker_imei) : undefined; out.vehicle.push(mk(v.id, d, v.reg, [v.driver, v.role].filter(Boolean).join(' · ') || (v.tracker_imei ? 'Vehicle tracker' : 'No tracker fitted'), 'vehicle', i)) })
    const by = new Map<string, Dev[]>(); devs.filter((d) => d.kind === 'phone').forEach((d) => by.set((d.name || d.imei).toLowerCase(), [...(by.get((d.name || d.imei).toLowerCase()) ?? []), d]))
    // a person is one entry, whether they are on a phone, a computer or both; the icons say which
    let n = 0; for (const [nm, ds] of by) { const best = [...ds].sort((a, b) => (latest[b.imei]?.fix_ts ?? b.last_seen ?? '').localeCompare(latest[a.imei]?.fix_ts ?? a.last_seen ?? ''))[0]; const who = people.find((p) => p.username.toLowerCase() === nm); const gears = [...new Set(ds.map((d) => gearOf(d.model)))]; const now = gearOf(best.model)
      out.person.push({ ...mk(`p:${nm}`, best, who?.full_name ?? ds[0].name, ds.length > 1 ? `${ds.length} devices · latest on a ${GEAR_LABEL[now]}` : `On a ${GEAR_LABEL[now]}`, 'person', n++), gear: now, gears }) }
    return out
  }, [devs, latest, rhythm, vehicles, people, catOf])
  // only the kinds of thing this client actually has get a filter, and any mix of them can be ticked
  const shownCats = loaded ? CATS.filter((k) => allRows[k].length > 0) : []
  const on = chosen ? shownCats.filter((k) => chosen.includes(k)) : shownCats
  const rows = on.flatMap((k) => allRows[k])
  const toggle = (k: Cat) => { const next = on.includes(k) ? on.filter((x) => x !== k) : CATS.filter((x) => x === k || on.includes(x)); setChosen(next); try { localStorage.setItem(SAVED, JSON.stringify(next)) } catch { /* private mode */ } }
  const setAll = (all: boolean) => { const next = all ? [...shownCats] : []; setChosen(next); try { localStorage.setItem(SAVED, JSON.stringify(next)) } catch { /* private mode */ } }
  useEffect(() => { if (focus) { const d = devs.find((x) => x.imei === focus); if (d) setChosen((c) => (c && !c.includes(catOf(d)) ? [...c, catOf(d)] : c)) } }, [focus, devs.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // adding places, the large map, and what is hanging at each curtain location
  const siteOrg = useSiteOrg(); const [picking, setPicking] = useState(false); const [adding, setAdding] = useState<{ at?: [number, number] } | null>(null); const [full, setFull] = useState(false); const [look, setLook] = useState<{ pos: [number, number]; n: number } | null>(null)
  const { flash, ok, clear } = useFlash(); const phone = usePhone()
  const qr = useQr(); const curtains = role !== 'superadmin' && canSeeCurtains(role)
  useEffect(() => { if (curtains) void useQr.getState().load(role) }, [role, curtains])
  const atSite = useMemo(() => new Map(curtains && qr.org === role ? qr.hospitals.filter((h) => h.siteId && qr.locs.some((l) => l.hospitalId === h.id)).map((h) => [h.siteId as string, fill(qr.products, qr.locs.filter((l) => l.hospitalId === h.id))]) : []), [curtains, role, qr.org, qr.hospitals, qr.locs, qr.products])
  useEffect(() => { if (sel && loaded && !rows.some((r) => r.d?.imei === sel)) setSel(null) }, [on.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const placed = rows.filter((r) => r.hasPos); const all = [...placed.map((r) => [r.l!.lat!, r.l!.lng!] as [number, number]), ...sites.map((x) => [x.lat, x.lng] as [number, number])]
  const cur = rows.find((r) => r.d?.imei === sel); const trail = (data?.points ?? []).map((p) => [p[1], p[2]] as [number, number])
  const selPos: [number, number] | null = trail.length ? trail[trail.length - 1] : cur?.hasPos ? [cur.l!.lat!, cur.l!.lng!] : null
  const shift = (n: number) => { const k = ukAddDays(day, n); if (k >= oldest && k <= today) setDay(k) }
  const dayRows = (): (string | number)[][] => [['time', 'latitude', 'longitude', 'speed_kmh'], ...(data?.points ?? []).map((p) => [p[0], p[1], p[2], Math.round(p[3])])]
  const dayFile = `${(cur?.label || sel || 'device').replace(/[^\w-]+/g, '_')}-${day}`
  const pick = (imei: string) => { setSel(sel === imei ? null : imei); setDay(today) }
  const startIcon = L.divIcon({ className: '', iconSize: [14, 14], iconAnchor: [7, 7], html: '<div style="width:14px;height:14px;border-radius:50%;background:#16a34a;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>' })
  const endIcon = L.divIcon({ className: '', iconSize: [14, 14], iconAnchor: [7, 7], html: '<div style="width:14px;height:14px;border-radius:3px;background:#e5586b;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>' })
  const kindOf = (x: { id: string; kind: string; org_id: string | null; radius_m: number }) => `${KIND_LABEL[x.kind] ?? x.kind}${role === 'superadmin' && x.org_id ? ` · ${orgs.find((o) => o.id === x.org_id)?.name ?? x.org_id}` : ''}`
  const title = cur ? `${cur.label}: route for ${startOf(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}` : on.length ? `${on.map((k) => CAT[k].label).join(', ')} on the map` : 'Your locations on the map'
  const layers = (<>
    {sites.map((x) => <Circle key={`c${x.id}`} center={[x.lat, x.lng]} radius={x.radius_m} pathOptions={{ color: KIND_COLOR[x.kind] ?? '#2563eb', weight: 1.5, fillOpacity: 0.12 }} />)}
    {sites.map((x) => { const f = atSite.get(x.id); return <Marker key={`s${x.id}:${f?.overdue ?? 0}`} position={[x.lat, x.lng]} icon={siteIcon(x.kind, f?.overdue)} zIndexOffset={200} title={`Open ${x.name}`} eventHandlers={{ click: () => { if (picking) return; openPlace({ site: x.id }) } }}><Tooltip direction="top" offset={[0, -16]}><b>{x.name}</b><br />{kindOf(x)}{f ? <><br />{f.hanging} of {f.capacity} curtains hanging{f.overdue ? ` · ${f.overdue} overdue` : ''}</> : null}<br />Click to open</Tooltip></Marker> })}
    {sel && trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: cur?.c ?? '#2563eb', weight: 5, opacity: 0.85 }} />}
    {sel && trail.length > 0 && <Marker position={trail[0]} icon={startIcon} zIndexOffset={900}><Tooltip direction="top">Start · {hm(data!.first_ts)}</Tooltip></Marker>}
    {sel && trail.length > 1 && <Marker position={trail[trail.length - 1]} icon={endIcon} zIndexOffset={900}><Tooltip direction="top">End · {hm(data!.last_ts)}</Tooltip></Marker>}
    {(sel ? placed.filter((r) => r.d?.imei === sel && day === today) : placed).map((r) => <Marker key={r.key} position={[r.l!.lat!, r.l!.lng!]} icon={icon(r.label, r.note ? (r.note.level === 'ok' ? '#16a34a' : r.note.level === 'warn' ? '#e0a030' : '#94a3b8') : colour(r.age), r.cat, sel === r.d?.imei, r.gear)} eventHandlers={{ click: () => r.d && pick(r.d.imei) }} zIndexOffset={sel === r.d?.imei ? 1000 : 0}><Tooltip direction="top" offset={[0, -18]}>{r.cat === 'person' ? `${r.label} (${r.gear === 'laptop' ? 'browser' : 'phone'})` : `${CAT[r.cat].one}: ${r.label}`} · {r.note && r.note.level !== 'ok' ? `last known place, ${ago(r.l!.fix_ts)}` : ago(r.l!.fix_ts)}</Tooltip></Marker>)}
  </>)
  const addButton = 'flex min-h-[44px] items-center gap-2 rounded-full px-4 text-[14px] font-bold'
  return (
    <div>
    {flash && <div className="mb-4"><Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice></div>}
    {shownCats.length > 0 && <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="What to show on the map">{shownCats.map((k) => { const K = CAT[k]; const n = allRows[k].length; const isOn = on.includes(k); return <button key={k} type="button" role="checkbox" aria-checked={isOn} onClick={() => toggle(k)} className={`flex min-h-[48px] shrink-0 items-center gap-2.5 rounded-2xl border-2 px-3.5 py-2 text-[14px] font-bold transition ${isOn ? 'bg-white shadow-sm' : 'border-stone-200 bg-white/50 text-stone-500 hover:bg-white'}`} style={isOn ? { borderColor: K.color, color: K.color } : undefined}>
      <span aria-hidden className={`grid h-5 w-5 place-items-center rounded-md border-2 ${isOn ? 'text-white' : 'border-stone-300 bg-white'}`} style={isOn ? { background: K.color, borderColor: K.color } : undefined}>{isOn && <Check size={13} strokeWidth={3.5} />}</span>
      <span className="grid h-7 w-7 place-items-center text-white" style={{ background: K.color, borderRadius: K.radius === '50%' ? '50%' : '8px', opacity: isOn ? 1 : 0.45 }}><K.Icon size={15} /></span>{K.label}{k === 'person' && <span aria-hidden className="flex items-center gap-1 text-stone-400"><Smartphone size={14} /><Laptop size={14} /></span>}<span className="rounded-full bg-stone-100 px-2 text-[12px] font-bold text-stone-500">{n}</span></button> })}
      {shownCats.length > 1 && <span className="ml-1 flex gap-3 text-[13.5px] font-bold"><button type="button" onClick={() => setAll(true)} disabled={on.length === shownCats.length} className="min-h-[44px] text-cyan-700 underline underline-offset-4 disabled:text-stone-400 disabled:no-underline">Show all</button><button type="button" onClick={() => setAll(false)} disabled={!on.length} className="min-h-[44px] text-cyan-700 underline underline-offset-4 disabled:text-stone-400 disabled:no-underline">Clear</button></span>}</div>}
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <Card className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-4 py-3 sm:px-5"><span className="mr-auto text-[15px] font-semibold text-stone-900">{title}</span>
          {cur && <button onClick={() => setSel(null)} className={`${addButton} border border-stone-200 text-stone-600 hover:bg-stone-50`}>Show all</button>}
          {siteOrg && (picking ? <button onClick={() => setPicking(false)} className={`${addButton} bg-stone-900 text-white`}>Cancel adding</button> : <button onClick={() => { clear(); setSel(null); setPicking(true) }} className={`${addButton} bg-cyan-600 text-white`}><MapPinPlus size={17} />Add location</button>)}</div>
          {picking && <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-cyan-50 px-4 py-2.5 text-[14px] font-bold text-cyan-950 sm:px-5"><span>Click the map where the location is. Zoom in first to be exact.</span><button onClick={() => { setPicking(false); setAdding({}) }} className="underline underline-offset-4">Use an address instead</button></div>}
          <MapContainer center={[54.5, -3]} zoom={6} style={{ height: phone ? 420 : 560, width: '100%' }} scrollWheelZoom={false}>
            <ZoomHint />
            <TileLayer attribution="&copy; OpenStreetMap contributors" url={import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} /><ClickToActivate /><Fit pts={sel ? trail : all} sel={sel && !trail.length ? selPos : null} key={`${on.join()}:${sel ?? 'all'}`} />
            <Look to={look} /><PickPoint on={picking} onPick={(at) => { setPicking(false); setAdding({ at }) }} />
            {layers}
          </MapContainer>
          <div className="flex border-t border-stone-100 p-3 sm:justify-end"><button type="button" onClick={() => { setPicking(false); setFull(true) }} aria-haspopup="dialog" className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-cyan-300 bg-white px-5 text-[17px] font-bold text-cyan-900 hover:bg-cyan-50 sm:w-auto"><Maximize2 size={19} />Open full map</button></div></Card>
        {full && <FullMapDialog title="Live map" subtitle={title} pts={sel && trail.length ? trail : all} focus={selPos} focusLabel={cur ? cur.label : 'Selected'} allLabel={cur ? 'Whole route' : 'Show everything'} manualCount={0} onClose={() => setFull(false)}>{layers}</FullMapDialog>}
        {adding && siteOrg && <SiteSheet org={siteOrg} at={adding.at} onClose={() => setAdding(null)} onSaved={(r) => ok(r.message)} />}

        {cur && <Card><div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-5 py-3.5">
          <div className="flex items-center gap-1"><button onClick={() => shift(-1)} disabled={day <= oldest} aria-label="Previous day" className="grid h-10 w-10 place-items-center rounded-full border border-stone-200 text-stone-600 hover:bg-stone-50 disabled:opacity-30"><ChevronLeft size={18} /></button>
            <input type="date" value={day} min={oldest} max={today} onChange={(e) => e.target.value && e.target.value >= oldest && e.target.value <= today && setDay(e.target.value)} className="h-10 rounded-full border border-stone-200 bg-white px-4 text-[14px] font-semibold text-stone-800 outline-none focus:border-cyan-500" />
            <button onClick={() => shift(1)} disabled={day >= today} aria-label="Next day" className="grid h-10 w-10 place-items-center rounded-full border border-stone-200 text-stone-600 hover:bg-stone-50 disabled:opacity-30"><ChevronRight size={18} /></button></div>
          <div className="flex gap-1">{[['Today', 0], ['Yesterday', 1], ['2 days ago', 2]].map(([l, n]) => { const k = ukAddDays(today, -(n as number)); return <button key={l as string} onClick={() => setDay(k)} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${day === k ? 'bg-cyan-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}>{l}</button> })}</div>
          <span className="ml-auto"><ExportButtons label="Download day" name={dayFile} sheet="Route" rows={dayRows} disabled={!data?.count} className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2 text-[13px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40" /></span></div>
          {dayErr ? <div className="p-5 text-[14px] font-semibold text-rose-700">Could not load this day: {dayErr}</div> : dayBusy && !data ? <div className="p-6 text-center text-stone-400">Loading route…</div> : !data || data.count === 0 ?
            <div className="p-6 text-center text-[14.5px] text-stone-500">No movement recorded on this day.{(cur.cat === 'tracker' || cur.cat === 'vehicle') && !cur.hasPos ? ' This tracker has not had a GPS fix yet. Take it outside with open sky.' : ''}</div> :
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">{[['Distance', `${(data.distance_m / 1000).toFixed(1)} km`], ['Moving for', dur(data.moving_s)], ['First and last point', `${hm(data.first_ts)} to ${hm(data.last_ts)}`], ['Top speed', `${Math.round(data.max_speed_kmh)} km/h`]].map(([l, v]) => <div key={l} className="rounded-2xl bg-stone-50 p-3.5"><div className="text-[12px] font-semibold uppercase tracking-wider text-stone-400">{l}</div><div className="mt-1 text-[19px] font-semibold text-stone-900">{v}</div></div>)}</div>}
          <div className="border-t border-stone-100 px-5 py-3 text-[12.5px] text-stone-400">Full detail is kept for {HISTORY_DAYS} days. After that only the coordinates (time, latitude, longitude) are kept. {data && data.count > 0 ? `${data.count.toLocaleString('en-GB')} points this day${data.points.length < data.count ? `, map shows ${data.points.length}` : ''}.` : ''}</div></Card>}
      </div>

      <div className="space-y-6">{shownCats.length > 0 && <Card><CardHead title={on.length === 1 ? CAT[on[0]].label : 'On the map'} sub={on.length ? `${rows.length} shown · ${placed.length} with a position. Click one to see its route.` : 'Nothing is ticked above, so only your locations are shown.'} />
        <ul className="divide-y divide-stone-100">{!loaded && <li className="space-y-3 p-5" aria-busy="true"><div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-full" /><div className="skeleton h-4 w-1/2" /></li>}{loaded && rows.length === 0 && <li className="p-8 text-center text-[14px] text-stone-500">{on.length ? 'Nothing here yet.' : 'Tick a filter above to list them.'}</li>}
          {rows.map((r, i) => { const K = CAT[r.cat]; const n = r.note; return (
            <li key={r.key}>{on.length > 1 && (i === 0 || rows[i - 1].cat !== r.cat) && <div className="bg-stone-50 px-5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-stone-500">{K.label}</div>}<button disabled={!r.d} onClick={() => r.d && pick(r.d.imei)} className={`flex w-full items-start gap-3 px-5 py-3.5 text-left ${sel && sel === r.d?.imei ? 'bg-cyan-50' : 'hover:bg-stone-50'} disabled:opacity-60`}>
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center text-white" style={{ background: K.color, borderRadius: K.radius === '50%' ? '50%' : '10px' }}><K.Icon size={17} /></span>
              <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 truncate text-[14.5px] font-semibold text-stone-900"><span className="truncate">{r.label}</span>{r.gears?.map((g) => <span key={g} title={g === 'phone' ? 'On a phone' : 'On a browser'} className="shrink-0 text-stone-400">{g === 'phone' ? <Smartphone size={14} /> : <Laptop size={14} />}</span>)}{role === 'superadmin' && r.d?.org_id ? <span className="truncate font-normal text-stone-400"> · {orgs.find((o) => o.id === r.d?.org_id)?.name}</span> : null}</span>
                <span className="block truncate text-[12.5px] text-stone-500">{r.sub}</span>
                {n ? <span className={`mt-0.5 block text-[12.5px] font-semibold ${n.level === 'ok' ? 'text-emerald-700' : n.level === 'warn' ? 'text-amber-700' : 'text-rose-700'}`}>{n.label}: {n.level === 'bad' ? n.connection : n.position}{n.rhythm && n.level !== 'ok' ? ` · ${n.rhythm.toLowerCase()}` : ''}</span> : <span className="mt-0.5 block text-[12.5px] text-stone-400">No tracker fitted, so no position</span>}</span>
              <span className="flex flex-col items-end text-[12px] text-stone-400"><i className="mb-1 mt-1 h-2.5 w-2.5 rounded-full" style={{ background: !n ? '#94a3b8' : n.level === 'ok' ? '#16a34a' : n.level === 'warn' ? '#e0a030' : '#e5586b' }} />{r.d ? (r.d.kind === 'phone' ? (r.d.battery_pct != null ? `${r.d.battery_pct}%` : '') : volts(r.l?.battery_mv)) : ''}</span></button></li>) })}</ul></Card>}
        <Card><CardHead title="Locations" sub={sites.length ? 'Choose one to open its dashboard.' : 'No locations on the map yet.'} />
          <ul className="max-h-[520px] divide-y divide-stone-100 overflow-y-auto">{sites.length === 0 && <li className="p-6 text-center text-[14px] text-stone-500">{role === 'superadmin' ? 'Add sites under Super Admin, then Sites.' : siteOrg ? 'Use Add location above the map to add your first one.' : 'Your administrator has not added any locations yet.'}</li>}
            {sites.map((x) => { const f = atSite.get(x.id); return <li key={x.id} className="flex items-center"><button onClick={() => openPlace({ site: x.id })} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-5 pr-2 text-left hover:bg-stone-50"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[15px] text-white" style={{ background: KIND_COLOR[x.kind] ?? '#2563eb' }}>{KIND_GLYPH[x.kind] ?? '●'}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-medium text-stone-900">{x.name}</span><span className="block truncate text-[12.5px] text-stone-500">{kindOf(x)}{f ? ` · ${f.hanging}/${f.capacity} hanging` : ` · ${x.radius_m} m zone`}</span>{!!f?.overdue && <span className="block text-[12.5px] font-bold text-rose-700">{f.overdue} overdue</span>}</span><ChevronRight size={17} className="shrink-0 text-stone-300" /></button>
              <button onClick={() => { setSel(null); setLook((l) => ({ pos: [x.lat, x.lng], n: (l?.n ?? 0) + 1 })) }} aria-label={`Show ${x.name} on the map`} title="Show on the map" className="mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"><LocateFixed size={17} /></button></li> })}</ul></Card></div>
    </div></div>)
}
