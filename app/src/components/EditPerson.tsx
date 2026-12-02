import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { btnGhost, btnPrimary, Field, inputCls, Notice } from '../qr/ui'

/** Change a person's name and sign-in username. Their password and access stay the same. */
export function EditPerson({ id, fullName, username, onDone, onCancel }: { id: string; fullName: string; username: string; onDone: (msg: string) => void; onCancel: () => void }) {
  const { api } = useAuth(); const [name, setName] = useState(fullName); const [user, setUser] = useState(username); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const u = user.trim().toLowerCase(); const changed = name.trim() !== fullName || u !== username
  const save = async () => {
    if (!name.trim()) return setErr('Enter the full name.')
    if (!/^[a-z0-9._-]{3,24}$/.test(u)) return setErr('The username needs 3 to 24 characters: lowercase letters, digits, dots, dashes or underscores, with no spaces.')
    if (u !== username && !confirm(`Change the username from ${username} to ${u}? They must use the new username to sign in. Their password stays the same.`)) return
    setBusy(true); setErr(''); const r = await api('update_user', { id, full_name: name.trim(), ...(u !== username ? { username: u } : {}) }); setBusy(false)
    if (r.error) return setErr(r.error)
    onDone(u !== username ? `Saved. ${name.trim()} now signs in with the username ${u}.` : 'Name saved.')
  }
  return (
    <div className="mt-4 space-y-3 rounded-2xl bg-stone-50 p-4">
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Full name"><input value={name} onChange={(e) => { setName(e.target.value); setErr('') }} className={inputCls} /></Field>
        <Field label="Username" hint="3 to 24 lowercase letters, digits, dots, dashes or underscores. They sign in with this; their password stays the same."><input value={user} onChange={(e) => { setUser(e.target.value.toLowerCase()); setErr('') }} autoCapitalize="none" className={`${inputCls} mono`} /></Field></div>
      {err && <Notice kind="error" onClose={() => setErr('')}>{err}</Notice>}
      <div className="flex gap-2"><button disabled={busy || !changed} onClick={() => void save()} className={btnPrimary}>{busy ? 'Saving…' : 'Save'}</button><button onClick={onCancel} className={btnGhost}>Cancel</button></div>
    </div>)
}
