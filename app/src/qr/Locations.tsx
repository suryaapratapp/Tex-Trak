import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BarChart3, Building2, Download, Layers, LayoutGrid, MapPin, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Page } from '../components/ui'
import { ask } from '../components/Confirm'
import { hasFeature } from '../sim/registry'
import { useStore } from '../store'
import { btnGhost, btnPrimary, Notice, ScanField, Section, useFlash } from './ui'
import { fill, fmtDateTime, normalise, notRegistered, REASONS, sortFloors, useQr, type Loc } from './store'
import { feedback } from '../lib/offline'
import { csvRows } from '../lib/csv'
import { ExportButtons } from '../components/FileButtons'
import { SHEET_ACCEPT, tableText } from '../lib/sheet'
import { usePhone } from '../lib/usePhone'
import { useNet } from '../lib/offline'
import { WardPlan } from './WardPlan'
import { openPlace } from '../lib/sites'
import { BaySheet } from './BaySheet'
import { LayoutSheet, type LayoutForm } from './LayoutForms'
import { rememberHospital, rememberedHospital } from './remember'

const parseCsv = (t: string) => { const lines = t.split(/\r?\n/).filter((l) => l.trim()); if (!lines.length) return []; const split = (l: string) => l.split(',').map((c) => c.replace(/^"|"$/g, '').trim()); const head = split(lines[0]).map((h) => h.toLowerCase()); const col = (n: string) => head.findIndex((h) => h.startsWith(n))
  const [h, c, f, w, b, n] = [col('hospital'), col('code'), col('floor'), col('ward'), col('bay'), col('items')]; if (h < 0 || w < 0 || b < 0) return null
  return lines.slice(1).map(split).filter((r) => r[h] && r[w] && r[b]).map((r) => ({ hospital: r[h], code: c >= 0 ? r[c] : undefined, floor: f >= 0 ? r[f] : undefined, ward: r[w], bay: r[b], items: n >= 0 ? r[n] : undefined })) }

export default function Locations() {
  const st = useQr(); const { hospitals, locs, products, history, org } = st
  const phone = usePhone(); const online = useNet((n) => n.online); const role = useStore((s) => s.role); const manage = hasFeature(role, 'qrlocations'); const canHang = hasFeature(role, 'qrinstall'); const canTakeDown = hasFeature(role, 'qrtakedown')
  const [view, setView] = useState<'list' | 'chart'>('list'); const [q, setQ] = useState(''); const [hid, setHid] = useState(() => rememberedHospital(org)); const [floorPick, setFloor] = useState(''); const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<string | null>(null); const [form, setForm] = useState<LayoutForm | null>(null); const [holding, setHolding] = useState<string | null>(null); const [highlight, setHighlight] = useState<string | null>(null)
  const { flash, ok, err, clear } = useFlash(); const file = useRef<HTMLInputElement>(null); const plan = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!highlight) return; const t = setTimeout(() => setHighlight(null), 6000); return () => clearTimeout(t) }, [highlight])

  const hospital = hospitals.find((h) => h.id === hid) ?? hospitals[0]
  const mine = hospital ? locs.filter((l) => l.hospitalId === hospital.id) : []
  const floors = sortFloors([...new Set(mine.map((l) => l.floor))]); const floor = floors.includes(floorPick) ? floorPick : floors[0] ?? ''
  const pickHospital = (id: string) => { setHid(id); setFloor(''); rememberHospital(org, id); setView('chart') }
  const sum = fill(products, mine)
  const totals = (
    <div className="grid grid-cols-4 gap-1.5 sm:gap-3">{([['Hanging', `${sum.hanging}/${sum.capacity}`, 'text-stone-900'], ['Free', String(sum.free), 'text-stone-900'], ['Soon', String(sum.soon), 'text-amber-600'], ['Overdue', String(sum.overdue), sum.overdue ? 'text-rose-600' : 'text-stone-900']] as const).map(([l, v, c]) => <div key={l} className="card px-1 py-2 text-center sm:py-4"><div className={`text-[19px] font-extrabold leading-none sm:text-[26px] ${c}`}>{v}</div><div className="mt-1 text-[11.5px] font-bold text-stone-600 sm:text-[13px]">{l}</div></div>)}</div>)
  const openLoc = locs.find((l) => l.id === open)

  /** Start from the label in your hand: find where a hanging curtain is, or pick up a stock curtain to place on the chart. */
  const find = async (raw: string) => {
    const code = normalise(raw); const p = await useQr.getState().find(code); setHolding(null); setHighlight(null)
    if (!p) return err(notRegistered(code))
    if (p.status === 'in_use') {
      const l = locs.find((x) => x.hospitalId === p.place?.hospitalId && x.floor === (p.place?.floor ?? '') && x.ward === p.place?.ward && x.bay === p.place?.bay)
      if (!l) return err(`${code} is recorded as hanging somewhere that is no longer on the chart. Take it down from the Take down page.`)
      pickHospital(l.hospitalId); setFloor(l.floor); setHighlight(l.id); setOpen(l.id); feedback(true, `${code} found`); return clear()
    }
    if (p.status !== 'registered') return err(p.status === 'removed' ? `${code} was taken down. Register it again once it is back in stock.` : `${code} has been retired.`)
    if (!canHang) return err('Your account cannot hang curtains.')
    setHolding(code); ok(`${code} is ready to hang. Tap its bay on the chart.`); plan.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const remove = async (what: string, fn: 'qr_remove_bays' | 'qr_remove_hospital', args: Record<string, unknown>) => {
    if (!(await ask(`Remove ${what}?`, 'Remove'))) return
    const r = await st.layout(fn, args); if (r.ok) ok(r.message); else err(r.message)
  }
  const onFile = async (f?: File) => { if (!f) return; let text = ''; try { text = await tableText(f) } catch (e) { return err((e as Error).message) } const rows = parseCsv(text); if (!rows) return err('The file needs Hospital, Ward and Bay columns.'); const r = await st.importLocations(rows); if (r.error) return err(r.error); ok(r.added ? `${r.added} new bays added${r.hospitals ? `, ${r.hospitals} new hospital${r.hospitals > 1 ? 's' : ''}` : ''}.` : 'Nothing new: every row was already on the system.') }
  const exportRows = () => [['Hospital', 'Code', 'Floor', 'Ward', 'Bay', 'Items'], ...locs.map((l) => { const h = hospitals.find((x) => x.id === l.hospitalId)!; return [h.name, h.code, l.floor, l.ward, l.bay, l.slots] })]
  const recent = history.filter((h) => h.hospitalId === hospital?.id).slice(0, 12)

  const importBox = (
    <details className="card p-5"><summary className="cursor-pointer text-[15px] font-bold text-stone-800">Import or export a list (Excel or CSV)</summary>
      <p className="mt-3 text-[14px] text-stone-500">Columns needed: <b>Hospital</b>, <b>Floor</b>, <b>Ward</b>, <b>Bay</b>. Optional: <b>Items</b> (how many each bay holds, 1 if left out) and <b>Code</b> (the hospital&rsquo;s short code). Only new bays are added. Use the first sheet of an Excel file.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3"><input ref={file} type="file" accept={SHEET_ACCEPT} hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
        {manage && <button onClick={() => file.current?.click()} className={`${btnGhost} flex items-center justify-center gap-2`}><Upload size={16} /> Choose Excel or CSV file</button>}
        {manage && <ExportButtons label="Template" name="locations-template" sheet="Locations" rows={[['Hospital', 'Code', 'Floor', 'Ward', 'Bay', 'Items'], ['Example Hospital', 'EXH', 'Ground', 'Example Ward', 'Bay 1', 2]]} />}
        <ExportButtons name="locations" sheet="Locations" rows={exportRows} disabled={!locs.length} /></div></details>)

  return (
    <Page title="Locations" sub={view === 'list' ? 'Choose a location to hang or take down curtains, or to set it up' : 'Hang and take down curtains, ward by ward'}>
      <div className="space-y-2 sm:space-y-5">
        {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
        {!online && <Notice kind="info">You are offline. You can still hang and take down curtains, and they are sent when the connection returns. Changing wards, bays or locations needs a connection.</Notice>}
        {!hospital ? (
          <Section><div className="mx-auto max-w-md py-8 text-center"><Building2 className="mx-auto text-stone-300" size={40} /><h2 className="mt-3 text-[19px] font-extrabold text-stone-900">No hospitals yet</h2>
            <p className="mt-2 text-[14.5px] text-stone-500">{manage ? 'Add a hospital, then its wards and bays. You can then hang curtains by scanning them.' : 'Your administrator sets up hospitals, wards and bays.'}</p>
            {manage && <button onClick={() => setForm({ kind: 'hospital' })} className={`${btnPrimary} mt-5 inline-flex items-center gap-2`}><Plus size={18} />Add your first hospital</button>}</div></Section>
        ) : view === 'list' ? <>
          <div className="flex flex-wrap items-center gap-2">
            {hospitals.length > 5 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search locations" aria-label="Search locations" className="h-12 min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-4 text-[15px]" />}
            {manage && <button disabled={!online} onClick={() => setForm({ kind: 'hospital' })} className={`${btnPrimary} ml-auto flex min-h-[48px] items-center gap-2 !px-4`}><Plus size={17} />Add location</button>}</div>
          {(canHang || canTakeDown) && <Section><ScanField compact instant action="Find" label="Find a curtain from its label" onScan={(c) => void find(c)} disabled={!!open || !!form} known={() => Object.keys(useQr.getState().products)} /></Section>}
          <ul className="grid gap-3 lg:grid-cols-2" aria-label="Locations">{hospitals.filter((h) => h.name.toLowerCase().includes(q.trim().toLowerCase())).map((h) => { const hs = fill(products, locs.filter((l) => l.hospitalId === h.id)); const wardCount = new Set(locs.filter((l) => l.hospitalId === h.id).map((l) => `${l.floor}|${l.ward}`)).size
            const act = 'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-[14px] font-bold text-stone-700 hover:bg-stone-50'
            return (
              <li key={h.id} className="card p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate text-[17px] font-extrabold text-stone-900">{h.name}</h2><p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-stone-500"><MapPin size={13} />{h.siteId ? 'On the Live map' : 'Not on the map yet'}</p></div>
                  <span className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-[13px] font-bold tabular-nums text-stone-700">{wardCount} ward{wardCount === 1 ? '' : 's'}</span></div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">{([['Hanging', `${hs.hanging}/${hs.capacity}`, 'text-stone-900'], ['Free', String(hs.free), 'text-stone-900'], ['Soon', String(hs.soon), hs.soon ? 'text-amber-600' : 'text-stone-900'], ['Overdue', String(hs.overdue), hs.overdue ? 'text-rose-600' : 'text-stone-900']] as const).map(([l, v, c]) => <div key={l} className="rounded-xl bg-stone-50 px-1 py-2"><div className={`text-[17px] font-extrabold tabular-nums ${c}`}>{v}</div><div className="text-[11.5px] font-semibold text-stone-500">{l}</div></div>)}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => pickHospital(h.id)} className={`${act} !border-cyan-600 !bg-cyan-600 !text-white hover:!bg-cyan-700`}><LayoutGrid size={15} />Ward chart</button>
                  <button onClick={() => openPlace({ hospital: h.id })} className={act}><BarChart3 size={15} />Dashboard</button>
                  {manage && <button disabled={!online} onClick={() => { pickHospital(h.id); setEditing(true) }} className={`${act} disabled:opacity-40`}><Layers size={15} />Set up wards and bays</button>}
                  {manage && <button disabled={!online} onClick={() => setForm({ kind: 'hospital', hospital: h })} className={`${act} disabled:opacity-40`}><Pencil size={15} />Edit</button>}</div>
              </li>) })}</ul>
          {hospitals.length > 5 && !hospitals.some((h) => h.name.toLowerCase().includes(q.trim().toLowerCase())) && <p className="p-6 text-center text-[14.5px] text-stone-500">No location matches &ldquo;{q}&rdquo;.</p>}
        </> : <>
          <div><button onClick={() => { setView('list'); setEditing(false); setHolding(null) }} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-[14.5px] font-bold text-stone-700 hover:bg-stone-50"><ArrowLeft size={16} />All locations</button></div>
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Hospital">{hospitals.map((h) => <button key={h.id} role="tab" aria-selected={h.id === hospital.id} onClick={() => pickHospital(h.id)} className={`min-h-[48px] shrink-0 rounded-2xl px-4 text-[15px] font-bold ${h.id === hospital.id ? 'bg-stone-900 text-white' : 'border border-stone-200 bg-white text-stone-700'}`}>{h.name}</button>)}
            {editing && <button onClick={() => setForm({ kind: 'hospital' })} className="flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-2xl border-2 border-dashed border-cyan-400 px-4 text-[15px] font-bold text-cyan-800"><Plus size={16} />Hospital</button>}
            {manage && <button onClick={() => { setEditing(!editing); setHolding(null) }} aria-pressed={editing} className={`${editing ? btnPrimary : btnGhost} ml-auto flex min-h-[48px] shrink-0 items-center gap-2 !px-4`}>{editing ? <X size={16} /> : <LayoutGrid size={16} />}{editing ? 'Finish set-up' : 'Set up'}</button>}</div>
          {editing && <div className="flex flex-wrap gap-2 text-[14px] font-bold"><button onClick={() => setForm({ kind: 'hospital', hospital })} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-stone-100 px-3.5 text-stone-700"><Pencil size={14} />Name and map position</button><button onClick={() => void remove(hospital.name, 'qr_remove_hospital', { p_id: hospital.id })} className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-rose-600"><Trash2 size={14} />Remove hospital</button><button onClick={() => setForm({ kind: 'slots', hospitalId: hospital.id, floor: '', ward: '' })} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-stone-100 px-3.5 text-stone-700"><Layers size={14} />Items per bay, whole hospital</button></div>}

          {editing && <p className="text-[14px] text-stone-500">Tap a bay to change how many items it holds.</p>}
          {!editing && <div className="flex flex-wrap items-center gap-2"><button onClick={() => openPlace({ hospital: hospital.id })} className={`${btnGhost} flex min-h-[48px] items-center gap-2 !px-4`}><BarChart3 size={16} />{hospital.name} dashboard</button>
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-stone-500"><MapPin size={14} />{hospital.siteId ? 'On the Live map' : 'Not on the map yet. Add its position under Set up.'}</span></div>}

          {!editing && (canHang || canTakeDown) && <Section><ScanField compact instant action="Find" label="Find or place a curtain" onScan={(c) => void find(c)} disabled={!!open || !!form} known={() => Object.keys(useQr.getState().products)} />
            {holding && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-cyan-500 bg-cyan-50 px-4 py-3"><span className="text-[15.5px] font-bold text-cyan-950"><span className="mono">{holding}</span> is ready. Tap its bay below.</span><button onClick={() => { setHolding(null); clear() }} className="text-[14px] font-bold text-cyan-800 underline underline-offset-4">Cancel</button></div>}</Section>}

          {!phone && totals}

          <div ref={plan} className="grid scroll-mt-3 items-start gap-5 2xl:grid-cols-[1fr_320px]">
            <div className="card min-w-0 p-2 sm:p-3">
              {floors.length > 0 && <div className="mb-2 flex sm:mb-3 gap-1.5 overflow-x-auto" role="tablist" aria-label="Floor">{floors.map((f) => { const bad = fill(products, mine.filter((l) => l.floor === f)).overdue; return <button key={f} role="tab" aria-selected={f === floor} onClick={() => setFloor(f)} className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-bold ${f === floor ? 'bg-cyan-600 text-white' : 'bg-stone-100 text-stone-700'}`}>{f}{bad > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[11.5px] text-white" aria-label={`${bad} overdue`}>{bad}</span>}</button> })}</div>}
              {floors.length === 0 && !editing ? <div className="px-4 py-10 text-center"><p className="text-[14.5px] text-stone-500">{hospital.name} has no wards yet.</p>{manage && <button onClick={() => { setEditing(true); setForm({ kind: 'ward', hospitalId: hospital.id, floor: '' }) }} className={`${btnPrimary} mt-4 inline-flex items-center gap-2`}><Plus size={17} />Add the first ward</button>}</div>
                : <WardPlan locs={mine.filter((l) => l.floor === floor)} products={products} highlight={highlight} holding={holding} onBay={(l: Loc) => { if (editing) setForm({ kind: 'slots', hospitalId: l.hospitalId, floor: l.floor, ward: l.ward, bay: l.bay }); else { setOpen(l.id); clear() } }}
                  edit={editing ? { capacity: (w) => setForm({ kind: 'slots', hospitalId: hospital.id, floor, ward: w }), addWard: () => setForm({ kind: 'ward', hospitalId: hospital.id, floor }), addBays: (w) => setForm({ kind: 'ward', hospitalId: hospital.id, floor, ward: w }), rename: (w) => setForm({ kind: 'rename', hospitalId: hospital.id, floor, ward: w }), removeWard: (w) => void remove(`${w} and all its bays`, 'qr_remove_bays', { p_hospital: hospital.id, p_floor: floor, p_ward: w, p_bay: null }), removeBay: (l) => void remove(`bay ${l.bay} from ${l.ward}`, 'qr_remove_bays', { p_hospital: l.hospitalId, p_floor: l.floor, p_ward: l.ward, p_bay: l.bay }) } : undefined} />}
            </div>
            <div className="card overflow-hidden"><div className="border-b border-stone-100 px-5 py-3.5 text-[16px] font-extrabold text-stone-900">Latest at {hospital.name}</div>
              <ul className="divide-y divide-stone-100">{recent.length === 0 && <li className="p-5 text-[14px] text-stone-400">Nothing hung or taken down here yet.</li>}{recent.map((h) => <li key={h.id} className="px-5 py-3 text-[14px]"><div><b className="mono">{h.code}</b> {h.type === 'installed' ? 'hung' : h.type === 'removed' ? `taken down${h.reason ? ` (${REASONS.find((r) => r.value === h.reason)?.label.toLowerCase()})` : ''}` : h.type}</div><div className="text-[12.5px] text-stone-500">{h.where ? `${h.where} · ` : ''}{fmtDateTime(h.ts)} · {h.by}</div></li>)}</ul></div>
          </div>
          {phone && totals}
        </>}
        {importBox}
      </div>
      {openLoc && !editing && <BaySheet key={openLoc.id} loc={openLoc} hospital={hospitals.find((h) => h.id === openLoc.hospitalId)?.name ?? ''} holding={holding} canHang={canHang} canTakeDown={canTakeDown} onHung={() => setHolding(null)} onClose={() => setOpen(null)} />}
      {form && <LayoutSheet form={form} onClose={() => setForm(null)} onSaved={(r) => { ok(r.message); if (form.kind === 'hospital' && r.id) { pickHospital(r.id); setEditing(true) } else if (r.floor) setFloor(r.floor) }} />}
    </Page>)
}
