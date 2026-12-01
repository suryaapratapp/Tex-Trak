export type CsvCell = string | number | null | undefined

/** One spreadsheet cell. Text starting like a formula (= + - @) gets a leading apostrophe, so that
 *  something typed into Tex-Trak cannot run when an export is opened in Excel. Numbers are left as they are. */
export function csvCell(v: CsvCell) {
  let s = v == null ? '' : String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csvRows = (rows: CsvCell[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n')
