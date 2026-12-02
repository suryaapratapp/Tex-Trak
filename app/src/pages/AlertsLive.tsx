import { useCallback, useEffect, useMemo, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { useNet } from '../lib/offline'
import { isDueSoon, isOverdue, useQr } from '../qr/store'
import { RefreshCw } from 'lucide-react'
import { Card, Chip, Page } from '../components/ui'
import { useAuth } from '../lib/auth'
import { go, useStore } from '../store'
import { loadAttention, useAttention, type Attn } from '../lib/liveAttention'
import { ago } from '../lib/status'
import { passwordAlert, usePasswordNotice } from '../lib/passwordNotice'

const TONE = { bad: 'red', warn: 'amber', info: 'blue' } as const
const LABEL = { bad: 'Urgent', warn: 'Check', info: 'For information' } as const

/** Alerts worked out from real devices, items and shipments. Each one disappears by itself when the cause is fixed. */
export default function AlertsLive() {
  const isSuper = useAuth((s) => s.user?.role === 'superadmin'); const [rows, setRows] = useState<Attn[]>([]); const [loaded, setLoaded] = useState(false)
  const pwNeeded = usePasswordNotice((p) => p.needed)
  const online = useNet((n) => n.online); const role = useStore((s) => s.role); const products = useQr((s) => s.products)
  // with no connection: the curtain alerts that can be worked out from the list this phone last downloaded
  const local = useMemo<Attn[]>(() => { const all = Object.values(products); const late = all.filter(isOverdue).length; const soon = all.filter(isDueSoon).length; return [...(late ? [{ id: 'curtains-overdue', tone: 'bad' as const, title: `${late} curtain${late === 1 ? ' is' : 's are'} overdue for changing`, body: 'From the list last downloaded on this phone.', page: 'qrdash' }] : []), ...(soon ? [{ id: 'curtains-soon', tone: 'warn' as const, title: `${soon} curtain${soon === 1 ? ' is' : 's are'} due for changing within 2 days`, body: 'From the list last downloaded on this phone.', page: 'qrdash' }] : [])] }, [products])
  useEffect(() => { if (!online && !isSuper && role) void useQr.getState().load(role) }, [online, isSuper, role])
  const load = useCallback(async () => { if (!useNet.getState().online) { setLoaded(true); return } try { setRows(await loadAttention(isSuper)); void useAttention.getState().refresh(isSuper) } catch { /* offline: keep what is shown */ } setLoaded(true) }, [isSuper])
  useEffect(() => { void load(); const id = setInterval(() => void load(), 30000); return () => clearInterval(id) }, [load])
  const shown = [...(pwNeeded ? [passwordAlert] : []), ...(online ? rows : local)]
  return (
    <Page title="Alerts" sub="Offline devices, missing items, shipment problems and restricted-site entries. They clear themselves once fixed." right={<button onClick={() => void load()} className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-4 py-2 text-[13.5px] font-semibold text-stone-700 hover:bg-stone-50"><RefreshCw size={15} /> Refresh</button>}>
      {!online && <div className="mb-3 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14.5px] font-semibold text-amber-900"><WifiOff size={19} className="mt-0.5 shrink-0" /><span>You are offline. Device, shipment and reader alerts need a connection. Curtain alerts below come from the list last downloaded on this phone.</span></div>}
      <Card>{!loaded ? <div className="p-10 text-center text-stone-400">Checking…</div> : shown.length === 0 ? <div className="p-10 text-center text-[15px] text-stone-500">{online ? 'No alerts. Everything that is being tracked is behaving normally.' : 'No curtain alerts in the last downloaded list.'}</div> :
        <ul className="divide-y divide-stone-100">{shown.map((a) => <li key={a.id} className="flex flex-wrap items-start gap-4 px-6 py-4"><Chip tone={TONE[a.tone]}>{LABEL[a.tone]}</Chip><div className="min-w-0 flex-1"><div className="text-[15px] font-semibold text-stone-900">{a.title}</div><div className="mt-0.5 text-[14px] text-stone-500">{a.body}{a.at ? ` · ${ago(a.at)}` : ''}</div></div>{a.page && <button onClick={() => { go(a.page!); if (a.id === 'change-password') setTimeout(() => document.getElementById('change-password')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150) }} title={a.id === 'change-password' ? 'Go to the change-password form' : 'Open the page this alert is about'} className={a.id === 'change-password' ? 'rounded-full bg-cyan-600 px-4 py-1.5 text-[13px] font-bold text-white hover:bg-cyan-700' : 'rounded-full bg-stone-100 px-4 py-1.5 text-[13px] font-semibold text-stone-700 hover:bg-stone-200'}>{a.id === 'change-password' ? 'Change password' : 'Open'}</button>}</li>)}</ul>}</Card>
    </Page>)
}
