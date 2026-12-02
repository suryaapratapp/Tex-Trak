import { useEffect, useState } from 'react'
import { Page } from '../components/ui'
import { btnGhost, btnPrimary, Field, inputCls, Notice, Section } from './ui'
import { ask } from '../components/Confirm'
import { ROLE_LABEL, useAuth } from '../lib/auth'
import { PasswordInput } from '../components/PasswordInput'
import { feedback, isNative } from '../lib/offline'
import { hasPin, removePin, setPin } from '../lib/pin'
import { askBatteryFree, askLocationAllTheTime, giveConsent, openLocationSettings, refreshNative, startTracking, useTracking } from '../native/tracking'
import { FEATURES } from '../sim/features'

export default function Account(): React.ReactElement {
  const { user, orgs, changePassword, signOutEverywhere } = useAuth(); const isCust = orgs.find((o) => o.id === user?.org_id)?.kind === 'customer'; const tr = useTracking(); const [pin, setP] = useState(''); const [pinMsg, setPinMsg] = useState(''); const [f, setF] = useState({ cur: '', next: '', rep: '' }); const [m, setM] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  useEffect(() => { void refreshNative() }, [])
  if (!user) return <></>
  const ph = tr.phone; const ago = (t: number) => { if (!t) return 'Not yet'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }
  const org = orgs.find((o) => o.id === user.org_id)
  const can = user.role === 'superadmin' ? 'Everything on the platform' : user.role === 'org_admin' ? `All ${org?.features.length ?? 0} of ${org?.name}’s features, and managing the team` : `${user.features.length} features: ${FEATURES.filter((x) => user.features.includes(x.id)).map((x) => x.label).join(', ') || 'none yet'}`
  const rows: [string, string][] = [['Username', user.username], ['Name', user.full_name], ['Access level', ROLE_LABEL[user.role]], ...(org ? [['Organisation', org.name] as [string, string]] : []), ['Can use', can]]
  const submit = async () => { if (f.next !== f.rep) return setM({ k: 'error', t: 'The new passwords do not match.' }); const e = await changePassword(f.cur, f.next); if (e) return setM({ k: 'error', t: e }); setM({ k: 'ok', t: 'Password changed. You stay signed in on this device.' }); setF({ cur: '', next: '', rep: '' }) }
  return (
    <Page title="My account" sub="Your sign-in details">
      <div className="mx-auto max-w-[800px] space-y-6">
        <Section title="Signed in as"><dl className="divide-y divide-stone-100">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-3.5 text-[15px]"><dt className="shrink-0 text-stone-500">{k}</dt><dd className="text-right font-bold text-stone-900">{v}</dd></div>)}</dl></Section>
        {!isCust && <Section title={isNative ? 'This phone' : 'This browser'} sub={isNative ? 'Location and quick PIN' : 'Location sharing while Tex-Trak is open'}>
          <dl className="divide-y divide-stone-100 text-[15px]"><div className="flex justify-between py-3"><dt className="text-stone-500">Name in the tracker list</dt><dd className="font-semibold text-stone-900">{user.username}</dd></div>
            <div className="flex justify-between py-3"><dt className="text-stone-500">Location recording</dt><dd className={`font-semibold ${tr.state === 'on' ? 'text-emerald-600' : 'text-amber-700'}`}>{{ on: 'On', off: 'Off', starting: 'Starting…', denied: 'Blocked in settings', error: 'Problem' }[tr.state]}</dd></div>
            <div className="flex justify-between py-3"><dt className="text-stone-500">Locations waiting to send</dt><dd className="font-semibold text-stone-900">{tr.queued}</dd></div>
            {isNative && ph && <>
              <div className="flex justify-between py-3"><dt className="text-stone-500">Last location recorded</dt><dd className="font-semibold text-stone-900">{ago(ph.lastPoint)}</dd></div>
              <div className="flex justify-between py-3"><dt className="text-stone-500">Last sent to Tex-Trak</dt><dd className="font-semibold text-stone-900">{ago(ph.lastSent)}</dd></div>
              <div className="flex justify-between gap-4 py-3"><dt className="text-stone-500">Location access: &ldquo;Allow all the time&rdquo;</dt><dd className={`shrink-0 font-semibold ${ph.background ? 'text-emerald-600' : 'text-amber-700'}`}>{ph.background ? 'Yes' : 'Not yet'}</dd></div>
              <div className="flex justify-between gap-4 py-3"><dt className="text-stone-500">Battery: &ldquo;Unrestricted&rdquo;</dt><dd className={`shrink-0 font-semibold ${ph.battery ? 'text-emerald-600' : 'text-amber-700'}`}>{ph.battery ? 'Yes' : 'Not yet'}</dd></div></>}</dl>
          {isNative && ph?.error && <p className="mt-3 text-[13.5px] font-medium text-amber-800">{ph.error}</p>}
          {isNative && ph && ph.location && (!ph.background || !ph.battery) && <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-[14px] leading-relaxed text-amber-900"><b>Two quick settings keep recording going when the screen is off or the app is closed.</b>
            <div className="mt-3 flex flex-wrap gap-2">{!ph.background && <button onClick={() => void askLocationAllTheTime()} className={btnPrimary}>Allow all the time</button>}{!ph.battery && <button onClick={() => void askBatteryFree()} className={btnPrimary}>Set battery to unrestricted</button>}</div>
            <p className="mt-2 text-[12.5px] text-amber-800">Android opens its own settings screen. Choose &ldquo;Allow all the time&rdquo; under Location, and &ldquo;Unrestricted&rdquo; (or &ldquo;Don&rsquo;t optimise&rdquo;) under Battery, then come back here.</p></div>}
          <div className="mt-4 flex flex-wrap gap-2">{!tr.consent && <button onClick={async () => { await giveConsent(user.id); await startTracking(user) }} className={btnPrimary}>Turn on location</button>}{tr.state === 'denied' && <button onClick={openLocationSettings} className={btnPrimary}>Open settings</button>}</div>
          {isNative && <div className="mt-6 border-t border-stone-100 pt-5"><div className="text-[15px] font-semibold text-stone-900">Quick PIN {hasPin(user.id) ? '(on)' : '(off)'}</div><p className="mt-1 text-[14px] text-stone-500">Opens the app without a connection.</p>
            <div className="mt-3 flex gap-2"><input value={pin} onChange={(e) => { setP(e.target.value.replace(/\D/g, '').slice(0, 6)); setPinMsg('') }} inputMode="numeric" type="password" placeholder="4 to 6 digits" className="h-12 w-44 rounded-lg border border-stone-200 px-4 text-[16px]" /><button disabled={pin.length < 4} onClick={async () => { await setPin(user.id, pin); setP(''); setPinMsg('PIN saved.') }} className={btnPrimary}>Save</button>{hasPin(user.id) && <button onClick={() => { removePin(); setPinMsg('PIN removed.') }} className="rounded-lg border border-stone-200 px-4 text-[14px] font-medium text-stone-600">Remove</button>}</div>
            {pinMsg && <p className="mt-2 text-[13.5px] text-emerald-700">{pinMsg}</p>}</div>}</Section>}
        <Section title="Scan sounds" sub="Check you can hear both. Turn your phone’s volume up; on an iPhone also switch silent mode off.">
          <div className="grid grid-cols-2 gap-2"><button onClick={() => feedback(true)} className={`${btnGhost} min-h-[52px] !px-2`}>Play success</button><button onClick={() => feedback(false)} className={`${btnGhost} min-h-[52px] !px-2`}>Play error</button></div></Section>
        <Section title="Where you are signed in" sub="Several people can use this account at the same time. Signing out normally ends only the phone or computer in your hand.">
          <button onClick={async () => { if (!(await ask('Sign out on every phone and computer using this account, including this one? Anyone else sharing it will need to sign in again. Their screens usually notice within a couple of minutes.', 'Sign out everywhere'))) return; const e = await signOutEverywhere(); if (e) setM({ k: 'error', t: e }) }} className={`${btnGhost} min-h-[48px]`}>Sign out on every device</button></Section>
        <div id="change-password"><Section title="Change password" sub="Use at least 8 characters.">
          <div className="space-y-4"><Field label="Current password"><PasswordInput value={f.cur} onChange={(v) => setF({ ...f, cur: v })} autoComplete="current-password" /></Field><Field label="New password"><PasswordInput value={f.next} onChange={(v) => setF({ ...f, next: v })} autoComplete="new-password" /></Field><Field label="Repeat new password"><PasswordInput value={f.rep} onChange={(v) => setF({ ...f, rep: v })} autoComplete="new-password" /></Field>
            {m && <Notice kind={m.k} onClose={() => setM(null)}>{m.t}</Notice>}<button disabled={!f.cur || f.next.length < 8} onClick={submit} className={`${btnPrimary} w-full`}>Change password</button></div></Section></div>
      </div>
    </Page>)
}
