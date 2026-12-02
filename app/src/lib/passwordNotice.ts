import { create } from 'zustand'
import { supabase } from './supabase'
import type { Attn } from './liveAttention'
import type { Profile } from './auth'

/** An account made by an administrator starts with a password the administrator chose. Until its owner changes it,
 *  an alert says so, with a link to the change-password form. Only accounts made in the last 30 days are asked. */
const FOR_DAYS = 30
const key = (uid: string) => `pw-changed:${uid}`
const local = (uid: string) => { try { return localStorage.getItem(key(uid)) === '1' } catch { return false } }
interface P { needed: boolean; check: (u: Profile, customer: boolean) => Promise<void>; changed: (uid: string) => void }
export const usePasswordNotice = create<P>((set) => ({
  needed: false,
  changed: (uid) => { try { localStorage.setItem(key(uid), '1') } catch { /* ignore */ } set({ needed: false }) },
  check: async (u, customer) => {
    if (u.role === 'superadmin' || customer || local(u.id)) return set({ needed: false })
    try {
      const { data } = await supabase.auth.getSession(); const au = data.session?.user; if (!au || au.id !== u.id) return
      const made = Date.parse(au.created_at)
      set({ needed: Number.isFinite(made) && Date.now() - made < FOR_DAYS * 86400e3 && au.user_metadata?.password_changed !== true })
    } catch { /* leave it off */ }
  },
}))
export const passwordAlert: Attn = { id: 'change-password', tone: 'warn', title: 'Change your password', body: 'Your administrator chose the password you signed in with, so they know it. Choose your own password now so only you can sign in to this account.', page: 'account' }
