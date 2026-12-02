import type { Profile } from '../lib/auth'

/** Tex-Trak does not record the location of phones or computers. Kept so sign-in and sign-out code stays unchanged. */
export async function startTracking(_u: Profile) { /* nothing is recorded */ }
export async function stopTracking() { /* nothing is recorded */ }
