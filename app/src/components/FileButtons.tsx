import { useState } from 'react'
import { Download } from 'lucide-react'
import { downloadTable, type Cell } from '../lib/sheet'
import { toast } from '../lib/toast'

type Rows = Cell[][] | (() => Cell[][] | Promise<Cell[][]>)
const base = 'flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-[14.5px] font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-40'

/** Two buttons that save the same table as an Excel file or as a CSV file. `name` has no extension. */
export function ExportButtons({ name, rows, label = 'Export', disabled, className = base, sheet }: { name: string; rows: Rows; label?: string; disabled?: boolean; className?: string; sheet?: string }) {
  const [busy, setBusy] = useState(false)
  const go = async (format: 'xlsx' | 'csv') => {
    setBusy(true)
    try { await downloadTable(name, typeof rows === 'function' ? await rows() : rows, format, sheet) } catch (e) { toast.error(`Could not make the file. ${(e as Error).message}`) }
    setBusy(false)
  }
  return (
    <span className="inline-flex flex-wrap gap-2" role="group" aria-label={label}>
      <button type="button" onClick={() => void go('xlsx')} disabled={disabled || busy} className={className}><Download size={16} />{label} Excel</button>
      <button type="button" onClick={() => void go('csv')} disabled={disabled || busy} className={className}><Download size={16} />{label} CSV</button>
    </span>)
}
