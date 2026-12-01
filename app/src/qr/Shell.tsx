import type { ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { go, useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { useQr, useQrLoad, useQrOrg } from './store'

const JOBS: [string, string][] = [['qrinstall', 'Hang'], ['qrtakedown', 'Take down'], ['qrlocations', 'Ward chart'], ['qrregister', 'Register']]
/** One tap between the everyday curtain jobs. */
function CurtainTabs() {
  const page = useStore((s) => s.page); const role = useStore((s) => s.role); const mine = JOBS.filter(([id]) => hasFeature(role, id))
  if (mine.length < 2) return null
  return (
    <nav aria-label="Curtain jobs" className="curtain-tabs sticky top-0 z-20 mx-auto w-full max-w-[1100px] px-3 py-2 sm:px-8">
      <div className="flex gap-1 rounded-2xl bg-stone-200/90 p-1 backdrop-blur">{mine.map(([id, label]) => <button key={id} onClick={() => go(id)} aria-current={page === id ? 'page' : undefined} className={`min-h-[44px] min-w-0 flex-1 whitespace-nowrap rounded-xl px-0.5 text-[13px] font-bold sm:text-[15px] ${page === id ? 'bg-white text-stone-900 shadow' : 'text-stone-600'}`}>{label}</button>)}</div>
    </nav>)
}

/** Loads the shared curtain data for the page, and lets Super Admin choose which client's data to look at. */
export function QrShell({ children }: { children: ReactNode }) {
  useQrLoad(); const org = useQrOrg(); const { loaded, error, org: loadedOrg } = useQr(); const user = useAuth((s) => s.user); const orgs = useAuth((s) => s.orgs); const role = useStore((s) => s.role); const set = useStore((s) => s.set)
  const ready = loaded && loadedOrg === org
  return (
    <>
      {user?.role === 'superadmin' && role === 'superadmin' && <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-6 pt-5 sm:px-10"><span className="text-[13.5px] text-stone-500">Showing curtain data for</span><select value={org} onChange={(e) => set({ qrOrg: e.target.value })} className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-[14px] font-medium" aria-label="Client">{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>}
      <CurtainTabs />
      {error ? <div className="p-10 text-center text-[14.5px] text-rose-600">Could not load the data: {error}<div><button onClick={() => location.reload()} className="mt-4 min-h-[48px] rounded-2xl bg-cyan-600 px-5 text-[15px] font-bold text-white">Refresh the page</button></div></div> : ready ? children : <div className="p-10 text-center text-[14.5px] text-stone-400">Loading…</div>}
    </>)
}
