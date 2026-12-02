import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Ellipsis, Activity, AlertTriangle, BarChart3, Boxes, Brain, Building2, Cpu, Eye, FileText, Home, Layers, Leaf, MapPin, Map, Menu, Pause, Play, Radar, Recycle, Repeat2, ScanLine, Settings2, Shield, Tag, Truck, UserCircle, Users, Workflow, ArrowDownToLine, QrCode, LogOut, UsersRound, BookOpen, ArrowLeftRight, ClipboardCheck, ChevronDown, Search, History, MapPinned, Package, PackageMinus, PackageOpen, PackagePlus, ScanBarcode, Sparkles, Warehouse, Wrench } from 'lucide-react'
import { DownloadApp } from './DownloadApp'
import { go, jump, SPEEDS, useStore } from '../store'
import { fmtClock, T0, T1 } from '../sim/engine'
import { hasFeature, type Role } from '../sim/registry'
import { ROLE_LABEL, useAuth } from '../lib/auth'
import { alertsFor } from '../lib/scope'
import { attentionCount, useAttention } from '../lib/liveAttention'
import { Logo } from './Logo'
import { GuidedTour } from './Tour'
import { SyncBar } from './SyncBar'
import { useQr } from '../qr/store'
import { QuickFind, type FindItem } from './QuickFind'
import { useHelpSeen } from '../lib/helpSeen'
import { usePasswordNotice } from '../lib/passwordNotice'

interface NavItem { sub?: string; id: string; label: string; icon: ReactNode; adminOnly?: boolean; teamOnly?: boolean; siteAdmin?: boolean; always?: boolean; demoOnly?: boolean }
interface Group { title: string; icon: ReactNode; items: NavItem[] }
const I = 17
const ACCENT: Record<string, string> = { Overview: '#6a57e6', 'Curtains · QR': '#8b5cf6', Warehouse: '#0e8f7e', 'Laundry · RFID': '#3b82f6', Transport: '#e0a030', Reporting: '#ec4899', Administration: '#64748b' }
const GROUPS: Group[] = [
  { title: 'Overview', icon: <Home size={I} />, items: [{ id: 'command', label: 'Home', icon: <Home size={I} /> }, { id: 'map', label: 'Live map', icon: <Map size={I} /> }, { id: 'custdash', label: 'Hospital dashboard', icon: <BarChart3 size={I} /> }, { id: 'scan', label: 'Scan station', icon: <ScanLine size={I} /> }, { id: 'alerts', label: 'Alerts', icon: <AlertTriangle size={I} /> }, { id: 'insights', label: 'Intelligence', icon: <Brain size={I} />, demoOnly: true }] },
  { title: 'Curtains · QR', icon: <QrCode size={I} />, items: [
    { id: 'qrdash', label: 'Dashboard', icon: <BarChart3 size={I} /> }, { id: 'qrproducts', label: 'Products', icon: <Tag size={I} /> }, { id: 'qrinstall', label: 'Install', icon: <ArrowDownToLine size={I} /> }, { id: 'qrtakedown', label: 'Take down', icon: <Repeat2 size={I} /> },
    { id: 'qrregister', label: 'Register labels', icon: <QrCode size={I} /> }, { id: 'qrlocations', label: 'Locations', icon: <MapPin size={I} /> }, { id: 'qrreports', label: 'Reports', icon: <FileText size={I} /> }] },
  { title: 'Warehouse', icon: <Warehouse size={I} />, items: [
    { sub: 'Stock', id: 'whdash', label: 'Dashboard', icon: <Warehouse size={I} /> }, { id: 'whscan', label: 'Smart scan', icon: <ScanBarcode size={I} /> }, { id: 'whinsights', label: 'Insights', icon: <Sparkles size={I} /> }, { id: 'whitems', label: 'Items', icon: <Tag size={I} /> },
    { id: 'whlocations', label: 'Locations', icon: <MapPinned size={I} /> }, { id: 'whledger', label: 'Ledger', icon: <History size={I} /> }, { id: 'whlabels', label: 'Print labels', icon: <QrCode size={I} /> },
    { sub: 'Work', id: 'whreceive', label: 'Goods in', icon: <PackagePlus size={I} /> }, { id: 'whissue', label: 'Goods out', icon: <PackageMinus size={I} /> }, { id: 'whpack', label: 'Pack order', icon: <Package size={I} /> }, { id: 'whorders', label: 'Orders', icon: <FileText size={I} /> },
    { id: 'whunpack', label: 'Unpack', icon: <PackageOpen size={I} /> }, { id: 'whmove', label: 'Move', icon: <ArrowLeftRight size={I} /> }, { id: 'whstock', label: 'Damage and repair', icon: <Wrench size={I} /> }, { id: 'whcount', label: 'Cycle count', icon: <ClipboardCheck size={I} /> }] },
  { title: 'Laundry · RFID', icon: <Boxes size={I} />, items: [{ id: 'planner', label: 'Laundry arrivals', icon: <Activity size={I} /> }, { id: 'inventory', label: 'Inventory', icon: <Boxes size={I} /> }, { id: 'twin', label: 'Facilities and floors', icon: <Building2 size={I} /> }, { id: 'lifecycle', label: 'Daily flow', icon: <Workflow size={I} />, demoOnly: true }] },
  { title: 'Transport', icon: <Truck size={I} />, items: [{ id: 'shipments', label: 'Shipments', icon: <Truck size={I} /> }, { id: 'assets', label: 'Community assets', icon: <Radar size={I} />, demoOnly: true }] },
  { title: 'Reporting', icon: <FileText size={I} />, items: [{ id: 'provenance', label: 'Recycling proof', icon: <Recycle size={I} />, demoOnly: true }, { id: 'esg', label: 'Impact', icon: <Leaf size={I} />, demoOnly: true }] },
  { title: 'Administration', icon: <Settings2 size={I} />, items: [{ id: 'admin', label: 'Super Admin', icon: <Shield size={I} />, adminOnly: true }, { id: 'status', label: 'Device status', icon: <Cpu size={I} />, adminOnly: true }, { id: 'sites', label: 'Sites', icon: <MapPinned size={I} />, siteAdmin: true }, { id: 'team', label: 'Team', icon: <UsersRound size={I} />, teamOnly: true }, { id: 'help', label: 'Help and training', icon: <BookOpen size={I} />, always: true }, { id: 'account', label: 'My account', icon: <UserCircle size={I} />, always: true }] },
]
const JUMPS: [string, number][] = [['Morning delivery', 335], ['Recycling runs', 612], ['Day operations', 600], ['Evening collection', 1045], ['Decon processing', 1230], ['Next morning', 1760]]
const visible = (i: NavItem, role: Role) => { const u = useAuth.getState().user; if (i.demoOnly && useStore.getState().mode === 'live') return false; if (i.always) return !!u; if (i.adminOnly) return u?.role === 'superadmin'; if (i.siteAdmin) { const id = u?.role === 'superadmin' ? (role === 'superadmin' ? '' : role) : u?.role === 'org_admin' ? u.org_id : ''; const o = useAuth.getState().orgs.find((x) => x.id === id); return !!o && o.kind !== 'customer' }; if (i.teamOnly) return u?.role === 'org_admin' && useAuth.getState().orgs.find((o) => o.id === u.org_id)?.kind !== 'customer'; return hasFeature(role, i.id) }
/** Plain words people may type when they look for a page. */
const FIND_WORDS: Record<string, string> = {
  command: 'home start overview today', map: 'live map locations pins people trackers vehicles phones laptops where', scan: 'scan station camera barcode qr', alerts: 'warnings problems notifications', qrdash: 'curtains overview overdue due summary',
  qrproducts: 'products curtains list types search codes filter', qrinstall: 'hang install fit curtain bay put up', qrtakedown: 'take down remove swap replace curtain', qrregister: 'register labels codes product type scan import excel new', qrlocations: 'wards bays hospital chart floors items capacity import export excel set up add',
  qrreports: 'reports export excel csv installations take-downs history', qrlabels: 'generate print labels qr codes batch make', shipments: 'deliveries book send transport customer link tracking move', planner: 'laundry arrivals', inventory: 'laundry items rfid import excel list',
  twin: 'facilities floors rooms building', whdash: 'warehouse stock dashboard', whscan: 'warehouse smart scan', whitems: 'stock items products sku import excel', whlocations: 'shelves bins zones warehouse import excel', whledger: 'movements history audit export',
  whreceive: 'goods in receive deliveries stock', whissue: 'goods out issue send stock', whpack: 'pack order', whorders: 'orders', whcount: 'cycle count stock take', sites: 'sites locations hospitals customers addresses add place map pin',
  team: 'team users staff accounts passwords add people', help: 'help guide training how to instructions support manual', account: 'my account password sign out profile details change', admin: 'super admin clients setup', status: 'device status trackers readers health online',
}
/** What each page is for. Shown when the pointer rests on its name in the menu. */
const NAV_TIPS: Record<string, string> = {
  custdash: 'Curtains at the hospitals shared with you (read only)',
  command: 'Your starting page: what needs doing today', map: 'See where people, phones and vehicles are right now', scan: 'Scan a code to look it up or record it', alerts: 'Problems that need attention, such as overdue curtains',
  qrdash: 'Curtain totals: hanging, overdue and due soon', qrproducts: 'Every curtain and product type, with search', qrinstall: 'Scan a curtain and put it in a bay', qrtakedown: 'Take a curtain down, say why, and swap it', qrregister: 'Bring newly labelled curtains onto the system', qrlocations: 'Your locations, wards and bays', qrreports: 'Reports you can filter and download',
  whdash: 'Warehouse stock summary', whscan: 'Scan any stock code and see what to do', whinsights: 'What is moving, and what is running low', whitems: 'Every stock item', whlocations: 'Shelves, bins and zones', whledger: 'Every stock movement, with who and when', whlabels: 'Print labels for stock',
  whreceive: 'Book stock in', whissue: 'Book stock out', whpack: 'Pack an order', whorders: 'Customer orders', whunpack: 'Break a pack into its items', whmove: 'Move stock to another place', whstock: 'Record damaged items and repairs', whcount: 'Count stock and fix differences',
  planner: 'Laundry loads that are due', inventory: 'Tagged laundry items', twin: 'Facilities, floors and rooms', lifecycle: 'A day in the life of the linen (example data)', shipments: 'Book and follow deliveries', assets: 'Community assets (example data)',
  provenance: 'Proof of recycling (example data)', esg: 'Environmental impact (example data)', admin: 'Clients and set-up (Super Admin only)', status: 'Whether trackers and readers are online', sites: 'Hospitals, depots and other places', team: 'Add people and choose what they can open',
  help: 'Guides and training for what you can use', account: 'Your details, password and location sharing',
}
/** Every page this person may open, for the search box. */
export const navItems = (role: Role): FindItem[] => [
  ...GROUPS.flatMap((g) => g.items.filter((i) => visible(i, role)).map((i) => ({ id: i.id, label: i.label, group: g.title, icon: i.icon, words: FIND_WORDS[i.id] }))),
  ...(hasFeature(role, 'qrlabels') ? [{ id: 'qrlabels', label: 'Generate QR codes', group: 'Curtains · QR', icon: <QrCode size={I} />, words: FIND_WORDS.qrlabels }] : []),
]
export const allowedPages = (role: Role) => GROUPS.flatMap((g) => g.items).filter((i) => visible(i, role)).map((i) => i.id)
  .concat(['item'], ['map', 'qrlocations', 'qrdash', 'sites'].some((f) => f === 'sites' ? GROUPS.some((g) => g.items.some((i) => i.siteAdmin && visible(i, role))) : hasFeature(role, f)) ? ['place'] : []).concat(hasFeature(role, 'qrlabels') ? ['qrlabels'] : [])

/** Curtain jobs come first for the people who do them; accounts without them see the others as before. */
const NAV_PRIORITY = ['command', 'qrinstall', 'qrtakedown', 'qrlocations', 'scan', 'custdash', 'shipments', 'map', 'whscan', 'whreceive', 'qrdash', 'whdash', 'alerts', 'planner', 'inventory', 'help', 'account']
const SHORT: Record<string, string> = { qrinstall: 'Hang', qrtakedown: 'Take down', qrlocations: 'Chart', qrdash: 'Curtains' }
/** The phone's thumb bar: the four things this person uses most, and More for the rest. Only what their account may open. */
function BottomNav({ role, active, onGo, onMore }: { role: Role; active: string; onGo: (id: string) => void; onMore: () => void }) {
  const ok = allowedPages(role); const all = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, accent: ACCENT[g.title] ?? '#6a57e6' })))
  const picks = NAV_PRIORITY.filter((id) => ok.includes(id)).slice(0, 4).map((id) => all.find((i) => i.id === id)!).filter(Boolean)
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 xl:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-2 mb-2 flex items-stretch rounded-[22px] border border-white/70 bg-white/85 p-1.5 shadow-[0_10px_40px_-8px_rgba(60,50,160,.45)] backdrop-blur-xl">
        {picks.map((i) => { const on = active === i.id; return (
          <button key={i.id} onClick={() => onGo(i.id)} aria-current={on ? 'page' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-0 py-2 text-[11px] font-bold tracking-tight transition" style={{ color: on ? i.accent : '#7a839b', background: on ? `${i.accent}14` : undefined }}>
            {on && <i className="absolute -top-1 h-1 w-8 rounded-full" style={{ background: i.accent, boxShadow: `0 0 14px ${i.accent}` }} />}
            <span className="grid h-6 w-6 place-items-center [&>svg]:h-[22px] [&>svg]:w-[22px]">{i.icon}</span><span className="max-w-full truncate">{SHORT[i.id] ?? i.label.replace('Scan station', 'Scan').replace('Shipments', 'Ship').split(' ')[0]}</span></button>) })}
        <button onClick={onMore} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-2 text-[11px] font-bold text-stone-500"><span className="grid h-6 w-6 place-items-center"><Ellipsis size={22} /></span>More</button>
      </div>
    </nav>)
}

export function Layout({ children }: { children: ReactNode }) {
  const { t, playing, speed, page, role, mode, set, setRole, tick } = useStore()
  const { user, orgs, signOut } = useAuth(); const isSuper = user?.role === 'superadmin'; const org = orgs.find((o) => o.id === role)
  const [shut, setShut] = useState<string[]>(() => { try { const v = localStorage.getItem('nav-shut'); if (v) return JSON.parse(v) } catch { /* use the default */ } const mine = GROUPS.filter((g) => g.title !== 'Overview' && g.items.some((i) => visible(i, role))); return mine.length <= 3 ? [] : GROUPS.map((g) => g.title) })
  const flip = (t: string) => setShut((c) => { const n = c.includes(t) ? c.filter((x) => x !== t) : [...c, t]; try { localStorage.setItem('nav-shut', JSON.stringify(n)) } catch { /* ignore */ } return n })
  const [menu, setMenu] = useState(false); const mainRef = useRef<HTMLElement>(null); const [find, setFind] = useState(false)
  useEffect(() => { // Ctrl or Command + K, or the / key outside a box, opens the search
    const k = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind((f) => !f) } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setFind(true) } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  useEffect(() => { mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior }) }, [page])
  const live = useAttention((a) => a.rows); const welcome = useHelpSeen((h) => h.welcome)
  const pwNeeded = usePasswordNotice((p) => p.needed)
  useEffect(() => { if (user) { void useHelpSeen.getState().check(user); void usePasswordNotice.getState().check(user, orgs.find((o) => o.id === user.org_id)?.kind === 'customer') } }, [user, orgs])
  useEffect(() => { if (mode !== 'live' || !user) return; const go = () => { if (document.visibilityState === 'visible') void useAttention.getState().refresh(isSuper) }; go(); const i = setInterval(go, 60000); return () => clearInterval(i) }, [mode, user, isSuper])
  const open = (mode === 'live' ? attentionCount(live) + (pwNeeded ? 1 : 0) : alertsFor(role).filter((a) => a.t <= t && a.sev !== 'info' && a.sev !== 'low').length)
  useEffect(() => { let last = performance.now(); const id = setInterval(() => { const n = performance.now(); tick(n - last); last = n }, 100); return () => clearInterval(id) }, [tick])
  useEffect(() => { const f = () => set({ page: location.hash.slice(1) || 'command' }); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [set])
  useEffect(() => { const ok = allowedPages(role); if (!ok.includes(page)) go(ok.includes('command') ? 'command' : ok[0] ?? 'help') }, [role, page, mode, user, orgs])
  const active = page === 'item' ? 'inventory' : page === 'place' ? (hasFeature(role, 'map') ? 'map' : 'qrlocations') : page
  const isCust = !isSuper && org?.kind === 'customer'
  const pageTitle = isCust && active === 'shipments' ? 'My deliveries' : page === 'place' ? 'Location' : GROUPS.flatMap((g) => g.items).find((i) => i.id === active)?.label ?? 'Tex-Trak'
  const nav = (id: string) => { go(id); setMenu(false) }

  const Side = (
    <div className="nav-glass flex h-full flex-col border-r border-stone-200/80 text-stone-600">
      <button onClick={() => nav(hasFeature(role, 'command') ? 'command' : hasFeature(role, 'custdash') ? 'custdash' : hasFeature(role, 'shipments') ? 'shipments' : 'help')} className="flex items-center gap-3 px-6 pb-5 pt-6"><span className="logo-glow"><Logo size={42} /></span><span className="text-left"><span className="block text-[20px] font-semibold leading-none tracking-tight text-stone-900">Tex-Trak</span><span className="mt-1 block text-[11.5px] font-semibold text-stone-400">Track · Trace · Prove</span></span></button>
      <nav className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-1">
        {GROUPS.map((g) => { const items = g.items.filter((i) => visible(i, role)); if (!items.length) return null
          const has = items.some((i) => i.id === active); const flat = g.title === 'Overview'; const closed = !flat && shut.includes(g.title) && !has && !(welcome && items.some((x) => x.id === 'help')); const ac = ACCENT[g.title] ?? '#6a57e6'
          const badge = g.title === 'Overview' ? 0 : items.length
          return (
          <div key={g.title} style={{ '--ac': ac } as React.CSSProperties} className={flat ? 'pb-2' : ''}>
            {flat && <div className="px-3 pb-1.5 pt-1 text-[10.5px] font-bold uppercase tracking-[0.16em] text-stone-400">Main</div>}
            {!flat && <button onClick={() => flip(g.title)} aria-expanded={!closed} className={`group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[12.5px] font-bold transition ${has ? 'text-stone-900' : 'text-stone-500 hover:bg-white/80 hover:text-stone-800'}`}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg transition group-hover:scale-105" style={{ background: `${ac}${has ? '26' : '14'}`, color: ac }}>{g.icon}</span><span className="flex-1 uppercase tracking-[0.08em]">{g.title}</span>
              {closed && badge > 0 && <span className="rounded-full bg-stone-100 px-1.5 text-[10.5px] font-bold leading-4 text-stone-500">{badge}</span>}
              {closed && has && <i className="h-1.5 w-1.5 rounded-full" style={{ background: ac }} />}
              <ChevronDown size={15} className={`text-stone-400 transition-transform ${closed ? '-rotate-90' : ''}`} /></button>}
            {!closed && <div className={flat ? '' : 'ml-[22px] mt-0.5 mb-1.5 border-l-2 pl-2'} style={flat ? undefined : { borderColor: `${ac}33` }}>
              {items.map((i, n) => (<div key={i.id}>
                {i.sub && <div className={`px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400 ${n ? 'pt-3' : 'pt-1'}`}>{i.sub}</div>}
                <button onClick={() => nav(i.id)} title={NAV_TIPS[i.id]} className={`nav-item ${i.id === 'help' && welcome ? 'help-welcome' : ''} relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] font-medium transition ${active === i.id ? 'nav-active font-semibold text-stone-900' : 'text-stone-600 hover:translate-x-0.5 hover:bg-white/80 hover:text-stone-900'}`}>
                  {active === i.id && <i className="nav-bar absolute -left-[11px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full" style={{ background: ac }} />}
                  <span style={{ color: active === i.id ? ac : undefined }} className={active === i.id ? '' : 'text-stone-400'}>{i.icon}</span><span className="flex-1">{i.label}</span>
                  {i.id === 'help' && welcome && <span className="rounded-full bg-cyan-600 px-2 text-[10.5px] font-bold leading-4 text-white">Start here</span>}
                  {i.id === 'alerts' && open > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[10.5px] font-bold leading-4 text-white">{open}</span>}
                </button></div>))}</div>}
          </div>) })}
      </nav>
      <div className="border-t border-stone-200/80 bg-white/60 p-3">
        <div className="flex items-center gap-1"><button onClick={() => nav('account')} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-stone-50"><span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-[14px] font-semibold text-white shadow-sm">{(user?.full_name ?? '?')[0]}<i className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" /></span><span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-stone-900">{user?.full_name}</span><span className="block truncate text-[12px] text-stone-400">{user ? (isSuper ? ROLE_LABEL.superadmin : `${ROLE_LABEL[user.role]} · ${orgs.find((o) => o.id === user.org_id)?.name ?? ''}`) : ''}</span></span></button>
          <button onClick={() => { const n = useQr.getState().ops.filter((o) => o.state === 'pending').length; if (n && !confirm(`${n} saved scan${n === 1 ? ' has' : 's have'} not been sent yet. If you sign out now they stay on this phone until you sign in again and have a connection. Sign out anyway?`)) return; void signOut() }} title="Sign out" aria-label="Sign out" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"><LogOut size={17} /></button></div>
        <DownloadApp variant="link" />
        <div className="mt-1 px-2 text-[11px] font-medium text-stone-400">Developed by CIRCAI LTD</div>
      </div>
    </div>)

  return (
    <div className="flex h-full">
      <aside className="hidden w-[264px] shrink-0 xl:block">{Side}</aside>
      {menu && <div className="fixed inset-0 z-50 xl:hidden"><div className="absolute inset-0 bg-stone-900/50" onClick={() => setMenu(false)} /><div className="absolute inset-y-0 left-0 w-[290px] shadow-2xl">{Side}</div></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        {isSuper && role !== 'superadmin' && <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-[14px] font-semibold text-amber-900"><Eye size={16} /> Previewing as {org?.name ?? role}. This is exactly what their users can see.<button onClick={() => setRole('superadmin')} className="rounded-full bg-amber-900 px-3.5 py-1 text-[13px] font-bold text-white">Exit preview</button></div>}
        <SyncBar />
        {pwNeeded && page !== 'account' && !hasFeature(role, 'alerts') && <div role="status" className="flex flex-wrap items-center justify-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-[14.5px] font-semibold text-amber-900"><span>Your administrator chose your password. Please choose your own.</span><button onClick={() => { nav('account'); setTimeout(() => document.getElementById('change-password')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150) }} title="Go to the change-password form" className="rounded-full bg-amber-700 px-4 py-1.5 text-[13.5px] font-bold text-white hover:bg-amber-800">Change password</button></div>}
        {welcome && page !== 'help' && <div role="status" className="flex flex-wrap items-center justify-center gap-3 border-b border-cyan-200 bg-cyan-50 px-4 py-2.5 text-[14.5px] font-semibold text-cyan-900"><BookOpen size={17} className="shrink-0" /><span>Welcome to Tex-Trak. Start with <b>Help and training</b>: a short guide to the things you can do here.</span><button onClick={() => nav('help')} title="Open the guide for the parts of Tex-Trak you can use" className="rounded-full bg-cyan-700 px-4 py-1.5 text-[13.5px] font-bold text-white hover:bg-cyan-800">Open Help and training</button></div>}
        <header className="top-glass relative z-10 flex items-center gap-3 border-b border-stone-200/70 px-3 py-2 sm:px-4 sm:py-3.5 xl:px-8">
          <button onClick={() => setMenu(true)} className={`place-items-center rounded-full border border-stone-200 xl:hidden ${isCust ? 'order-last ml-1 flex h-12 shrink-0 items-center gap-2 bg-white px-4 text-[16px] font-extrabold text-stone-900' : 'grid h-10 w-10'}`} aria-label="Menu"><Menu size={isCust ? 22 : 18} />{isCust && 'Menu'}</button>
          <div className="min-w-0 sm:hidden"><div className="truncate text-[17px] font-extrabold leading-tight text-stone-900">{pageTitle}</div><div className="truncate text-[11.5px] font-semibold text-stone-400">{role === 'superadmin' ? 'All clients' : org?.name}</div></div>
          <div className="hidden min-w-0 items-center gap-2 text-[14px] font-semibold sm:flex"><span className="live-dot shrink-0" style={{ background: role === 'superadmin' ? '#131a2e' : org?.color ?? '#5a46e0' }} /><span className="truncate text-stone-800">{role === 'superadmin' ? 'All clients' : org?.name}</span>{role !== 'superadmin' && org?.tagline && <span className="hidden truncate text-stone-500 sm:inline">· {org.tagline}</span>}</div>
          <div className="ml-auto flex items-center gap-2">
            {!isCust && <button onClick={() => setFind(true)} aria-label="Search for a page" aria-haspopup="dialog" className="hidden h-11 w-[260px] items-center gap-2.5 rounded-xl border border-stone-300 bg-white px-3.5 text-left text-[14.5px] font-medium text-stone-500 shadow-sm hover:border-cyan-500 hover:text-stone-700 sm:flex lg:w-[340px]"><Search size={18} className="shrink-0 text-cyan-700" /><span className="min-w-0 flex-1 truncate">Search pages, e.g. wards, register</span><kbd className="mono hidden rounded-md bg-stone-100 px-1.5 py-0.5 text-[11px] font-semibold text-stone-500 lg:inline">Ctrl K</kbd></button>}
            {mode === 'demo' && <span className="rounded-full bg-amber-100 px-3 py-1 text-[12.5px] font-bold uppercase tracking-wide text-amber-900" title="Everything you see is an example day. Nothing here is real.">Demo data</span>}
            {isSuper && <div className="hidden rounded-lg bg-stone-100 p-0.5 sm:flex" title="Choose between your real data and the built-in example day">{(['live', 'demo'] as const).map((m) => <button key={m} onClick={() => set({ mode: m })} className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${mode === m ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}>{m === 'live' ? 'Live data' : 'Demo data'}</button>)}</div>}
          </div>
        </header>
        {!isCust && <div className="border-b border-stone-200/70 bg-white/90 px-3 py-2 sm:hidden"><button onClick={() => setFind(true)} aria-label="Search for a page" aria-haspopup="dialog" className="flex h-12 w-full items-center gap-3 rounded-xl border border-stone-300 bg-white px-4 text-left text-[15.5px] font-medium text-stone-500"><Search size={19} className="shrink-0 text-cyan-700" /><span className="truncate">Search pages, e.g. wards, register</span></button></div>}
        <main ref={mainRef} className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${mode === 'demo' ? 'pb-44 xl:pb-28' : isCust ? 'pb-4' : 'pb-28 xl:pb-8'}`}>{children}
          <footer className="mx-auto max-w-[1500px] px-4 pb-4 pt-1 text-center text-[13px] font-semibold text-stone-400 sm:px-8 sm:pb-6 sm:pt-2">Tex-Trak · Developed by CIRCAI LTD</footer></main>
        {!isCust && <BottomNav role={role} active={active} onGo={nav} onMore={() => setMenu(true)} />}
        {find && <QuickFind items={navItems(role)} suggested={NAV_PRIORITY.map((id) => navItems(role).find((i) => i.id === id)).filter((i): i is FindItem => !!i).slice(0, 7)} onGo={(id) => { setFind(false); nav(id) }} onClose={() => setFind(false)} />}
        <GuidedTour />
        {mode === 'demo' && <div className="fixed bottom-24 left-3 right-3 z-40 xl:bottom-3 mx-auto flex max-w-[860px] items-center gap-3 rounded-full border border-stone-200 bg-white/95 px-3 py-2 shadow-[0_18px_50px_-18px_rgba(19,26,46,.45)] backdrop-blur xl:left-[288px] sm:gap-4 sm:px-4">
          <button onClick={() => set({ playing: !playing })} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-900 text-white transition hover:bg-stone-700" title={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
          <div className="shrink-0"><div className="mono text-[17px] font-medium leading-none text-stone-900">{fmtClock(t).slice(0, 5)}</div><div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">{t >= 1440 ? 'Day 2' : 'Day 1'}</div></div>
          <input type="range" min={T0} max={T1} step={0.5} value={t} onChange={(e) => set({ t: +e.target.value })} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-cyan-600" aria-label="Time" />
          <select value={speed} onChange={(e) => set({ speed: +e.target.value })} className="hidden rounded-full border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 sm:block">{SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}</select>
          <select value="" onChange={(e) => { if (e.target.value) { jump(+e.target.value); set({ playing: true }) } }} className="w-[92px] rounded-full border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 sm:w-auto"><option value="">Jump to</option>{JUMPS.map(([n, m]) => <option key={n} value={m}>{n}</option>)}</select>
        </div>}
      </div>
    </div>
  )
}
