import { useEffect, useState } from 'react'
import { Page } from '../components/ui'
import { btnGhost, btnPrimary, Field, inputCls, Notice, Section } from './ui'
import { ask } from '../components/Confirm'
import { ROLE_LABEL, useAuth } from '../lib/auth'
import { PasswordInput } from '../components/PasswordInput'
import { feedback, isNative } from '../lib/offline'
import { hasPin, removePin, setPin } from '../lib/pin'
import { FEATURES } from '../sim/features'

export default function Account(): React.ReactElement {
  const { user, orgs, changePassword, signOutEverywhere } = useAuth(); const isCust = orgs.find((o) => o.id === user?.org_id)?.kind === 'customer'; const [pin, setP] = useState(''); const [pinMsg, setPinMsg] = useState(''); const [f, setF] = useState({ cur: '', next: '', rep: '' }); const [m, setM] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  if (!user) return <></>
    const org = orgs.find((o) => o.id === user.org_id)
  const can = user.role === 'superadmin' ? 'Everything on the platform' : user.role === 'org_admin' ? `All ${org?.features.length ?? 0} of ${org?.name}’s features, and managing the team` : `${user.features.length} features: ${FEATURES.filter((x) => user.features.includes(x.id)).map((x) => x.label).join(', ') || 'none yet'}`
  const rows: [string, string][] = [['Username', user.username], ['Name', user.full_name], ['Access level', ROLE_LABEL[user.role]], ...(org ? [['Organisation', org.name] as [string, string]] : []), ['Can use', can]]
  const submit = async () => { if (f.next !== f.rep) return setM({ k: 'error', t: 'The new passwords do not match.' }); const e = await changePassword(f.cur, f.next); if (e) return setM({ k: 'error', t: e }); setM({ k: 'ok', t: 'Password changed. You stay signed in on this device.' }); setF({ cur: '', next: '', rep: '' }) }
  return (
    <Page title="My account" sub="Your sign-in details">
      <div className="mx-auto max-w-[800px] space-y-6">
        <Section title="Signed in as"><dl className="divide-y divide-stone-100">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-3.5 text-[15px]"><dt className="shrink-0 text-stone-500">{k}</dt><dd className="text-right font-bold text-stone-900">{v}</dd></div>)}</dl></Section>
        {isNative && !isCust && <Section title="Quick PIN" sub="Opens the app without a connection">
          <div className="text-[15px] font-semibold text-stone-900">Quick PIN {hasPin(user.id) ? '(on)' : '(off)'}</div>
          <div className="mt-3 flex gap-2"><input value={pin} onChange={(e) => { setP(e.target.value.replace(/\D/g, '').slice(0, 6)); setPinMsg('') }} inputMode="numeric" type="password" placeholder="4 to 6 digits" className="h-12 w-44 rounded-lg border border-stone-200 px-4 text-[16px]" /><button disabled={pin.length < 4} onClick={async () => { await setPin(user.id, pin); setP(''); setPinMsg('PIN saved.') }} className={btnPrimary}>Save</button>{hasPin(user.id) && <button onClick={() => { removePin(); setPinMsg('PIN removed.') }} className="rounded-lg border border-stone-200 px-4 text-[14px] font-medium text-stone-600">Remove</button>}</div>
          {pinMsg && <p className="mt-2 text-[13.5px] text-emerald-700">{pinMsg}</p>}</Section>}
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
