import { useState } from 'react'
import { Building2 } from 'lucide-react'
import { go, useStore } from '../store'
import { hasFeature } from '../sim/registry'
import { btnPrimary } from './ui'
import { bayItems, slotsOf, sortFloors, sortNames, useQr, type Loc } from './store'
import { usePhone } from '../lib/usePhone'
import { WardPlan } from './WardPlan'
import { rememberHospital, rememberedHospital } from './remember'

/** "Where is it going?": the ward chart, where tapping an empty bay chooses it. */
export function BayChooser({ holding, onPick }: { holding: string; onPick: (l: Loc) => void }) {
  const { hospitals, locs, products, org } = useQr(); const role = useStore((s) => s.role)
  const [hid, setHid] = useState(() => rememberedHospital(org)); const [floorPick, setFloor] = useState(''); const [wardPick, setWard] = useState(''); const phone = usePhone()
  const withBays = hospitals.filter((h) => locs.some((l) => l.hospitalId === h.id))
  const hospital = withBays.find((h) => h.id === hid) ?? withBays[0]
  if (!hospital) {
    const manage = hasFeature(role, 'qrlocations')
    return (
      <div className="py-6 text-center"><Building2 className="mx-auto text-stone-300" size={36} /><h3 className="mt-2 text-[17px] font-extrabold text-stone-900">No wards or bays yet</h3>
        <p className="mx-auto mt-1 max-w-sm text-[14.5px] text-stone-500">{manage ? 'Add a hospital, a ward and its bays once. Then you can hang curtains.' : 'Ask your administrator to add the wards and bays. Then you can hang curtains.'}</p>
        {manage && <button onClick={() => go('qrlocations')} className={`${btnPrimary} mt-4`}>Set up wards</button>}</div>)
  }
  const mine = locs.filter((l) => l.hospitalId === hospital.id); const floors = sortFloors([...new Set(mine.map((l) => l.floor))]); const floor = floors.includes(floorPick) ? floorPick : floors[0]
  const onFloor = mine.filter((l) => l.floor === floor); const wards = sortNames([...new Set(onFloor.map((l) => l.ward))])
  const free = (w: string) => onFloor.filter((l) => l.ward === w).reduce((a, l) => a + Math.max(0, slotsOf(l) - bayItems(products, l).length), 0)
  const ward = wards.includes(wardPick) ? wardPick : wards.find((w) => free(w) > 0) ?? wards[0]
  const chip = (on: boolean, dark = false) => `min-h-[44px] shrink-0 rounded-full px-4 text-[14.5px] font-bold ${on ? (dark ? 'bg-stone-900 text-white' : 'bg-cyan-600 text-white') : 'bg-stone-100 text-stone-700'}`
  return (
    <div className="space-y-2">
      {withBays.length > 1 && <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Hospital">{withBays.map((h) => <button key={h.id} role="tab" aria-selected={h.id === hospital.id} onClick={() => { setHid(h.id); setFloor(''); rememberHospital(org, h.id) }} className={chip(h.id === hospital.id, true)}>{h.name}</button>)}</div>}
      {withBays.length === 1 && !phone && <p className="text-[15px] font-extrabold text-stone-900">{hospital.name}</p>}
      {floors.length > 1 && <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Floor">{floors.map((f) => <button key={f} role="tab" aria-selected={f === floor} onClick={() => setFloor(f)} className={chip(f === floor)}>{f}</button>)}</div>}
      {phone && wards.length > 1 && <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="Ward">{wards.map((w) => <button key={w} role="tab" aria-selected={w === ward} onClick={() => setWard(w)} className={`min-h-[44px] min-w-0 rounded-xl border-2 px-2.5 py-0.5 text-left leading-tight ${w === ward ? 'border-cyan-600 bg-cyan-50' : 'border-stone-200 bg-white'}`}><span className="block truncate text-[14px] font-extrabold text-stone-900">{w}</span><span className="block text-[12px] font-semibold text-stone-500">{free(w) ? `${free(w)} free` : 'full'}</span></button>)}</div>}
      <WardPlan locs={phone ? onFloor.filter((l) => l.ward === ward) : onFloor} single={phone} products={products} holding={holding} onBay={onPick} />
    </div>)
}
