import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { btnPrimary, Notice } from '../qr/ui'

export interface Hosp { id: string; name: string }
export interface Access { shipments: boolean; dashboard: boolean; ids: string[] }

/** What a customer may use: the deliveries booked to them, a read-only dashboard of chosen hospitals, or both. */
export function AccessPicker({ value, onChange, hospitals }: { value: Access; onChange: (a: Access) => void; hospitals: Hosp[] }) {
  const box = 'flex min-h-[44px] items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 text-[14.5px] font-semibold text-stone-800'
  const flip = (id: string) => onChange({ ...value, ids: value.ids.includes(id) ? value.ids.filter((x) => x !== id) : [...value.ids, id] })
  return (
    <div className="space-y-3">
      <div className="text-[14px] font-bold text-stone-800">What can this customer use?</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={box}><input type="checkbox" checked={value.shipments} onChange={() => onChange({ ...value, shipments: !value.shipments })} className="h-5 w-5" /><span>Shipments<span className="block text-[12.5px] font-normal text-stone-500">See and accept deliveries booked to them</span></span></label>
        <label className={box}><input type="checkbox" checked={value.dashboard} onChange={() => onChange({ ...value, dashboard: !value.dashboard })} className="h-5 w-5" /><span>Hospital dashboard<span className="block text-[12.5px] font-normal text-stone-500">Read-only view of hospitals you choose</span></span></label>
      </div>
      {value.dashboard && <div className="space-y-2">
        <div className="text-[13px] text-stone-500">Hospitals they can see. Read only: totals, wards and what is due. They cannot scan, change anything or see your other locations.</div>
        {hospitals.length === 0 && <p className="text-[13.5px] text-stone-500">No hospitals yet. Add them under Curtains → Locations, then come back here.</p>}
        <div className="grid gap-2 sm:grid-cols-2">{hospitals.map((h) => <label key={h.id} className={box}><input type="checkbox" checked={value.ids.includes(h.id)} onChange={() => flip(h.id)} className="h-5 w-5" />{h.name}</label>)}</div></div>}
    </div>)
}

/** The client's own hospitals, for the tick-list. */
export function useHospitals(orgId: string) {
  const [list, setList] = useState<Hosp[]>([])
  useEffect(() => { void supabase.from('qr_hospitals').select('id,name').eq('org_id', orgId).order('name').then((r) => setList((r.data ?? []) as Hosp[])) }, [orgId])
  return list
}

/** Change what an existing customer can use. */
export function CustomerAccess({ customerId }: { customerId: string }) {
  const [a, setA] = useState<Access | null>(null); const [hosp, setHosp] = useState<Hosp[]>([]); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  useEffect(() => { void (async () => {
    const r = await supabase.rpc('customer_access_get', { p_customer: customerId }); if (r.error) return setMsg({ k: 'error', t: r.error.message })
    const hs = (r.data.hospitals ?? []) as (Hosp & { on: boolean })[]; setHosp(hs.map(({ id, name }) => ({ id, name }))); setA({ shipments: r.data.shipments, dashboard: r.data.dashboard, ids: hs.filter((h) => h.on).map((h) => h.id) })
  })() }, [customerId])
  const save = async () => { if (!a) return; if (!a.shipments && !a.dashboard) return setMsg({ k: 'error', t: 'Choose at least one thing the customer can use.' }); setBusy(true); const r = await supabase.rpc('customer_access_set', { p_customer: customerId, p_shipments: a.shipments, p_dashboard: a.dashboard, p_hospitals: a.ids }); setBusy(false); setMsg(r.error ? { k: 'error', t: r.error.message } : { k: 'ok', t: 'Saved. They see the change the next time they open Tex-Trak.' }) }
  return (
    <div className="mt-4 space-y-3 rounded-2xl bg-stone-50 p-4">
      {!a && !msg && <p className="text-[13.5px] text-stone-400">Loading…</p>}
      {a && <AccessPicker value={a} onChange={setA} hospitals={hosp} />}
      {msg && <Notice kind={msg.k} onClose={() => setMsg(null)}>{msg.t}</Notice>}
      {a && <div className="flex gap-2"><button disabled={busy} onClick={() => void save()} className={btnPrimary}>{busy ? 'Saving…' : 'Save'}</button></div>}
    </div>)
}
