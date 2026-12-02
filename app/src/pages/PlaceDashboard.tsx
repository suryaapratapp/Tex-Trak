import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, CircleMarker, MapContainer, TileLayer } from 'react-leaflet'
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3, LayoutGrid, MapPin, Pencil, Radio, Truck } from 'lucide-react'
import { Card, CardHead, Page } from '../components/ui'
import { ZoomHint } from '../components/ZoomHint'
import { SiteSheet } from '../components/SiteForm'
import { Building3D } from '../components/Building3D'
import { bayItems, fill, fmtDateTime, isDueSoon, isOverdue, REASONS, slotsOf, sortFloors, sortNames, SOON_DAYS, useQr, type Loc, type Product } from '../qr/store'
import { BAY_STYLE, itemState, WardPlan } from '../qr/WardPlan'
import { BaySheet } from '../qr/BaySheet'
import { DaysChip, Notice, useFlash } from '../qr/ui'
import { rememberHospital } from '../qr/remember'
import { supabase } from '../lib/supabase'
import { useInfra } from '../lib/infra'
import { useSiteOrg } from '../lib/sites'
import { hasFeature, KIND_COLOR, KIND_GLYPH, KIND_LABEL } from '../sim/registry'
import { go, useStore } from '../store'
import { useAuth } from '../lib/auth'
import { ukAddDays, ukDayKey, ukStartOf } from '../lib/tz'

const QR_FEATURES = ['qrdash', 'qrproducts', 'qrinstall', 'qrtakedown', 'qrregister', 'qrlocations', 'qrreports']
export const canSeeCurtains = (role: string) => QR_FEATURES.some((f) => hasFeature(role, f))
type State = 'ok' | 'soon' | 'overdue' | 'free'
const STATES: { key: State; label: string; color: string; Icon: typeof Clock3 }[] = [
  { key: 'ok', label: 'Up to date', color: '#10b981', Icon: CheckCircle2 },
  { key: 'soon', label: `Change within ${SOON_DAYS} days`, color: '#f59e0b', Icon: Clock3 },
  { key: 'overdue', label: 'Overdue', color: '#e11d48', Icon: AlertTriangle },
  { key: 'free', label: 'Free places', color: '#e7e5e4', Icon: LayoutGrid },
]
const DOT: Record<State, string> = { ok: 'bg-emerald-500', soon: 'bg-amber-500', overdue: 'bg-rose-600', free: 'border border-stone-300 bg-white' }
const SERIES = [{ key: 'hung', label: 'Hung', color: '#2a78d6' }, { key: 'down', label: 'Taken down', color: '#eb6834' }] as const
const WEEKS = 8

/** One square for every place in a ward, so a full ward, a gap or an overdue curtain shows at a glance. */
function cells(products: Record<string, Product>, bays: Loc[]): State[] {
  return sortNames(bays.map((l) => l.bay)).flatMap((name) => { const l = bays.find((x) => x.bay === name)!; const items = bayItems(products, l); return [...items.map((p) => itemState(p) as State), ...Array<State>(Math.max(0, slotsOf(l) - items.length)).fill('free')] })
}

function Building({ locs, products, selected, onWard }: { locs: Loc[]; products: Record<string, Product>; selected: string; onWard: (floor: string, ward: string) => void }) {
  const floors = sortFloors([...new Set(locs.map((l) => l.floor))]).reverse() // top floor first, as in the building
  return (
    <div className="overflow-hidden rounded-2xl border-2 border-stone-800">
      {floors.map((f) => { const here = locs.filter((l) => l.floor === f); const s = fill(products, here); return (
        <div key={f} className="flex flex-col gap-2 border-b-2 border-stone-800 bg-stone-50 p-2.5 last:border-b-0 sm:flex-row sm:p-3">
          <div className="shrink-0 sm:w-28"><div className="text-[14.5px] font-extrabold text-stone-900">{f}</div><div className="text-[12.5px] font-semibold text-stone-500">{s.hanging} of {s.capacity} hanging</div>{s.overdue > 0 && <div className="flex items-center gap-1 text-[12.5px] font-bold text-rose-700"><AlertTriangle size={12} />{s.overdue} overdue</div>}</div>
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
            {sortNames([...new Set(here.map((l) => l.ward))]).map((w) => { const bays = here.filter((l) => l.ward === w); const ws = fill(products, bays); const all = cells(products, bays); const on = selected === `${f}|${w}`
              const words = `${w}: ${ws.hanging} of ${ws.capacity} hanging, ${ws.overdue} overdue, ${ws.soon} due soon, ${ws.free} free`
              return (
                <button key={w} type="button" onClick={() => onWard(f, w)} title={words} aria-label={`${words}. Show on the floor plan.`} aria-pressed={on}
                  className={`min-w-0 rounded-xl border-2 bg-white p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${on ? 'border-cyan-600 ring-2 ring-cyan-200' : ws.overdue ? 'border-rose-300' : 'border-stone-200'}`}>
                  <span className="flex items-start justify-between gap-2"><span className="min-w-0 break-words text-[14px] font-extrabold leading-tight text-stone-900">{w}</span><span className="shrink-0 text-[13px] font-extrabold tabular-nums text-stone-700">{ws.hanging}/{ws.capacity}</span></span>
                  {all.length <= 80 ? <span aria-hidden className="mt-2 flex flex-wrap gap-[3px]">{all.map((c, i) => <i key={i} className={`h-3 w-3 rounded-[3px] ${DOT[c]}`} />)}</span>
                    : <span aria-hidden className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full">{STATES.map((x) => { const n = all.filter((c) => c === x.key).length; return n ? <i key={x.key} style={{ flexGrow: n, background: x.color }} /> : null })}</span>}
                </button>) })}
          </div>
        </div>) })}
    </div>)
}

/** Curtains hung and taken down in each of the last eight weeks. */
function Activity({ rows }: { rows: { label: string; hung: number; down: number }[] }) {
  const [at, setAt] = useState<number | null>(null); const max = Math.max(1, ...rows.flatMap((r) => [r.hung, r.down])); const shown = at ?? rows.length - 1
  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]"><ul className="flex gap-4">{SERIES.map((s) => <li key={s.key} className="flex items-center gap-1.5 font-semibold text-stone-700"><i className="h-3 w-3 rounded-[3px]" style={{ background: s.color }} />{s.label}</li>)}</ul>
        <p className="font-semibold text-stone-600" aria-live="polite">Week from {rows[shown].label}: {rows[shown].hung} hung, {rows[shown].down} taken down</p></div>
      <div className="mt-3 flex h-40 items-end gap-1.5 border-b border-stone-300" onMouseLeave={() => setAt(null)}>
        {rows.map((r, i) => <button key={r.label} type="button" onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)} aria-label={`Week from ${r.label}: ${r.hung} hung, ${r.down} taken down`} className={`flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 rounded-t-md ${shown === i ? 'bg-stone-100' : ''}`}>
          {SERIES.map((s) => <i key={s.key} className="w-full max-w-[22px] rounded-t-[4px]" style={{ background: s.color, height: `${(r[s.key] / max) * 100}%`, minHeight: r[s.key] ? 3 : 0 }} />)}</button>)}
      </div>
      <div className="mt-1.5 flex gap-1.5 text-center text-[11px] font-semibold text-stone-500">{rows.map((r) => <span key={r.label} className="min-w-0 flex-1 leading-tight">{r.label}</span>)}</div>
      <details className="mt-3 text-[13px]"><summary className="cursor-pointer font-bold text-stone-600">Show as a table</summary>
        <table className="mt-2 w-full text-left"><thead><tr><th>Week from</th><th className="text-right">Hung</th><th className="text-right">Taken down</th></tr></thead><tbody>{rows.map((r) => <tr key={r.label}><td>{r.label}</td><td className="text-right tabular-nums">{r.hung}</td><td className="text-right tabular-nums">{r.down}</td></tr>)}</tbody></table></details>
    </div>)
}

interface Ship { id: string; ref: string; org_id: string; status: string; from_name: string; to_name: string; from_site_id: string | null; to_site_id: string | null; arrived_at: string | null }
const SHIP_LABEL: Record<string, string> = { booked: 'Booked', in_transit: 'On the way', delivered: 'Delivered', exception: 'Problem reported' }

/** Everything about one location: its wards and bays, what needs changing, recent work, deliveries and where it is. */
export default function PlaceDashboard() {
  const key = useStore((s) => s.selPlace); const role = useStore((s) => s.role); const orgs = useAuth((s) => s.orgs); const siteOrg = useSiteOrg()
  const sites = useInfra((s) => s.sites); const infraLoaded = useInfra((s) => s.loaded); const readers = useInfra((s) => s.readers)
  useEffect(() => { void useInfra.getState().load() }, [])
  const [kind, id] = [key.slice(0, 1), key.slice(2)]
  const curtains = role === 'superadmin' || canSeeCurtains(role)

  // whose curtain records to show: a client's own, or for the Super Admin whichever client's location this is
  const [owners, setOwners] = useState<{ id: string; org_id: string }[] | null>(role === 'superadmin' ? null : []); const [chosen, setChosen] = useState('')
  useEffect(() => {
    if (role !== 'superadmin' || !id) return setOwners([])
    setOwners(null); void supabase.from('qr_hospitals').select('id,org_id').eq(kind === 's' ? 'site_id' : 'id', id).then(({ data }) => setOwners((data ?? []) as { id: string; org_id: string }[]))
  }, [role, kind, id])
  const org = role !== 'superadmin' ? role : owners?.find((o) => o.org_id === chosen)?.org_id ?? owners?.[0]?.org_id ?? ''
  const st = useQr()
  useEffect(() => {
    if (!org || !curtains) return
    void useQr.getState().load(org); const t = setInterval(() => { if (document.visibilityState === 'visible') void useQr.getState().load(org) }, 15000); return () => clearInterval(t)
  }, [org, curtains])
  const ready = !curtains || !org || (st.loaded && st.org === org)
  const hospital = curtains && org && st.org === org ? st.hospitals.find((h) => (kind === 's' ? h.siteId === id : h.id === id)) : undefined
  const site = sites.find((s) => s.id === (kind === 's' ? id : hospital?.siteId))
  const locs = useMemo(() => (hospital ? st.locs.filter((l) => l.hospitalId === hospital.id) : []), [st.locs, hospital?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const [pick, setPick] = useState({ floor: '', ward: '' }); const [open, setOpen] = useState<string | null>(null); const [edit, setEdit] = useState(false); const plan = useRef<HTMLDivElement>(null); const { flash, ok, clear } = useFlash()
  useEffect(() => { setPick({ floor: '', ward: '' }); setOpen(null) }, [key])
  const [ships, setShips] = useState<Ship[]>([]); const seesShips = role === 'superadmin' || hasFeature(role, 'shipments')
  useEffect(() => {
    setShips([]); if (!site || !seesShips) return
    void supabase.from('shipments').select('id,ref,org_id,status,from_name,to_name,from_site_id,to_site_id,arrived_at').order('created_at', { ascending: false }).limit(1000).then(({ data }) => {
      const name = site.name.toLowerCase()
      setShips(((data ?? []) as Ship[]).filter((s) => (role === 'superadmin' || s.org_id === role) && (!site.org_id || s.org_id === site.org_id) && (s.from_site_id === site.id || s.to_site_id === site.id || s.from_name.toLowerCase() === name || s.to_name.toLowerCase() === name)))
    })
  }, [site?.id, site?.name, role, seesShips]) // eslint-disable-line react-hooks/exhaustive-deps

  const backTo = hasFeature(role, 'map') ? 'map' : hasFeature(role, 'qrlocations') ? 'qrlocations' : 'command'
  const back = <button onClick={() => go(backTo)} className="flex min-h-[44px] items-center gap-2 rounded-full border border-stone-200 bg-white px-4 text-[14.5px] font-bold text-stone-700 hover:bg-stone-50"><ArrowLeft size={17} />{backTo === 'map' ? 'Live map' : backTo === 'qrlocations' ? 'Locations' : 'Home'}</button>
  if (!site && !hospital) {
    const waiting = !infraLoaded || owners === null || !ready
    return <Page title="Location" right={back}><Card className="p-10 text-center text-[14.5px] text-stone-500">{waiting ? 'Loading…' : st.error && curtains ? st.error : 'This location was not found. It may have been removed, or you may not have access to it.'}</Card></Page>
  }

  const name = site?.name ?? hospital!.name; const sum = fill(st.products, locs)
  const floors = sortFloors([...new Set(locs.map((l) => l.floor))]); const floor = floors.includes(pick.floor) ? pick.floor : floors[0] ?? ''
  const wardList = floors.flatMap((f) => sortNames([...new Set(locs.filter((l) => l.floor === f).map((l) => l.ward))]).map((w) => ({ floor: f, ward: w, ...fill(st.products, locs.filter((l) => l.floor === f && l.ward === w)) })))
  const attention = wardList.filter((w) => w.overdue || w.soon || w.free).sort((a, b) => b.overdue - a.overdue || b.soon - a.soon || b.free - a.free)
  const due = sum.items.filter((p) => isOverdue(p) || isDueSoon(p)).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
  const history = hospital ? st.history.filter((h) => h.hospitalId === hospital.id) : []
  // weeks run Monday to Sunday, UK time
  const today = ukDayKey(new Date()); const monday = ukAddDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7))
  const weeks = Array.from({ length: WEEKS }, (_, i) => { const first = ukAddDays(monday, -7 * (WEEKS - 1 - i)); const from = ukStartOf(first).getTime(); const to = ukStartOf(ukAddDays(first, 7)).getTime(); const inWeek = history.filter((h) => h.ts >= from && h.ts < to); return { from, label: new Date(from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }), hung: inWeek.filter((h) => h.type === 'installed').length, down: inWeek.filter((h) => h.type === 'removed').length } })
  const reasons = REASONS.map((r) => ({ ...r, n: history.filter((h) => h.type === 'removed' && h.reason === r.value && h.ts >= weeks[0].from).length })); const mostReason = Math.max(1, ...reasons.map((r) => r.n))
  const counts: Record<State, number> = { ok: sum.ok, soon: sum.soon, overdue: sum.overdue, free: sum.free }
  const readerCount = site ? readers.filter((r) => r.site_id === site.id).length : 0
  const mayEdit = !!siteOrg && !!site && site.org_id === siteOrg
  const mayPlace = !!siteOrg && siteOrg === org && !!hospital && !hospital.siteId
  const toWard = (f: string, w: string) => { setPick({ floor: f, ward: w }); plan.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const setUp = () => { if (!hospital) return; rememberHospital(org, hospital.id); if (role === 'superadmin') useStore.getState().set({ qrOrg: org }); go('qrlocations') }
  const openLoc = locs.find((l) => l.id === open)
  const action = 'flex min-h-[44px] items-center gap-2 rounded-full border border-stone-200 bg-white px-4 text-[14.5px] font-bold text-stone-700 hover:bg-stone-50'

  return (
    <Page title={name} sub={site ? `${KIND_LABEL[site.kind] ?? site.kind}${site.address ? ` · ${site.address}` : ''}` : 'Curtain location'}
      right={<>{back}{mayEdit && <button onClick={() => setEdit(true)} className={action}><Pencil size={15} />Edit location</button>}{mayPlace && <button onClick={() => setEdit(true)} className={action}><MapPin size={15} />Add map position</button>}{hospital && (role === 'superadmin' || hasFeature(role, 'qrlocations')) && <button onClick={setUp} className={action}><LayoutGrid size={15} />Wards and bays</button>}</>}>
      <div className="space-y-4">
        {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
        <div className="flex items-center gap-3 sm:hidden"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[18px] text-white" style={{ background: KIND_COLOR[site?.kind ?? 'hospital'] }}>{KIND_GLYPH[site?.kind ?? 'hospital']}</span><div className="min-w-0"><h2 className="break-words text-[20px] font-extrabold leading-tight text-stone-900">{name}</h2></div></div>
        {role === 'superadmin' && (owners?.length ?? 0) > 1 && <div className="flex flex-wrap gap-2">{owners!.map((o) => <button key={o.org_id} onClick={() => setChosen(o.org_id)} className={`min-h-[40px] rounded-full px-4 text-[14px] font-bold ${o.org_id === org ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700'}`}>{orgs.find((x) => x.id === o.org_id)?.name ?? o.org_id}</button>)}</div>}

        {!ready ? <Card className="p-8 text-center text-stone-400">Loading wards…</Card> : hospital && locs.length > 0 ? <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
            {([['Hanging now', `${sum.hanging}`, `of ${sum.capacity} places`, ''], ['Overdue', `${sum.overdue}`, sum.overdue ? 'Change these first' : 'None', sum.overdue ? 'text-rose-600' : ''], ['Due soon', `${sum.soon}`, `Within ${SOON_DAYS} days`, sum.soon ? 'text-amber-600' : ''], ['Free places', `${sum.free}`, 'Nothing hanging', ''], ['Wards', `${wardList.length}`, `${sum.bays} bays`, ''], ['Floors', `${floors.length}`, floors.join(', '), '']] as const).map(([label, value, note, tone]) => <div key={label} className="card min-w-0 p-3.5"><div className="text-[12px] font-bold uppercase tracking-wider text-stone-500">{label}</div><div className={`mt-1.5 text-[28px] font-extrabold leading-none ${tone || 'text-stone-900'}`}>{value}</div><div className="mt-1.5 truncate text-[12.5px] text-stone-500" title={note}>{note}</div></div>)}
          </div>
          <Card className="p-4">
            <div className="flex items-baseline justify-between gap-3"><h2 className="text-[16px] font-extrabold text-stone-900">Every place at a glance</h2><span className="text-[14px] font-bold text-stone-600">{Math.round((sum.hanging / Math.max(1, sum.capacity)) * 100)}% filled</span></div>
            <div className="mt-3 flex h-5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={STATES.map((s) => `${s.label} ${counts[s.key]}`).join(', ')}>{STATES.map((s) => (counts[s.key] ? <i key={s.key} title={`${s.label}: ${counts[s.key]}`} style={{ flexGrow: counts[s.key], background: s.color }} /> : null))}</div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13.5px]">{STATES.map((s) => <li key={s.key} className="flex items-center gap-1.5 text-stone-700"><i className="h-3 w-3 rounded-[3px]" style={{ background: s.color }} /><s.Icon size={14} className="text-stone-500" />{s.label}<b className="tabular-nums text-stone-900">{counts[s.key]}</b></li>)}</ul>
          </Card>
          <Card className="overflow-hidden"><CardHead title="The building in 3D" sub="Turn it with your finger or mouse. Choose a floor, then a bay. Use Replay to watch it change over time." />
            <Building3D locs={locs} products={st.products} history={st.history} hospitalId={hospital.id} onBay={(l) => setOpen(l.id)} /></Card>
          <Card><CardHead title="The building" sub="One square for each place. Choose a ward to see its bays." />
            <div className="p-3 sm:p-4"><Building locs={locs} products={st.products} selected={pick.ward ? `${pick.floor}|${pick.ward}` : ''} onWard={toWard} /></div></Card>
          <div ref={plan} className="scroll-mt-3"><Card><CardHead title={pick.ward && pick.floor === floor ? `${pick.ward}, ${floor}` : `Floor plan: ${floor}`} sub="Choose a bay to see what is hanging there." right={pick.ward ? <button onClick={() => setPick({ floor, ward: '' })} className="shrink-0 rounded-full border border-stone-200 px-3 py-1.5 text-[13px] font-semibold text-stone-600">Whole floor</button> : undefined} />
            <div className="p-2 sm:p-3">{floors.length > 1 && <div className="mb-2 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Floor">{floors.map((f) => <button key={f} role="tab" aria-selected={f === floor} onClick={() => setPick({ floor: f, ward: '' })} className={`min-h-[44px] shrink-0 rounded-full px-4 text-[14px] font-bold ${f === floor ? 'bg-cyan-600 text-white' : 'bg-stone-100 text-stone-700'}`}>{f}</button>)}</div>}
              <WardPlan locs={locs.filter((l) => l.floor === floor && (!pick.ward || pick.floor !== floor || l.ward === pick.ward))} single={!!pick.ward && pick.floor === floor} products={st.products} onBay={(l) => setOpen(l.id)} />
              {!!pick.ward && pick.floor === floor && <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[12.5px] text-stone-600">{(Object.keys(BAY_STYLE) as (keyof typeof BAY_STYLE)[]).map((k) => <li key={k} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${BAY_STYLE[k].dot}`} />{BAY_STYLE[k].label}</li>)}</ul>}
            </div></Card></div>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
            <Card><CardHead title="Wards needing attention" sub="Overdue first, then due soon, then free places" />
              {attention.length === 0 ? <p className="p-5 text-[14px] text-stone-500">Every place is filled and up to date.</p> : <ul className="divide-y divide-stone-100">{attention.slice(0, 8).map((w) => <li key={`${w.floor}|${w.ward}`}><button onClick={() => toWard(w.floor, w.ward)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-stone-50"><span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-bold text-stone-900">{w.ward}</span><span className="text-[12.5px] text-stone-500">{w.floor} · {w.hanging} of {w.capacity} hanging</span></span>
                <span className="flex gap-1.5 text-[12.5px] font-bold">{w.overdue > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-rose-700">{w.overdue} overdue</span>}{w.soon > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">{w.soon} soon</span>}{w.free > 0 && <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-stone-600">{w.free} free</span>}</span></button></li>)}</ul>}</Card>
            <Card><CardHead title="Due or overdue curtains" />
              {due.length === 0 ? <p className="p-5 text-[14px] text-stone-500">Nothing is due in the next {SOON_DAYS} days.</p> : <ul className="divide-y divide-stone-100">{due.slice(0, 8).map((p) => <li key={p.code} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><div className="mono truncate text-[14.5px] font-bold text-stone-900">{p.code}</div><div className="text-[12.5px] text-stone-500">{[p.place?.floor, p.place?.ward, p.place?.bay].filter(Boolean).join(' · ')}</div></div><DaysChip p={p} /></li>)}</ul>}
              {due.length > 8 && <p className="border-t border-stone-100 px-4 py-2.5 text-[13px] text-stone-500">And {due.length - 8} more.</p>}</Card>
            <Card><CardHead title="Work in the last 8 weeks" sub={st.history.length >= 1000 ? 'From your latest 1,000 curtain records' : undefined} /><Activity rows={weeks} /></Card>
            <Card><CardHead title="Why curtains came down" sub="Last 8 weeks" /><ul className="space-y-3 p-4">{reasons.map((r) => <li key={r.value}><div className="mb-1 flex justify-between text-[14px]"><span className="font-semibold text-stone-700">{r.label}</span><b className="tabular-nums text-stone-900">{r.n}</b></div><div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full" style={{ width: `${(r.n / mostReason) * 100}%`, background: '#2a78d6' }} /></div></li>)}</ul></Card>
            <Card className="xl:col-span-2"><CardHead title="Recent activity" />{history.length === 0 ? <p className="p-5 text-[14px] text-stone-500">Nothing hung or taken down here yet.</p> : <ul className="grid divide-y divide-stone-100 md:grid-cols-2 md:gap-x-6">{history.slice(0, 12).map((h) => <li key={h.id} className="px-4 py-2.5 text-[14px]"><b className="mono">{h.code}</b> {h.type === 'installed' ? 'hung' : h.type === 'removed' ? `taken down${h.reason ? ` (${REASONS.find((r) => r.value === h.reason)?.label.toLowerCase()})` : ''}` : h.type}<div className="text-[12.5px] text-stone-500">{h.where ? `${h.where} · ` : ''}{fmtDateTime(h.ts)} · {h.by}</div></li>)}</ul>}</Card>
          </div>
        </> : hospital ? <Card className="p-8 text-center"><LayoutGrid className="mx-auto text-stone-300" size={34} /><p className="mt-2 text-[16px] font-bold text-stone-700">No wards or bays yet</p><p className="text-[14px] text-stone-500">Add wards and bays to see them here.</p></Card>
          : curtains && <Card className="p-5 text-[14px] text-stone-500">No curtain wards are linked to this location.{siteOrg && hasFeature(siteOrg, 'qrlocations') ? ' Use Edit location, then choose its curtain location.' : ''}</Card>}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
          <Card className="overflow-hidden"><CardHead title="Where it is" sub={site ? `${site.lat.toFixed(5)}, ${site.lng.toFixed(5)} · ${site.radius_m} m zone` : 'No map position yet'} />
            {site ? <div style={{ height: 300 }}><MapContainer key={`${site.id}:${site.lat}:${site.lng}`} center={[site.lat, site.lng]} zoom={15} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false}><ZoomHint /><TileLayer attribution="&copy; OpenStreetMap contributors" url={import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'} /><Circle center={[site.lat, site.lng]} radius={site.radius_m} pathOptions={{ color: KIND_COLOR[site.kind] ?? '#6759e4', weight: 1.5, fillOpacity: 0.12 }} /><CircleMarker center={[site.lat, site.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: KIND_COLOR[site.kind] ?? '#6759e4', fillOpacity: 1 }} /></MapContainer></div>
              : <p className="p-5 text-[14px] text-stone-500">{mayPlace ? 'Add its position to see it on the Live map.' : 'Your administrator can add its position, which also puts it on the Live map.'}</p>}
            {readerCount > 0 && <p className="flex items-center gap-2 border-t border-stone-100 px-4 py-3 text-[13.5px] text-stone-600"><Radio size={15} />{readerCount} RFID reader{readerCount === 1 ? '' : 's'} at this site</p>}</Card>
          {site && seesShips && <Card><CardHead title="Shipments to and from here" sub={ships.length ? `${ships.filter((s) => s.status === 'in_transit').length} on the way · ${ships.filter((s) => s.status === 'booked').length} booked · ${ships.filter((s) => s.status === 'delivered').length} delivered` : undefined} right={hasFeature(role, 'shipments') ? <button onClick={() => go('shipments')} className="flex shrink-0 items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-[13px] font-semibold text-stone-600"><Truck size={14} />Shipments</button> : undefined} />
            {ships.length === 0 ? <p className="p-5 text-[14px] text-stone-500">No shipments yet.</p> : <ul className="divide-y divide-stone-100">{ships.slice(0, 6).map((s) => <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]"><div className="min-w-0"><b className="mono">{s.ref}</b><div className="truncate text-[12.5px] text-stone-500">{s.from_name} → {s.to_name}</div></div><span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-[12px] font-bold text-stone-700">{s.status === 'in_transit' && s.arrived_at ? 'Arrived' : SHIP_LABEL[s.status] ?? s.status}</span></li>)}</ul>}</Card>}
        </div>
      </div>
      {openLoc && hospital && <BaySheet key={openLoc.id} loc={openLoc} hospital={hospital.name} holding={null} canHang={hasFeature(role, 'qrinstall')} canTakeDown={hasFeature(role, 'qrtakedown')} onHung={() => {}} onClose={() => setOpen(null)} />}
      {edit && siteOrg && <SiteSheet org={siteOrg} site={mayEdit ? site : undefined} initial={mayEdit ? undefined : { name: hospital!.name, hospital: hospital!.id }} onClose={() => setEdit(false)} onSaved={(r) => ok(r.message)} />}
    </Page>)
}
