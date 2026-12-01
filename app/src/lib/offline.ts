import { create } from 'zustand'
import { Capacitor } from '@capacitor/core'
import { Network } from '@capacitor/network'
import { get, set, del } from 'idb-keyval'

export const isNative = Capacitor.isNativePlatform()
export const kvGet = <T,>(k: string) => get<T>(k).catch(() => undefined)
export const kvSet = (k: string, v: unknown) => set(k, v).catch(() => undefined)
export const kvDel = (k: string) => del(k).catch(() => undefined)

/** Is there a connection right now? On the phone this follows the system; a failed request also flips it until the next success. */
interface N { online: boolean; set: (o: boolean) => void }
export const useNet = create<N>((s) => ({ online: typeof navigator === 'undefined' ? true : navigator.onLine, set: (online) => s({ online }) }))

let started = false
export function initNetwork() {
  if (started) return; started = true
  const set = useNet.getState().set
  window.addEventListener('online', () => set(true)); window.addEventListener('offline', () => set(false))
  if (isNative) { void Network.getStatus().then((s) => set(s.connected)); void Network.addListener('networkStatusChange', (s) => set(s.connected)) }
}

/** A request failed because there is no connection (as opposed to the server saying no). */
export const isNetworkError = (e: { message?: string; code?: string; status?: number } | null | undefined) => !!e && !e.code && (e.status === 0 || e.status === undefined) && /fetch|network|failed to|load failed|timeout|offline|abort/i.test(e.message ?? '')

/** Success: a bright, short, rising two-note chime. Error: a long, low, rough double buzz that falls.
 *  They differ in pitch, direction, length and tone, so neither can be mistaken for the other even in a noisy ward. */
let ctx: AudioContext | null = null
function audio() {
  ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
  if (ctx.state !== 'running') void ctx.resume?.()
  return ctx
}
// Phones only allow sound after the person has touched the screen or a key, so switch it on at the first of either.
if (typeof window !== 'undefined') {
  const wake = () => { try { audio() } catch { /* no audio on this device */ } }
  for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, wake, { capture: true, passive: true })
}
export const SCAN_RESULT = 'textrak:scan-result'
export interface ScanResult { ok: boolean; text?: string }
export function feedback(ok: boolean, text?: string) {
  try { window.dispatchEvent(new CustomEvent<ScanResult>(SCAN_RESULT, { detail: { ok, text } })) } catch { /* not in a browser */ }
  try { navigator.vibrate?.(ok ? 60 : [220, 90, 220, 90, 220]) } catch { /* not supported */ }
  try {
    const a = audio(); const t0 = a.currentTime + 0.01
    const tone = (type: OscillatorType, from: number, to: number, at: number, len: number, vol: number) => {
      const o = a.createOscillator(); const g = a.createGain(); o.type = type; o.connect(g); g.connect(a.destination)
      o.frequency.setValueAtTime(from, t0 + at); o.frequency.linearRampToValueAtTime(to, t0 + at + len)
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012); g.gain.setValueAtTime(vol, t0 + at + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len)
      o.start(t0 + at); o.stop(t0 + at + len + 0.02)
    }
    if (ok) { tone('sine', 1047, 1047, 0, 0.08, 0.35); tone('sine', 1568, 1568, 0.085, 0.14, 0.35) }
    else { tone('square', 233, 207, 0, 0.26, 0.22); tone('square', 156, 117, 0.34, 0.45, 0.22) }
  } catch { /* no audio */ }
}
