import { useState } from 'react'
import { Page } from '../components/ui'
import { go, useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { btnGhost, btnPrimary, Notice, ScanField, useFlash } from './ui'
import { normalise, placeText, useQr, type Loc } from './store'
import { BayChooser } from './BayChooser'
import { Step } from './Step'
import { ScanLog } from './ScanLog'

/** Hang a curtain in two steps: scan it, then tap its bay on the ward chart. */
export default function Install() {
  const st = useQr(); const role = useStore((s) => s.role); const { flash, ok, err, clear } = useFlash()
  const [code, setCode] = useState('') // the curtain in the fitter's hands
  const p = code ? st.products[code] : undefined
  const canRegister = hasFeature(role, 'qrregister'); const hasWards = st.locs.length > 0
  const ready = !!p && p.status === 'registered'

  const take = (raw: string) => { const c = normalise(raw); if (c) { setCode(c); clear() } }
  const register = async () => { const r = await useQr.getState().register([code], {}); if (r.error) return err(r.error); if (r.added.length) ok(`${code} registered. Now choose its bay.`) }
  const hang = async (l: Loc, takenBy?: string) => {
    if (takenBy) return err(`${l.bay} already has ${takenBy}. Choose an empty bay, or take that one down first.`)
    const place = { hospitalId: l.hospitalId, floor: l.floor, ward: l.ward, bay: l.bay }
    const r = await useQr.getState().install(code, place); if (!r.ok) return err(r.message)
    ok(`${code} hung at ${placeText(useQr.getState(), place)}${r.queued ? ' · saved on this phone' : ''}`); setCode('')
  }

  return (
    <Page title="Install" sub="Hang a curtain">
      <div className="mx-auto max-w-[1100px] space-y-4">
        {flash && <Notice kind={flash.kind} onClose={clear}>{flash.text}</Notice>}
        <Step n={1} title="Scan the curtain" state={ready ? 'done' : 'now'} summary={<span className="mono font-bold">{code}</span>} onChange={() => { setCode(''); clear() }}>
          <ScanField instant action="Next" placeholder="Or type the code" label="Scan the label on the curtain you are hanging" onScan={take} />
          {code && !p && <div className="mt-4 rounded-2xl bg-amber-50 p-4"><p className="text-[15.5px] font-bold text-amber-950"><span className="mono">{code}</span> is not registered yet.</p>
            <p className="mt-1 text-[14px] text-amber-900">{canRegister ? 'If you typed or scanned it correctly, register it and carry on.' : 'Check the code, or ask your administrator to register it.'}</p>
            <div className="mt-3 flex flex-wrap gap-2">{canRegister && <button onClick={() => void register()} className={btnPrimary}>Register it and carry on</button>}<button onClick={() => setCode('')} className={btnGhost}>Scan again</button></div></div>}
          {p?.status === 'in_use' && <div className="mt-4 rounded-2xl bg-sky-50 p-4"><p className="text-[15.5px] font-bold text-sky-950"><span className="mono">{code}</span> is already hanging.</p><p className="mt-1 text-[14px] text-sky-900">{placeText(st, p.place)}</p>
            {hasFeature(role, 'qrtakedown') && <button onClick={() => go('qrtakedown')} className={`${btnGhost} mt-3`}>Go to Take down</button>}</div>}
          {p?.status === 'removed' && <div className="mt-4 rounded-2xl bg-amber-50 p-4"><p className="text-[15.5px] font-bold text-amber-950"><span className="mono">{code}</span> was taken down earlier.</p><p className="mt-1 text-[14px] text-amber-900">Register it again once it is clean and back in stock.</p>{canRegister && <button onClick={() => void register()} className={`${btnPrimary} mt-3`}>It is back in stock: register again</button>}</div>}
          {p?.status === 'retired' && <p className="mt-4 rounded-2xl bg-rose-50 p-4 text-[15px] font-bold text-rose-900"><span className="mono">{code}</span> has been retired and cannot be hung.</p>}
          {!hasWards && !code && <div className="mt-4 rounded-2xl bg-stone-50 p-4 text-[14.5px] text-stone-700">No wards or bays are set up yet, so a curtain has nowhere to go. {hasFeature(role, 'qrlocations') ? <button onClick={() => go('qrlocations')} className="font-bold text-cyan-700 underline underline-offset-4">Set up wards</button> : 'Ask your administrator.'}</div>}
        </Step>
        <Step n={2} title={ready ? 'Tap the bay it is going in' : 'Choose its bay'} state={ready ? 'now' : 'later'}>
          <BayChooser holding={code} onPick={(l, taken) => void hang(l, taken)} />
        </Step>
        <ScanLog kinds={['install']} />
      </div>
    </Page>)
}
