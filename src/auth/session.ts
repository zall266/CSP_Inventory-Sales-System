import { identityApiUrl, postIdentityAction } from '../api/identityApi.ts'
import {
  AUTH_GENERIC_LOGIN_MESSAGE,
  isInvalidSessionError,
  isPublicAuthAction,
  isRecoverableSessionError,
  validateLoginInput,
} from './loginForm.ts'
import {
  clearSessionToken,
  getAuthNotice,
  getSessionToken,
  setAuthNotice,
  setSessionToken,
  setUnauthorizedHandler,
  type AuthNotice,
} from './tokenStore.ts'

export type AuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticated'
  | 'expired'
  | 'invalid'
  | 'logging-out'
  | 'network-error'

export type AuthUser = {
  id: string
  name: string
  email: string
  roleId: string
}

export type AuthSnapshot = {
  status: AuthStatus
  user: AuthUser | null
  notice: AuthNotice | null
  busy: boolean
  apiConfigured: boolean
}

type Envelope = {
  ok: boolean
  data?: unknown
  error?: { code?: string; message?: string } | null
}

type PostFn = (action: string, payload: Record<string, unknown>, idempotencyKey?: string) => Promise<Envelope>
type ApiUrlFn = () => string
type UserListener = (userId: string | null) => void

let postFn: PostFn = postIdentityAction
let apiUrlFn: ApiUrlFn = identityApiUrl
let loginInFlight = false
let logoutInFlight = false
let restoreInFlight: Promise<AuthSnapshot> | null = null
let userListener: UserListener | null = null

let snapshot: AuthSnapshot = {
  status: Boolean(identityApiUrl()) ? 'initializing' : 'unauthenticated',
  user: null,
  notice: getAuthNotice(),
  busy: false,
  apiConfigured: Boolean(identityApiUrl()),
}

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function publicUser(value: unknown): AuthUser | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const id = String(record.id ?? '').trim()
  const name = String(record.name ?? '').trim()
  const email = String(record.email ?? '').trim().toLowerCase()
  const roleId = String(record.roleId ?? '').trim()
  if (!id) return null
  return { id, name, email, roleId }
}

function readLoginData(data: unknown) {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const token = String(record.token ?? '')
  const user = publicUser(record.user)
  if (!token || !user) return null
  return { token, user }
}

function setSnapshot(patch: Partial<AuthSnapshot>) {
  snapshot = {
    ...snapshot,
    ...patch,
    apiConfigured: Boolean(apiUrlFn()),
  }
  emit()
}

function rememberNotice(notice: AuthNotice | null) {
  setAuthNotice(notice)
  setSnapshot({ notice })
}

function publishUser(user: AuthUser | null) {
  userListener?.(user ? user.id : null)
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSessionSnapshot(): AuthSnapshot {
  return snapshot
}

export function setAuthenticatedUserListener(listener: UserListener | null) {
  userListener = listener
}

export function configureAuthSession(options: { post?: PostFn; apiUrl?: ApiUrlFn }) {
  if (options.post) postFn = options.post
  if (options.apiUrl) apiUrlFn = options.apiUrl
  setSnapshot({ apiConfigured: Boolean(apiUrlFn()) })
}

export function resetAuthSessionForTests() {
  loginInFlight = false
  logoutInFlight = false
  restoreInFlight = null
  userListener = null
  postFn = postIdentityAction
  apiUrlFn = identityApiUrl
  snapshot = {
    status: 'unauthenticated',
    user: null,
    notice: getAuthNotice(),
    busy: false,
    apiConfigured: Boolean(apiUrlFn()),
  }
}

export function isAuthRequired() {
  return Boolean(apiUrlFn())
}

export function handleUnauthorizedAction(action: string) {
  if (isPublicAuthAction(action) || action === 'auth.logout' || action === 'auth.session') return
  if (snapshot.status !== 'authenticated' && snapshot.status !== 'logging-out') return
  clearLocalSession('expired')
}

function clearLocalSession(notice: AuthNotice | null) {
  clearSessionToken()
  publishUser(null)
  rememberNotice(notice)
  setSnapshot({
    status: notice === 'expired' || notice === 'invalid' ? notice : 'unauthenticated',
    user: null,
    busy: false,
  })
}

export async function loginWithPassword(email: string, password: string, options?: { rememberMe?: boolean }) {
  const validation = validateLoginInput(email, password)
  if (validation) {
    return { ok: false as const, message: validation }
  }
  if (loginInFlight || snapshot.busy || snapshot.status === 'logging-out') {
    return { ok: false as const, message: 'Signing in…' }
  }
  if (!isAuthRequired()) {
    return { ok: false as const, message: 'The server is not configured.' }
  }

  const rememberMe = Boolean(options?.rememberMe)
  loginInFlight = true
  setSnapshot({ busy: true, notice: null })
  setAuthNotice(null)
  try {
    const result = await postFn('auth.login', {
      email: email.trim().toLowerCase(),
      password,
      rememberMe,
    })
    const data = result.ok ? readLoginData(result.data) : null
    if (!data) {
      setSnapshot({ busy: false, status: 'unauthenticated', user: null })
      return { ok: false as const, message: AUTH_GENERIC_LOGIN_MESSAGE }
    }
    setSessionToken(data.token, { persist: rememberMe })
    publishUser(data.user)
    setSnapshot({
      status: 'authenticated',
      user: data.user,
      busy: false,
      notice: null,
    })
    return { ok: true as const, user: data.user }
  } catch {
    setSnapshot({ busy: false, status: 'unauthenticated', user: null })
    return { ok: false as const, message: AUTH_GENERIC_LOGIN_MESSAGE }
  } finally {
    loginInFlight = false
  }
}

export async function logoutCurrentSession() {
  if (logoutInFlight) return { revoked: false, localCleared: true }
  logoutInFlight = true
  setSnapshot({ status: 'logging-out', busy: true })
  let revoked = false
  try {
    if (isAuthRequired() && getSessionToken()) {
      const result = await postFn('auth.logout', {})
      revoked = Boolean(
        result.ok && result.data && typeof result.data === 'object' && (result.data as { revoked?: boolean }).revoked,
      )
    }
  } catch {
    revoked = false
  } finally {
    logoutInFlight = false
    clearLocalSession(revoked ? null : 'logout-failed')
    if (revoked) {
      setSnapshot({ status: 'unauthenticated', notice: null, busy: false, user: null })
      setAuthNotice(null)
    }
  }
  return { revoked, localCleared: true }
}

export async function retryRestoreSession() {
  return restoreSession()
}

export async function restoreSession() {
  if (restoreInFlight) return restoreInFlight
  restoreInFlight = (async () => {
    if (!isAuthRequired()) {
      setSnapshot({ status: 'unauthenticated', user: null, busy: false, apiConfigured: false })
      return snapshot
    }
    const token = getSessionToken()
    if (!token) {
      setSnapshot({ status: 'unauthenticated', user: null, busy: false })
      return snapshot
    }
    setSnapshot({ status: 'initializing', busy: true })
    try {
      const result = await postFn('auth.session', {})
      if (!result.ok && isRecoverableSessionError(result.error)) {
        setSnapshot({ status: 'network-error', busy: false, user: null })
        return snapshot
      }
      const user = result.ok && result.data && typeof result.data === 'object'
        ? publicUser((result.data as { user?: unknown }).user)
        : null
      if (!user) {
        const notice = isInvalidSessionError(result.error) ? 'expired' : 'invalid'
        clearLocalSession(notice)
        return snapshot
      }
      publishUser(user)
      setSnapshot({ status: 'authenticated', user, busy: false, notice: null })
      setAuthNotice(null)
      return snapshot
    } catch {
      setSnapshot({ status: 'network-error', busy: false, user: null })
      return snapshot
    }
  })()
  try {
    return await restoreInFlight
  } finally {
    restoreInFlight = null
  }
}

setUnauthorizedHandler(handleUnauthorizedAction)
