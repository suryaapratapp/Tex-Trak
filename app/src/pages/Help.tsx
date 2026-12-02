import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Printer, Search } from 'lucide-react'
import { Page } from '../components/ui'
import adminMd from '../content/TRAINING.md?raw'
import clientMd from '../content/CLIENT_GUIDE.md?raw'
import customerMd from '../content/CUSTOMER_GUIDE.md?raw'
import { useAuth } from '../lib/auth'
import { useStore } from '../store'
import { allowedPages } from '../components/Layout'
import { markHelpSeen } from '../lib/helpSeen'

const inline = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((x, i) => x.startsWith('**') ? <b key={i} className="font-semibold text-stone-900">{x.slice(2, -2)}</b> : x.startsWith('`') ? <code key={i} className="mono rounded bg-stone-100 px-1.5 py-0.5 text-[0.88em]">{x.slice(1, -1)}</code> : x.startsWith('*') && x.length > 2 ? <i key={i}>{x.slice(1, -1)}</i> : <Fragment key={i}>{x}</Fragment>)
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** A small Markdown reader, enough for the training guide. */
function Doc({ src }: { src: string }) {
  const lines = src.split('\n'); const out: ReactNode[] = []; let i = 0; let k = 0
  while (i < lines.length) {
    const l = lines[i]
    if (l.startsWith('```')) { const code: string[] = []; i++; while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]); i++; out.push(<pre key={k++} className="mono my-4 overflow-x-auto rounded-lg bg-stone-50 p-4 text-[13px] leading-relaxed text-stone-700">{code.join('\n')}</pre>); continue }
    if (/^#{1,3} /.test(l)) { const n = l.match(/^#+/)![0].length; const t = l.replace(/^#+ /, ''); const cls = n === 1 ? 'mt-2 text-[30px] font-semibold tracking-tight' : n === 2 ? 'mt-10 border-t border-stone-200 pt-8 text-[22px] font-semibold tracking-tight' : 'mt-6 text-[17px] font-semibold'; out.push(n === 1 ? <h1 key={k++} id={slug(t)} className={cls}>{t}</h1> : n === 2 ? <h2 key={k++} id={slug(t)} className={cls}>{t}</h2> : <h3 key={k++} id={slug(t)} className={cls}>{t}</h3>); i++; continue }
    const img = l.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/)
    if (img) { out.push(<figure key={k++} className="my-5 w-fit max-w-full"><img src={img[2]} alt={img[1]} loading="lazy" width={400} className="block h-auto w-[min(100%,340px)] rounded-xl border border-stone-200 shadow-sm" />{img[1] && <figcaption className="mt-2 max-w-[340px] text-[13px] leading-snug text-stone-500">{img[1]}</figcaption>}</figure>); i++; continue }
    if (l.trim() === '---') { i++; continue }
    if (l.startsWith('|')) {
      const rows: string[][] = []; while (i < lines.length && lines[i].startsWith('|')) { if (!/^\|[\s:|-]+\|$/.test(lines[i])) rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim())); i++ }
      out.push(<div key={k++} className="my-4 overflow-x-auto rounded-lg border border-stone-200"><table className="w-full text-left text-[14px]"><thead><tr>{rows[0].map((c, j) => <th key={j} className="bg-stone-50 px-4 py-2.5 font-semibold">{inline(c)}</th>)}</tr></thead><tbody className="divide-y divide-stone-100">{rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, m) => <td key={m} className="px-4 py-2.5 align-top text-stone-700">{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue
    }
    if (/^(\s*)([-*]|\d+\.) /.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items: { d: number; t: string }[] = []
      while (i < lines.length && /^(\s*)([-*]|\d+\.) /.test(lines[i])) { const m = lines[i].match(/^(\s*)([-*]|\d+\.) (.*)$/)!; items.push({ d: m[1].length >= 2 ? 1 : 0, t: m[3] }); i++ }
      const Tag = ordered ? 'ol' : 'ul'; out.push(<Tag key={k++} className={`my-3 space-y-1.5 pl-6 text-[15px] leading-relaxed text-stone-700 ${ordered ? 'list-decimal' : 'list-disc'}`}>{items.map((it, j) => <li key={j} className={it.d ? 'ml-5 list-[circle]' : ''}>{inline(it.t)}</li>)}</Tag>); continue
    }
    if (l.trim() === '') { i++; continue }
    const para: string[] = [l]; i++; while (i < lines.length && lines[i].trim() !== '' && !/^(#|```|\||---|!\[|\s*([-*]|\d+\.) )/.test(lines[i])) para.push(lines[i++])
    out.push(<p key={k++} className="my-3 text-[15px] leading-relaxed text-stone-700">{inline(para.join(' '))}</p>)
  }
  return <>{out}</>
}

/** The pages a guide chapter is about. A chapter is shown only when the person may open at least one of them. */
const CHAPTER_PAGES: [RegExp, string[]][] = [
  [/scan station/i, ['scan']], [/curtains/i, ['qrdash', 'qrproducts', 'qrinstall', 'qrtakedown', 'qrregister', 'qrlocations', 'qrreports']], [/warehouse/i, ['whdash', 'whscan', 'whitems', 'whlocations', 'whledger', 'whreceive', 'whissue', 'whpack', 'whorders', 'whcount']],
  [/laundry|rfid/i, ['planner', 'inventory', 'twin']], [/shipments|transport/i, ['shipments']], [/live map|alerts/i, ['map', 'alerts']], [/^\d+\. team/i, ['team']],
]
/** Removes the chapters of modules this person cannot open. The introduction and general chapters always stay. */
export function guideFor(md: string, pages: string[]): string {
  const parts = md.split(/\n(?=## )/)
  return parts.filter((p) => { if (!p.startsWith('## ')) return true; const title = p.split('\n')[0].replace('## ', ''); const rule = CHAPTER_PAGES.find(([re]) => re.test(title)); return !rule || rule[1].some((id) => pages.includes(id)) }).join('\n')
}

export default function Help() {
  // Only the Super Admin (not while previewing a client) sees the full set-up guide; everyone else gets the client guide.
  const isSuper = useAuth((a) => a.user?.role === 'superadmin') && useStore((x) => x.role) === 'superadmin'
  const orgs = useAuth((a) => a.orgs); const role = useStore((x) => x.role); const isCust = !isSuper && orgs.find((o) => o.id === role)?.kind === 'customer'
  const user = useAuth((a) => a.user); useEffect(() => { if (user) void markHelpSeen(user.id) }, [user])
  const mode = useStore((x) => x.mode); const pages = useMemo(() => allowedPages(role), [role, mode, user, orgs])
  const md = useMemo(() => isSuper ? adminMd : isCust ? customerMd : guideFor(clientMd, pages), [isSuper, isCust, pages]); const label = isSuper ? 'Training guide' : isCust ? 'Delivery guide' : 'User guide'
  const toc = md.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.replace('## ', ''))
  const [q, setQ] = useState('')
  /** Lines of the guide that contain what was typed, each with the heading it sits under. */
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1); if (!words.length) return []
    const out: { section: string; text: string }[] = []; let section = ''
    for (const raw of md.split('\n')) {
      if (raw.startsWith('![')) continue
      if (/^#{1,3} /.test(raw)) { section = raw.replace(/^#+ /, ''); continue }
      const text = raw.replace(/[*`|]/g, ' ').replace(/^\s*([-]|\d+\.) /, '').replace(/\s+/g, ' ').trim()
      if (text && words.every((w) => text.toLowerCase().includes(w))) out.push({ section: section || 'Introduction', text: text.length > 160 ? `${text.slice(0, 157)}…` : text })
      if (out.length >= 12) break
    }
    return out
  }, [q, md])
  const jump = (t: string) => { setQ(''); document.getElementById(slug(t))?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  return (
    <Page title="Help and training" sub={isSuper ? 'How to set up and use Tex-Trak.' : isCust ? 'How to accept your deliveries.' : 'How to use Tex-Trak.'} right={<button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-[14px] font-medium text-stone-700 hover:bg-stone-50"><Printer size={16} /> Print or save as PDF</button>}>
      <div className="mb-4"><label className="relative block"><span className="sr-only">Search the guide</span><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the guide, e.g. excel, ward, password" className="h-12 w-full rounded-2xl border border-stone-200 bg-white pl-11 pr-4 text-[16px] outline-none focus:border-cyan-500" /></label>
        {q.trim().length > 1 && <div className="card mt-2 divide-y divide-stone-100 overflow-hidden" role="region" aria-label="Search results" aria-live="polite">{hits.length === 0 ? <p className="p-4 text-[14.5px] text-stone-500">Nothing in the guide matches &ldquo;{q.trim()}&rdquo;. Try one word, or contact surya@circai.co.uk.</p> : hits.map((h, i) => <button key={i} onClick={() => jump(h.section)} className="block w-full px-4 py-3 text-left hover:bg-stone-50"><span className="block text-[12.5px] font-bold uppercase tracking-wider text-cyan-700">{h.section}</span><span className="mt-0.5 block text-[14.5px] text-stone-700">{h.text}</span></button>)}</div>}
        <details className="card mt-3 p-4 lg:hidden"><summary className="cursor-pointer text-[15px] font-bold text-stone-800">Contents</summary><div className="mt-2">{toc.map((t) => <button key={t} onClick={() => jump(t)} className="block min-h-[44px] w-full rounded-md px-2 py-2 text-left text-[14.5px] text-stone-700 hover:bg-stone-50">{t}</button>)}</div></details></div>
      <div className="grid items-start gap-8 lg:grid-cols-[240px_1fr]">
        <nav className="card sticky top-4 hidden p-4 lg:block"><div className="mb-2 px-2 text-[12px] font-semibold uppercase tracking-wider text-stone-400">Contents</div>{toc.map((t) => <a key={t} href={`#${slug(t)}`} onClick={(e) => { e.preventDefault(); document.getElementById(slug(t))?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="block rounded-md px-2 py-1.5 text-[13.5px] text-stone-600 hover:bg-stone-50 hover:text-stone-900">{t}</a>)}</nav>
        <article className="card max-w-[820px] p-8"><Doc src={md.replace(/^# .*\n/, '')} /></article>
      </div>{createPortal(<div className="print-only" style={{ fontFamily: '"Inter Variable", Inter, Arial, sans-serif', maxWidth: 760, margin: '0 auto' }}><div style={{ borderBottom: '3px solid #2563eb', paddingBottom: 8, marginBottom: 12, fontSize: 12, letterSpacing: 2, fontWeight: 700, color: '#2563eb' }}>TEX-TRAK · {label.toUpperCase()}</div><Doc src={md.replace(/^# .*\n/, '')} /></div>, document.body)}</Page>)
}
