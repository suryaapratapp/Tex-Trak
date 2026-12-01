// A sign-in can end while the app is still open: signed out from another device, a password reset, an expired or
// revoked token. The server then refuses requests ("permission denied"). These helpers decide when that has happened.

export const SIGNED_OUT_NOTICE = 'You have been signed out. Please sign in again to carry on.'

/** Messages the database sends when a request arrives without a valid sign-in. A real "you may not do this" can look
 *  the same, so these only start a check with the server; they never sign anyone out by themselves. */
export const looksSignedOut = (message: string) => /permission denied for|jwt (is )?expired|invalid jwt|jwserror|pgrst30[123]|not signed in|you are not signed in|auth session missing/i.test(message)

type Check = () => void
let listener: Check | null = null
export const onAuthDoubt = (fn: Check) => { listener = fn }
export const authDoubt = () => listener?.()

/** Watches every call to the server and raises a doubt when one is refused as unauthorised. */
export const guardedFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init)
  if (res.status === 401 || res.status === 403) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (/\/(rest|functions|storage)\/v1\//.test(url)) authDoubt() // the sign-in endpoint itself is left alone
  }
  return res
}

export type SessionState = 'ok' | 'ended' | 'unknown'
interface AuthApi {
  getSession: () => Promise<{ data: { session: unknown }; error: { message: string; status?: number } | null }>
  getUser: () => Promise<{ error: { message: string; status?: number; name?: string } | null }>
  refreshSession: () => Promise<{ data: { session: unknown }; error: { message: string; status?: number; name?: string } | null }>
}
const connectionProblem = (e: { message: string; status?: number; name?: string }) =>
  e.name === 'AuthRetryableFetchError' || e.status === 0 || (e.status ?? 0) >= 500 || e.status === 429 || /fetch|network|timeout|load failed/i.test(e.message)

/** Asks the server whether this device is still signed in. 'unknown' means it could not be asked: leave things be. */
export async function checkSession(auth: AuthApi, online: boolean): Promise<SessionState> {
  if (!online) return 'unknown'
  const s = await auth.getSession()
  if (s.error && connectionProblem(s.error)) return 'unknown'
  if (!s.data.session) return 'ended'
  const u = await auth.getUser() // the server's own answer, which also catches a session ended from another device
  if (!u.error) return 'ok'
  if (connectionProblem(u.error)) return 'unknown'
  const r = await auth.refreshSession() // the token may only have run out
  if (r.data.session) return 'ok'
  return r.error && connectionProblem(r.error) ? 'unknown' : 'ended'
}
