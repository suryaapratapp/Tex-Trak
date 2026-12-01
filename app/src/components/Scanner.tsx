import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Html5QrcodeSupportedFormats as F } from 'html5-qrcode'
import { Html5QrcodeShim } from 'html5-qrcode/esm/code-decoder'
import { BaseLoggger } from 'html5-qrcode/esm/core'
import { readLines } from '../lib/readLines'
import { SCAN_RESULT, type ScanResult } from '../lib/offline'
import { Camera, CameraOff, CheckCircle2, Flashlight, Minus, Plus, Sparkles, XCircle } from 'lucide-react'

const FORMATS = [F.QR_CODE, F.DATA_MATRIX, F.CODE_128, F.CODE_39, F.CODE_93, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.ITF, F.CODABAR, F.PDF_417, F.AZTEC]
/** The framed area, as a share of the picture you see. */
const BOX = { w: 0.86, h: 0.66 }
/** Widths, as a share of the framed area, of the extra strip read for line barcodes. */
const STRIPS = Array.from({ length: 16 }, (_, i) => 0.92 ** i) // 100% down to about 29%, close enough together that one fits any label
/** Zoom steps the camera tries by itself when nothing has been read for a few seconds. */
const AUTO_STEPS = [1.5, 2, 2.6, 1]
const TIPS = [
  'Hold the phone still, about 10 to 20 cm from the code.',
  'Blurry? Move the phone further away, then zoom in.',
  'Code bigger than the box? Zoom out or move back.',
  'Dark or shiny label? Tilt it a little, or use the torch if there is one.',
]
// Camera features that the standard browser types do not list yet.
type Caps = MediaTrackCapabilities & { zoom?: { min: number; max: number; step?: number }; torch?: boolean; focusMode?: string[] }
const tune = (t: MediaStreamTrack, c: Record<string, unknown>) => t.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }).catch(() => {})
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

const onPhone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 640px), (pointer: coarse) and (max-height: 500px)').matches

/** On a phone the camera fills the screen, so the picture, zoom and Close all fit without scrolling. */
function FullScreen({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current!; if (!el.open) el.showModal(); return () => { if (el.open) el.close() } }, [])
  return <dialog ref={ref} aria-label="Camera" onCancel={(e) => { e.preventDefault(); onClose() }} className="m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden bg-stone-950 p-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-[calc(12px+env(safe-area-inset-top,0px))] open:flex open:flex-col">{children}</dialog>
}

export function Scanner({ onScan, autoStart = false, onClose }: { onScan: (text: string) => void; autoStart?: boolean; onClose?: () => void }) {
  const [full] = useState(onPhone); const [result, setResult] = useState<ScanResult | null>(null)
  const [on, setOn] = useState(autoStart); const [err, setErr] = useState(''); const [seen, setSeen] = useState('')
  const [ready, setReady] = useState(false); const [zoom, setZoom] = useState(1); const [maxZoom, setMaxZoom] = useState(4); const [auto, setAuto] = useState(true)
  const [torch, setTorch] = useState<boolean | null>(null); const [tip, setTip] = useState(-1)
  const video = useRef<HTMLVideoElement>(null); const track = useRef<MediaStreamTrack | null>(null); const hw = useRef<{ base: number } | null>(null)
  const zoomRef = useRef(1); const autoRef = useRef(true); const idleSince = useRef(0); const last = useRef({ t: '', at: 0 }); const tm = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pointers = useRef(new Map<number, { x: number; y: number }>()); const pinch = useRef<{ d: number; z: number } | null>(null)
  const cb = useRef(onScan); cb.current = onScan

  useEffect(() => { // the screen behind says whether the code was accepted; show that on the camera too
    if (!on) return
    const h = (e: Event) => { const r = (e as CustomEvent<ScanResult>).detail; setResult(r); clearTimeout(tm.current); tm.current = setTimeout(() => { setSeen(''); setResult(null) }, r.ok ? 3000 : 4500) }
    window.addEventListener(SCAN_RESULT, h); return () => window.removeEventListener(SCAN_RESULT, h)
  }, [on])
  const close = () => { setOn(false); onClose?.() }
  const applyZoom = useCallback((z: number, max: number) => {
    const next = Math.round(clamp(z, 1, max) * 10) / 10; zoomRef.current = next; setZoom(next)
    if (hw.current && track.current) void tune(track.current, { zoom: hw.current.base * next })
  }, [])
  /** A zoom chosen by the person: the camera stops adjusting by itself. */
  const setByHand = (z: number) => { autoRef.current = false; setAuto(false); applyZoom(z, maxZoom) }

  useEffect(() => {
    if (!on) return
    let off = false; let stream: MediaStream | null = null; let loop: ReturnType<typeof setTimeout>; let pass = 0; let step = 0; let nextStep = 0; let limit = 4
    const decoder = new Html5QrcodeShim(FORMATS, true, false, new BaseLoggger(false)); const canvas = document.createElement('canvas')
    setReady(false); setTorch(null); setTip(-1); zoomRef.current = 1; setZoom(1); autoRef.current = true; setAuto(true); hw.current = null
    const found = (text: string) => {
      const n = Date.now(); idleSince.current = n; nextStep = 0; setTip(-1)
      if (text === last.current.t && n - last.current.at < 2500) { last.current.at = n; return }
      last.current = { t: text, at: n }; setResult(null); setSeen(text); clearTimeout(tm.current); tm.current = setTimeout(() => { setSeen(''); setResult(null) }, 4000); cb.current(text)
    }
    /** Cuts the middle of the current frame, at the camera's own sharpness. `share` is a share of the picture you see. */
    const cut = (share: { w: number; h: number }, upTo: number) => {
      const v = video.current!; const vw = v.videoWidth, vh = v.videoHeight; const shown = v.clientWidth / Math.max(1, v.clientHeight)
      const digital = hw.current ? 1 : zoomRef.current
      const sw = (Math.min(vw, vh * shown) * share.w) / digital, sh = (Math.min(vh, vw / shown) * share.h) / digital
      const scale = Math.min(upTo, 1000 / sw)
      canvas.width = Math.max(1, Math.round(sw * scale)); canvas.height = Math.max(1, Math.round(sh * scale))
      canvas.getContext('2d', { willReadFrequently: true })!.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height)
      return canvas
    }
    /** One frame. Passes take turns: the framed area, a close-up of its middle (small codes), then the whole picture. */
    const read = async () => {
      if (!video.current?.videoWidth) return
      const n = pass++; const kind = ['box', 'close', 'box', 'all'][n % 4]
      const share = kind === 'box' ? BOX : kind === 'close' ? { w: BOX.w / 2, h: BOX.h / 2 } : { w: 1, h: 1 }
      let text: string | null = null
      try { text = (await decoder.decodeRobustlyAsync(cut(share, kind === 'close' ? 2 : 1)))?.text ?? null } catch { /* nothing readable this way */ }
      // Shop barcodes read best when the strip being read is about as wide as the label, so also try two strips of new widths each time.
      for (let i = 0; i < 2 && !text && !off; i++) text = readLines(cut({ w: BOX.w * STRIPS[(n * 2 + i) % STRIPS.length], h: BOX.h * 0.3 }, 2))
      if (!off && text) found(text)
    }
    const assist = () => {
      const idle = Date.now() - idleSince.current
      if (idle < 4000) return
      setTip(Math.floor((idle - 4000) / 5000) % TIPS.length)
      if (autoRef.current && Date.now() >= nextStep) { applyZoom(AUTO_STEPS[step++ % AUTO_STEPS.length], limit); nextStep = Date.now() + 2800 }
    }
    const tick = async () => { if (off) return; await read(); if (off) return; assist(); loop = setTimeout(() => void tick(), 90) }
    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      if (off) return stream.getTracks().forEach((t) => t.stop())
      const t = stream.getVideoTracks()[0]; track.current = t; const caps = (t.getCapabilities?.() ?? {}) as Caps
      if (caps.focusMode?.includes('continuous')) void tune(t, { focusMode: 'continuous' })
      if (caps.zoom && caps.zoom.max > Math.max(1, caps.zoom.min)) { const base = Math.max(1, caps.zoom.min); const top = Math.min(6, caps.zoom.max / base); if (top >= 1.5) { hw.current = { base }; limit = Math.floor(top * 10) / 10 } }
      setMaxZoom(limit); if (caps.torch) setTorch(false)
      const v = video.current!; v.srcObject = stream; await v.play(); idleSince.current = Date.now(); setReady(true); void tick()
    }
    start().catch(() => { if (!off) { setErr('Camera not available. Allow the camera for this site, or type the number instead.'); setOn(false) } })
    return () => { off = true; clearTimeout(loop); stream?.getTracks().forEach((t) => t.stop()); track.current = null }
  }, [on, applyZoom])

  const gap = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const down = (e: React.PointerEvent) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.current.size === 2) pinch.current = { d: gap(), z: zoomRef.current } }
  const move = (e: React.PointerEvent) => { if (!pointers.current.has(e.pointerId)) return; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.current.size === 2 && pinch.current && pinch.current.d > 20) setByHand(pinch.current.z * (gap() / pinch.current.d)) }
  const up = (e: React.PointerEvent) => {
    const tapped = pointers.current.size === 1 && !pinch.current; pointers.current.delete(e.pointerId); if (pointers.current.size === 0) pinch.current = null
    const t = track.current; if (!tapped || !t || e.type !== 'pointerup') return
    const modes = ((t.getCapabilities?.() ?? {}) as Caps).focusMode ?? []
    if (modes.includes('single-shot')) void tune(t, { focusMode: 'single-shot' }).then(() => { if (modes.includes('continuous')) setTimeout(() => void tune(t, { focusMode: 'continuous' }), 1200) })
  }
  const round = 'grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-stone-200 bg-white text-stone-800 disabled:opacity-35'

  const banner = on && (seen || result) && (
    <div role="status" className={`absolute inset-x-2 bottom-2 z-10 flex items-center gap-2 rounded-xl px-3 py-2.5 text-white shadow-lg ${!result ? 'bg-stone-800' : result.ok ? 'bg-emerald-600' : 'bg-rose-600'}`}>
      {result && !result.ok ? <XCircle size={22} className="shrink-0" /> : <CheckCircle2 size={22} className="shrink-0" />}
      <span className="min-w-0"><span className="block text-[11px] font-bold uppercase tracking-wider opacity-85">{!result ? 'Read' : result.ok ? 'Accepted' : 'Not accepted'}</span><span className={`block text-[15px] font-bold leading-snug ${result?.text ? '' : 'mono truncate'}`}>{result?.text ?? seen}</span></span></div>)
  const view = (
    <>
      <div className={`relative overflow-hidden rounded-2xl bg-stone-900 ${full && on ? 'min-h-0 flex-1' : ''}`} style={{ minHeight: on ? undefined : 150 }}>
        {on && <div className={`relative w-full touch-none overflow-hidden ${full ? 'h-full' : 'aspect-[4/3] max-h-[62vh]'}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <video ref={video} playsInline muted autoPlay aria-label="Camera view" className="h-full w-full object-cover" style={{ transform: hw.current ? undefined : `scale(${zoom})` }} />
          {ready && <div aria-hidden className="pointer-events-none absolute rounded-2xl border-[3px] border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" style={{ left: `${(1 - BOX.w) * 50}%`, top: `${(1 - BOX.h) * 50}%`, width: `${BOX.w * 100}%`, height: `${BOX.h * 100}%` }} />}
          {!ready && <p className="absolute inset-0 grid place-items-center text-[15px] font-semibold text-white">Starting the camera…</p>}
          {ready && <p className="pointer-events-none absolute inset-x-3 top-3 rounded-xl bg-black/65 px-3 py-2 text-center text-[14.5px] font-semibold leading-snug text-white" aria-live="polite">{tip >= 0 ? TIPS[tip] : 'Put the code inside the box'}</p>}
          {ready && auto && zoom > 1 && !seen && !result && <span className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-bold text-white"><Sparkles size={13} />Auto zoom {zoom}×</span>}
        </div>}
        {banner}
        {!on && <div className="absolute inset-0 grid place-items-center text-center"><div><div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white"><Camera size={24} /></div><button type="button" onClick={() => { setErr(''); setOn(true) }} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-stone-900">Start camera</button></div></div>}
      </div>
      {on && ready && <div className={`mt-2.5 flex shrink-0 items-center gap-2 ${full ? 'rounded-2xl bg-white p-2' : ''}`} role="group" aria-label="Camera zoom">
        <button type="button" className={round} onClick={() => setByHand(zoom - 0.5)} disabled={zoom <= 1} aria-label="Zoom out"><Minus size={22} /></button>
        <input type="range" min={1} max={maxZoom} step={0.1} value={zoom} onChange={(e) => setByHand(+e.target.value)} aria-label="Zoom" aria-valuetext={`${zoom} times`} className="h-12 min-w-0 flex-1 accent-cyan-600" />
        <button type="button" className={round} onClick={() => setByHand(zoom + 0.5)} disabled={zoom >= maxZoom} aria-label="Zoom in"><Plus size={22} /></button>
        <span className="w-10 shrink-0 text-right text-[15px] font-bold tabular-nums text-stone-700">{zoom}×</span>
        {!auto && <button type="button" className={round} onClick={() => { autoRef.current = true; setAuto(true); idleSince.current = Date.now(); applyZoom(1, maxZoom) }} aria-label="Let the camera zoom by itself" title="Let the camera zoom by itself"><Sparkles size={19} /></button>}
        {torch !== null && <button type="button" className={`${round} ${torch ? '!border-amber-400 !bg-amber-100' : ''}`} onClick={() => { const n = !torch; if (track.current) void tune(track.current, { torch: n }); setTorch(n) }} aria-pressed={torch} aria-label="Torch"><Flashlight size={20} /></button>}
      </div>}
      {on && <button type="button" onClick={close} className={`mt-2.5 flex min-h-[54px] w-full shrink-0 items-center justify-center gap-2 rounded-2xl px-5 text-[16px] font-bold ${full ? 'bg-white text-stone-900' : 'bg-stone-900 text-white'}`}><CameraOff size={18} /> Close camera</button>}
      {err && <p className="mt-2 text-sm text-amber-700">{err}</p>}
    </>)
  return full && on ? <FullScreen onClose={close}>{view}</FullScreen> : <div className={onClose ? 'mt-3' : ''}>{view}</div>
}
