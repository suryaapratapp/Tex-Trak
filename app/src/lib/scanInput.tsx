import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { create } from 'zustand'

const read = () => { try { return localStorage.getItem('scan-tapfree') !== 'off' } catch { return true } }
/** Tap-free is one setting for the whole app, remembered on this device. */
export const useTapFree = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: read(),
  set: (on) => { try { localStorage.setItem('scan-tapfree', on ? 'on' : 'off') } catch { /* private window: kept until the page closes */ } set({ on }) },
}))

/** The on/off switch shown above every box that takes a scan. */
export function TapFreeSwitch() {
  const { on, set } = useTapFree()
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} title={on ? 'Scans are logged straight away' : 'You press the button after each scan'} className="flex min-h-[40px] shrink-0 items-center gap-2 rounded-full pl-1">
      <span className="text-[13.5px] font-bold text-stone-600">Tap-free</span>
      <span className={`relative h-6 w-11 rounded-full transition ${on ? 'bg-emerald-600' : 'bg-stone-300'}`}><i className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></span>
    </button>)
}

/** Scanner rings, handheld guns and RFID readers "type" a whole code far faster than a person can. */
const GAP = 160 // the longest pause between two characters of one scan, in milliseconds (Bluetooth rings can be unhurried)
const QUIET = 450 // after this long with nothing more arriving, a scan without an Enter at the end is complete
const PATIENCE = 1400 // longer when what has arrived is the start of a registered code, in case the ring has only stuttered

// One listener for the whole app. If several boxes are on screen, a scan goes to one of them only:
// the one with the highest priority, and of those the one that appeared last.
const takers: { priority: number; take: (code: string) => void }[] = []
let buf = ''; let last = 0; let quiet: ReturnType<typeof setTimeout> | undefined
const deliver = () => { clearTimeout(quiet); const code = buf; buf = ''; if (code.length < 4) return; [...takers].sort((a, b) => a.priority - b.priority).at(-1)?.take(code) }
function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const now = Date.now(); if (now - last > QUIET) buf = ''; last = now
  if (e.key === 'Enter' || e.key === 'Tab') { if (buf.length >= 4) { e.preventDefault(); deliver() } else buf = ''; return }
  if (e.key.length === 1) { buf += e.key; clearTimeout(quiet); quiet = setTimeout(deliver, QUIET) }
}

/** Catches a ring or handheld scanner when no box has the cursor, so nobody has to tap a box first.
 *  Works whether the scanner ends with Enter, with Tab, or with nothing. */
export function useWedge(onCode: (code: string) => void, enabled: boolean, priority = 0) {
  const cb = useRef(onCode); cb.current = onCode
  useEffect(() => {
    if (!enabled) return
    const me = { priority, take: (c: string) => cb.current(c) }
    takers.push(me); if (takers.length === 1) window.addEventListener('keydown', onKey)
    return () => { takers.splice(takers.indexOf(me), 1); if (!takers.length) { window.removeEventListener('keydown', onKey); clearTimeout(quiet); buf = '' } }
  }, [enabled, priority])
}

const tidy = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '')

/** Behaviour of a code box.
 *  Tap-free on: a scan is logged as soon as it arrives, with or without an Enter. A code typed by hand is logged once it
 *  exactly matches a registered code (`known`) that no other registered code continues; otherwise Enter logs it.
 *  Tap-free off: a scan only fills the box, and the person presses the button. */
export function useCodeBox({ value, setValue, submit, known }: { value: string; setValue: (v: string) => void; submit: (code: string) => void; known?: () => string[] }) {
  const tapFree = useTapFree((s) => s.on)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined); const typing = useRef({ at: 0, fast: false, length: 0 }); const send = useRef(submit); send.current = submit
  useEffect(() => () => clearTimeout(timer.current), [])
  const reset = () => { clearTimeout(timer.current); typing.current = { at: 0, fast: false, length: 0 } }
  const isScan = () => typing.current.fast && typing.current.length >= 4 && Date.now() - typing.current.at < QUIET + 100

  const change = (next: string) => {
    clearTimeout(timer.current)
    const now = Date.now(); const t = typing.current; const added = next.length - value.length
    // a scan: several characters at once, or every character hot on the heels of the last, starting from an empty box
    const code0 = tidy(value); const midCode = !!known && code0.length >= 4 && known().map(tidy).some((k) => k !== code0 && k.startsWith(code0))
    const fast = added >= 4 ? true : value.length === 0 ? true : t.fast && now - t.at <= (midCode ? PATIENCE : GAP) && added === 1
    typing.current = { at: now, fast, length: next.length }
    setValue(next)
    if (!tapFree || !next.trim()) return
    if (fast && next.trim().length >= 4) {
      const code = tidy(next); const unfinished = !!known && known().map(tidy).some((k) => k !== code && k.startsWith(code))
      timer.current = setTimeout(() => { reset(); send.current(next) }, unfinished ? PATIENCE : QUIET); return
    }
    if (!known) return
    const code = tidy(next); const all = known().map(tidy)
    if (all.includes(code) && !all.some((k) => k !== code && k.startsWith(code))) timer.current = setTimeout(() => { reset(); send.current(next) }, 600)
  }
  const keyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return
    if (!tapFree && isScan()) { e.preventDefault(); return reset() } // tap-free is off: keep the scanned code in the box
    if (e.key === 'Tab' && !isScan()) return
    e.preventDefault(); const v = e.currentTarget.value; reset(); if (v.trim()) send.current(v)
  }
  return { tapFree, change, keyDown, reset }
}
