import { useState } from 'react'
import { Map as MapIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth, type Org, type Profile } from '../lib/auth'
import { toast } from '../lib/toast'

/** A plain on/off switch. */
function Toggle({ on, label, disabled, onClick }: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick} className="flex min-h-[44px] shrink-0 items-center gap-2 disabled:opacity-45">
      <span className={`relative h-7 w-12 rounded-full transition ${on ? 'bg-emerald-600' : 'bg-stone-300'}`}><i className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></span>
      <span className={`w-[52px] text-left text-[13.5px] font-bold ${on ? 'text-emerald-700' : 'text-stone-500'}`}>{on ? 'Shown' : 'Hidden'}</span>
    </button>)
}
const useSave = () => {
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<string | null>, done: string) => {
    setBusy(true); const error = await work(); await useAuth.getState().refresh(); setBusy(false)
    if (error) toast.error(error); else toast.ok(done)
  }
  return { busy, run }
}
const setMap = async (args: Record<string, unknown>) => (await supabase.rpc('set_live_map', args)).error?.message ?? null

/** Super Admin: the Live map for everyone in one client. */
export function ClientMapSwitch({ o }: { o: Org }) {
  const { busy, run } = useSave(); const api = useAuth((s) => s.api); const has = o.features.includes('map'); const on = has && !o.hide_live_map
  const flip = () => void run(async () => {
    if (!on && !has) { const r = await api('update_org', { id: o.id, features: [...o.features, 'map'] }); if (r.error) return r.error }
    return setMap({ p_org: o.id, p_show: !on })
  }, on ? `Live map is now hidden for everyone in ${o.name}.` : `Live map is now shown to ${o.name}.`)
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-stone-50 px-4 py-2.5"><MapIcon size={18} className="shrink-0 text-stone-500" />
      <div className="min-w-[10rem] flex-1"><div className="text-[14.5px] font-bold text-stone-900">Live map</div><div className="text-[12.5px] text-stone-500">{on ? 'People with access can open it.' : 'Nobody in this client sees it. Their other access does not change.'}</div></div>
      <Toggle on={on} disabled={busy} label={`Live map for ${o.name}`} onClick={flip} /></div>)
}

/** The Live map for one account. The Super Admin can change any account; a client administrator can change their staff. */
export function PersonMapSwitch({ p, org }: { p: Profile; org: Org }) {
  const { busy, run } = useSave(); const api = useAuth((s) => s.api)
  const orgHas = org.features.includes('map'); const has = orgHas && (p.role === 'org_admin' || p.features.includes('map')); const on = has && !org.hide_live_map && !p.hide_live_map
  const why = !orgHas ? `${org.name} does not have the Live map.` : org.hide_live_map ? `Hidden for everyone in ${org.name}.` : ''
  const flip = () => void run(async () => {
    if (!on && !has) { const r = await api('update_user', { id: p.id, features: [...p.features, 'map'] }); if (r.error) return r.error }
    return setMap({ p_user: p.id, p_show: !on })
  }, on ? `Live map is now hidden for ${p.full_name}.` : `Live map is now shown to ${p.full_name}.`)
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3"><span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-stone-600"><MapIcon size={15} />Live map</span>
      <Toggle on={on} disabled={busy || !orgHas || !!org.hide_live_map} label={`Live map for ${p.full_name}`} onClick={flip} />
      {why && <span className="text-[12.5px] text-stone-400">{why}</span>}</div>)
}
