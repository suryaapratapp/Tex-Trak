import { useAuth } from './auth'
import { go, useStore } from '../store'

/** The types a client administrator may mark. Ports and incinerators raise restricted-area alerts for everyone, so only the Super Admin adds those. */
export const CLIENT_SITE_KINDS = ['hospital', 'facility', 'customer', 'community', 'hub', 'decon', 'recycler'] as const

/** The client whose sites this person may add and change, or null. The database checks the same thing again. */
export function useSiteOrg(): string | null {
  const user = useAuth((s) => s.user); const orgs = useAuth((s) => s.orgs); const role = useStore((s) => s.role)
  if (!user || user.role === 'staff') return null
  const id = user.role === 'superadmin' ? (role === 'superadmin' ? null : role) : user.org_id
  const org = orgs.find((o) => o.id === id)
  return org && org.kind !== 'customer' ? org.id : null
}

/** Opens the dashboard of one location. */
export function openPlace(p: { site: string } | { hospital: string }) {
  const key = 'site' in p ? `s:${p.site}` : `h:${p.hospital}`
  try { sessionStorage.setItem('tt-place', key) } catch { /* private mode */ }
  useStore.getState().set({ selPlace: key }); go('place')
}
