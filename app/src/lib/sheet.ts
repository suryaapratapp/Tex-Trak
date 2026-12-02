/** Spreadsheet files, with no extra libraries: Excel (.xlsx) and CSV, to read and to write.
 *  An .xlsx file is a zip of small XML files, which the browser can already open and make. */
export type Cell = string | number | null | undefined
export type Format = 'xlsx' | 'csv'
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
/** For file pickers. */
export const SHEET_ACCEPT = `.xlsx,.csv,text/csv,${XLSX_TYPE}`
const MAX_FILE = 25 * 1024 * 1024 // a file bigger than this is not a list somebody typed
const MAX_PART = 120 * 1024 * 1024 // the most that one part of a file may expand to
const MAX_ROWS = 100000
const MAX_COLS = 300
const enc = new TextEncoder(); const dec = new TextDecoder('utf-8')

// ------------------------------------------------------------------------------------------------ zip

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

async function pump(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader(); const parts: Uint8Array[] = []; let total = 0
  for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.length; if (total > limit) { await reader.cancel(); throw new Error('This file is too large to read.') } parts.push(value) }
  const out = new Uint8Array(total); let at = 0; for (const p of parts) { out.set(p, at); at += p.length } return out
}
const through = (data: Uint8Array, t: 'compress' | 'decompress', limit: number) => {
  const T = t === 'compress' ? (globalThis as { CompressionStream?: new (f: string) => GenericTransformStream }).CompressionStream : (globalThis as { DecompressionStream?: new (f: string) => GenericTransformStream }).DecompressionStream
  if (!T) throw new Error('This browser cannot open Excel files. Use a CSV file instead.')
  return pump(new Blob([data as BlobPart]).stream().pipeThrough(new T('deflate-raw') as ReadableWritablePair<Uint8Array, BlobPart>), limit)
}

interface Entry { name: string; data: Uint8Array }
/** Builds a zip. Parts are compressed when the browser can, and stored as they are when it cannot. */
async function zip(entries: Entry[]): Promise<Uint8Array> {
  const now = new Date(); const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1); const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const files: { name: Uint8Array; crc: number; raw: number; body: Uint8Array; method: number; at: number }[] = []; let size = 0
  for (const e of entries) {
    let body = e.data; let method = 0
    try { const c = await through(e.data, 'compress', MAX_PART); if (c.length < e.data.length) { body = c; method = 8 } } catch { /* stored */ }
    const name = enc.encode(e.name); files.push({ name, crc: crc32(e.data), raw: e.data.length, body, method, at: size }); size += 30 + name.length + body.length
  }
  const central = files.reduce((a, f) => a + 46 + f.name.length, 0); const out = new Uint8Array(size + central + 22); const v = new DataView(out.buffer); let p = 0
  for (const f of files) {
    v.setUint32(p, 0x04034b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 0x0800, true); v.setUint16(p + 8, f.method, true); v.setUint16(p + 10, time, true); v.setUint16(p + 12, date, true)
    v.setUint32(p + 14, f.crc, true); v.setUint32(p + 18, f.body.length, true); v.setUint32(p + 22, f.raw, true); v.setUint16(p + 26, f.name.length, true); v.setUint16(p + 28, 0, true)
    out.set(f.name, p + 30); out.set(f.body, p + 30 + f.name.length); p += 30 + f.name.length + f.body.length
  }
  const cd = p
  for (const f of files) {
    v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 20, true); v.setUint16(p + 8, 0x0800, true); v.setUint16(p + 10, f.method, true); v.setUint16(p + 12, time, true); v.setUint16(p + 14, date, true)
    v.setUint32(p + 16, f.crc, true); v.setUint32(p + 20, f.body.length, true); v.setUint32(p + 24, f.raw, true); v.setUint16(p + 28, f.name.length, true); v.setUint32(p + 42, f.at, true)
    out.set(f.name, p + 46); p += 46 + f.name.length
  }
  v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, files.length, true); v.setUint16(p + 10, files.length, true); v.setUint32(p + 12, p - cd, true); v.setUint32(p + 16, cd, true)
  return out
}

/** Reads a zip into its parts, by name. Only the parts asked for are expanded. */
async function unzip(buf: Uint8Array, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let e = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('That is not an Excel (.xlsx) file.')
  const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = new Map<string, Uint8Array>(); let budget = MAX_PART
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('That Excel file is damaged.')
    const method = v.getUint16(p + 10, true); const csize = v.getUint32(p + 20, true); const usize = v.getUint32(p + 24, true); const nl = v.getUint16(p + 28, true); const xl = v.getUint16(p + 30, true); const cl = v.getUint16(p + 32, true); const lo = v.getUint32(p + 42, true)
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl
    if (!want(name)) continue
    if (csize === 0xffffffff || usize === 0xffffffff) throw new Error('That Excel file is too large to read.')
    if (usize > budget) throw new Error('This file is too large to read.')
    if (v.getUint32(lo, true) !== 0x04034b50) throw new Error('That Excel file is damaged.')
    const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true); const body = buf.subarray(start, start + csize)
    const data = method === 0 ? body.slice() : method === 8 ? await through(body, 'decompress', Math.min(budget, Math.max(usize, 1) + 1024)) : null
    if (!data) throw new Error('That Excel file uses a compression this app cannot read.')
    budget -= data.length; out.set(name, data)
  }
  return out
}

// ------------------------------------------------------------------------------------------------ write

const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }
/** XML text without the characters Excel refuses. */
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const safeSheetName = (n: string) => n.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet1'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

/** An Excel file from a table: the first row is the heading. Text stays text, so codes keep their leading zeros and
 *  nothing typed into Tex-Trak can run as a formula. */
export async function buildXlsx(rows: Cell[][], sheetName = 'Sheet1'): Promise<Uint8Array> {
  const cols = Math.min(MAX_COLS, Math.max(1, ...rows.map((r) => r.length))); const widths = Array<number>(cols).fill(8)
  const body = rows.map((r, ri) => {
    const cells = r.slice(0, cols).map((v, ci) => {
      if (v == null || v === '') return ''
      const ref = `${colName(ci)}${ri + 1}`; const st = ri === 0 ? ' s="1"' : ''
      if (typeof v === 'number' && Number.isFinite(v)) { widths[ci] = Math.max(widths[ci], String(v).length + 1); return `<c r="${ref}"${st}><v>${v}</v></c>` }
      const t = String(v).slice(0, 32767); widths[ci] = Math.max(widths[ci], Math.min(60, Math.max(...t.split(/\r?\n/).map((l) => l.length)) + 2))
      return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c>`
    }).join('')
    return `<row r="${ri + 1}">${cells}</row>`
  }).join('')
  const last = `${colName(cols - 1)}${Math.max(1, rows.length)}`
  const sheet = `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0">${rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(8, w))}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${rows.length > 1 ? `<autoFilter ref="A1:${last}"/>` : ''}</worksheet>`
  const name = safeSheetName(sheetName)
  const parts: Entry[] = [
    { name: '[Content_Types].xml', data: enc.encode(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { name: '_rels/.rels', data: enc.encode(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', data: enc.encode(`${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc.encode(`${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) },
  ]
  return zip(parts)
}

// ------------------------------------------------------------------------------------------------ read

const parse = (text: string) => {
  const d = new DOMParser().parseFromString(text, 'application/xml')
  if (d.getElementsByTagName('parsererror').length) throw new Error('That Excel file is damaged.')
  return d
}
const texts = (el: Element) => [...el.getElementsByTagName('t')].filter((t) => !t.closest('rPh')).map((t) => t.textContent ?? '').join('')
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58])
const isDateFormat = (code: string) => /[dmyhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, ''))
const pad = (n: number) => String(n).padStart(2, '0')
/** An Excel date number as 2026-12-31, or 2026-12-31 14:30 when it has a time. */
function serialDate(n: number, date1904: boolean) {
  const ms = Math.round((n - (date1904 ? 24107 : 25569)) * 86400000); const d = new Date(ms); if (Number.isNaN(d.getTime())) return String(n)
  const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  return n % 1 === 0 ? day : `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}
const plainNumber = (raw: string) => { const s = raw.trim(); if (/^-?\d+\.0+$/.test(s)) return s.replace(/\.0+$/, ''); if (/[eE]/.test(s)) { const n = Number(s); return Number.isFinite(n) ? String(n) : s } return s }

/** The first sheet of an Excel file, as text rows. Formulas give the value Excel last worked out. */
export async function parseXlsx(buf: Uint8Array): Promise<string[][]> {
  const parts = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n))
  const text = (n: string) => { const p = parts.get(n); return p ? dec.decode(p) : '' }
  const wb = text('xl/workbook.xml'); if (!wb) throw new Error('That is not an Excel (.xlsx) file.')
  const book = parse(wb); const sheetEl = book.getElementsByTagName('sheet')[0]; const rid = sheetEl?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? sheetEl?.getAttribute('r:id')
  let path = 'xl/worksheets/sheet1.xml'
  if (rid) { const rel = [...parse(text('xl/_rels/workbook.xml.rels')).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid); const t = rel?.getAttribute('Target'); if (t) path = t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}` }
  const sheetXml = text(path) || text('xl/worksheets/sheet1.xml'); if (!sheetXml) throw new Error('That Excel file has no sheet to read.')
  const shared = text('xl/sharedStrings.xml') ? [...parse(text('xl/sharedStrings.xml')).getElementsByTagName('si')].map(texts) : []
  const dateStyle: boolean[] = []
  if (text('xl/styles.xml')) {
    const st = parse(text('xl/styles.xml')); const custom = new Map([...st.getElementsByTagName('numFmt')].map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']))
    const xfs = st.getElementsByTagName('cellXfs')[0]; if (xfs) [...xfs.getElementsByTagName('xf')].forEach((x, i) => { const id = Number(x.getAttribute('numFmtId') ?? 0); dateStyle[i] = DATE_FORMATS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!)) })
  }
  const date1904 = book.getElementsByTagName('workbookPr')[0]?.getAttribute('date1904') === '1'
  const out: string[][] = []
  for (const row of parse(sheetXml).getElementsByTagName('row')) {
    const at = Number(row.getAttribute('r')) - 1; const cells: string[] = []; let col = 0
    for (const c of row.getElementsByTagName('c')) {
      const ref = c.getAttribute('r'); if (ref) { const m = ref.match(/^([A-Z]+)/); if (m) col = [...m[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 }
      if (col >= MAX_COLS) throw new Error('That sheet has too many columns.')
      const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]?.textContent ?? ''; let s = ''
      if (t === 's') s = shared[Number(v)] ?? ''
      else if (t === 'inlineStr') s = texts(c)
      else if (t === 'b') s = v === '1' ? 'TRUE' : 'FALSE'
      else if (t === 'e') s = ''
      else if (t === 'str' || t === 'd') s = v
      else if (v !== '') s = dateStyle[Number(c.getAttribute('s') ?? 0)] && Number.isFinite(Number(v)) ? serialDate(Number(v), date1904) : plainNumber(v)
      cells[col] = s; col++
    }
    if (Number.isFinite(at) && at >= 0) { if (at >= MAX_ROWS) throw new Error('That sheet has too many rows.'); while (out.length < at) out.push([]); out[at] = Array.from(cells, (x) => x ?? '') } else out.push(Array.from(cells, (x) => x ?? ''))
  }
  while (out.length && out[out.length - 1].every((x) => !x.trim())) out.pop()
  return out
}

// ------------------------------------------------------------------------------------------------ csv

/** Plain CSV text with no change to the values (the safe version for downloads is csvRows in lib/csv). */
export const csvText = (rows: string[][]) => rows.map((r) => r.map((v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n')

/** Any list the person chose, Excel or CSV, as CSV text. Screens that already read CSV can use it as it is. */
export async function tableText(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error('That file is too large. Lists up to 25 MB can be imported.')
  if (/\.xlsx$/i.test(file.name) || file.type === XLSX_TYPE) return csvText(await parseXlsx(new Uint8Array(await file.arrayBuffer())))
  if (/\.(xls|xlsm|xlsb|ods|numbers)$/i.test(file.name)) throw new Error('Save the file as an Excel Workbook (.xlsx) or as CSV, then choose it again.')
  return file.text()
}
/** Rows of text, for screens that want the table itself. */
export async function readTable(file: File): Promise<string[][]> {
  const t = await tableText(file); const rows: string[][] = []; let cur: string[] = []; let f = ''; let q = false; const s = t.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i++ } else q = false } else f += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { cur.push(f); f = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some((x) => x.trim())) rows.push(cur); cur = [] }
    else f += ch
  }
  cur.push(f); if (cur.some((x) => x.trim())) rows.push(cur)
  return rows
}

// ------------------------------------------------------------------------------------------------ download

const save = (blob: Blob, name: string) => { const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000) }
const csvSafe = (v: Cell) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; return s }

/** Downloads a table as Excel or CSV. `name` is without an extension. */
export async function downloadTable(name: string, rows: Cell[][], format: Format, sheetName?: string) {
  const base = name.replace(/\.(csv|xlsx)$/i, '')
  if (format === 'xlsx') return save(new Blob([await buildXlsx(rows, sheetName ?? base) as BlobPart], { type: XLSX_TYPE }), `${base}.xlsx`)
  // in a CSV, text that starts like a formula gets a leading apostrophe so it cannot run when opened in Excel
  save(new Blob(['﻿' + csvText(rows.map((r) => r.map(csvSafe)))], { type: 'text/csv;charset=utf-8' }), `${base}.csv`)
}
