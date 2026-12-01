import { useEffect, useState } from 'react'

/** True on a phone-width screen, and follows rotation or resizing. */
export function usePhone() {
  const query = '(max-width: 640px)'
  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => { const m = matchMedia(query); const h = () => setPhone(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h) }, [])
  return phone
}
