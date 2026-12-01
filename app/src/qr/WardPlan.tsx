import { Layers, Pencil, Plus, Trash2, X } from 'lucide-react'
import { bayItems, daysLeft, isOverdue, slotsOf, sortNames, SOON_DAYS, type Loc, type Product } from './store'

export type BayState = 'empty' | 'ok' | 'soon' | 'overdue'
export const itemState = (p: Product): BayState => (isOverdue(p) ? 'overdue' : (daysLeft(p) ?? 99) <= SOON_DAYS ? 'soon' : 'ok')
/** A bay takes the colour of its most urgent curtain. */
export const bayState = (items: Product[]): BayState => { const s = items.map(itemState); return !s.length ? 'empty' : s.includes('overdue') ? 'overdue' : s.includes('soon') ? 'soon' : 'ok' }
export const BAY_STYLE: Record<BayState, { label: string; tile: string; dot: string }> = {
  empty: { label: 'Empty', tile: 'border-dashed border-stone-300 bg-white text-stone-600', dot: 'bg-stone-200' },
  ok: { label: 'Up to date', tile: 'border-emerald-500 bg-emerald-50 text-emerald-900', dot: 'bg-emerald-500' },
  soon: { label: `Change within ${SOON_DAYS} days`, tile: 'border-amber-500 bg-amber-50 text-amber-900', dot: 'bg-amber-500' },
  overdue: { label: 'Overdue', tile: 'border-rose-600 bg-rose-50 text-rose-900', dot: 'bg-rose-600' },
}

export interface WardEdit { capacity: (ward: string) => void; addBays: (ward: string) => void; rename: (ward: string) => void; removeWard: (ward: string) => void; removeBay: (l: Loc) => void; addWard: () => void }
interface Props { /** one ward on its own, without the corridor or legend */ single?: boolean; locs: Loc[]; products: Record<string, Product>; highlight?: string | null; holding?: string | null; onBay: (l: Loc) => void; edit?: WardEdit }

/** One floor drawn as a plan: wards are rooms along a main corridor, and every bay is a button inside its ward. */
export function WardPlan({ locs, products, highlight, holding, onBay, edit, single = false }: Props) {
  const wards = sortNames([...new Set(locs.map((l) => l.ward))]); const half = Math.ceil(wards.length / 2)
  const room = (ward: string, doorBelow: boolean) => {
    const bays = sortNames(locs.filter((l) => l.ward === ward).map((l) => l.bay)).map((b) => locs.find((l) => l.ward === ward && l.bay === b)!)
    const filled = bays.reduce((a, l) => a + bayItems(products, l).length, 0); const room = bays.reduce((a, l) => a + slotsOf(l), 0)
    return (
      <section key={ward} aria-label={ward} className="relative flex min-w-0 flex-col rounded-[4px] border-[3px] border-stone-900 bg-white p-2 sm:p-3">
        {/* the door onto the corridor */}
        <i aria-hidden className={`absolute left-1/2 h-[5px] w-10 -translate-x-1/2 bg-[#fafaf9] ${doorBelow ? '-bottom-[4px]' : '-top-[4px]'}`} />
        <header className="flex items-start justify-between gap-2"><h3 className="min-w-0 break-words text-[15px] font-extrabold leading-tight text-stone-900">{ward}</h3>
          <span className="shrink-0 text-[13px] font-extrabold tabular-nums text-stone-900" title={`${filled} of ${room} places have a curtain`}>{filled}/{room}</span></header>
        <div className="mt-2 grid grid-cols-4 sm:mt-3 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(76px,1fr))] sm:gap-2">{bays.map((l) => {
          const items = bayItems(products, l); const s = bayState(items); const slots = slotsOf(l); const target = !!holding && items.length < slots; const on = highlight === l.id
          const what = items.length ? `${items.map((x) => x.code).join(', ')}, ${BAY_STYLE[s].label}` : 'empty'
          const under = slots > 1 ? `${items.length} of ${slots}` : items[0] ? items[0].code.split('-').pop() : target ? 'tap' : 'empty'
          return (
            <div key={l.id} className="relative">
              <button type="button" onClick={() => onBay(l)} aria-label={`${ward}, bay ${l.bay}: ${slots > 1 ? `${items.length} of ${slots}, ` : ''}${what}`}
                className={`flex min-h-[48px] w-full min-w-0 flex-col leading-tight sm:min-h-[58px] items-center justify-center rounded-xl border-2 px-1 py-1.5 transition active:scale-95 ${BAY_STYLE[s].tile} ${target ? '!border-solid !border-cyan-600 !bg-cyan-50 !text-cyan-900' : ''} ${on ? 'ring-4 ring-cyan-500' : ''}`}>
                <span className="max-w-full break-words text-[14.5px] font-extrabold leading-tight">{l.bay}</span>
                <span className="mono mt-0.5 max-w-full truncate text-[10.5px] font-bold opacity-80">{under}</span>
              </button>
              {edit && !items.length && <button type="button" onClick={() => edit.removeBay(l)} aria-label={`Remove bay ${l.bay} from ${ward}`} className="absolute -right-1.5 -top-1.5 grid h-7 w-7 place-items-center rounded-full border border-rose-200 bg-white text-rose-600 shadow"><X size={14} /></button>}
            </div>)
        })}</div>
        {edit && <div className="mt-3 flex flex-wrap gap-1.5 border-t border-stone-100 pt-2.5 text-[13px] font-bold">
          <button type="button" onClick={() => edit.addBays(ward)} className="flex min-h-[40px] items-center gap-1 rounded-lg bg-cyan-50 px-3 text-cyan-800"><Plus size={14} />Bays</button>
          <button type="button" onClick={() => edit.capacity(ward)} className="flex min-h-[40px] items-center gap-1 rounded-lg bg-stone-100 px-3 text-stone-700"><Layers size={13} />Items per bay</button>
          <button type="button" onClick={() => edit.rename(ward)} className="flex min-h-[40px] items-center gap-1 rounded-lg bg-stone-100 px-3 text-stone-700"><Pencil size={13} />Rename</button>
          <button type="button" onClick={() => edit.removeWard(ward)} className="flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-rose-600"><Trash2 size={13} />Remove</button></div>}
      </section>)
  }
  if (single && !edit) return <div className="[&_section_i]:hidden">{wards.map((w) => room(w, true))}</div>
  const rowCls = 'grid items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]'
  return (
    <div className="rounded-xl bg-[#fafaf9] bg-[linear-gradient(#ececea_1px,transparent_1px),linear-gradient(90deg,#ececea_1px,transparent_1px)] bg-[size:20px_20px] p-2.5 sm:p-4">
      <div className={rowCls}>{wards.slice(0, half).map((w) => room(w, true))}</div>
      <div aria-hidden className="my-3 border-y-[1.5px] border-dashed border-slate-300 bg-slate-100/80 px-3 py-3 text-[11px] font-semibold tracking-[0.3em] text-slate-400">MAIN CORRIDOR</div>
      <div className={rowCls}>{wards.slice(half).map((w) => room(w, false))}
        {edit && <button type="button" onClick={edit.addWard} className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-[4px] border-[3px] border-dashed border-cyan-400 bg-white/70 text-[15px] font-extrabold text-cyan-800"><Plus size={24} />Add ward</button>}</div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[12.5px] text-stone-600">{(Object.keys(BAY_STYLE) as BayState[]).map((k) => <li key={k} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${BAY_STYLE[k].dot} ${k === 'empty' ? 'border border-stone-400' : ''}`} />{BAY_STYLE[k].label}</li>)}</ul>
    </div>)
}
