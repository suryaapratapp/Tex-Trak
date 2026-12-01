import { useState } from 'react'
import { Page } from '../components/ui'
import { btnGhost, Field, inputCls, Notice, ScanField, Section, useFlash } from './ui'
import { useQr } from './store'
import { ScanLog } from './ScanLog'
import { go } from '../store'
import { useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { QrCode } from 'lucide-react'

export default function Register() {
  const reg = useQr((s) => s.register); const [meta, setMeta] = useState({ batch: '', size: '', colour: '', dueDays: '7' }); const [done, setDone] = useState<string[]>([]); const [list, setList] = useState(false); const [text, setText] = useState(''); const { flash, ok, err, clear } = useFlash()
  const add = async (codes: string[]) => { const r = await reg(codes, { ...meta, dueDays: +meta.dueDays || 7 }); if (r.error) return err(r.error); if (r.added.length) { setDone((d) => [...r.added, ...d]); ok(`${r.added.length} registered${r.queued ? ' · saved on this phone' : ''}${r.skipped.length ? `, ${r.skipped.length} already on the system` : ''}`) } else err(`${r.skipped[0] ?? 'That code'} is already on the system.`) }
  return (
    <Page title="Register labels" sub="Bring newly labelled products onto the system" right={hasFeature(useStore.getState().role, 'qrlabels') ? <button onClick={() => go('qrlabels')} className="flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-3 text-[14.5px] font-medium text-white hover:bg-cyan-700"><QrCode size={17} /> Generate QR codes</button> : undefined}>
      <div className="mx-auto max-w-[1000px] space-y-6">
        <Section title="Scan each label">
          {!list ? <><ScanField label="Scan or type the QR / barcode" onScan={(c) => add([c])} /><button onClick={() => setList(true)} className="mt-4 text-[14.5px] font-bold text-cyan-700 underline underline-offset-4">Register a list of codes instead</button></>
            : <><Field label="Paste codes, one per line or separated by commas"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={`${inputCls} h-auto py-3`} /></Field><div className="mt-4 flex gap-3"><button onClick={() => { add(text.split(/[\s,;]+/)); setText('') }} disabled={!text.trim()} className="rounded-2xl bg-cyan-600 px-6 py-3 font-bold text-white disabled:bg-stone-200 disabled:text-stone-400">Register list</button><button onClick={() => setList(false)} className={btnGhost}>Back to scanning</button></div></>}
          {flash && <div className="mt-4"><Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice></div>}
        </Section>
        {done.length > 0 && hasFeature(useStore.getState().role, 'qrinstall') && <button onClick={() => go('qrinstall')} className="min-h-[52px] w-full rounded-2xl bg-cyan-600 text-[16px] font-bold text-white">{done.length === 1 ? 'Hang it now' : 'Hang them now'}</button>}
        <details className="card p-5"><summary className="cursor-pointer text-[15.5px] font-bold text-stone-800">Optional details: batch, size, colour, change-due days</summary><p className="mt-2 text-[13.5px] text-stone-500">Fill these in before scanning. They apply to every label you register in this run. Curtains are due for change after 7 days unless you say otherwise.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Batch reference"><input value={meta.batch} onChange={(e) => setMeta({ ...meta, batch: e.target.value })} placeholder="e.g. B-2026-08" className={inputCls} /></Field><Field label="Size"><input value={meta.size} onChange={(e) => setMeta({ ...meta, size: e.target.value })} placeholder="e.g. 3000 x 2000" className={inputCls} /></Field><Field label="Change due after (days)" hint="How long each one stays up before it is flagged for change. Default 7."><input value={meta.dueDays} onChange={(e) => setMeta({ ...meta, dueDays: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={inputCls} /></Field><Field label="Colour"><input value={meta.colour} onChange={(e) => setMeta({ ...meta, colour: e.target.value })} placeholder="e.g. Sky Blue" className={inputCls} /></Field></div></details>
        <ScanLog kinds={['register']} title="Recorded registrations" />

      </div>
    </Page>)
}
