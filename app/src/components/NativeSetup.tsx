import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { isNative, kvGet, kvSet } from '../lib/offline'
import { hasPin, setPin } from '../lib/pin'
import { btnPrimary, btnGhost, inputCls } from '../qr/ui'

/** First sign-in on a phone: offer a quick PIN. */
export function NativeSetup() {
  const user = useAuth((s) => s.user); const isCust = useAuth((s) => s.orgs.find((o) => o.id === s.user?.org_id)?.kind === 'customer'); const [step] = useState<1>(1); const [show, setShow] = useState(false); const [pin, setP] = useState(''); const [err, setErr] = useState('')
  useEffect(() => { if (!isNative || !user) return; void kvGet<boolean>(`setup-done:${user.id}`).then((d) => setShow(!d)) }, [user])
  if (!show || !user) return null
  const done = async () => { await kvSet(`setup-done:${user.id}`, true); setShow(false) }
  const savePin = async () => { if (!/^\d{4,6}$/.test(pin)) return setErr('Use 4 to 6 digits.'); await setPin(user.id, pin); await done() }
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-white p-6">
      <div className="w-full max-w-[420px]">
        {step === 1 && <>
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-cyan-50 text-cyan-700"><ShieldCheck size={28} /></span>
          <h1 className="mt-5 text-[26px] font-semibold tracking-tight text-stone-900">Set a quick PIN</h1>
          <p className="mt-3 text-[15.5px] leading-relaxed text-stone-600">A PIN opens the app fast, even with no signal, and keeps it private if the phone is lost. You stay signed in.</p>
          <input value={pin} onChange={(e) => { setP(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr('') }} inputMode="numeric" type="password" placeholder="4 to 6 digits" className={`${inputCls} mt-5 text-center text-[22px] tracking-[0.4em]`} />
          {err && <p className="mt-2 text-[13.5px] font-medium text-rose-600">{err}</p>}
          <div className="mt-6 space-y-3"><button disabled={pin.length < 4} onClick={() => void savePin()} className={`${btnPrimary} w-full`}>Save PIN</button><button onClick={() => void done()} className={`${btnGhost} w-full`}>Skip for now</button></div></>}
        <span hidden>{String(hasPin(user.id))}</span>
      </div></div>)
}
