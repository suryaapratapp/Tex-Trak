import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { btnGhost, btnPrimary, Notice } from '../qr/ui'

interface H { id: string; name: string; on: boolean }
/** Choose which of the client's hospitals a customer can see on their own dashboard. */
export function CustomerHospitals({ customerId }: { customerId: string }) {
  const [list, setList] = useState<H[] | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  useEffect(() => { void (async () => { const r = await supabase.rpc('customer_hospital_list', { p_customer: customerId }); if (r.error) setMsg({ k: 'error', t: r.error.message }); setList((r.data ?? []) as H[]) })() }, [customerId])
  const flip = (id: string) => setList((l) => (l ?? []).map((h) => (h.id === id ? { ...h, on: !h.on } : h)))
  const save = async () => { setBusy(true); const r = await supabase.rpc('customer_hospital_set', { p_customer: customerId, p_hospitals: (list ?? []).filter((h) => h.on).map((h) => h.id) }); setBusy(false); setMsg(r.error ? { k: 'error', t: r.error.message } : { k: 'ok', t: (r.data?.count ?? 0) > 0 ? 'Saved. They see a read-only dashboard for these hospitals the next time they open Tex-Trak.' : 'Saved. They have no dashboard.' }) }
  return (
    <div className="mt-4 space-y-3 rounded-2xl bg-stone-50 p-4">
      <div className="text-[14px] font-bold text-stone-800">Hospitals this customer can see on their dashboard</div>
      <p className="text-[13px] text-stone-500">Read only: totals, wards and what is due. They cannot scan, change anything or see your other locations.</p>
      {!list && <p className="text-[13.5px] text-stone-400">Loading…</p>}
      {list && list.length === 0 && !msg && <p className="text-[13.5px] text-stone-500">Add hospitals under Curtains → Locations first.</p>}
      <div className="grid gap-2 sm:grid-cols-2">{(list ?? []).map((h) => <label key={h.id} className="flex min-h-[44px] items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 text-[14.5px] font-semibold text-stone-800"><input type="checkbox" checked={h.on} onChange={() => flip(h.id)} className="h-5 w-5" />{h.name}</label>)}</div>
      {msg && <Notice kind={msg.k} onClose={() => setMsg(null)}>{msg.t}</Notice>}
      {list && list.length > 0 && <div className="flex gap-2"><button disabled={busy} onClick={() => void save()} className={btnPrimary}>{busy ? 'Saving…' : 'Save'}</button><button onClick={() => setList((l) => (l ?? []).map((h) => ({ ...h, on: false })))} className={btnGhost}>Clear all</button></div>}
    </div>)
}
