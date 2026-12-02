import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { btnPrimary, Field, inputCls, Notice } from './ui'
import { sortNames, useQr, type Hospital } from './store'
import { draftProblem, emptyDraft, saveSite, SitePosition } from '../components/SiteForm'
import { useSiteOrg } from '../lib/sites'
import { useInfra } from '../lib/infra'
import { supabase } from '../lib/supabase'

export type LayoutForm = { kind: 'hospital'; hospital?: Hospital } | { kind: 'ward'; hospitalId: string; floor: string; ward?: string } | { kind: 'rename'; hospitalId: string; floor: string; ward: string } | { kind: 'slots'; hospitalId: string; floor: string; ward: string; bay?: string }
const FLOORS = ['Ground', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5']
const items = (v: string) => Math.min(50, Math.max(0, +v || 0))

export function LayoutSheet({ form, onClose, onSaved }: { form: LayoutForm; onClose: () => void; onSaved: (r: { id?: string; floor?: string; message: string }) => void }) {
  const { locs, hospitals, org, layout } = useQr(); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const [name, setName] = useState(form.kind === 'hospital' ? form.hospital?.name ?? '' : form.kind === 'slots' ? '' : form.ward ?? '')
  const [floor, setFloor] = useState(form.kind === 'hospital' ? '' : form.floor || 'Ground')
  const inWard = form.kind !== 'hospital' && form.ward ? locs.filter((l) => l.hospitalId === form.hospitalId && l.floor === form.floor && l.ward === form.ward) : []
  const addingTo = form.kind === 'ward' ? inWard : []
  const highest = Math.max(0, ...addingTo.map((l) => +(l.bay.match(/(\d+)$/)?.[1] ?? 0)))
  const [count, setCount] = useState(form.kind === 'ward' && form.ward ? '1' : '4')
  const [prefix, setPrefix] = useState(addingTo.length ? sortNames(addingTo.map((l) => l.bay))[0].replace(/\d+$/, '') : 'Bay ')
  const [start, setStart] = useState(String(highest + 1))
  const [each, setEach] = useState(() => { const from = form.kind === 'slots' && form.bay ? inWard.filter((l) => l.bay === form.bay) : form.kind !== 'hospital' && !form.ward ? locs.filter((l) => l.hospitalId === form.hospitalId) : inWard; return String(from[0]?.slots ?? 1) })
  const n = Math.min(100, Math.max(0, +count || 0)); const bays = Array.from({ length: n }, (_, i) => `${prefix}${(+start || 1) + i}`.trim())
  const floors = form.kind === 'hospital' ? [] : [...new Set([...locs.filter((l) => l.hospitalId === form.hospitalId).map((l) => l.floor), ...FLOORS])]

  // where this location is: only a client administrator (or the Super Admin) can place it on the map
  const canPlace = useSiteOrg() === org && form.kind === 'hospital'
  const sites = useInfra((s) => s.sites); useEffect(() => { if (canPlace) void useInfra.getState().load() }, [canPlace])
  const before = form.kind === 'hospital' ? form.hospital?.siteId ?? '' : ''
  const [where, setWhere] = useState(before); const [draft, setDraft] = useState(emptyDraft)
  const [savedId, setSavedId] = useState(form.kind === 'hospital' ? form.hospital?.id : undefined) // kept so that trying again edits it
  const free = sites.filter((s) => (s.org_id === org || s.org_id === null) && (s.id === before || !hospitals.some((h) => h.siteId === s.id)))

  /** Saves the hospital, then its place on the map. */
  const saveHospital = async () => {
    const r = await layout('qr_save_hospital', { p_id: savedId ?? null, p_name: name }); if (!r.ok) return r
    const id = r.id ?? savedId!; setSavedId(id)
    if (!canPlace || where === before) return { ...r, id }
    let site: string | null = where || null
    if (where === 'new') {
      const s = await saveSite(org, null, { ...draft, name: name.trim(), kind: 'hospital' }); if (!s.ok) return { ok: false, message: `${name.trim()} is saved, but its position is not: ${s.message}` }
      site = s.id!; await useInfra.getState().load(); setWhere(site)
    }
    const { data, error } = await supabase.rpc('qr_link_site', { p_org: org, p_hospital: id, p_site: site })
    const linked = error ? { ok: false, message: error.message } : (data as { ok: boolean; message: string })
    await useQr.getState().load(org)
    return linked.ok ? { ...r, id } : { ok: false, message: `${name.trim()} is saved, but it is not on the map: ${linked.message}` }
  }
  const save = async () => {
    setBusy(true); setError('')
    const r = form.kind === 'hospital' ? await saveHospital()
      : form.kind === 'rename' ? await layout('qr_edit_ward', { p_hospital: form.hospitalId, p_floor: form.floor, p_ward: form.ward, p_new_floor: floor, p_new_ward: name })
        : form.kind === 'slots' ? await layout('qr_set_slots', { p_hospital: form.hospitalId, p_floor: form.floor || null, p_ward: form.ward || null, p_bay: form.bay ?? null, p_slots: items(each) })
          : await layout('qr_add_bays', { p_hospital: form.hospitalId, p_floor: floor, p_ward: name, p_bays: bays, p_slots: items(each) })
    setBusy(false); if (!r.ok) return setError(r.message)
    onSaved({ id: 'id' in r ? r.id : undefined, floor: floor.trim() || undefined, message: r.message }); onClose()
  }
  const title = form.kind === 'hospital' ? (form.hospital ? 'Name and map position' : 'Add a hospital') : form.kind === 'rename' ? 'Rename or move ward' : form.kind === 'slots' ? (form.bay ? `Items in ${form.bay}` : form.ward ? `Items per bay in ${form.ward}` : 'Items per bay, whole hospital') : form.ward ? `Add bays to ${form.ward}` : 'Add a ward'
  const positionOk = !(canPlace && where === 'new') || !draftProblem({ ...draft, name: name.trim() || 'x', kind: 'hospital' })
  const ready = form.kind === 'slots' ? items(each) > 0 : name.trim().length >= 2 && positionOk && (form.kind !== 'ward' || (n > 0 && floor.trim() && items(each) > 0))
  const eachField = <Field label={form.kind === 'slots' ? (form.bay ? 'How many items this bay holds' : form.ward ? 'How many items each bay holds' : 'How many items every bay in this hospital holds') : 'Items in each bay'} hint="Between 1 and 50."><input value={each} onChange={(e) => setEach(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" className={inputCls} /></Field>
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void save() }}>
        {(form.kind === 'rename' || (form.kind === 'ward' && !form.ward)) && <Field label="Floor" hint="Pick one or type your own."><input value={floor} onChange={(e) => setFloor(e.target.value)} list="qr-floors" className={inputCls} /><datalist id="qr-floors">{floors.map((f) => <option key={f} value={f} />)}</datalist></Field>}
        {form.kind !== 'slots' && !(form.kind === 'ward' && form.ward) && <Field label={form.kind === 'hospital' ? 'Hospital name' : 'Ward name'}><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} maxLength={form.kind === 'hospital' ? 120 : 80} /></Field>}
        {form.kind === 'ward' && <>
          <div className="grid grid-cols-3 gap-3"><Field label="How many bays"><input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className={inputCls} /></Field><Field label="Named"><input value={prefix} onChange={(e) => setPrefix(e.target.value)} className={inputCls} maxLength={30} /></Field><Field label="From number"><input value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" className={inputCls} /></Field></div>
          {eachField}
          <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-[14px] text-stone-600">{bays.length ? <>You will get: <b>{bays.length > 4 ? `${bays.slice(0, 3).join(', ')} … ${bays[bays.length - 1]}` : bays.join(', ')}</b>, {items(each) || 0} item{items(each) === 1 ? '' : 's'} in each.</> : 'Enter at least one bay.'}</p></>}
        {form.kind === 'slots' && eachField}
        {canPlace && <>
          <Field label="Position on the Live map (optional)" hint={where && where !== 'new' ? 'To move the pin, edit this site under Sites.' : undefined}>
            <select value={where} onChange={(e) => setWhere(e.target.value)} className={inputCls}><option value="">Not on the map</option><option value="new">Add its position now</option>{free.map((s) => <option key={s.id} value={s.id}>Use site: {s.name}</option>)}</select></Field>
          {where === 'new' && <SitePosition value={draft} onChange={setDraft} />}
        </>}
        {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}
        <button disabled={!ready || busy} className={`${btnPrimary} min-h-[52px] w-full`}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Sheet>)
}
