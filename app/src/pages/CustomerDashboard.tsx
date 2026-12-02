import { useEffect, useState } from 'react'
import { Page } from '../components/ui'
import { Section } from '../qr/ui'
import { supabase } from '../lib/supabase'
import { isNetworkError } from '../lib/offline'
import { toProduct, type Hist, type Product } from '../qr/store'
import Reports, { type ReportData } from '../qr/Reports'

interface Ward { floor: string; ward: string; bays: number; hanging: number; overdue: number }
interface Due { code: string; type: string; floor: string | null; ward: string | null; bay: string | null; due_at: string }
interface Hosp { id: string; name: string; bays: number; hanging: number; overdue: number; due_soon: number; wards: Ward[]; due: Due[] }
const when = (iso: string) => { const d = Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000); return d < 0 ? `${-d} day${d === -1 ? '' : 's'} overdue` : d === 0 ? 'Due today' : `Due in ${d} day${d === 1 ? '' : 's'}` }

/** A customer's read-only view of the hospitals their supplier has shared with them. */
export default function CustomerDashboard() {
  const [data, setData] = useState<{ customer: string; hospitals: Hosp[] } | null>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'overview' | 'reports'>('overview'); const [rep, setRep] = useState<ReportData | null>(null)
  useEffect(() => { void (async () => { const r = await supabase.rpc('customer_dashboard'); if (r.error) setErr(isNetworkError(r.error) ? 'You are offline. Connect to see your dashboard.' : r.error.message); else setData(r.data) })() }, [])
  // the reports load when first opened
  useEffect(() => { if (tab !== 'reports' || rep) return; void (async () => {
    const r = await supabase.rpc('customer_report_data'); if (r.error) return setErr(isNetworkError(r.error) ? 'You are offline. Connect to see your reports.' : r.error.message)
    const d = r.data as { hospitals: { id: string; name: string; code: string }[]; locs: { id: string; hospital_id: string; floor: string; ward: string; bay: string; slots: number | null }[]; products: Record<string, unknown>[]; history: { id: number; created_at: string; type: Hist['type']; code: string; hospital_id: string | null; where_text: string | null; reason: Hist['reason'] | null }[] }
    const products: Record<string, Product> = {}; for (const p of d.products) { const x = toProduct(p); products[x.code] = x }
    setRep({ hospitals: d.hospitals, locs: d.locs.map((l) => ({ id: l.id, hospitalId: l.hospital_id, floor: l.floor, ward: l.ward, bay: l.bay, slots: l.slots ?? 1 })), products,
      history: d.history.map((h) => ({ id: h.id, ts: new Date(h.created_at).getTime(), type: h.type, code: h.code, hospitalId: h.hospital_id ?? undefined, where: h.where_text ?? undefined, reason: h.reason ?? undefined, by: '' })) })
  })() }, [tab, rep])
  return (
    <Page title="Hospital dashboard" sub="Curtains at the hospitals shared with you">
      <div className="space-y-5">
        {data && data.hospitals.length > 0 && <div className="flex gap-1.5" role="tablist" aria-label="Dashboard">{([['overview', 'Overview'], ['reports', 'Reports']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] rounded-xl border px-5 text-[14.5px] font-bold ${tab === k ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-stone-200 bg-white text-stone-700'}`}>{l}</button>)}</div>}
        {tab === 'reports' && !err && (rep ? <Reports data={rep} /> : <p className="text-[14.5px] text-stone-400">Loading…</p>)}
        {err && <p className="rounded-2xl bg-rose-50 p-4 text-[14.5px] font-medium text-rose-700">{err}</p>}
        {!err && !data && <p className="text-[14.5px] text-stone-400">Loading…</p>}
        {tab === 'overview' && data && data.hospitals.length === 0 && <Section title="Nothing shared yet"><p className="text-[14.5px] text-stone-500">The company that supplies you has not shared a hospital with you yet. Ask them to share one.</p></Section>}
        {tab === 'overview' && data?.hospitals.map((h) => (
          <Section key={h.id} title={h.name} sub={`${h.bays} bay${h.bays === 1 ? '' : 's'} · read only`}>
            <div className="grid grid-cols-3 gap-3">{([['Hanging now', h.hanging, 'text-stone-900'], ['Overdue', h.overdue, h.overdue ? 'text-rose-600' : 'text-stone-900'], ['Due within 2 days', h.due_soon, h.due_soon ? 'text-amber-600' : 'text-stone-900']] as const).map(([l, n, c]) => <div key={l} className="card p-4"><div className={`text-[28px] font-extrabold leading-none ${c}`}>{n}</div><div className="mt-2 text-[13.5px] font-bold text-stone-700">{l}</div></div>)}</div>
            <h3 className="mb-2 mt-5 text-[13px] font-bold uppercase tracking-wider text-stone-400">Wards</h3>
            <ul className="divide-y divide-stone-100">{h.wards.map((w) => <li key={`${w.floor}|${w.ward}`} className="flex items-center gap-3 py-2.5 text-[14.5px]"><span className="min-w-0 flex-1"><b className="text-stone-900">{w.ward}</b> <span className="text-stone-500">· {w.floor}</span></span><span className="text-stone-600">{w.hanging} of {w.bays} bays</span>{w.overdue > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[12.5px] font-bold text-rose-700">{w.overdue} overdue</span>}</li>)}{h.wards.length === 0 && <li className="py-3 text-[14px] text-stone-400">No wards set up yet.</li>}</ul>
            {h.due.length > 0 && <><h3 className="mb-2 mt-5 text-[13px] font-bold uppercase tracking-wider text-stone-400">Due or overdue</h3>
              <ul className="divide-y divide-stone-100">{h.due.map((d) => <li key={d.code} className="flex items-center gap-3 py-2.5 text-[14.5px]"><span className="min-w-0 flex-1"><b className="mono">{d.code}</b> <span className="text-stone-500">· {d.type}{d.ward ? ` · ${d.ward}${d.bay ? `, ${d.bay}` : ''}` : ''}</span></span><span className={`text-[13px] font-bold ${new Date(d.due_at).getTime() < Date.now() ? 'text-rose-600' : 'text-amber-700'}`}>{when(d.due_at)}</span></li>)}</ul></>}
          </Section>))}
      </div></Page>)
}
