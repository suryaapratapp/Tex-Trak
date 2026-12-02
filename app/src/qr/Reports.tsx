import { useMemo, useState } from 'react'
import { Page } from '../components/ui'
import { inputCls, Section, Field } from './ui'
import { daysLeft, fill, fmtDate, isDueSoon, isOverdue, REASONS, slotsOf, sortFloors, sortNames, useQr, type Hist, type Hospital, type Loc, type Product } from './store'
import { ExportButtons } from '../components/FileButtons'
import type { Cell } from '../lib/sheet'

const DAY = 86400000
const PERIODS: [string, number][] = [['Last 7 days', 7], ['Last 30 days', 30], ['Last 90 days', 90], ['Last 12 months', 365], ['All time', 99999]]
type Id = 'types' | 'activity' | 'attention' | 'reasons' | 'wards' | 'weekly' | 'stock' | 'life'
const REPORTS: { id: Id; label: string; help: string }[] = [
  { id: 'types', label: 'By product type', help: 'Stock, hanging, overdue, activity and how long each type hangs' },
  { id: 'activity', label: 'Hung and taken down', help: 'Every hang and take-down, newest first' },
  { id: 'attention', label: 'Overdue and due soon', help: 'Curtains that need changing, most overdue first' },
  { id: 'reasons', label: 'Take-down reasons', help: 'Why each product type came down' },
  { id: 'wards', label: 'Wards and bays', help: 'Places, hanging, free and overdue in every ward' },
  { id: 'weekly', label: 'Week by week', help: 'Curtains hung and taken down each week, by product type' },
  { id: 'stock', label: 'Stock in hand', help: 'Registered curtains not hanging yet, by type and batch' },
  { id: 'life', label: 'How long curtains hang', help: 'Average time hung against the planned change, by hospital and type' },
]
interface Out { head: string[]; rows: Cell[][]; cards: [string, string | number][]; note?: string }
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const typeOf = (products: Record<string, Product>, code: string) => products[code]?.type || 'Unknown'
const avg = (n: number[]) => (n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : null)

/** Each curtain's time on the wall: from the hang to the take-down that followed it. */
function lives(history: Hist[], products: Record<string, Product>) {
  const hung = new Map<string, Hist>(); const out: { code: string; type: string; hospitalId?: string; days: number; planned: number; ts: number }[] = []
  for (const h of [...history].sort((a, b) => a.ts - b.ts || a.id - b.id)) {
    if (h.type === 'installed') hung.set(h.code, h)
    else if (h.type === 'removed' && hung.has(h.code)) { const i = hung.get(h.code)!; hung.delete(h.code); out.push({ code: h.code, type: typeOf(products, h.code), hospitalId: i.hospitalId, days: (h.ts - i.ts) / DAY, planned: products[h.code]?.dueDays ?? 7, ts: h.ts }) }
  }
  return out
}

/** The data a report is made from. A customer is given only the hospitals shared with them. */
export interface ReportData { hospitals: Hospital[]; locs: Loc[]; products: Record<string, Product>; history: Hist[] }

export default function Reports({ data }: { data?: ReportData } = {}) {
  const live = useQr(); const st = data ?? live; const shared = !!data; const [id, setId] = useState<Id>('types'); const [days, setDays] = useState(90); const [site, setSite] = useState(''); const [type, setType] = useState(''); const [dir, setDir] = useState<'installed' | 'removed'>('installed')
  const types = useMemo(() => [...new Set(Object.values(st.products).map((p) => p.type || 'Unknown'))].sort(), [st.products])
  const hosp = (h?: string) => st.hospitals.find((x) => x.id === h)?.name ?? ''
  const since = Date.now() - days * DAY

  const base: Out = useMemo(() => {
    const prods = Object.values(st.products).filter((p) => (!type || (p.type || 'Unknown') === type) && (!site || p.place?.hospitalId === site || p.status !== 'in_use'))
    const inRange = (h: Hist) => h.ts >= since && (!site || h.hospitalId === site) && (!type || typeOf(st.products, h.code) === type)
    const hist = st.history.filter(inRange)
    const life = lives(st.history, st.products).filter((l) => l.ts >= since && (!site || l.hospitalId === site) && (!type || l.type === type))
    const shownTypes = (type ? [type] : types)

    if (id === 'types') {
      const rows = shownTypes.map((t) => {
        const ps = Object.values(st.products).filter((p) => (p.type || 'Unknown') === t && (!site || p.status !== 'in_use' || p.place?.hospitalId === site))
        const hanging = ps.filter((p) => p.status === 'in_use'); const l = life.filter((x) => x.type === t)
        return [t, ps.length, ps.filter((p) => p.status === 'registered').length, hanging.length, hanging.filter(isDueSoon).length, hanging.filter(isOverdue).length, hist.filter((h) => h.type === 'installed' && typeOf(st.products, h.code) === t).length, hist.filter((h) => h.type === 'removed' && typeOf(st.products, h.code) === t).length, avg(l.map((x) => x.days)) ?? '–', pct(l.filter((x) => x.days <= x.planned + 0.5).length, l.length)] as Cell[]
      })
      const tot = (i: number) => rows.reduce((a, r) => a + (Number(r[i]) || 0), 0)
      return { head: ['Product type', 'Registered', 'In stock', 'Hanging', 'Due soon', 'Overdue', 'Hung in period', 'Taken down in period', 'Avg days hung', 'Changed on time'], rows, cards: [['Product types', rows.length], ['Hanging now', tot(3)], ['Overdue', tot(5)], ['In stock', tot(2)]], note: 'Changed on time counts curtains taken down within their planned days, for take-downs in the period.' }
    }
    if (id === 'activity') {
      const rows = hist.filter((h) => h.type === dir).map((h) => [fmtDate(h.ts), h.code, typeOf(st.products, h.code), hosp(h.hospitalId), h.where ?? '', ...(dir === 'removed' ? [REASONS.find((r) => r.value === h.reason)?.label ?? '', h.notes ?? ''] : [])] as Cell[])
      return { head: ['Date', 'Code', 'Product type', 'Hospital', 'Where', ...(dir === 'removed' ? ['Reason', 'Note'] : [])], rows, cards: [[dir === 'installed' ? 'Hung' : 'Taken down', rows.length], ...(dir === 'removed' ? REASONS.map((r) => [r.label, hist.filter((h) => h.type === 'removed' && h.reason === r.value).length] as [string, number]) : [])] }
    }
    if (id === 'attention') {
      const rows = prods.filter((p) => p.status === 'in_use' && (isOverdue(p) || isDueSoon(p))).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0)).map((p) => { const d = daysLeft(p) ?? 0; return [p.code, p.type || 'Unknown', hosp(p.place?.hospitalId), [p.place?.floor, p.place?.ward, p.place?.bay].filter(Boolean).join(' · '), p.installedAt ? fmtDate(p.installedAt) : '', p.dueAt ? fmtDate(p.dueAt) : '', d < 0 ? 'Overdue' : 'Due soon', d < 0 ? `${-d} day${d === -1 ? '' : 's'} over` : d === 0 ? 'Today' : `${d} day${d === 1 ? '' : 's'} left`] as Cell[] })
      return { head: ['Code', 'Product type', 'Hospital', 'Where', 'Hung', 'Due', 'Status', 'Time'], rows, cards: [['Overdue', rows.filter((r) => r[6] === 'Overdue').length], ['Due soon', rows.filter((r) => r[6] === 'Due soon').length]] }
    }
    if (id === 'reasons') {
      const rem = hist.filter((h) => h.type === 'removed')
      const rows = shownTypes.map((t) => { const mine = rem.filter((h) => typeOf(st.products, h.code) === t); return [t, ...REASONS.map((r) => mine.filter((h) => h.reason === r.value).length), mine.filter((h) => !REASONS.some((r) => r.value === h.reason)).length, mine.length] as Cell[] })
      return { head: ['Product type', ...REASONS.map((r) => r.label), 'Other', 'Total'], rows, cards: [['Taken down', rem.length], ...REASONS.map((r) => [r.label, rem.filter((h) => h.reason === r.value).length] as [string, number])] }
    }
    if (id === 'wards') {
      const locs = st.locs.filter((l) => !site || l.hospitalId === site); const keys = [...new Set(locs.map((l) => `${l.hospitalId}|${l.floor}|${l.ward}`))]
      const fl = sortFloors([...new Set(locs.map((l) => l.floor))]); const wd = sortNames([...new Set(locs.map((l) => l.ward))])
      const sorted = keys.sort((a, b) => { const [ah, af, aw] = a.split('|'); const [bh, bf, bw] = b.split('|'); return hosp(ah).localeCompare(hosp(bh)) || fl.indexOf(af) - fl.indexOf(bf) || wd.indexOf(aw) - wd.indexOf(bw) })
      const rows = sorted.map((k) => { const [h, f, w] = k.split('|'); const ls = locs.filter((l) => l.hospitalId === h && l.floor === f && l.ward === w); const s = fill(type ? Object.fromEntries(Object.entries(st.products).filter(([, p]) => (p.type || 'Unknown') === type)) : st.products, ls); return [hosp(h), f, w, ls.length, ls.reduce((a, l) => a + slotsOf(l), 0), s.hanging, s.free, s.soon, s.overdue] as Cell[] })
      const tot = (i: number) => rows.reduce((a, r) => a + (Number(r[i]) || 0), 0)
      return { head: ['Hospital', 'Floor', 'Ward', 'Bays', 'Places', 'Hanging', 'Free', 'Due soon', 'Overdue'], rows, cards: [['Places', tot(4)], ['Hanging', tot(5)], ['Free', tot(6)], ['Overdue', tot(8)]] }
    }
    if (id === 'weekly') {
      const weeks = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.now() - (11 - i) * 7 * DAY); const mon = new Date(d); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7)); return mon.getTime() })
      const h2 = st.history.filter((h) => h.type === dir && (!site || h.hospitalId === site) && (!type || typeOf(st.products, h.code) === type))
      const rows = weeks.map((w) => { const mine = h2.filter((h) => h.ts >= w && h.ts < w + 7 * DAY); return [fmtDate(w), ...shownTypes.map((t) => mine.filter((h) => typeOf(st.products, h.code) === t).length), mine.length] as Cell[] })
      return { head: ['Week from', ...shownTypes, 'Total'], rows, cards: [[dir === 'installed' ? 'Hung in 12 weeks' : 'Taken down in 12 weeks', rows.reduce((a, r) => a + Number(r[r.length - 1]), 0)], ['Busiest week', Math.max(0, ...rows.map((r) => Number(r[r.length - 1])))]], note: 'The last 12 weeks, Monday to Sunday. The period filter does not apply here.' }
    }
    if (id === 'stock') {
      const stock = Object.values(st.products).filter((p) => p.status === 'registered' && (!type || (p.type || 'Unknown') === type)); const m = new Map<string, number>()
      for (const p of stock) { const k = `${p.type || 'Unknown'}|${p.batch ?? ''}`; m.set(k, (m.get(k) ?? 0) + 1) }
      const rows = [...m.entries()].sort().map(([k, n]) => { const [t, b] = k.split('|'); return [t, b || 'No batch', n] as Cell[] })
      return { head: ['Product type', 'Batch', 'In stock'], rows, cards: [['In stock', stock.length], ['Product types', new Set(stock.map((p) => p.type || 'Unknown')).size]] }
    }
    const keys = [...new Set(life.map((l) => `${l.hospitalId ?? ''}|${l.type}`))].sort()
    const rows = keys.map((k) => { const [h, t] = k.split('|'); const l = life.filter((x) => (x.hospitalId ?? '') === h && x.type === t); const d = l.map((x) => x.days); return [hosp(h) || '–', t, l.length, avg(d) ?? '–', Math.round(Math.max(...d) * 10) / 10, Math.round(Math.min(...d) * 10) / 10, avg(l.map((x) => x.planned)) ?? '–', pct(l.filter((x) => x.days <= x.planned + 0.5).length, l.length)] as Cell[] })
    return { head: ['Hospital', 'Product type', 'Take-downs', 'Avg days hung', 'Longest', 'Shortest', 'Planned days', 'On time'], rows, cards: [['Take-downs', life.length], ['Avg days hung', avg(life.map((l) => l.days)) ?? '–'], ['On time', pct(life.filter((l) => l.days <= l.planned + 0.5).length, life.length)]], note: 'Worked out from each hang and the take-down that followed it. On time means taken down within the planned days.' }
  }, [id, st.products, st.history, st.locs, st.hospitals, site, type, since, dir, types]) // eslint-disable-line react-hooks/exhaustive-deps

  const cur = REPORTS.find((r) => r.id === id)!
  // a customer's data holds only what hangs or hung in the shared hospitals, so the whole-stock columns are left out
  const out: Out = useMemo(() => { if (!shared || id !== 'types') return base; const keep = (_: unknown, i: number) => i !== 1 && i !== 2; return { ...base, head: base.head.filter(keep), rows: base.rows.map((r) => r.filter(keep)), cards: base.cards.filter(([l]) => l !== 'In stock') } }, [base, shared, id])
  const usesPeriod = id !== 'attention' && id !== 'wards' && id !== 'stock' && id !== 'weekly'; const usesDir = id === 'activity' || id === 'weekly'
  const exportRows = () => [out.head as Cell[], ...out.rows]
  const exp = <ExportButtons name={`${cur.id}-report`} sheet={cur.label.slice(0, 30)} rows={exportRows} disabled={!out.rows.length} />
  const frame = (children: React.ReactNode) => shared ? <div><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="text-[14px] text-stone-500">{cur.help}</p>{exp}</div>{children}</div> : <Page title="Reports" sub={cur.help} right={exp}>{children}</Page>
  return frame(
    <>
      <div className="mx-auto max-w-[1200px] space-y-5">
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Report">{REPORTS.filter((r) => !shared || r.id !== 'stock').map((r) => <button key={r.id} role="tab" aria-selected={r.id === id} onClick={() => setId(r.id)} className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-4 text-[14.5px] font-bold ${r.id === id ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'}`}>{r.label}</button>)}</div>
        <Section><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {usesDir && <Field label="Show"><select value={dir} onChange={(e) => setDir(e.target.value as 'installed' | 'removed')} className={inputCls}><option value="installed">Hung</option><option value="removed">Taken down</option></select></Field>}
          {usesPeriod && <Field label="Period"><select value={days} onChange={(e) => setDays(+e.target.value)} className={inputCls}>{PERIODS.map(([l, d]) => <option key={d} value={d}>{l}</option>)}</select></Field>}
          <Field label="Product type"><select value={type} onChange={(e) => setType(e.target.value)} className={inputCls}><option value="">All product types</option>{types.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Hospital"><select value={site} onChange={(e) => setSite(e.target.value)} className={inputCls}><option value="">All hospitals</option>{st.hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field></div></Section>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{out.cards.map(([l, v]) => <div key={l} className="card p-4"><div className="text-[30px] font-extrabold leading-none tabular-nums text-stone-900">{v}</div><div className="mt-2 text-[14px] font-bold text-stone-600">{l}</div></div>)}</div>
        <div className="card overflow-x-auto"><table className="w-full text-left text-[14.5px] sm:min-w-[560px]"><thead><tr>{out.head.map((h, i) => <th key={h} className={i > 0 && out.rows.length && typeof out.rows[0][i] === 'number' ? 'text-right' : ''}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-stone-100">{out.rows.length === 0 && <tr><td colSpan={out.head.length} className="py-10 text-center text-stone-400">Nothing to report. Try a wider period or a different filter.</td></tr>}
            {out.rows.slice(0, 300).map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i} className={`${typeof c === 'number' ? 'text-right tabular-nums' : ''} ${i === 0 && out.head[0] === 'Code' ? 'mono font-bold' : ''} ${c === 'Overdue' ? 'font-bold text-rose-600' : c === 'Due soon' ? 'font-bold text-amber-600' : ''}`}>{c === null || c === undefined ? '' : String(c)}</td>)}</tr>)}</tbody></table>
          {out.rows.length > 300 && <p className="border-t border-stone-100 px-4 py-2.5 text-[13px] text-stone-500">Showing the first 300 of {out.rows.length}. The Excel and CSV files hold them all.</p>}</div>
        {out.note && <p className="text-[13px] text-stone-500">{out.note}</p>}
      </div>
    </>)
}
