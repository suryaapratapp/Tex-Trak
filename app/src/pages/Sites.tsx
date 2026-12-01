import { useEffect, useState } from 'react'
import { BarChart3, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { Card, Page } from '../components/ui'
import { ask } from '../components/Confirm'
import { SiteSheet } from '../components/SiteForm'
import { btnPrimary, Notice, useFlash } from '../qr/ui'
import { supabase } from '../lib/supabase'
import { useInfra, type DbSite } from '../lib/infra'
import { openPlace, useSiteOrg } from '../lib/sites'
import { hasFeature, KIND_COLOR, KIND_GLYPH, KIND_LABEL } from '../sim/registry'

/** A client administrator's own sites: the places on the Live map, at either end of a shipment, and behind curtain locations. */
export default function Sites() {
  const org = useSiteOrg(); const all = useInfra((s) => s.sites); const loaded = useInfra((s) => s.loaded)
  const [form, setForm] = useState<{ site?: DbSite } | null>(null); const [links, setLinks] = useState<Record<string, string>>({}); const [version, setVersion] = useState(0)
  const { flash, ok, err, clear } = useFlash()
  useEffect(() => { void useInfra.getState().load() }, [])
  const curtains = !!org && hasFeature(org, 'qrlocations')
  useEffect(() => {
    if (!org || !curtains) return
    void supabase.from('qr_hospitals').select('name,site_id').eq('org_id', org).not('site_id', 'is', null).then(({ data }) => setLinks(Object.fromEntries((data ?? []).map((h) => [h.site_id as string, h.name as string]))))
  }, [org, curtains, version])
  if (!org) return <Page title="Sites"><Card className="p-8 text-center text-[14.5px] text-stone-500">Only a client administrator can manage sites. As Super Admin, preview a client, or use Super Admin and then Sites.</Card></Page>

  const mine = all.filter((s) => s.org_id === org); const shared = all.filter((s) => s.org_id === null)
  const remove = async (s: DbSite) => {
    if (!(await ask(`Remove ${s.name}?`, 'Remove'))) return
    const { data, error } = await supabase.rpc('site_remove', { p_org: org, p_id: s.id }); const r = data as { ok: boolean; message: string } | null
    if (error || !r?.ok) return err(error?.message ?? r?.message ?? 'It could not be removed.')
    ok(r.message); await useInfra.getState().load(); setVersion((v) => v + 1)
  }
  const row = (s: DbSite, own: boolean) => (
    <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[17px] text-white" style={{ background: KIND_COLOR[s.kind] ?? '#6759e4' }}>{KIND_GLYPH[s.kind] ?? '●'}</span>
      <div className="min-w-[12rem] flex-1"><div className="text-[15.5px] font-bold text-stone-900">{s.name}</div>
        <div className="text-[13px] text-stone-500">{KIND_LABEL[s.kind] ?? s.kind} · {s.radius_m} m zone · {s.address || `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`}</div>
        {links[s.id] && <div className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-cyan-800"><MapPin size={13} />Curtain location: {links[s.id]}</div>}</div>
      <div className="flex gap-1.5">
        <button onClick={() => openPlace({ site: s.id })} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-cyan-50 px-3.5 text-[14px] font-bold text-cyan-800"><BarChart3 size={15} />Dashboard</button>
        {own && <><button onClick={() => { clear(); setForm({ site: s }) }} aria-label={`Edit ${s.name}`} title="Edit" className="grid h-11 w-11 place-items-center rounded-xl text-stone-500 hover:bg-stone-100"><Pencil size={17} /></button>
          <button onClick={() => void remove(s)} aria-label={`Remove ${s.name}`} title="Remove" className="grid h-11 w-11 place-items-center rounded-xl text-stone-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={17} /></button></>}
      </div></li>)

  return (
    <Page title="Sites" sub="Your hospitals, customers and other places" right={<button onClick={() => { clear(); setForm({}) }} className={`${btnPrimary} flex items-center gap-2`}><Plus size={17} />Add location</button>}>
      <div className="space-y-4">
        {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
        <Card>{!loaded ? <p className="p-8 text-center text-stone-400">Loading…</p> : mine.length === 0 ? <div className="p-8 text-center"><MapPin className="mx-auto text-stone-300" size={34} /><p className="mt-2 text-[16px] font-bold text-stone-700">No sites yet</p><p className="text-[14px] text-stone-500">Add a hospital or customer. It appears on the Live map and in the shipment form.</p></div> : <ul className="divide-y divide-stone-100">{mine.map((s) => row(s, true))}</ul>}</Card>
        {shared.length > 0 && <Card><div className="border-b border-stone-100 px-5 py-3.5"><h2 className="text-[16px] font-extrabold text-stone-900">Shared sites</h2><p className="text-[13.5px] text-stone-500">Added by Tex-Trak for everyone. You can use them but not change them.</p></div><ul className="divide-y divide-stone-100">{shared.map((s) => row(s, false))}</ul></Card>}
      </div>
      {form && <SiteSheet org={org} site={form.site} onClose={() => setForm(null)} onSaved={(r) => { ok(r.message); setVersion((v) => v + 1) }} />}
    </Page>)
}
