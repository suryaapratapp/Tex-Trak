import { toast } from '../lib/toast'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera, CheckCircle2, CircleAlert, X } from 'lucide-react'
import { Scanner } from '../components/Scanner'
import { TapFreeSwitch, useCodeBox, useWedge } from '../lib/scanInput'
import { feedback, SCAN_RESULT, type ScanResult } from '../lib/offline'
import { useQr, type Place, type Status, daysLeft, isOverdue, STATUS_LABEL, type Product, bayItems, sortFloors, sortNames, SOON_DAYS } from './store'

export const inputCls = 'h-12 w-full rounded-2xl border border-stone-200 bg-white px-4 text-[15px] text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-100'
export const btnPrimary = 'rounded-2xl bg-cyan-600 px-5 py-3 text-[15px] font-bold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400'
export const btnGhost = 'rounded-2xl border border-stone-200 bg-white px-5 py-3 text-[15px] font-bold text-stone-700 transition hover:bg-stone-50'

export const Field = ({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) => (
  <label className="block"><span className="mb-1.5 block text-[13px] font-bold text-stone-600">{label}{required && <b className="ml-1 text-rose-500">*</b>}</span>{children}{hint && <span className="mt-1.5 block text-[12.5px] text-stone-400">{hint}</span>}</label>)

export const Section = ({ title, sub, right, children, className = '' }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card p-6 ${className}`}>{(title || right) && <div className="mb-4 flex items-start justify-between gap-3"><div>{title && <h2 className="text-[17px] font-extrabold text-stone-900">{title}</h2>}{sub && <p className="mt-1 text-[14px] text-stone-500">{sub}</p>}</div>{right}</div>}{children}</section>)

export function Notice({ kind, children, onClose }: { kind: 'ok' | 'error' | 'info'; children: ReactNode; onClose?: () => void }) {
  const said = typeof children === 'string' ? children : Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number') ? children.join('') : ''
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (said && kind !== 'info') toast[kind](said) }, [said, kind]) // main results also appear top right
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [said, kind]) // never leave the result off screen
  const t = { ok: 'border-emerald-200 bg-emerald-50 text-emerald-900', error: 'border-rose-200 bg-rose-50 text-rose-900', info: 'border-sky-200 bg-sky-50 text-sky-900' }[kind]
  return <div ref={box} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-[14.5px] font-semibold ${t}`}>{kind === 'error' ? <CircleAlert size={19} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={19} className="mt-0.5 shrink-0" />}<span className="flex-1">{children}</span>{onClose && <button onClick={onClose} aria-label="Dismiss"><X size={16} /></button>}</div>
}

/** `instant`: a one-scan step (a camera read closes the camera, and a phone is not made to open its keyboard).
 *  `known`: the registered codes, so a code typed by hand can be logged as soon as it is complete.
 *  `scanner={false}` when another box on the page already listens for the ring scanner. */
export function ScanField({ label, onScan, disabled, placeholder = 'Or type the code', instant = false, action = 'Add', known, compact = false }: { compact?: boolean; label: string; onScan: (code: string) => void; disabled?: boolean; placeholder?: string; instant?: boolean; action?: string; known?: () => string[] }) {
  const [v, setV] = useState(''); const [cam, setCam] = useState(false); const ref = useRef<HTMLInputElement>(null)
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const submit = (code: string) => { const c = code.trim(); if (!c) return; onScan(c); setV(''); if (!touch) ref.current?.focus() }
  const box = useCodeBox({ value: v, setValue: setV, submit, known })
  /** A code from the camera or from a scanner with no box selected. */
  const scanned = (c: string) => { if (box.tapFree) submit(c); else { box.reset(); setV(c.trim()) } }
  useWedge(scanned, !disabled)
  // after a camera read in a one-scan step, close only once the code is accepted; a rejected one leaves the camera open to try again
  const awaiting = useRef(false)
  useEffect(() => {
    if (!cam) return
    let t: ReturnType<typeof setTimeout> | undefined
    const h = (e: Event) => { if (!awaiting.current) return; awaiting.current = false; if ((e as CustomEvent<ScanResult>).detail.ok && instant) t = setTimeout(() => setCam(false), 500) }
    window.addEventListener(SCAN_RESULT, h); return () => { clearTimeout(t); window.removeEventListener(SCAN_RESULT, h) }
  }, [cam, instant])
  useEffect(() => { if (!disabled && !touch) ref.current?.focus() }, [disabled]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (disabled) setCam(false) }, [disabled])
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3"><span className="min-w-0 text-[14.5px] font-bold leading-snug text-stone-600">{label}</span><TapFreeSwitch /></div>
      <button type="button" disabled={disabled} onClick={() => setCam(true)} className={`mb-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 text-[17px] font-bold text-white disabled:bg-stone-200 disabled:text-stone-400 ${compact ? 'min-h-[46px]' : 'min-h-[54px]'}`}><Camera size={22} />Scan with camera</button>
      <form onSubmit={(e) => { e.preventDefault(); box.reset(); submit(v) }} className="flex gap-2">
        <input ref={ref} value={v} onChange={(e) => box.change(e.target.value)} onKeyDown={box.keyDown} disabled={disabled} placeholder={placeholder} aria-label={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} autoCapitalize="characters" enterKeyHint="done" className={`${inputCls} min-w-0 flex-1`} />
        <button disabled={disabled || !v.trim()} className="h-12 shrink-0 rounded-2xl bg-stone-200 px-5 text-[15px] font-bold text-stone-500 transition enabled:bg-cyan-600 enabled:text-white">{action}</button>
      </form>
      {!compact && <p className="mt-1.5 text-[12.5px] leading-snug text-stone-400">{box.tapFree ? 'Tap-free is on: camera and ring-scanner scans are logged straight away.' : `Tap-free is off: scan, check the code, then press ${action}.`}</p>}
      {cam && <Scanner autoStart onClose={() => setCam(false)} onScan={(c) => { if (!box.tapFree) setCam(false); else awaiting.current = true; scanned(c) }} />}
    </div>)
}

export interface Pick { hospitalId: string; floor: string; ward: string; bay: string }
export const EMPTY: Pick = { hospitalId: '', floor: '', ward: '', bay: '' }
export const toPlace = (p: Pick): Place | null => (p.hospitalId ? { hospitalId: p.hospitalId, floor: p.floor || undefined, ward: p.ward || undefined, bay: p.bay || undefined } : null)
export function LocationPicker({ value, onChange, required = true, showUse = false }: { value: Pick; onChange: (v: Pick) => void; required?: boolean; showUse?: boolean }) {
  const { hospitals, locs, products } = useQr(); const inH = locs.filter((l) => l.hospitalId === value.hospitalId)
  const floors = sortFloors([...new Set(inH.map((l) => l.floor))]); const onFloor = inH.filter((l) => !value.floor || l.floor === value.floor)
  const wards = sortNames([...new Set(onFloor.map((l) => l.ward))]); const bays = onFloor.filter((l) => l.ward === value.ward)
  const bayNames = sortNames([...new Set(bays.map((l) => l.bay))])
  const used = (b: string) => { const l = bays.find((x) => x.bay === b); return l ? bayItems(products, l).map((x) => x.code).join(', ') : '' }
  return (
    <div className="space-y-4">
      <Field label="Hospital" required={required}><select value={value.hospitalId} onChange={(e) => onChange({ ...EMPTY, hospitalId: e.target.value })} className={inputCls}><option value="">Choose hospital</option>{hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>
      {value.hospitalId && <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Floor"><select value={value.floor} onChange={(e) => onChange({ ...value, floor: e.target.value, ward: '', bay: '' })} className={inputCls}><option value="">Any floor</option>{floors.map((f) => <option key={f}>{f}</option>)}</select></Field>
        {/* choosing a ward also settles its floor */}
        <Field label="Ward"><select value={value.ward} onChange={(e) => { const w = e.target.value; const fs = [...new Set(onFloor.filter((l) => l.ward === w).map((l) => l.floor))]; onChange({ ...value, floor: fs.length === 1 ? fs[0] : value.floor, ward: w, bay: '' }) }} className={inputCls}><option value="">Choose ward</option>{wards.map((w) => <option key={w}>{w}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="Bay"><select value={value.bay} disabled={!value.ward} onChange={(e) => onChange({ ...value, floor: bays.find((l) => l.bay === e.target.value)?.floor ?? value.floor, bay: e.target.value })} className={inputCls}><option value="">{value.ward ? 'Choose bay' : 'Choose the ward first'}</option>{bayNames.map((b) => <option key={b} value={b}>{b}{showUse && used(b) ? ` · has ${used(b)}` : ''}</option>)}</select></Field></div></div>}
    </div>)
}

const ST: Record<Status | 'overdue', string> = { in_use: 'bg-blue-50 text-blue-700', registered: 'bg-emerald-50 text-emerald-700', removed: 'bg-amber-50 text-amber-800', retired: 'bg-stone-100 text-stone-600', overdue: 'bg-rose-50 text-rose-700' }
export const StatusChip = ({ p }: { p: Product }) => { const k = isOverdue(p) ? 'overdue' : p.status; return <span className={`inline-flex rounded-full px-3 py-1 text-[12.5px] font-bold ${ST[k]}`}>{k === 'overdue' ? 'Overdue' : STATUS_LABEL[p.status]}</span> }
export const DaysChip = ({ p }: { p: Product }) => { const d = daysLeft(p); if (d == null) return null; const c = d < 0 ? 'bg-rose-50 text-rose-700' : d <= SOON_DAYS ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'; return <span className={`inline-flex rounded-full px-3 py-1 text-[12.5px] font-bold ${c}`}>{d < 0 ? `${-d} day${d === -1 ? '' : 's'} overdue` : `${d} day${d === 1 ? '' : 's'} left`}</span> }

export function useFlash() {
  const [m, setM] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null)
  useEffect(() => { if (m?.kind === 'ok') { const t = setTimeout(() => setM(null), 2500); return () => clearTimeout(t) } }, [m])
  return { flash: m, ok: (text: string) => { feedback(true, text); setM({ kind: 'ok', text }) }, err: (text: string) => { feedback(false, text); setM({ kind: 'error', text }) }, clear: () => setM(null) }
}
