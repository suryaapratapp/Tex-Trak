import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

/** A dialogue that sits at the bottom of a phone screen and in the middle of a computer screen. */
export function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!; if (!el.open) el.showModal()
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close() }}
      className="mx-auto mb-0 mt-auto max-h-[94dvh] w-full max-w-[560px] overflow-hidden rounded-t-3xl bg-white p-0 backdrop:bg-stone-900/55 open:flex open:flex-col sm:my-auto sm:max-h-[90dvh] sm:rounded-3xl sm:shadow-2xl">
      <header className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
        <div className="min-w-0"><h2 className="break-words text-[21px] font-extrabold leading-tight text-stone-900">{title}</h2>{sub && <p className="mt-0.5 text-[14.5px] text-stone-600">{sub}</p>}</div>
        <button type="button" onClick={() => ref.current?.close()} className="flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-2xl bg-stone-100 px-4 text-[15px] font-bold text-stone-800 hover:bg-stone-200"><X size={18} />Close</button>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-4 pb-[calc(20px+env(safe-area-inset-bottom,0px))]">{children}</div>
    </dialog>)
}
