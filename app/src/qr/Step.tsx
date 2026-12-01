import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

/** One numbered step of a scanning job. Only the current step is open; finished steps show what was chosen. */
export function Step({ n, title, state, summary, onChange, children }: { n: number; title: string; state: 'now' | 'done' | 'later'; summary?: ReactNode; onChange?: () => void; children?: ReactNode }) {
  return (
    <section className={`card p-4 sm:p-5 ${state === 'later' ? 'opacity-55' : ''}`} aria-current={state === 'now' ? 'step' : undefined}>
      <div className="flex items-center gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-extrabold ${state === 'done' ? 'bg-emerald-600 text-white' : state === 'now' ? 'bg-cyan-600 text-white' : 'bg-stone-200 text-stone-600'}`}>{state === 'done' ? <Check size={18} /> : n}</span>
        <div className="min-w-0 flex-1"><h2 className="text-[17px] font-extrabold leading-tight text-stone-900">{title}</h2>{state === 'done' && summary && <div className="mt-0.5 break-words text-[14.5px] text-stone-600">{summary}</div>}</div>
        {state === 'done' && onChange && <button type="button" onClick={onChange} className="min-h-[44px] shrink-0 px-2 text-[14.5px] font-bold text-cyan-700 underline underline-offset-4">Change</button>}
      </div>
      {state === 'now' && <div className="mt-2.5 sm:mt-4">{children}</div>}
    </section>)
}
