import { useState } from 'react'
import { Sheet } from './Sheet'
import { btnPrimary, Field, inputCls, Notice } from './ui'
import { sortNames, useQr, type Hospital } from './store'

export type LayoutForm = { kind: 'hospital'; hospital?: Hospital } | { kind: 'ward'; hospitalId: string; floor: string; ward?: string } | { kind: 'rename'; hospitalId: string; floor: string; ward: string }
const FLOORS = ['Ground', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5']

export function LayoutSheet({ form, onClose, onSaved }: { form: LayoutForm; onClose: () => void; onSaved: (r: { id?: string; floor?: string; message: string }) => void }) {
  const { locs, layout } = useQr(); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const [name, setName] = useState(form.kind === 'hospital' ? form.hospital?.name ?? '' : form.kind === 'rename' ? form.ward : form.ward ?? '')
  const [floor, setFloor] = useState(form.kind === 'hospital' ? '' : form.floor || 'Ground')
  const addingTo = form.kind === 'ward' && form.ward ? locs.filter((l) => l.hospitalId === form.hospitalId && l.floor === form.floor && l.ward === form.ward) : []
  const highest = Math.max(0, ...addingTo.map((l) => +(l.bay.match(/(\d+)$/)?.[1] ?? 0)))
  const [count, setCount] = useState(form.kind === 'ward' && form.ward ? '1' : '4')
  const [prefix, setPrefix] = useState(addingTo.length ? sortNames(addingTo.map((l) => l.bay))[0].replace(/\d+$/, '') : 'Bay ')
  const [start, setStart] = useState(String(highest + 1))
  const n = Math.min(100, Math.max(0, +count || 0)); const bays = Array.from({ length: n }, (_, i) => `${prefix}${(+start || 1) + i}`.trim())
  const floors = form.kind === 'hospital' ? [] : [...new Set([...locs.filter((l) => l.hospitalId === form.hospitalId).map((l) => l.floor), ...FLOORS])]

  const save = async () => {
    setBusy(true); setError('')
    const r = form.kind === 'hospital' ? await layout('qr_save_hospital', { p_id: form.hospital?.id ?? null, p_name: name })
      : form.kind === 'rename' ? await layout('qr_edit_ward', { p_hospital: form.hospitalId, p_floor: form.floor, p_ward: form.ward, p_new_floor: floor, p_new_ward: name })
        : await layout('qr_add_bays', { p_hospital: form.hospitalId, p_floor: floor, p_ward: name, p_bays: bays })
    setBusy(false); if (!r.ok) return setError(r.message)
    onSaved({ id: r.id, floor: floor.trim() || undefined, message: r.message }); onClose()
  }
  const title = form.kind === 'hospital' ? (form.hospital ? 'Rename hospital' : 'Add a hospital') : form.kind === 'rename' ? 'Rename or move ward' : form.ward ? `Add bays to ${form.ward}` : 'Add a ward'
  const ready = name.trim().length >= 2 && (form.kind !== 'ward' || (n > 0 && floor.trim()))
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void save() }}>
        {form.kind !== 'hospital' && !(form.kind === 'ward' && form.ward) && <Field label="Floor" hint="Pick one or type your own."><input value={floor} onChange={(e) => setFloor(e.target.value)} list="qr-floors" className={inputCls} /><datalist id="qr-floors">{floors.map((f) => <option key={f} value={f} />)}</datalist></Field>}
        {!(form.kind === 'ward' && form.ward) && <Field label={form.kind === 'hospital' ? 'Hospital name' : 'Ward name'}><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} maxLength={form.kind === 'hospital' ? 120 : 80} /></Field>}
        {form.kind === 'ward' && <>
          <div className="grid grid-cols-3 gap-3"><Field label="How many bays"><input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className={inputCls} /></Field><Field label="Named"><input value={prefix} onChange={(e) => setPrefix(e.target.value)} className={inputCls} maxLength={30} /></Field><Field label="From number"><input value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" className={inputCls} /></Field></div>
          <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-[14px] text-stone-600">{bays.length ? <>You will get: <b>{bays.length > 4 ? `${bays.slice(0, 3).join(', ')} … ${bays[bays.length - 1]}` : bays.join(', ')}</b></> : 'Enter at least one bay.'}</p></>}
        {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}
        <button disabled={!ready || busy} className={`${btnPrimary} min-h-[52px] w-full`}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Sheet>)
}
