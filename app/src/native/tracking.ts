import { registerPlugin } from '@capacitor/core'
import { isNative, kvDel } from '../lib/offline'
import type { Profile } from '../lib/auth'

/** Tex-Trak no longer records the location of phones or computers. This file only switches off anything an older
 *  installed copy of the Android app may still be running, and takes the device off the server's list. */
const TT = registerPlugin<{ stop(): Promise<void> }>('TexTrakTracker')

/** Called after sign-in. Records nothing; makes sure an older phone app is not still recording. */
export async function startTracking(_u: Profile) {
  if (!isNative) return
  try { await TT.stop() } catch { /* nothing was running */ }
  try { await kvDel('track-points') } catch { /* nothing saved */ }
}

/** Called at sign-out. */
export async function stopTracking() {
  if (!isNative) return
  try { await TT.stop() } catch { /* already stopped */ }
}
