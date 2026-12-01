import { useEffect, useState } from 'react'
import { Circle, CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Search } from 'lucide-react'
import { Sheet } from '../qr/Sheet'
import { btnGhost, btnPrimary, Field, inputCls, Notice } from '../qr/ui'
import { supabase } from '../lib/supabase'
import { useInfra, type DbSite } from '../lib/infra'
import { CLIENT_SITE_KINDS } from '../lib/sites'
import { hasFeature, KIND_LABEL } from '../sim/registry'
import { useQr } from '../qr/store'

export interface SiteDraft { name: string; kind: string; lat: string; lng: string; radius: string; address: string; floors: string }
export const emptyDraft = (): SiteDraft => ({ name: '', kind: 'hospital', lat: '', lng: '', radius: '200', address: '', floors: '1' })
const draftOf = (s: DbSite): SiteDraft => ({ name: s.name, kind: s.kind, lat: String(s.lat), lng: String(s.lng), radius: String(s.radius_m), address: s.address ?? '', floors: String(s.floors) })
const point = (d: SiteDraft): [number, number] | null => { const a = Number(d.lat), b = Number(d.lng); return d.lat.trim() && d.lng.trim() && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0) ? [a, b] : null }
export const draftProblem = (d: SiteDraft) => (d.name.trim().length < 2 ? 'Enter a name.' : !point(d) ? 'Set the position.' : !(+d.radius >= 25 && +d.radius <= 2000) ? 'The radius must be between 25 and 2,000 metres.' : '')

export async function saveSite(org: string, id: string | null, d: SiteDraft): Promise<{ ok: boolean; message: string; id?: string }> {
  const p = point(d); if (!p) return { ok: false, message: 'Set the position.' }
  const { data, error } = await supabase.rpc('site_save', { p_org: org, p_id: id, p_name: d.name, p_kind: d.kind, p_lat: p[0], p_lng: p[1], p_radius: +d.radius || 200, p_address: d.address, p_floors: +d.floors || 0 })
  return error ? { ok: false, message: error.message } : (data as { ok: boolean; message: string; id?: string })
}

/** Click to place the pin. The map moves only when the position was set some other way. */
function Picker({ pos, onPick }: { pos: [number, number] | null; onPick: (lat: number, lng: number) => void }) {
  const map = useMap()
  useMapEvents({ click: (e) => { const w = e.latlng.wrap(); onPick(w.lat, w.lng) } })
  useEffect(() => { const watch = new ResizeObserver(() => map.invalidateSize()); watch.observe(map.getContainer()); return () => watch.disconnect() }, [map])
  useEffect(() => { if (pos && !map.getBounds().pad(-0.1).contains(pos)) map.setView(pos, Math.max(map.getZoom(), 16)) }, [pos?.[0], pos?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Where a place is: find it by address, click the map, or type the coordinates. */
export function SitePosition({ value, onChange }: { value: SiteDraft; onChange: (d: SiteDraft) => void }) {
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const pos = point(value)
  const at = (lat: number, lng: number) => onChange({ ...value, lat: lat.toFixed(6), lng: lng.toFixed(6) })
  const find = async () => {
    setMsg(''); if (!value.address.trim()) return setMsg('Type an address or postcode first.')
    setBusy(true)
    try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(value.address)}`).then((x) => x.json()); if (!r[0]) setMsg('No match. Try a fuller address, or click the map.'); else at(+r[0].lat, +r[0].lon) } catch { setMsg('The address lookup is not available. Click the map instead.') }
    setBusy(false)
  }
  /** Coordinates copied from a map app arrive as "51.5, -0.1" in one box. */
  const typed = (key: 'lat' | 'lng', v: string) => { const both = v.split(',').map((x) => x.trim()); onChange(key === 'lat' && both.length === 2 && both[1] ? { ...value, lat: both[0], lng: both[1] } : { ...value, [key]: v.trim() }) }
  return (
    <div className="space-y-3">
      <Field label="Address or postcode"><div className="flex gap-2"><input value={value.address} onChange={(e) => onChange({ ...value, address: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find() } }} className={inputCls} maxLength={300} /><button type="button" onClick={() => void find()} disabled={busy} className={`${btnGhost} flex shrink-0 items-center gap-1.5`}><Search size={16} />{busy ? 'Finding…' : 'Find'}</button></div></Field>
      {msg && <p className="text-[13.5px] font-semibold text-amber-700">{msg}</p>}
      <div><p className="mb-1.5 text-[13.5px] font-semibold text-stone-600">{pos ? 'Click the map to move the pin.' : 'Click the map to drop the pin.'}</p>
        <div className="overflow-hidden rounded-2xl border border-stone-200" style={{ height: 260 }}>
          <MapContainer center={pos ?? [54.5, -3]} zoom={pos ? 16 : 5} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
            <TileLayer attribution="&copy; OpenStreetMap contributors" url={import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} /><Picker pos={pos} onPick={at} />
            {pos && <><Circle center={pos} radius={Math.max(25, +value.radius || 200)} pathOptions={{ color: '#6759e4', weight: 1.5, fillOpacity: 0.12 }} interactive={false} /><CircleMarker center={pos} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#6759e4', fillOpacity: 1 }} interactive={false} /></>}
          </MapContainer></div></div>
      <div className="grid grid-cols-3 gap-3"><Field label="Latitude"><input value={value.lat} onChange={(e) => typed('lat', e.target.value)} className={inputCls} inputMode="decimal" /></Field><Field label="Longitude"><input value={value.lng} onChange={(e) => typed('lng', e.target.value)} className={inputCls} inputMode="decimal" /></Field><Field label="Radius (m)"><input value={value.radius} onChange={(e) => onChange({ ...value, radius: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={inputCls} inputMode="numeric" /></Field></div>
    </div>)
}

type Hosp = { id: string; name: string; site_id: string | null }
const NEW = 'new'
/** Add or change one of a client's sites, and say which curtain location it is. */
export function SiteSheet({ org, site, at, initial, onClose, onSaved }: { org: string; site?: DbSite; at?: [number, number]; /** a curtain location being given its place on the map */ initial?: { name: string; hospital: string }; onClose: () => void; onSaved: (r: { id: string; name: string; message: string }) => void }) {
  const [d, setD] = useState<SiteDraft>(() => (site ? draftOf(site) : { ...emptyDraft(), name: initial?.name ?? '', ...(at ? { lat: at[0].toFixed(6), lng: at[1].toFixed(6) } : {}) }))
  const [id, setId] = useState(site?.id ?? null) // kept so that trying again edits the saved site
  const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const curtains = hasFeature(org, 'qrlocations'); const [hosps, setHosps] = useState<Hosp[] | null>(null); const [link, setLink] = useState(''); const [linked, setLinked] = useState('')
  useEffect(() => {
    if (!curtains) return
    void supabase.from('qr_hospitals').select('id,name,site_id').eq('org_id', org).order('name').then(({ data }) => { const list = (data ?? []) as Hosp[]; setHosps(list); const mine = list.find((h) => site && h.site_id === site.id)?.id ?? ''; setLink(initial?.hospital ?? mine); setLinked(mine) })
  }, [org, curtains]) // eslint-disable-line react-hooks/exhaustive-deps
  const problem = draftProblem(d); const sameName = hosps?.find((h) => h.name.toLowerCase() === d.name.trim().toLowerCase())

  const connect = async (siteId: string): Promise<string> => {
    if (!hosps || link === linked) return ''
    const call = async (fn: string, args: Record<string, unknown>) => { const { data, error } = await supabase.rpc(fn, { p_org: org, ...args }); return (error ? { ok: false, message: error.message } : data) as { ok: boolean; message: string; id?: string } }
    if (linked) { const r = await call('qr_link_site', { p_hospital: linked, p_site: null }); if (!r.ok) return r.message; setLinked('') }
    if (!link) return ''
    let hid = link
    if (link === NEW) { const r = await call('qr_save_hospital', { p_id: null, p_name: d.name }); if (!r.ok) return r.message; hid = r.id!; setLink(hid); setHosps([...hosps, { id: hid, name: d.name.trim(), site_id: null }]) }
    const r = await call('qr_link_site', { p_hospital: hid, p_site: siteId }); if (!r.ok) return r.message
    setLinked(hid); return ''
  }
  const save = async () => {
    setBusy(true); setError('')
    const r = await saveSite(org, id, d)
    if (!r.ok) { setBusy(false); return setError(r.message) }
    setId(r.id!); const trouble = await connect(r.id!)
    await useInfra.getState().load(); if (useQr.getState().org === org) await useQr.getState().load(org)
    setBusy(false); if (trouble) return setError(`The site is saved, but the curtain location is not linked: ${trouble}`)
    onSaved({ id: r.id!, name: d.name.trim(), message: r.message }); onClose()
  }
  return (
    <Sheet title={site ? `Edit ${site.name}` : 'Add a location'} sub="It appears on the Live map, and can be the start or end of a shipment." onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!problem && !busy) void save() }}>
        <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]"><Field label="Name" required><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className={inputCls} maxLength={120} /></Field>
          <Field label="Type"><select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })} className={inputCls}>{(CLIENT_SITE_KINDS as readonly string[]).concat((CLIENT_SITE_KINDS as readonly string[]).includes(d.kind) ? [] : [d.kind]).map((k) => <option key={k} value={k}>{KIND_LABEL[k] ?? k}</option>)}</select></Field></div>
        <SitePosition value={d} onChange={setD} />
        {curtains && hosps && <Field label="Curtain location (optional)" hint="Links this site to wards and bays, so its dashboard shows them.">
          <select value={link} onChange={(e) => setLink(e.target.value)} className={inputCls}><option value="">None</option>
            {!sameName && d.name.trim().length >= 2 && <option value={NEW}>Create one called {d.name.trim()}</option>}
            {hosps.filter((h) => !h.site_id || h.id === linked || h.id === link).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>}
        {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}
        {problem && (d.name || d.lat) && <p className="text-[13.5px] font-semibold text-stone-500">{problem}</p>}
        <button disabled={!!problem || busy} className={`${btnPrimary} min-h-[52px] w-full`}>{busy ? 'Saving…' : site ? 'Save changes' : 'Add location'}</button>
      </form>
    </Sheet>)
}
