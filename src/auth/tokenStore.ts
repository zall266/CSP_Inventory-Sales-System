// Live session tokens stay in sessionStorage. Remember Me cannot use HttpOnly,
// Secure, SameSite cookies: the SPA is on github.io and the API is on
// script.google.com, so the browser will not send a GitHub Pages cookie to
// Apps Script, and Apps Script /exec cannot Set-Cookie on github.io.
// The safest compatible alternative is an opaque random session token (server
// stores only HMAC), copied to a dedicated persist key when Remember Me is on.
// Passwords are never stored. XSS can still read localStorage; Owner revoke,
// logout, idle/absolute expiry, and credential invalidation remain the controls.
const TOKEN_KEY = 'csp.auth.sessionToken'
const PERSIST_KEY = 'csp.auth.persistentSession'
const NOTICE_KEY = 'csp.auth.notice'

export type AuthNotice = 'expired' | 'invalid' | 'logout-failed'

type TokenStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const memory = new Map<string, string>()

const memoryStorage: TokenStorage = {
  getItem(key) {
    return memory.has(key) ? memory.get(key)! : null
  },
  setItem(key, value) {
    memory.set(key, value)
  },
  removeItem(key) {
    memory.delete(key)
  },
}

let storageOverride: TokenStorage | null = null
let persistOverride: TokenStorage | null = null
let unauthorizedHandler: ((action: string) => void) | null = null

function browserSessionStorage(): TokenStorage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    return sessionStorage
  } catch {
    return null
  }
}

function store(): TokenStorage {
  return storageOverride ?? browserSessionStorage() ?? memoryStorage
}

function browserLocalStorage(): TokenStorage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function persistStore(): TokenStorage | null {
  return persistOverride ?? browserLocalStorage()
}

export function configureTokenStorage(next: TokenStorage | null) {
  storageOverride = next
}

export function configurePersistentTokenStorage(next: TokenStorage | null) {
  persistOverride = next
}

export function persistentSessionStorageKey() {
  return PERSIST_KEY
}

export function sessionTokenStorageKey() {
  return TOKEN_KEY
}

export function getSessionToken() {
  const live = store().getItem(TOKEN_KEY) ?? ''
  if (live) return live
  const persisted = persistStore()?.getItem(PERSIST_KEY) ?? ''
  if (!persisted) return ''
  store().setItem(TOKEN_KEY, persisted)
  return persisted
}

export function setSessionToken(token: string, options?: { persist?: boolean }) {
  const value = String(token || '')
  if (!value) {
    clearSessionToken()
    return
  }
  store().setItem(TOKEN_KEY, value)
  const persist = persistStore()
  if (options?.persist) persist?.setItem(PERSIST_KEY, value)
  else persist?.removeItem(PERSIST_KEY)
}

export function clearSessionToken() {
  store().removeItem(TOKEN_KEY)
  persistStore()?.removeItem(PERSIST_KEY)
}

export function getAuthNotice(): AuthNotice | null {
  const value = store().getItem(NOTICE_KEY)
  if (value === 'expired' || value === 'invalid' || value === 'logout-failed') return value
  return null
}

export function setAuthNotice(notice: AuthNotice | null) {
  if (!notice) {
    store().removeItem(NOTICE_KEY)
    return
  }
  store().setItem(NOTICE_KEY, notice)
}

export function setUnauthorizedHandler(handler: ((action: string) => void) | null) {
  unauthorizedHandler = handler
}

export function notifyUnauthorized(action: string) {
  unauthorizedHandler?.(action)
}

export function resetTokenStoreForTests() {
  memory.clear()
  storageOverride = null
  persistOverride = null
  unauthorizedHandler = null
}
