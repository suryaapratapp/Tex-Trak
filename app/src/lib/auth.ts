import { create } from 'zustand'
import { SUPABASE_URL, supabase } from './supabase'
import { useStore } from '../store'
import { isNetworkError, isNative, kvDel, kvGet, kvSet } from './offline'
import { startTracking, stopTracking } from '../native/tracking'
import { usePasswordNotice } from './passwordNotice'
import { checkSession, onAuthDoubt, SIGNED_OUT_NOTICE } from './sessionGuard'

export type AccountRole = 'superadmin' | 'org_admin' | 'staff'
export interface Org { id: string; name: string; tagline: string; color: string; features: string[]; active: boolean; off_reason?: string; kind?: 'client' | 'customer'; owner_org?: string | null; hide_live_map?: boolean }
export interface Profile { id: string; username: string; full_name: string; org_id: string | null; role: AccountRole; features: string[]; active: boolean; hide_live_map?: boolean }
export const ROLE_LABEL: Record<AccountRole, string> = { superadmin: 'Super Admin', org_admin: 'Client admin', staff: 'Staff' }
export const orgOffMessage = (o: { name?: string; off_reason?: string } | undefined) => `Access for ${o?.name ?? 'your organisation'} has been switched off by Tex-Trak${o?.off_reason?.trim() ? `. Reason: ${o.off_reason.trim()}` : ''}. Please contact your administrator, or surya@circai.co.uk.`
export const ACCOUNT_OFF = 'Your account has been switched off by your administrator. Please contact them, or surya@circai.co.uk.'
const emailOf = (u: string) => `${u.trim().toLowerCase()}@textrak.local`
/** Ends this device's sign-in only. The library's own default ends every session on the account, which signs out
 *  everyone else who shares the same username and password. */
const endThisSession = () => supabase.auth.signOut({ scope: 'local' })
let leaving = false // true while the app itself is signing out, so that is not reported as being signed out
let checking: Promise<void> | null = null; let checkedAt = 0

interface A {
  ready: boolean; user: Profile | null; orgs: Org[]; people: Profile[]; notice: string
  checkAccess: () => Promise<void>
  /** Checks the sign-in with the server and, if it has ended, goes to the sign-in page with an explanation. */
  verifySession: () => Promise<void>
  init: () => Promise<void>; signIn: (u: string, p: string) => Promise<string | null>; signOut: () => Promise<void>; signOutEverywhere: () => Promise<string | null>; refresh: () => Promise<void>
  api: (action: string, body: Record<string, unknown>) => Promise<{ error?: string; [k: string]: unknown }>
  changePassword: (current: string, next: string) => Promise<string | null>
}
function applyRole(user: Profile) { const st = useStore.getState(); if (user.role !== 'superadmin') st.set({ role: user.org_id as string }); else if (!st.role) st.set({ role: 'superadmin' }) }
export const useAuth = create<A>((set, get) => ({
  ready: false, user: null, orgs: [], people: [], notice: '',
  verifySession: () => {
    if (checking) return checking
    if (!get().user || leaving || Date.now() - checkedAt < 4000) return Promise.resolve()
    checking = (async () => {
      const state = await checkSession(supabase.auth, navigator.onLine).catch(() => 'unknown' as const); checkedAt = Date.now()
      if (state !== 'ended' || !get().user) return
      leaving = true
      try { await stopTracking(); await endThisSession(); await kvDel('auth-cache') } finally { leaving = false }
      set({ user: null, orgs: [], people: [], ready: true, notice: SIGNED_OUT_NOTICE }); useStore.getState().set({ role: 'superadmin' })
    })().finally(() => { checking = null })
    return checking
  },
  checkAccess: async () => {
    if (!get().user) return
    await get().verifySession()
    const u = get().user; if (!u || u.role === 'superadmin') return
    const [{ data: me, error: e1 }, { data: org, error: e2 }] = await Promise.all([supabase.from('profiles').select('active,features,hide_live_map').eq('id', u.id).maybeSingle(), supabase.from('orgs').select('name,active,off_reason,features,hide_live_map').eq('id', u.org_id ?? '').maybeSingle()])
    if (e1 || e2) return // offline or a hiccup: keep working, check again later
    const msg = !me || !me.active ? ACCOUNT_OFF : org && !org.active ? orgOffMessage(org) : ''
    if (msg) { await get().signOut(); set({ notice: msg }); return }
    // access can change while the app is open, for example the Live map being hidden: apply it without a reload
    const now = get(); const mine = now.orgs.find((o) => o.id === u.org_id); if (!me || !org || !now.user || !mine) return
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
    if (same([now.user.features, !!now.user.hide_live_map, mine.features, !!mine.hide_live_map], [me.features, !!me.hide_live_map, org.features, !!org.hide_live_map])) return
    const user = { ...now.user, features: me.features, hide_live_map: me.hide_live_map }; const orgs = now.orgs.map((o) => (o.id === mine.id ? { ...o, features: org.features, hide_live_map: org.hide_live_map } : o))
    set({ user, orgs }); void kvSet('auth-cache', { user, orgs })
  },
  refresh: async () => {
    const hasToken = !!Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
    const { data: s, error: se } = await supabase.auth.getSession(); const uid = s.session?.user.id
    const cached = await kvGet<{ user: Profile; orgs: Org[] }>('auth-cache')
    // No connection: a phone that signed in before stays signed in, using what it saved.
    const offline = !navigator.onLine || (!!se && (isNetworkError(se) || se.name === 'AuthRetryableFetchError'))
    if ((!uid || se) && offline && cached && hasToken) { set({ user: cached.user, orgs: cached.orgs, people: [], ready: true }); applyRole(cached.user); return }
    if (!uid) {
      if (cached) await kvDel('auth-cache') // this device was signed in, and no longer is
      set({ user: null, orgs: [], people: [], ready: true, ...(cached ? { notice: SIGNED_OUT_NOTICE } : {}) }); return }
    const { data: me, error: me_e } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    if (me_e && isNetworkError(me_e) && cached?.user.id === uid) { set({ user: cached.user, orgs: cached.orgs, people: [], ready: true }); applyRole(cached.user); return }
    if (!me && me_e) { // the server refused or could not answer: find out whether the sign-in has ended
      const state = await checkSession(supabase.auth, navigator.onLine).catch(() => 'unknown' as const)
      if (state !== 'ended' && cached?.user.id === uid) { set({ user: cached.user, orgs: cached.orgs, people: [], ready: true }); applyRole(cached.user); return }
      leaving = true; try { await endThisSession(); await kvDel('auth-cache') } finally { leaving = false }
      set({ user: null, orgs: [], people: [], ready: true, notice: SIGNED_OUT_NOTICE }); return }
    if (!me || !me.active) { await endThisSession(); await kvDel('auth-cache'); set({ user: null, orgs: [], people: [], ready: true, notice: ACCOUNT_OFF }); return }
    const [{ data: orgs }, { data: people }] = await Promise.all([supabase.from('orgs').select('*').order('name'), supabase.from('profiles').select('*').order('full_name')])
    const myOrg = (orgs ?? []).find((o) => o.id === me.org_id) as Org | undefined
    if (me.role !== 'superadmin' && !myOrg?.active) { await stopTracking(); await endThisSession(); await kvDel('auth-cache'); set({ user: null, orgs: [], people: [], ready: true, notice: orgOffMessage(myOrg) }); return }
    const user = me as Profile; set({ user, orgs: (orgs ?? []) as Org[], people: (people ?? []) as Profile[], ready: true })
    void kvSet('auth-cache', { user, orgs: orgs ?? [] }); applyRole(user)
    if (myOrg?.kind !== 'customer') void startTracking(user) // customers are never tracked
  },
  init: async () => {
    onAuthDoubt(() => void get().verifySession())
    await get().refresh()
    supabase.auth.onAuthStateChange((e) => {
      if (e !== 'SIGNED_OUT') return
      // the library dropped the sign-in by itself (for example the refresh token was refused)
      const unexpected = !leaving && !!get().user
      set({ user: null, orgs: [], people: [], ready: true, ...(unexpected ? { notice: SIGNED_OUT_NOTICE } : {}) })
      if (unexpected) void kvDel('auth-cache')
    })
  },
  signIn: async (u, p) => {
    const { error } = await supabase.auth.signInWithPassword({ email: emailOf(u), password: p })
    if (error) {
      if (/banned|disabled/i.test(error.message)) return ACCOUNT_OFF
      if (isNetworkError(error)) return 'Could not reach Tex-Trak. Check your internet connection and try again.'
      if (error.status === 429 || /rate limit|too many/i.test(error.message)) return 'Too many attempts. Wait a minute, then try again.'
      if (error.status && error.status >= 500) return 'Tex-Trak is having a problem right now. Please try again in a moment.'
      return 'Incorrect username or password.'
    }
    set({ notice: '' }); await get().refresh(); const user = get().user
    if (!user) { const n = get().notice; set({ notice: '' }); return n || ACCOUNT_OFF } // refresh explains why it refused
    useStore.getState().set({ page: 'command' }); location.hash = 'command'; return null
  },
  signOut: async () => { leaving = true; try { await stopTracking(); await endThisSession(); await kvDel('auth-cache') } finally { leaving = false } set({ user: null, orgs: [], people: [] }); useStore.getState().set({ role: 'superadmin' }) },
  signOutEverywhere: async () => { // for a lost phone, or someone who should no longer be signed in
    leaving = true
    const { error } = await supabase.auth.signOut({ scope: 'global' }).finally(() => { leaving = false })
    if (error) return isNetworkError(error) ? 'No connection. Try again when you are online.' : error.message
    await stopTracking(); await kvDel('auth-cache'); set({ user: null, orgs: [], people: [] }); useStore.getState().set({ role: 'superadmin' }); return null
  },
  api: async (action, body) => {
    const { data: s } = await supabase.auth.getSession()
    if (!s.session) return { error: 'You are not signed in. Sign in again, then try again.' }
    let r: Response
    try { r = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.session.access_token}` }, body: JSON.stringify({ action, ...body }) }) }
    catch { return { error: 'No connection. Account changes need an internet connection.' } }
    const text = await r.text(); let j: { error?: string } = {}
    try { j = JSON.parse(text) } catch { return { error: `The server sent an unexpected answer (${r.status}). Please try again, and tell surya@circai.co.uk if it keeps happening.` } }
    if (!r.ok && !j.error) j.error = `The server refused the request (${r.status}).`
    if (!j.error) await get().refresh(); return j
  },
  changePassword: async (current, next) => {
    const u = get().user; if (!u) return 'Sign in again.'; if (next.length < 8) return 'Use at least 8 characters.'
    const { error: e1 } = await supabase.auth.signInWithPassword({ email: emailOf(u.username), password: current }); if (e1) return 'Your current password is not right.'
    const { error } = await supabase.auth.updateUser({ password: next, data: { password_changed: true } }); if (!error) usePasswordNotice.getState().changed(u.id); return error ? error.message : null
  },
}))

export const orgInfo = (id: string) => { const o = useAuth.getState().orgs.find((x) => x.id === id); return { name: o?.name ?? id, tagline: o?.tagline ?? '', color: o?.color ?? '#5a46e0' } }
if (import.meta.env.DEV) (window as unknown as { __auth: typeof useAuth }).__auth = useAuth
