// Sign-in for health workers: Cognito's managed login with the authorization code and PKCE, no library. The page sends
// the worker to the login page, swaps the code it brings back for tokens, and keeps them for this tab only (session
// storage, no refresh token): after an hour, or in a new tab, the worker signs in again.
import { config } from '../api.ts'

export type WardConfig = NonNullable<Awaited<ReturnType<typeof config>>['ward']>

export interface Session {
  access: string
  expires: number
  email?: string
}

const KEY = 'subahtak-ward-session'
const PKCE = 'subahtak-ward-pkce'

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)))
const back = () => `${window.location.origin}/ward`
const claims = (jwt: string): Record<string, unknown> => {
  try {
    const bin = atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))))
  } catch {
    return {}
  }
}

export const wardConfig = async (): Promise<WardConfig | undefined> => (await config()).ward

/** The signed-in worker in this tab, while the token has more than a minute left. */
export function session(): Session | undefined {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null
    return s && s.expires > Date.now() + 60_000 ? s : undefined
  } catch {
    return undefined
  }
}

/** Off to the managed login page. */
export async function signIn(c: WardConfig) {
  const verifier = random(48)
  const state = random(16)
  const nonce = random(16)
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  sessionStorage.setItem(PKCE, JSON.stringify({ verifier, state, nonce }))
  const q = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: back(), scope: 'openid email', state, nonce, code_challenge: challenge, code_challenge_method: 'S256' })
  window.location.assign(`https://${c.loginDomain}/oauth2/authorize?${q}`)
}

/** Back from the login page with a code: swap it for tokens. Undefined when there is nothing to finish. */
export async function finishSignIn(c: WardConfig): Promise<Session | undefined> {
  const q = new URLSearchParams(window.location.search)
  const code = q.get('code')
  if (!code && !q.get('error')) return undefined
  const saved = JSON.parse(sessionStorage.getItem(PKCE) ?? 'null') as { verifier: string; state: string; nonce: string } | null
  sessionStorage.removeItem(PKCE)
  window.history.replaceState(null, '', '/ward')
  if (!code || !saved || q.get('state') !== saved.state) throw new Error(q.get('error_description') ?? q.get('error') ?? 'the sign-in did not match this page')
  const r = await fetch(`https://${c.loginDomain}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: c.clientId, code, redirect_uri: back(), code_verifier: saved.verifier }),
  })
  const tokens = (await r.json().catch(() => ({}))) as { access_token?: string; id_token?: string; expires_in?: number; error?: string }
  if (!r.ok || !tokens.access_token || !tokens.id_token) throw new Error(tokens.error ?? `sign-in failed (${r.status})`)
  const id = claims(tokens.id_token)
  if (id.nonce !== saved.nonce) throw new Error('the sign-in did not match this page')
  const s: Session = { access: tokens.access_token, expires: Date.now() + (tokens.expires_in ?? 3600) * 1000, email: typeof id.email === 'string' ? id.email : undefined }
  sessionStorage.setItem(KEY, JSON.stringify(s))
  return s
}

/** Forget the tokens here and end the managed-login session too. */
export function signOut(c: WardConfig) {
  sessionStorage.removeItem(KEY)
  window.location.assign(`https://${c.loginDomain}/logout?${new URLSearchParams({ client_id: c.clientId, logout_uri: back() })}`)
}
