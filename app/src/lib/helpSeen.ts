import { create } from 'zustand'
import { supabase } from './supabase'
import type { Profile } from './auth'
import { useNet } from './offline'

/** Whether this person has opened "Help and training". A new account is steered there until they do.
 *  It is remembered on this device and in the account itself, so signing in on another device does not start over. */
const NEW_FOR_DAYS = 30
const key = (uid: string) => `help-seen:${uid}`
const local = (uid: string) => { try { return localStorage.getItem(key(uid)) === '1' } catch { return false } }
interface H { welcome: boolean; check: (u: Profile) => Promise<void>; clear: () => void }
export const useHelpSeen = create<H>((set) => ({
  welcome: false,
  clear: () => set({ welcome: false }),
  check: async (u) => {
    if (u.role === 'superadmin' || local(u.id)) return set({ welcome: false })
    try {
      const { data } = await supabase.auth.getSession(); const au = data.session?.user
      if (!au || au.id !== u.id) return
      const made = Date.parse(au.created_at); const isNew = Number.isFinite(made) && Date.now() - made < NEW_FOR_DAYS * 86400e3
      set({ welcome: isNew && au.user_metadata?.help_seen !== true })
    } catch { /* leave it off if the account cannot be read */ }
  },
}))
export async function markHelpSeen(uid: string) {
  try { localStorage.setItem(key(uid), '1') } catch { /* ignore */ }
  if (!useHelpSeen.getState().welcome) return
  useHelpSeen.getState().clear()
  if (useNet.getState().online) { try { await supabase.auth.updateUser({ data: { help_seen: true } }) } catch { /* the device remembers it anyway */ } }
}
