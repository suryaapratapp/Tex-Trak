import { useState } from 'react'
import { CheckCircle2, Minus, Plus, Repeat2 } from 'lucide-react'
import { useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { Sheet } from './Sheet'
import { btnPrimary, DaysChip, Field, inputCls, Notice, ScanField, useFlash } from './ui'
import { bayItems, fmtDateTime, normalise, REASONS, slotsOf, useQr, type Loc, type Reason } from './store'

interface Props { loc: Loc; hospital: string; holding: string | null; canHang: boolean; canTakeDown: boolean; onHung: () => void; onClose: () => void }

/** Everything that happens at one bay: hang a curtain, take one down, and hang its replacement. Each step is a scan. */
export function BaySheet({ loc, hospital, holding, canHang, canTakeDown, onHung, onClose }: Props) {
  const st = useQr(); const manage = hasFeature(useStore((s) => s.role), 'qrlocations'); const [saving, setSaving] = useState(false); const here = bayItems(st.products, loc); const slots = slotsOf(loc); const room = here.length < slots; const { flash, ok, err, clear } = useFlash()
  const [reason, setReason] = useState<Reason>('expired'); const [note, setNote] = useState(''); const [taking, setTaking] = useState(false)
  const [removed, setRemoved] = useState<string | null>(null) // the curtain just taken down from this bay
  const place = { hospitalId: loc.hospitalId, floor: loc.floor, ward: loc.ward, bay: loc.bay }
  const queued = (q?: boolean) => (q ? ' · saved on this phone until it has a connection' : '')
  const hang = async (code: string) => {
    const r = await useQr.getState().install(code, place, removed ? { replaces: removed } : undefined); if (!r.ok) return err(r.message)
    ok(`${normalise(code)} is now hanging in ${loc.bay}${queued(r.queued)}`); setRemoved(null); setTaking(false); onHung()
  }
  const takeDown = async (code: string) => {
    const found = here.find((x) => x.code === normalise(code))
    if (!found) return err(`That is ${normalise(code)}. This bay holds ${here.map((x) => x.code).join(', ')}. Scan a curtain that is hanging here.`)
    const r = await useQr.getState().takeDown(found.code, reason, note.trim() || undefined); if (!r.ok) return err(r.message)
    setRemoved(found.code); setTaking(false); setNote(''); ok(`${found.code} taken down${queued(r.queued)}`)
  }
  /** Whoever looks after the wards can change how many curtains this bay takes, right here. */
  const setSlots = async (n: number) => { setSaving(true); const r = await useQr.getState().layout('qr_set_slots', { p_hospital: loc.hospitalId, p_floor: loc.floor, p_ward: loc.ward, p_bay: loc.bay, p_slots: n }); setSaving(false); if (!r.ok) err(r.message); else ok(`${loc.bay} now holds ${n} ${n === 1 ? 'curtain' : 'curtains'}`) }
  const hungBy = (code: string) => st.history.find((h) => h.code === code && h.type === 'installed')?.by

  return (
    <Sheet title={`Bay ${loc.bay.replace(/^bay\s+/i, '')}`} sub={`${loc.ward} · ${loc.floor} · ${hospital}`} onClose={onClose}>
      {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
      {slots > 1 && <p className="text-[15px] font-bold text-stone-700">{here.length} of {slots} hanging here</p>}

      {here.map((x) => <div key={x.code} className="rounded-2xl border border-stone-200 p-4">
        {slots === 1 && <div className="text-[12px] font-bold uppercase tracking-wider text-stone-400">Hanging here</div>}
        <div className="mono mt-1 break-all text-[20px] font-extrabold text-stone-900">{x.code}</div>
        <div className="mt-1 text-[14.5px] text-stone-600">{[x.type, x.colour, x.size].filter(Boolean).join(' · ')}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2"><DaysChip p={x} /></div>
        {x.installedAt && <div className="mt-2 text-[13.5px] text-stone-500">Hung {fmtDateTime(x.installedAt)}{hungBy(x.code) ? ` by ${hungBy(x.code)}` : ''}</div>}
      </div>)}
      {here.length > 0 && <>
        {!taking && canTakeDown && <button type="button" onClick={() => { setTaking(true); clear() }} className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 text-[17px] font-bold text-white"><Repeat2 size={20} />Take down or swap</button>}
        {taking && <div className="space-y-4">
          <div><div className="mb-2 text-[14px] font-bold text-stone-600">1. Why is it coming down?</div>
            <div className="grid grid-cols-3 gap-2">{REASONS.map((r) => <button key={r.value} type="button" aria-pressed={reason === r.value} onClick={() => setReason(r.value)} className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold ${reason === r.value ? 'border-cyan-600 bg-cyan-50 text-cyan-900' : 'border-stone-200 bg-white text-stone-600'}`}>{r.label}</button>)}</div></div>
          <ScanField instant action="Take down" label={here.length === 1 ? `2. Scan ${here[0].code} to take it down` : '2. Scan the curtain you are taking down'} onScan={(c) => void takeDown(c)} known={() => Object.keys(useQr.getState().products)} />
          <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
          <button type="button" onClick={() => { setTaking(false); clear() }} className="w-full py-2 text-[14.5px] font-bold text-stone-500 underline underline-offset-4">Keep {here.length === 1 ? 'it' : 'them'} hanging</button>
        </div>}
        {!canTakeDown && <p className="text-[14px] text-stone-500">Your account cannot take curtains down. Ask your administrator.</p>}
      </>}

      {room && removed && <p className="flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-[15px] font-semibold text-amber-900"><CheckCircle2 size={20} className="mt-0.5 shrink-0" />{removed} is down. Scan its replacement, or close to leave the space empty.</p>}
      {room && !taking && canHang && <>
        {holding && !removed && <button type="button" onClick={() => void hang(holding)} className={`${btnPrimary} min-h-[56px] w-full !text-[17px]`}>Hang {holding} here</button>}
        <ScanField instant action="Hang" label={removed ? 'Scan the replacement curtain' : holding ? 'Or scan a different curtain' : here.length ? 'Scan another curtain to hang here' : 'Scan the curtain you are hanging here'} onScan={(c) => void hang(c)} known={() => Object.values(useQr.getState().products).filter((x) => x.status === 'registered').map((x) => x.code)} />
      </>}
      {!room && canHang && !taking && <p className="rounded-2xl bg-sky-50 p-4 text-[14.5px] font-semibold text-sky-950">This bay is full.{manage ? ' To hang another curtain here, raise the number it holds below, or take one down.' : ' Take one down first, or ask your administrator to raise the number this bay holds.'}</p>}
      {!here.length && !canHang && <p className="text-[14px] text-stone-500">This bay is empty. Your account cannot hang curtains.</p>}
      {manage && <div className="flex items-center justify-between gap-3 rounded-2xl bg-stone-50 px-4 py-3"><div className="min-w-0"><div className="text-[14.5px] font-bold text-stone-800">Curtains this bay holds</div><div className="text-[12.5px] text-stone-500">{here.length} hanging now</div></div>
        <div className="flex shrink-0 items-center gap-2"><button type="button" aria-label="Hold one fewer" disabled={saving || slots <= Math.max(1, here.length)} onClick={() => void setSlots(slots - 1)} className="grid h-12 w-12 place-items-center rounded-xl border border-stone-300 bg-white text-stone-700 disabled:opacity-35"><Minus size={18} /></button><b className="w-9 text-center text-[20px] tabular-nums text-stone-900" aria-live="polite">{slots}</b><button type="button" aria-label="Hold one more" disabled={saving || slots >= 50} onClick={() => void setSlots(slots + 1)} className="grid h-12 w-12 place-items-center rounded-xl border border-stone-300 bg-white text-stone-700 disabled:opacity-35"><Plus size={18} /></button></div></div>}
    </Sheet>)
}
