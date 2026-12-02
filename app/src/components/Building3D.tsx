import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Layers, Pause, Play, RotateCcw, RotateCw, Rotate3d, ZoomIn, ZoomOut } from 'lucide-react'
import { bayItems, fmtDateTime, slotsOf, sortFloors, sortNames, SOON_DAYS, type Hist, type Loc, type Product } from '../qr/store'
import { itemState, type BayState } from '../qr/WardPlan'

const DAY = 86400000
const COLOUR: Record<BayState, string> = { empty: '#d6d3d1', ok: '#10b981', soon: '#f59e0b', overdue: '#e11d48' }
const STATE_LABEL: Record<BayState, string> = { empty: 'Empty', ok: 'Up to date', soon: `Change within ${SOON_DAYS} days`, overdue: 'Overdue' }
const BAY = 34; const GAP = 6; const LABEL = 20; const EDGE = 14; const PLATE = 6

interface Item { code: string; state: BayState; due: number | null }
type Snap = Record<string, Item[]>
const worst = (its: Item[]): BayState => (its.some((i) => i.state === 'overdue') ? 'overdue' : its.some((i) => i.state === 'soon') ? 'soon' : its.length ? 'ok' : 'empty')

const liveSnap = (locs: Loc[], products: Record<string, Product>): Snap => Object.fromEntries(locs.map((l) => [l.id, bayItems(products, l).map((p) => ({ code: p.code, state: itemState(p) as BayState, due: p.dueAt ?? null }))]))

/** What was hanging where at a past moment, worked out from the record of curtains hung and taken down. */
function pastSnap(t: number, locs: Loc[], products: Record<string, Product>, history: Hist[], hospitalId: string): Snap {
  const byKey = new Map<string, Loc[]>(); for (const l of locs) { const k = `${l.ward} · ${l.bay}`; byKey.set(k, [...(byKey.get(k) ?? []), l]) }
  const at = new Map<string, { key: string; ts: number }>()
  for (const e of [...history].filter((h) => h.ts <= t && (h.type === 'installed' || h.type === 'removed' || h.type === 'retired')).sort((a, b) => a.ts - b.ts || a.id - b.id)) {
    if (e.type !== 'installed') { at.delete(e.code); continue }
    if (e.replaces) at.delete(e.replaces)
    if (e.hospitalId === hospitalId) at.set(e.code, { key: e.where ?? '', ts: e.ts }); else at.delete(e.code)
  }
  const snap: Snap = Object.fromEntries(locs.map((l) => [l.id, [] as Item[]]))
  for (const [code, v] of at) {
    const options = byKey.get(v.key); if (!options?.length) continue
    const p = products[code]; const loc = options.find((l) => p?.place?.floor === l.floor) ?? options[0]
    const due = v.ts + (p?.dueDays ?? 7) * DAY; const left = Math.ceil((due - t) / DAY)
    snap[loc.id].push({ code, state: left < 0 ? 'overdue' : left <= SOON_DAYS ? 'soon' : 'ok', due })
  }
  return snap
}

interface WardBox { ward: string; bays: Loc[]; x: number; y: number; w: number; d: number; cols: number }
interface FloorLay { floor: string; wards: WardBox[]; w: number; d: number }
function layoutFloor(floor: string, locs: Loc[], detail: boolean): FloorLay {
  const here = locs.filter((l) => l.floor === floor)
  const per = sortNames([...new Set(here.map((l) => l.ward))]).map((ward) => {
    const bays = sortNames(here.filter((l) => l.ward === ward).map((l) => l.bay)).map((b) => here.find((l) => l.ward === ward && l.bay === b)!)
    if (!detail) return { ward, bays, cols: 0, w: 108, d: 78 }
    const cols = Math.min(6, Math.max(2, Math.ceil(Math.sqrt(bays.length * 1.3)))); const rows = Math.ceil(bays.length / cols)
    return { ward, bays, cols, w: cols * (BAY + GAP) + GAP, d: rows * (BAY + GAP) + GAP + LABEL }
  })
  const gc = Math.max(1, Math.min(detail ? 3 : 4, Math.ceil(Math.sqrt(per.length)))); const rows = Math.ceil(per.length / gc)
  const colW = Array.from({ length: gc }, (_, c) => Math.max(...per.filter((_, i) => i % gc === c).map((p) => p.w), 0))
  const rowD = Array.from({ length: rows }, (_, r) => Math.max(...per.slice(r * gc, r * gc + gc).map((p) => p.d), 0))
  const wards = per.map((p, i) => ({ ...p, x: EDGE + colW.slice(0, i % gc).reduce((a, b) => a + b + EDGE, 0), y: EDGE + LABEL + rowD.slice(0, Math.floor(i / gc)).reduce((a, b) => a + b + EDGE, 0) }))
  return { floor, wards, w: colW.reduce((a, b) => a + b + EDGE, EDGE), d: rowD.reduce((a, b) => a + b + EDGE, EDGE + LABEL) }
}

/** A solid block: a top face and four sides, placed on the floor at x, y, rising h above z. */
function Block({ x, y, w, d, h, z = 0, top, side, label, onClick, children, ring, className = '' }: { x: number; y: number; w: number; d: number; h: number; z?: number; top: string; side: string; label?: string; onClick?: () => void; children?: ReactNode; ring?: boolean; className?: string }) {
  const face: CSSProperties = { position: 'absolute', background: side }
  return (
    <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} aria-label={label} title={label} data-block
      onClick={onClick} onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } } : undefined}
      className={`group outline-none ${className}`} style={{ position: 'absolute', left: x, top: y, width: w, height: d, transformStyle: 'preserve-3d', transform: `translateZ(${z}px)`, cursor: onClick ? 'pointer' : 'default' }}>
      <div className={`transition-[filter] ${onClick ? 'group-hover:brightness-110 group-focus-visible:brightness-110' : ''}`} style={{ position: 'absolute', inset: 0, background: top, transform: `translateZ(${h}px)`, boxShadow: ring ? 'inset 0 0 0 3px #0891b2' : 'inset 0 0 0 1px rgba(0,0,0,.12)' }}>{children}</div>
      <div style={{ ...face, left: 0, top: d, width: w, height: h, transformOrigin: 'top', transform: 'rotateX(90deg)', filter: 'brightness(.82)' }} />
      <div style={{ ...face, left: 0, top: 0, width: w, height: h, transformOrigin: 'top', transform: 'rotateX(90deg)', filter: 'brightness(.7)' }} />
      <div style={{ ...face, left: w, top: 0, width: h, height: d, transformOrigin: 'left', transform: 'rotateY(-90deg)', filter: 'brightness(.7)' }} />
      <div style={{ ...face, left: 0, top: 0, width: h, height: d, transformOrigin: 'left', transform: 'rotateY(-90deg)', filter: 'brightness(.82)' }} />
    </div>)
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const btn = 'flex h-10 min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-[13.5px] font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-40'

/** The whole location as a solid model: floors stacked, wards as blocks, bays as pillars. Turn it, tilt it, choose a floor, click a bay.
 *  The time slider replays the building from the record of curtains hung and taken down. */
export function Building3D({ locs, products, history, hospitalId, onBay }: { locs: Loc[]; products: Record<string, Product>; history: Hist[]; hospitalId: string; onBay: (l: Loc) => void }) {
  const stage = useRef<HTMLDivElement>(null); const [cw, setCw] = useState(640)
  const [rot, setRot] = useState(-32); const [tilt, setTilt] = useState(58); const [zoom, setZoom] = useState(1); const [spread, setSpread] = useState(false); const [spin, setSpin] = useState(false)
  const [focus, setFocus] = useState<string | null>(null); const [dragging, setDragging] = useState(false); const moved = useRef(false)
  const [t, setT] = useState<number | null>(null); const [play, setPlay] = useState(false); const [peek, setPeek] = useState<{ loc: Loc; items: Item[] } | null>(null)
  const floors = useMemo(() => sortFloors([...new Set(locs.map((l) => l.floor))]), [locs])
  const focusFloor = focus && floors.includes(focus) ? focus : null; const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => { const el = stage.current; if (!el) return; const ro = new ResizeObserver(() => setCw(el.clientWidth || 640)); ro.observe(el); setCw(el.clientWidth || 640); return () => ro.disconnect() }, [])
  useEffect(() => { if (!spin || reduce) return; const i = setInterval(() => setRot((r) => (r + 0.5) % 360), 40); return () => clearInterval(i) }, [spin, reduce])

  const first = useMemo(() => Math.min(Infinity, ...history.filter((h) => h.type === 'installed' && h.hospitalId === hospitalId).map((h) => h.ts)), [history, hospitalId])
  const [now] = useState(() => Date.now()); const canReplay = Number.isFinite(first) && now - first > DAY
  useEffect(() => {
    if (!play || !canReplay) return
    const step = (now - first) / 160
    const i = setInterval(() => setT((cur) => { const n = (cur ?? first) + step; if (n >= now) { setPlay(false); return null } return n }), 75)
    return () => clearInterval(i)
  }, [play, canReplay, first, now])

  const snap = useMemo(() => (t === null ? liveSnap(locs, products) : pastSnap(t, locs, products, history, hospitalId)), [t, locs, products, history, hospitalId])
  useEffect(() => setPeek(null), [t === null]) // eslint-disable-line react-hooks/exhaustive-deps

  const detail = focusFloor !== null
  const shown = detail ? [focusFloor!] : floors
  const lays = useMemo(() => shown.map((f) => layoutFloor(f, locs, detail)), [shown.join('|'), locs, detail]) // eslint-disable-line react-hooks/exhaustive-deps
  const maxW = Math.max(160, ...lays.map((l) => l.w)); const maxD = Math.max(120, ...lays.map((l) => l.d)); const gap = detail ? 0 : spread ? 150 : 92
  const stageH = cw < 520 ? 400 : 500; const diag = Math.hypot(maxW, maxD); const rad = (tilt * Math.PI) / 180
  const fit = Math.min((cw * 0.92) / diag, (stageH * 0.86) / (diag * Math.sin(rad) + (lays.length - 1) * gap * Math.cos(rad) + 90))
  const scale = clamp(fit, 0.25, 2.4) * zoom

  const sum = useMemo(() => { const a = locs.flatMap((l) => snap[l.id] ?? []); return { hanging: a.length, overdue: a.filter((i) => i.state === 'overdue').length, soon: a.filter((i) => i.state === 'soon').length, room: locs.reduce((n, l) => n + slotsOf(l), 0) } }, [locs, snap])

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const s = { x: e.clientX, y: e.clientY, rot, tilt }; moved.current = false; setSpin(false)
    const mv = (m: PointerEvent) => { const dx = m.clientX - s.x; const dy = m.clientY - s.y; if (Math.abs(dx) + Math.abs(dy) > 5) { moved.current = true; setDragging(true) } if (moved.current) { setRot(s.rot + dx * 0.4); setTilt(clamp(s.tilt - dy * 0.3, 18, 82)) } }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setDragging(false); setTimeout(() => { moved.current = false }, 0) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  const reset = () => { setRot(-32); setTilt(58); setZoom(1); setFocus(null); setSpin(false) }
  const pickBay = (l: Loc) => { if (moved.current) return; if (t === null) onBay(l); else setPeek({ loc: l, items: snap[l.id] ?? [] }) }
  const pickFloor = (f: string) => { if (!moved.current) setFocus(f) }
  const slider = canReplay ? clamp(((t ?? now) - first) / (now - first), 0, 1) : 1

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-3 py-2.5 sm:px-4" role="toolbar" aria-label="3D view controls">
        <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label="Choose a floor">
          <button type="button" onClick={() => setFocus(null)} aria-pressed={!focusFloor} className={`${btn} ${!focusFloor ? '!border-cyan-600 !bg-cyan-50 !text-cyan-900' : ''}`}>Whole building</button>
          {floors.map((f) => <button key={f} type="button" onClick={() => setFocus(f)} aria-pressed={focusFloor === f} className={`${btn} whitespace-nowrap ${focusFloor === f ? '!border-cyan-600 !bg-cyan-50 !text-cyan-900' : ''}`}>{f}</button>)}</div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button type="button" className={btn} aria-label="Turn left" title="Turn left" onClick={() => setRot((r) => r - 25)}><RotateCcw size={17} /></button>
          <button type="button" className={btn} aria-label="Turn right" title="Turn right" onClick={() => setRot((r) => r + 25)}><RotateCw size={17} /></button>
          <button type="button" className={btn} aria-label="Look from higher up" title="Look from higher up" onClick={() => setTilt((v) => clamp(v + 10, 18, 82))}><ChevronUp size={18} /></button>
          <button type="button" className={btn} aria-label="Look from lower down" title="Look from lower down" onClick={() => setTilt((v) => clamp(v - 10, 18, 82))}><ChevronDown size={18} /></button>
          <button type="button" className={btn} aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => clamp(z * 1.2, 0.5, 3))}><ZoomIn size={17} /></button>
          <button type="button" className={btn} aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => clamp(z / 1.2, 0.5, 3))}><ZoomOut size={17} /></button>
          {!detail && floors.length > 1 && <button type="button" className={`${btn} ${spread ? '!border-cyan-600 !bg-cyan-50 !text-cyan-900' : ''}`} aria-pressed={spread} onClick={() => setSpread((v) => !v)}><Layers size={16} />Spread floors</button>}
          {!reduce && <button type="button" className={`${btn} ${spin ? '!border-cyan-600 !bg-cyan-50 !text-cyan-900' : ''}`} aria-pressed={spin} onClick={() => setSpin((v) => !v)}><Rotate3d size={16} />Spin</button>}
          <button type="button" className={btn} onClick={reset}>Reset</button>
        </div>
      </div>

      <div ref={stage} onPointerDown={down} role="group" aria-label="3D model of the building. Drag to turn it. Choose a floor, ward or bay."
        className="relative select-none overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,#f5f5f4,#e7e5e4_70%)]" style={{ height: stageH, perspective: 1600, touchAction: 'pan-y', cursor: dragging ? 'grabbing' : 'grab' }}>
        <div style={{ position: 'absolute', left: '50%', top: '52%', width: maxW, height: maxD, marginLeft: -maxW / 2, marginTop: -maxD / 2, transformStyle: 'preserve-3d', transform: `scale(${scale}) rotateX(${tilt}deg) rotateZ(${rot}deg) translateZ(${-((lays.length - 1) * gap) / 2}px)`, transition: dragging || spin ? 'none' : reduce ? 'none' : 'transform .5s ease' }}>
          {lays.map((lay, i) => (
            <div key={lay.floor} style={{ position: 'absolute', left: (maxW - lay.w) / 2, top: (maxD - lay.d) / 2, width: lay.w, height: lay.d, transformStyle: 'preserve-3d', transform: `translateZ(${i * gap}px)`, transition: reduce || dragging || spin ? 'none' : 'transform .5s ease' }}>
              <Block x={0} y={0} w={lay.w} d={lay.d} h={PLATE} top="#fafaf9" side="#a8a29e" onClick={detail ? undefined : () => pickFloor(lay.floor)} label={detail ? undefined : `${lay.floor}. Show this floor.`} className="">
                <span className="absolute left-3 top-1.5 text-[13px] font-extrabold uppercase tracking-wide text-stone-500">{lay.floor}</span></Block>
              {lay.wards.map((w) => {
                const its = w.bays.flatMap((l) => snap[l.id] ?? []); const room = w.bays.reduce((n, l) => n + slotsOf(l), 0); const s = worst(its)
                const words = `${w.ward}: ${its.length} of ${room} hanging${its.some((x) => x.state === 'overdue') ? `, ${its.filter((x) => x.state === 'overdue').length} overdue` : ''}`
                if (!detail) return (
                  <Block key={w.ward} x={w.x} y={w.y} w={w.w} d={w.d} z={PLATE} h={10 + 30 * (room ? its.length / room : 0)} top={its.length ? COLOUR[s] : COLOUR.empty} side={its.length ? COLOUR[s] : '#a8a29e'} label={`${words}. Show this floor.`} onClick={() => pickFloor(lay.floor)}>
                    <span className="pointer-events-none flex h-full flex-col items-center justify-center px-1 text-center leading-tight text-white" style={{ textShadow: '0 1px 2px rgba(0,0,0,.45)' }}><span className="line-clamp-2 text-[11.5px] font-extrabold">{w.ward}</span><span className="text-[11px] font-bold tabular-nums">{its.length}/{room}</span></span></Block>)
                return (
                  <div key={w.ward} style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', pointerEvents: 'none' }}>
                    <Block x={w.x} y={w.y} w={w.w} d={w.d} z={PLATE} h={3} top="#ffffff" side="#78716c" label={words}>
                      <span className="pointer-events-none absolute left-2 top-1 max-w-[95%] truncate text-[11.5px] font-extrabold text-stone-800">{w.ward} <span className="tabular-nums text-stone-500">{its.length}/{room}</span></span></Block>
                    {w.bays.map((l, bi) => {
                      const items = snap[l.id] ?? []; const bs = worst(items); const sl = slotsOf(l); const h = items.length ? 8 + 26 * (items.length / sl) : 2
                      const text = `${w.ward}, bay ${l.bay}: ${items.length ? `${items.map((x) => x.code).join(', ')} (${STATE_LABEL[bs]})` : 'empty'}`
                      return (
                        <div key={l.id} style={{ pointerEvents: 'auto', position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }} className="[&>*]:pointer-events-auto">
                          <Block x={w.x + GAP + (bi % w.cols) * (BAY + GAP)} y={w.y + LABEL + GAP + Math.floor(bi / w.cols) * (BAY + GAP)} w={BAY} d={BAY} z={PLATE + 3} h={h} top={COLOUR[bs]} side={items.length ? COLOUR[bs] : '#a8a29e'} label={text} onClick={() => pickBay(l)} ring={peek?.loc.id === l.id}>
                            <span className="pointer-events-none flex h-full flex-col items-center justify-center leading-none" style={{ color: items.length ? '#fff' : '#57534e', textShadow: items.length ? '0 1px 2px rgba(0,0,0,.4)' : undefined }}><span className="max-w-full truncate px-0.5 text-[10.5px] font-extrabold">{l.bay}</span>{sl > 1 && <span className="text-[9px] font-bold">{items.length}/{sl}</span>}</span></Block>
                        </div>)
                    })}
                  </div>)
              })}
            </div>))}
        </div>
        <p className="pointer-events-none absolute bottom-2 left-3 right-3 text-center text-[12px] font-semibold text-stone-500">{detail ? 'Drag to turn. Choose a bay to open it.' : 'Drag to turn. Choose a floor or ward to look closer.'}{t !== null ? ' Showing the past.' : ''}</p>
      </div>

      <div className="space-y-3 border-t border-stone-100 px-3 py-3 sm:px-4">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-stone-600" aria-label="Colours">{(Object.keys(COLOUR) as BayState[]).map((k) => <li key={k} className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-[3px]" style={{ background: COLOUR[k] }} />{STATE_LABEL[k]}</li>)}<li className="text-stone-400">Taller means fuller.</li></ul>
        <div className="rounded-2xl bg-stone-50 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!canReplay} onClick={() => { if (play) setPlay(false); else { if (t === null) setT(first); setPlay(true) } }} className={`${btn} !px-4`} aria-label={play ? 'Pause the replay' : 'Replay the building over time'}>{play ? <Pause size={16} /> : <Play size={16} />}{play ? 'Pause' : 'Replay over time'}</button>
            <label className="flex min-w-[180px] flex-1 items-center gap-3 text-[13px] font-semibold text-stone-600"><span className="sr-only">Time</span>
              <input type="range" min={0} max={1000} value={Math.round(slider * 1000)} disabled={!canReplay} aria-label="Move through time" aria-valuetext={t === null ? 'Now' : fmtDateTime(t)} onChange={(e) => { setPlay(false); const v = Number(e.target.value) / 1000; setT(v >= 0.999 ? null : first + v * (now - first)) }} className="h-2 min-w-0 flex-1 accent-cyan-600" /></label>
            <button type="button" disabled={t === null} onClick={() => { setPlay(false); setT(null) }} className={btn}>Back to now</button>
          </div>
          <p className="mt-2 text-[13.5px] font-semibold text-stone-700" aria-live="polite">{canReplay ? `${t === null ? 'Now' : fmtDateTime(t)}: ${sum.hanging} of ${sum.room} places hanging, ${sum.overdue} overdue, ${sum.soon} due soon` : 'Once curtains have been hung for a day or more, you can replay how this building changed.'}</p>
          {t !== null && <p className="mt-1 text-[12.5px] text-stone-500">Built from the record of curtains hung and taken down. Curtains already hanging before the first record are not shown.</p>}
          {peek && <div className="mt-3 rounded-xl border border-stone-200 bg-white p-3 text-[13.5px]"><b>{peek.loc.ward} · {peek.loc.bay}</b> at {fmtDateTime(t ?? now)}: {peek.items.length ? peek.items.map((i) => `${i.code} (${STATE_LABEL[i.state]})`).join(', ') : 'empty'}</div>}
        </div>
      </div>
    </div>)
}
