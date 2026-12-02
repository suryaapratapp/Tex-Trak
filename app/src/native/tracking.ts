import { registerPlugin } from '@capacitor/core'
import { Device } from '@capacitor/device'
import { LocalNotifications } from '@capacitor/local-notifications'
import { create } from 'zustand'
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase'
import { App as CapApp } from '@capacitor/app'
import { isNative, isNetworkError, kvGet, kvSet, useNet } from '../lib/offline'
import type { Profile } from '../lib/auth'

/** The phone's own location service (android/.../TrackerService.java). It records and sends points by itself, so recording
 *  carries on with the screen off, after the app is swiped away, and after the phone restarts. */
interface NativeState { location: boolean; background: boolean; notifications: boolean; battery: boolean; running: boolean; queued: number; lastPoint: number; lastSent: number; error: string; hasKey: boolean; device: string }
interface TexTrakTracker {
  status(): Promise<NativeState>; requestPermissions(): Promise<NativeState>; requestBackground(): Promise<NativeState>; requestBatteryFree(): Promise<NativeState>; openSettings(): Promise<void>
  start(o: { url: string; anonKey: string; device: string; key?: string; title: string; text: string }): Promise<NativeState>; stop(): Promise<void>
}
const TT = registerPlugin<TexTrakTracker>('TexTrakTracker')
interface Point { ts: string; lat: number; lng: number; speed: number; heading: number; alt: number | null; acc: number; battery: number | null }
export type TrackState = 'off' | 'starting' | 'on' | 'denied' | 'error'
interface T { state: TrackState; deviceId: string; lastPoint: number; queued: number; consent: boolean; setConsent: (v: boolean) => void; phone: NativeState | null }
export const useTracking = create<T>((set) => ({ state: 'off', deviceId: '', lastPoint: 0, queued: 0, consent: false, setConsent: (v) => set({ consent: v }), phone: null }))

let nativeOn = false; let lastRestart = 0; let webWatch: number | null = null; let timer: ReturnType<typeof setInterval> | null = null; let user: Profile | null = null; let lastKept = 0; let flushing = false
const consentKey = (uid: string) => `tracking-consent:${uid}`

async function battery() { try { const b = await Device.getBatteryInfo(); return b.batteryLevel != null ? Math.round(b.batteryLevel * 100) : null } catch { return null } }

/** Send saved points (and a heartbeat) to the server. Points stay on the phone until the server confirms. */
export async function flushPoints() {
  if (flushing || !user) return; flushing = true
  try {
    const dev = useTracking.getState().deviceId; if (!dev || !useNet.getState().online) return
    const pts = (await kvGet<Point[]>('track-points')) ?? []; const batch = pts.slice(0, 200)
    const { error } = await supabase.rpc('phone_report', { p_device: dev, p_points: batch })
    if (error) { if (isNetworkError(error)) useNet.getState().set(false); return }
    const rest = pts.slice(batch.length); await kvSet('track-points', rest); useTracking.setState({ queued: rest.length })
    if (rest.length) { flushing = false; void flushPoints() }
  } finally { flushing = false }
}

async function onPoint(l: { latitude: number; longitude: number; speed: number | null; bearing: number | null; altitude: number | null; accuracy: number; time: number | null }) {
  const now = Date.now(); if (now - lastKept < 15000) return; lastKept = now
  const p: Point = { ts: new Date(l.time ?? now).toISOString(), lat: l.latitude, lng: l.longitude, speed: Math.round((l.speed ?? 0) * 3.6 * 10) / 10, heading: l.bearing ?? 0, alt: l.altitude, acc: Math.round(l.accuracy), battery: await battery() }
  const pts = ((await kvGet<Point[]>('track-points')) ?? []).concat(p).slice(-5000); await kvSet('track-points', pts)
  useTracking.setState({ lastPoint: now, queued: pts.length }); void flushPoints()
}

export const hasConsent = async (uid: string) => !!(await kvGet<boolean>(consentKey(uid)))
export async function giveConsent(uid: string) { await kvSet(consentKey(uid), true); useTracking.getState().setConsent(true) }

/** A browser's id contains the signed-in person's id, so each person on a shared computer is a separate device and nobody can report a location for someone else's sign-in. */
function webDeviceId(uid: string) {
  const key = `textrak-web-device:${uid}`; let id = localStorage.getItem(key)
  if (!id) { id = `ph-web-${uid.replace(/-/g, '').slice(0, 12)}-${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`; localStorage.setItem(key, id) }
  return id
}

/** Called after sign-in. On the phone: name this device after the user and record location, including with the screen off.
 *  In a web browser: the same, but only while the page is open (browsers do not allow background tracking). */
export async function startTracking(u: Profile) {
  user = u
  const consent = await hasConsent(u.id); useTracking.getState().setConsent(consent)
  try {
    let dev: string; let model: string
    if (isNative) { const id = (await Device.getId()).identifier; const info = await Device.getInfo(); dev = `ph-${id}`; model = [info.manufacturer, info.model].filter(Boolean).join(' ') || 'Android phone' }
    else { dev = webDeviceId(u.id); model = `Web browser (${(navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/?/) ?? ['browser'])[0].replace('/', '')})` }
    useTracking.setState({ deviceId: dev })
    if (useNet.getState().online) await supabase.rpc('phone_register', { p_device: dev, p_model: model, p_note: isNative ? '' : 'web' })
  } catch { /* retried at the next sign-in or app start */ }
  if (!consent || nativeOn || webWatch !== null) return
  useTracking.setState({ state: 'starting' })
  if (isNative) {
    try {
      let st = await TT.requestPermissions()
      if (!st.location) { useTracking.setState({ state: 'denied', phone: st }); return }
      // A fresh upload key for this phone, so the recording service can send points on its own. Needs a connection; without one it keeps the key it has.
      let key: string | undefined
      if (useNet.getState().online) { const r = await supabase.rpc('phone_issue_key', { p_device: useTracking.getState().deviceId }); if (!r.error && typeof r.data === 'string') key = r.data }
      st = await TT.start({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, device: useTracking.getState().deviceId, key, title: 'Tex-Trak is recording your location', text: 'Your team can see where work is happening. Sign out to stop.' })
      nativeOn = true; applyNative(st)
      if (!timer) timer = setInterval(() => void refreshNative(), 10000)
    } catch { useTracking.setState({ state: 'error' }) }
    return
  }
  if (!('geolocation' in navigator)) return useTracking.setState({ state: 'error' })
  webWatch = navigator.geolocation.watchPosition(
    (p) => { useTracking.setState({ state: 'on' }); void onPoint({ latitude: p.coords.latitude, longitude: p.coords.longitude, speed: p.coords.speed, bearing: p.coords.heading, altitude: p.coords.altitude, accuracy: p.coords.accuracy, time: p.timestamp }) },
    (e) => useTracking.setState({ state: e.code === 1 ? 'denied' : 'error' }), { enableHighAccuracy: true, maximumAge: 20000, timeout: 30000 })
  timer = setInterval(() => void flushPoints(), 45000)
}

export async function stopTracking() {
  if (isNative) {
    try { const dev = useTracking.getState().deviceId; if (dev && useNet.getState().online) await supabase.rpc('phone_revoke_key', { p_device: dev }) } catch { /* the key also stops working when the phone is switched off */ }
    try { await TT.stop() } catch { /* already stopped */ }
    nativeOn = false
  }
  if (webWatch !== null) navigator.geolocation.clearWatch(webWatch); webWatch = null
  if (timer) clearInterval(timer); timer = null
  if (!isNative) {
    await flushPoints()
    // leave the live map as soon as this person signs out
    try { const dev = useTracking.getState().deviceId; if (dev && useNet.getState().online) await supabase.rpc('phone_stop', { p_device: dev }) } catch { /* it also drops off the map when no new points arrive */ }
  }
  user = null; useTracking.setState({ state: 'off', phone: null, queued: 0 })
}
export const openLocationSettings = () => { try { void TT.openSettings() } catch { /* not available */ } }

function applyNative(st: NativeState) {
  useTracking.setState({ phone: st, queued: st.queued, lastPoint: st.lastPoint, state: !st.location ? 'denied' : st.running ? 'on' : 'error' })
}
/** Read the recording service's state (permissions, whether it is running, how many points wait to send). */
export async function refreshNative() {
  if (!isNative) return
  try { const st = await TT.status(); applyNative(st); if (user && useTracking.getState().consent && st.location && !st.running && Date.now() - lastRestart > 60000) { lastRestart = Date.now(); nativeOn = false; void startTracking(user) } } catch { /* plugin not available */ }
}
/** The three things Android needs for recording that carries on in the background. Each opens the phone's own screen. */
export const askLocationAllTheTime = async () => { try { applyNative(await TT.requestBackground()) } catch { /* needs location first */ } }
export const askBatteryFree = async () => { try { applyNative(await TT.requestBatteryFree()) } catch { /* not available */ } }

// If Android closed the recording while the app was away, start it again as soon as the app is opened.
if (isNative) void CapApp.addListener('appStateChange', (st) => { if (st.isActive && user) void refreshNative() })
