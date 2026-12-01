import { useState } from 'react'
import { CheckCircle2, Repeat2 } from 'lucide-react'
import { Sheet } from './Sheet'
import { btnPrimary, DaysChip, Field, inputCls, Notice, ScanField, useFlash } from './ui'
import { fmtDateTime, inBay, normalise, REASONS, useQr, type Loc, type Reason } from './store'
import { useStore } from '../store'
import { hasFeature } from '../sim/registry'

interface Props { loc: Loc; hospital: string; holding: string | null; canHang: boolean; canTakeDown: boolean; onHung: () => void; onClose: () => void }

/** Everything that happens at one bay: hang a curtain, take it down, and hang its replacement. Each step is a scan. */
export function BaySheet({ loc, hospital, holding, canHang, canTakeDown, onHung, onClose }: Props) {
  const st = useQr(); const here = inBay(st.products, loc); const { flash, ok, err, clear } = useFlash()
  const [reason, setReason] = useState<Reason>('expired'); const [note, setNote] = useState(''); const [taking, setTaking] = useState(false)
  const [removed, setRemoved] = useState<string | null>(null) // the curtain just taken down from this bay
  const [unknown, setUnknown] = useState<string | null>(null); const role = useStore((s) => s.role)
  const place = { hospitalId: loc.hospitalId, floor: loc.floor, ward: loc.ward, bay: loc.bay }
  const queued = (q?: boolean) => (q ? ' · saved on this phone until it has a connection' : '')
  const registerAndHang = async (code: string) => { const r = await useQr.getState().register([code], {}); if (r.error) return err(r.error); setUnknown(null); await hang(code) }
  const hang = async (code: string) => {
    setUnknown(null); const c = normalise(code)
    if (!useQr.getState().products[c] && useQr.getState().loaded && hasFeature(role, 'qrregister')) { clear(); return setUnknown(c) }
    const known = !!useQr.getState().products[normalise(code)]
    const r = await useQr.getState().install(code, place, removed ? { replaces: removed } : undefined); if (!r.ok) return err(r.message)
    // offline with a code this phone has never seen: say it still has to be checked, rather than claim it is up
    if (!known && r.queued) ok(r.message); else ok(`${normalise(code)} is now hanging in ${loc.bay}${queued(r.queued)}`); setRemoved(null); setTaking(false); onHung()
  }
  const takeDown = async (code: string) => {
    if (!here) return
    if (normalise(code) !== here.code) return err(`That is ${normalise(code)}. This bay holds ${here.code}. Scan the curtain that is hanging here.`)
    const r = await useQr.getState().takeDown(here.code, reason, note.trim() || undefined); if (!r.ok) return err(r.message)
    setRemoved(here.code); setTaking(false); setNote(''); ok(`${here.code} taken down${queued(r.queued)}`)
  }
  const last = here ? st.history.find((h) => h.code === here.code && h.type === 'installed') : undefined

  return (
    <Sheet title={`Bay ${loc.bay.replace(/^bay\s+/i, '')}`} sub={`${loc.ward} · ${loc.floor} · ${hospital}`} onClose={onClose}>
      {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}

      {here && <>
        <div className="rounded-2xl border border-stone-200 p-4">
          <div className="text-[12px] font-bold uppercase tracking-wider text-stone-400">Hanging here</div>
          <div className="mono mt-1 break-all text-[20px] font-extrabold text-stone-900">{here.code}</div>
          <div className="mt-1 text-[14.5px] text-stone-600">{[here.type, here.colour, here.size].filter(Boolean).join(' · ')}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2"><DaysChip p={here} /></div>
          {here.installedAt && <div className="mt-2 text-[13.5px] text-stone-500">Hung {fmtDateTime(here.installedAt)}{last?.by ? ` by ${last.by}` : ''}</div>}
        </div>
        {!taking && canTakeDown && <button type="button" onClick={() => { setTaking(true); clear() }} className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 text-[17px] font-bold text-white"><Repeat2 size={20} />Take down or swap</button>}
        {taking && <div className="space-y-4">
          <div><div className="mb-2 text-[14px] font-bold text-stone-600">1. Why is it coming down?</div>
            <div className="grid grid-cols-3 gap-2">{REASONS.map((r) => <button key={r.value} type="button" aria-pressed={reason === r.value} onClick={() => setReason(r.value)} className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold ${reason === r.value ? 'border-cyan-600 bg-cyan-50 text-cyan-900' : 'border-stone-200 bg-white text-stone-600'}`}>{r.label}</button>)}</div></div>
          <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
          <ScanField instant action="Take down" label={`2. Scan ${here.code} to take it down`} onScan={(c) => void takeDown(c)} />
          <button type="button" onClick={() => { setTaking(false); clear() }} className="w-full py-2 text-[14.5px] font-bold text-stone-500 underline underline-offset-4">Keep it hanging</button>
        </div>}
        {!canTakeDown && <p className="text-[14px] text-stone-500">Your account cannot take curtains down. Ask your administrator.</p>}
      </>}

      {!here && removed && <p className="flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-[15px] font-semibold text-amber-900"><CheckCircle2 size={20} className="mt-0.5 shrink-0" />{removed} is down. Scan the new curtain for this bay, or close to leave it empty.</p>}
      {!here && canHang && <>
        {unknown && <div className="rounded-2xl bg-amber-50 p-4"><p className="text-[15.5px] font-bold text-amber-950"><span className="mono">{unknown}</span> is not registered yet.</p><p className="mt-1 text-[14px] text-amber-900">If the code is right, register it and hang it here.</p><button type="button" onClick={() => void registerAndHang(unknown)} className={`${btnPrimary} mt-3 w-full`}>Register and hang it here</button></div>}
        {holding && !removed && <button type="button" onClick={() => void hang(holding)} className={`${btnPrimary} min-h-[56px] w-full !text-[17px]`}>Hang {holding} here</button>}
        <ScanField instant action="Hang" label={removed ? 'Scan the replacement curtain' : holding ? 'Or scan a different curtain' : 'Scan the curtain you are hanging here'} onScan={(c) => void hang(c)} />
      </>}
      {!here && !canHang && <p className="text-[14px] text-stone-500">This bay is empty. Your account cannot hang curtains.</p>}
    </Sheet>)
}
