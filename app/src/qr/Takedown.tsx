import { useState } from 'react'
import { Page } from '../components/ui'
import { ArrangeShipment } from '../components/ArrangeShipment'
import { go, useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { btnGhost, btnPrimary, DaysChip, EMPTY, Field, inputCls, LocationPicker, Notice, ScanField, toPlace, useFlash, type Pick } from './ui'
import { normalise, notRegistered, placeText, REASONS, useQr, type Place, type Reason } from './store'
import { feedback } from '../lib/offline'
import { useWedge } from '../lib/scanInput'
import { Step } from './Step'
import { ScanLog } from './ScanLog'

interface Down { code: string; place?: Place }

/** Take a curtain down: scan it, say why, then scan its replacement if there is one. */
export default function Takedown() {
  const st = useQr(); const role = useStore((s) => s.role); const { flash, ok, err, clear } = useFlash()
  const [code, setCode] = useState(''); const [reason, setReason] = useState<Reason>('expired'); const [note, setNote] = useState(''); const [showNote, setShowNote] = useState(false)
  const [waiting, setWaiting] = useState<Down[]>([]) // taken down, replacement still to be scanned
  const [loc, setLoc] = useState<Pick>(EMPTY); const [sel, setSel] = useState<Set<string>>(new Set())
  const p = code ? st.products[code] : undefined; const picked = p?.status === 'in_use'; const next = waiting[0]
  const canHang = hasFeature(role, 'qrinstall'); const place = toPlace(loc)
  const here = Object.values(st.products).filter((x) => x.status === 'in_use' && x.place && place && x.place.hospitalId === place.hospitalId && (!place.floor || x.place.floor === place.floor) && (!place.ward || x.place.ward === place.ward) && (!place.bay || x.place.bay === place.bay))

  const take = async (raw: string) => {
    const c = normalise(raw); if (!c) return
    const found = await useQr.getState().find(c)
    if (!found) { setCode(''); return err(notRegistered(c)) }
    if (found.status !== 'in_use') { setCode(''); return err(`${c} is not hanging anywhere right now.`) }
    setCode(c); clear(); feedback(true, `${c} found`)
  }
  useWedge((c) => void take(c), picked && !next)
  const down = async (c: string) => {
    const r = await useQr.getState().takeDown(c, reason, note.trim() || undefined); if (!r.ok) { err(r.message); return false }
    if (canHang && r.place?.bay) setWaiting((w) => [...w, { code: normalise(c), place: r.place }]); return true
  }
  const confirm = async () => { const c = code; if (await down(c)) { ok(`${c} taken down`); setCode(''); setNote(''); setShowNote(false) } }
  const replace = async (raw: string) => {
    if (!next?.place) return
    const c = normalise(raw); const r = await useQr.getState().install(c, next.place, { replaces: next.code }); if (!r.ok) return err(r.message)
    ok(`${c} hung in place of ${next.code}${r.queued ? ' · saved on this phone' : ''}`); setWaiting((w) => w.slice(1))
  }
  const takeSelected = async () => { let n = 0; for (const c of sel) { if (await down(c)) n++ } setSel(new Set()); if (n) ok(`${n} taken down`) }

  const reasons = (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Reason">{REASONS.map((r) => <button key={r.value} type="button" aria-pressed={reason === r.value} onClick={() => setReason(r.value)} className={`min-h-[56px] rounded-2xl border-2 text-[16px] font-bold ${reason === r.value ? 'border-cyan-600 bg-cyan-50 text-cyan-900' : 'border-stone-200 bg-white text-stone-600'}`}>{r.label}</button>)}</div>)

  return (
    <Page title="Take down" sub="Take down a curtain, then hang its replacement">
      <div className="mx-auto max-w-[900px] space-y-4">
        {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
        {next ? (
          <Step n={3} title="Scan the replacement" state="now">
            <p className="mb-2.5 rounded-2xl bg-amber-50 px-3.5 py-2 text-[14.5px] leading-snug text-amber-950"><b className="mono">{next.code}</b> is down. New one goes in <b>{[next.place?.ward, next.place?.bay].filter(Boolean).join(' · ')}</b>.{waiting.length > 1 ? ` ${waiting.length - 1} more after this.` : ''}</p>
            <ScanField compact instant action="Hang" label="Scan the new curtain" onScan={(c) => void replace(c)} known={() => Object.values(useQr.getState().products).filter((x) => x.status === 'registered').map((x) => x.code)} />
            <button type="button" onClick={() => { setWaiting((w) => w.slice(1)); clear() }} className={`${btnGhost} mt-2.5 min-h-[48px] w-full !py-2`}>No replacement</button>
          </Step>
        ) : <>
          <Step n={1} title={picked ? code : 'Scan the curtain coming down'} state={picked ? 'done' : 'now'} summary={placeText(st, p?.place)} onChange={() => { setCode(''); clear() }}>
            <ScanField instant action="Next" label="Scan the label on the curtain" onScan={(c) => void take(c)} known={() => Object.keys(useQr.getState().products)} />
            {hasFeature(role, 'qrlocations') && <p className="mt-3 text-[14px] text-stone-500">Can&rsquo;t read the label? <button onClick={() => go('qrlocations')} className="font-bold text-cyan-700 underline underline-offset-4">Find its bay on the ward chart</button></p>}
          </Step>
          <Step n={2} title="Why is it coming down?" state={picked ? 'now' : 'later'}>
            {reasons}
            <button type="button" onClick={() => void confirm()} className="mt-3 min-h-[56px] w-full rounded-2xl bg-stone-900 px-3 text-[17px] font-bold text-white">Take down {code}</button>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">{p ? <DaysChip p={p} /> : <span />}{!showNote && <button type="button" onClick={() => setShowNote(true)} className="min-h-[44px] text-[14.5px] font-bold text-cyan-700 underline underline-offset-4">+ Add a note first</button>}</div>
            {showNote && <div className="mt-2"><Field label="Note (optional)"><input autoFocus value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field></div>}
          </Step></>}

        {!next && !picked && <details className="card p-5"><summary className="cursor-pointer text-[15.5px] font-bold text-stone-800">Take down several from one ward</summary>
          <div className="mt-4 space-y-4"><LocationPicker value={loc} onChange={(v) => { setLoc(v); setSel(new Set()) }} />
            {place && <><div className="text-[13px] font-bold uppercase tracking-wider text-stone-400">Hanging here ({here.length})</div>
              {here.length === 0 ? <p className="text-[14px] text-stone-400">Nothing is hanging here.</p> : <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-100">{here.map((x) => <li key={x.code}><label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2.5"><input type="checkbox" checked={sel.has(x.code)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(x.code)) n.delete(x.code); else n.add(x.code); return n })} className="h-5 w-5 accent-cyan-600" /><span className="flex-1"><span className="mono block text-[15px] font-bold">{x.code}</span><span className="text-[13px] text-stone-500">{[x.place?.ward, x.place?.bay].filter(Boolean).join(' · ')}</span></span></label></li>)}</ul>}
              {sel.size > 0 && <>{reasons}<button onClick={() => void takeSelected()} className={`${btnPrimary} min-h-[52px] w-full`}>Take down {sel.size} selected</button></>}</>}</div></details>}
        <ScanLog kinds={['takedown', 'install']} />
        <ArrangeShipment start={{ tab: 'qr', status: 'removed' }} text="Finished taking curtains down? Arrange a shipment to send them for cleaning, recycling or back to the warehouse." />
      </div>
    </Page>)
}
