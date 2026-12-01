import { ArrowDownToLine, ArrowRight, Check, MapPin, Repeat2 } from 'lucide-react'
import { Page } from '../components/ui'
import { DaysChip, Section } from './ui'
import { fill, fmtDateTime, isDueSoon, isOverdue, placeText, REASONS, SOON_DAYS, useQr } from './store'
import { go, useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { openPlace } from '../lib/sites'

export default function QrDashboard() {
  const st = useQr(); const role = useStore((s) => s.role); const all = Object.values(st.products); const inUse = all.filter((p) => p.status === 'in_use')
  const due = all.filter((p) => isOverdue(p) || isDueSoon(p)).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
  const byH = st.hospitals.map((h) => ({ h, n: inUse.filter((p) => p.place?.hospitalId === h.id).length, over: inUse.filter((p) => p.place?.hospitalId === h.id && isOverdue(p)).length, places: fill(st.products, st.locs.filter((l) => l.hospitalId === h.id)).capacity }))
  const kpi: [string, number, string][] = [['Hanging now', inUse.length, 'text-stone-900'], ['Overdue', all.filter(isOverdue).length, 'text-rose-600'], [`Due within ${SOON_DAYS} days`, all.filter(isDueSoon).length, 'text-amber-600'], ['In stock', all.filter((p) => p.status === 'registered').length, 'text-emerald-600']]
  const actions = ([['qrinstall', 'Hang a curtain', 'Scan it, tap its bay', <ArrowDownToLine key="a" size={24} />], ['qrtakedown', 'Take down', 'Scan, say why, swap', <Repeat2 key="b" size={24} />], ['qrlocations', 'Ward chart', 'See every bay', <MapPin key="c" size={24} />]] as const).filter(([id]) => hasFeature(role, id))
  // what a new client still has to do before the first curtain can go up
  const steps = [
    { done: st.locs.length > 0, page: 'qrlocations', title: 'Set up wards and bays', help: 'Add the hospital, each ward and how many bays it has.', button: 'Open Locations' },
    { done: all.length > 0, page: 'qrregister', title: 'Register your curtain labels', help: 'Scan each label, or generate and print new ones.', button: 'Register labels' },
    { done: inUse.length > 0 || st.history.some((h) => h.type === 'installed'), page: 'qrinstall', title: 'Hang your first curtain', help: 'Scan the curtain, then tap the bay it is going in.', button: 'Hang a curtain' },
  ]
  const starting = steps.some((s) => !s.done); const nextStep = steps.findIndex((s) => !s.done)
  return (
    <Page title="Curtain dashboard" sub="Everything hanging across your hospitals">
      <div className="mb-3 grid grid-cols-3 gap-2 sm:mb-5 sm:gap-3">{actions.map(([id, t, s, ic]) => <button key={id} onClick={() => go(id)} className="card flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-1.5 p-2 text-center transition sm:flex-row sm:justify-start sm:gap-4 sm:p-4 sm:text-left sm:hover:-translate-y-0.5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-cyan-50 text-cyan-700 sm:h-12 sm:w-12">{ic}</span><span className="min-w-0 sm:flex-1"><span className="block text-[13.5px] font-extrabold leading-tight sm:text-[17px]">{t}</span><span className="hidden text-[14px] text-stone-500 sm:block">{s}</span></span><ArrowRight size={18} className="hidden text-stone-300 sm:block" /></button>)}</div>
      {starting && <Section className="mb-3 sm:mb-5" title="Getting started">
        <ol className="space-y-3 !pl-0">{steps.map((s, i) => <li key={s.page} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${i === nextStep ? 'border-cyan-300 bg-cyan-50/60' : 'border-stone-100'}`}>
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-extrabold ${s.done ? 'bg-emerald-600 text-white' : i === nextStep ? 'bg-cyan-600 text-white' : 'bg-stone-200 text-stone-600'}`}>{s.done ? <Check size={18} /> : i + 1}</span>
          <span className="min-w-[11rem] flex-1"><span className="block text-[15.5px] font-extrabold text-stone-900">{s.title}</span><span className="text-[13.5px] text-stone-500">{s.done ? 'Done' : i === nextStep ? s.help : 'Next'}</span></span>
          {!s.done && i === nextStep && hasFeature(role, s.page) && <button onClick={() => go(s.page)} className="min-h-[46px] rounded-2xl bg-cyan-600 px-4 text-[14.5px] font-bold text-white">{s.button}</button>}</li>)}</ol></Section>}
      {all.length > 0 && <><div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{kpi.map(([l, n, c]) => <div key={l} className="card p-4"><div className={`text-[30px] font-extrabold leading-none ${c}`}>{n}</div><div className="mt-2 text-[14.5px] font-bold text-stone-700">{l}</div></div>)}</div>
        <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
          <div className="space-y-5">
            <Section title="Due or overdue" sub="Change these first">{due.length === 0 ? <p className="text-[14.5px] text-stone-400">Nothing is due in the next {SOON_DAYS} days.</p> : <ul className="divide-y divide-stone-100">{due.slice(0, 8).map((p) => <li key={p.code} className="flex items-center justify-between gap-3 py-3"><div><div className="mono text-[15px] font-bold">{p.code}</div><div className="text-[13.5px] text-stone-500">{placeText(st, p.place)}</div></div><DaysChip p={p} /></li>)}</ul>}</Section>
            {byH.length > 0 && <Section title="Curtains hanging, by location" sub="Choose one to see its wards"><div className="space-y-4">{byH.map(({ h, n, over, places }) => <button key={h.id} type="button" onClick={() => openPlace({ hospital: h.id })} className="block w-full rounded-xl text-left hover:bg-stone-50"><div className="mb-1.5 flex justify-between gap-3 text-[15px]"><b className="text-stone-900">{h.name}</b><span className="shrink-0 text-stone-500">{n} of {places}{over ? <b className="ml-2 text-rose-600">{over} overdue</b> : null}</span></div><div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-cyan-500" style={{ width: `${Math.min(1, n / Math.max(1, places)) * 100}%` }} /></div></button>)}</div></Section>}</div>
          <Section title="Recent activity">{st.history.length === 0 ? <p className="text-[14.5px] text-stone-400">Nothing yet.</p> : <ul className="divide-y divide-stone-100">{st.history.slice(0, 10).map((h) => <li key={h.id} className="py-3 text-[14.5px]"><div><b className="mono">{h.code}</b> <span className="text-stone-600">{{ registered: 'registered', installed: 'hung', removed: `taken down${h.reason ? ` (${REASONS.find((r) => r.value === h.reason)?.label.toLowerCase()})` : ''}`, retired: 'retired' }[h.type]}</span></div><div className="text-[13px] text-stone-400">{h.where ? `${h.where} · ` : ''}{fmtDateTime(h.ts)} · {h.by}</div></li>)}</ul>}</Section>
        </div></>}
    </Page>)
}
