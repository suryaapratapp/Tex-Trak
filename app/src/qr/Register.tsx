import { useRef, useState } from 'react'
import { Page } from '../components/ui'
import { btnGhost, Field, inputCls, Notice, ScanField, Section, useFlash } from './ui'
import { useQr } from './store'
import { ScanLog } from './ScanLog'
import { go } from '../store'
import { useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { QrCode, Upload } from 'lucide-react'
import { readTable, SHEET_ACCEPT } from '../lib/sheet'

export default function Register() {
  const reg = useQr((s) => s.register); const products = useQr((s) => s.products); const types = [...new Set(['Curtain', ...Object.values(products).map((p) => p.type)])].sort((a, b) => a.localeCompare(b, 'en-GB')); const file = useRef<HTMLInputElement>(null); const [meta, setMeta] = useState({ type: '', batch: '', size: '', colour: '', dueDays: '7' }); const [done, setDone] = useState<string[]>([]); const [list, setList] = useState(false); const [text, setText] = useState(''); const { flash, ok, err, clear } = useFlash()
  const add = async (codes: string[]) => { const r = await reg(codes, { ...meta, type: meta.type.trim() || undefined, dueDays: +meta.dueDays || 7 }); if (r.error) return err(r.error); if (r.added.length) { setDone((d) => [...r.added, ...d]); ok(`${r.added.length} registered${r.queued ? ' · saved on this phone' : ''}${r.skipped.length ? `, ${r.skipped.length} already on the system` : ''}`) } else err(`${r.skipped[0] ?? 'That code'} is already on the system.`) }
  /** Codes from a spreadsheet: the first column, or the column headed Code. */
  const fromFile = async (f?: File) => {
    if (!f) return; clear()
    try {
      const rows = await readTable(f); if (!rows.length) return err('The file is empty.')
      const head = rows[0].map((h) => h.trim().toLowerCase()); const col = Math.max(0, head.findIndex((h) => /^(code|label|qr|barcode)/.test(h))); const body = head.some((h) => /^(code|label|qr|barcode)/.test(h)) || /^(code|label)/.test(head[0] ?? '') ? rows.slice(1) : rows
      const codes = body.map((r) => (r[col] ?? '').trim()).filter(Boolean); if (!codes.length) return err('No codes found. Put them in the first column.')
      if (codes.length > 5000) return err('That is more than 5,000 codes. Split the file and register it in parts.')
      await add(codes)
    } catch (e) { err((e as Error).message) }
  }
  return (
    <Page title="Register labels" sub="Bring newly labelled products onto the system" right={hasFeature(useStore.getState().role, 'qrlabels') ? <button onClick={() => go('qrlabels')} className="flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-3 text-[14.5px] font-medium text-white hover:bg-cyan-700"><QrCode size={17} /> Generate QR codes</button> : undefined}>
      <div className="mx-auto max-w-[1000px] space-y-6">
        <Section title="What type of product?" sub="Optional. Use it when you have different kinds of curtain, such as bed screens or privacy curtains. It applies to every label you register in this run, and shows in Products and Reports.">
          <div className="max-w-md"><Field label="Product type" hint={meta.type.trim() ? undefined : 'Left empty, they are registered as Curtain.'}><input value={meta.type} onChange={(e) => setMeta({ ...meta, type: e.target.value.slice(0, 60) })} list="qr-types" placeholder="e.g. Bed screen, Privacy curtain" maxLength={60} className={inputCls} /><datalist id="qr-types">{types.map((t) => <option key={t} value={t} />)}</datalist></Field></div>
        </Section>
        <Section title="Scan each label">
          {!list ? <><ScanField label="Scan or type the QR / barcode" onScan={(c) => add([c])} /><div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2"><button onClick={() => setList(true)} className="text-[14.5px] font-bold text-cyan-700 underline underline-offset-4">Register a list of codes instead</button><input ref={file} type="file" accept={SHEET_ACCEPT} hidden onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = '' }} /><button onClick={() => file.current?.click()} className="flex items-center gap-1.5 text-[14.5px] font-bold text-cyan-700 underline underline-offset-4"><Upload size={15} />Import codes from Excel or CSV</button></div></>
            : <><Field label="Paste codes, one per line or separated by commas"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={`${inputCls} h-auto py-3`} /></Field><div className="mt-4 flex gap-3"><button onClick={() => { add(text.split(/[\s,;]+/)); setText('') }} disabled={!text.trim()} className="rounded-2xl bg-cyan-600 px-6 py-3 font-bold text-white disabled:bg-stone-200 disabled:text-stone-400">Register list</button><button onClick={() => setList(false)} className={btnGhost}>Back to scanning</button></div></>}
          {flash && <div className="mt-4"><Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice></div>}
        </Section>
        {done.length > 0 && hasFeature(useStore.getState().role, 'qrinstall') && <button onClick={() => go('qrinstall')} className="min-h-[52px] w-full rounded-2xl bg-cyan-600 text-[16px] font-bold text-white">{done.length === 1 ? 'Hang it now' : 'Hang them now'}</button>}
        <details className="card p-5"><summary className="cursor-pointer text-[15.5px] font-bold text-stone-800">More optional details: batch, size, colour, change-due days</summary><p className="mt-2 text-[13.5px] text-stone-500">Fill these in before scanning. They apply to every label you register in this run. Curtains are due for change after 7 days unless you say otherwise.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Batch reference"><input value={meta.batch} onChange={(e) => setMeta({ ...meta, batch: e.target.value })} placeholder="e.g. B-2026-08" className={inputCls} /></Field><Field label="Size"><input value={meta.size} onChange={(e) => setMeta({ ...meta, size: e.target.value })} placeholder="e.g. 3000 x 2000" className={inputCls} /></Field><Field label="Change due after (days)" hint="How long each one stays up before it is flagged for change. Default 7."><input value={meta.dueDays} onChange={(e) => setMeta({ ...meta, dueDays: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={inputCls} /></Field><Field label="Colour"><input value={meta.colour} onChange={(e) => setMeta({ ...meta, colour: e.target.value })} placeholder="e.g. Sky Blue" className={inputCls} /></Field></div></details>
        <ScanLog kinds={['register']} title="Recorded registrations" />

      </div>
    </Page>)
}
