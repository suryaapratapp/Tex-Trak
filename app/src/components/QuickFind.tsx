import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CornerDownLeft, Search, X } from 'lucide-react'

export interface FindItem { id: string; label: string; group: string; icon: ReactNode; words?: string }

/** Chooses the pages that match what was typed. Every word must appear somewhere: in the name, the section or the extra words. */
export function matchPages(items: FindItem[], query: string): FindItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return []
  const scored = items.map((i) => {
    const label = i.label.toLowerCase(); const hay = `${label} ${i.group.toLowerCase()} ${(i.words ?? '').toLowerCase()}`
    if (!words.every((w) => hay.includes(w))) return { i, s: -1 }
    return { i, s: words.reduce((a, w) => a + (label.startsWith(w) ? 6 : label.split(/\W+/).some((x) => x.startsWith(w)) ? 4 : label.includes(w) ? 3 : i.group.toLowerCase().includes(w) ? 1 : 2), 0) }
  })
  return scored.filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).map((x) => x.i)
}

/** "Where do you want to go?": type a few letters, press Enter. Opens from the search button, from Ctrl or Command + K, or from the / key. */
export function QuickFind({ items, suggested, onGo, onClose }: { items: FindItem[]; suggested: FindItem[]; onGo: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null); const [q, setQ] = useState(''); const [at, setAt] = useState(0)
  useEffect(() => { const el = ref.current!; if (!el.open) el.showModal(); const before = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = before } }, [])
  const found = useMemo(() => matchPages(items, q), [items, q]); const list = q.trim() ? found.slice(0, 9) : suggested
  useEffect(() => setAt(0), [q])
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(list.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Enter' && list[at]) { e.preventDefault(); onGo(list[at].id) }
  }
  return (
    <dialog ref={ref} aria-label="Search" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close() }} onKeyDown={key}
      className="mx-auto mt-0 max-h-[100dvh] w-full max-w-[640px] overflow-hidden bg-white p-0 backdrop:bg-stone-900/55 open:flex open:flex-col sm:mt-[9vh] sm:max-h-[80dvh] sm:rounded-3xl sm:shadow-2xl">
      <div className="flex items-center gap-3 border-b border-stone-200 px-4 py-3 pt-[calc(12px+env(safe-area-inset-top,0px))] sm:pt-3">
        <Search size={20} className="shrink-0 text-stone-400" aria-hidden />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where do you want to go? e.g. wards, register, shipments" aria-label="Search for a page" role="combobox" aria-expanded aria-controls="quick-find-list" aria-activedescendant={list[at] ? `qf-${list[at].id}` : undefined} autoComplete="off" spellCheck={false}
          className="h-12 min-w-0 flex-1 bg-transparent text-[17px] font-semibold text-stone-900 outline-none placeholder:font-medium placeholder:text-stone-400" />
        <button type="button" onClick={() => ref.current?.close()} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-stone-100 px-3.5 text-[15px] font-bold text-stone-800"><X size={17} />Close</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))]">
        {!q.trim() && <p className="px-3 pb-1 pt-2 text-[12px] font-bold uppercase tracking-wider text-stone-400">Suggested</p>}
        <ul id="quick-find-list" role="listbox" className="space-y-0.5">
          {list.map((i, n) => <li key={i.id} id={`qf-${i.id}`} role="option" aria-selected={n === at}>
            <button type="button" onClick={() => onGo(i.id)} onMouseEnter={() => setAt(n)} className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${n === at ? 'bg-cyan-50' : 'hover:bg-stone-50'}`}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-stone-600">{i.icon}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[15.5px] font-bold text-stone-900">{i.label}</span><span className="block truncate text-[12.5px] text-stone-500">{i.group}</span></span>
              {n === at && <CornerDownLeft size={16} className="hidden shrink-0 text-cyan-700 sm:block" aria-hidden />}
            </button></li>)}
        </ul>
        {q.trim() && list.length === 0 && <p className="px-4 py-8 text-center text-[14.5px] text-stone-500">Nothing matches &ldquo;{q.trim()}&rdquo;. Try a shorter word, such as <b>ward</b>, <b>label</b> or <b>shipment</b>.</p>}
      </div>
      <p className="hidden border-t border-stone-100 px-4 py-2 text-[12.5px] text-stone-400 sm:block">Tip: press <b>Ctrl</b> or <b>⌘</b> + <b>K</b> from any page to open this.</p>
    </dialog>)
}
