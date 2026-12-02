const TOKEN_KEY = 'csp.auth.sessionToken'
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

export function configureTokenStorage(next: TokenStorage | null) {
  storageOverride = next
}

export function sessionTokenStorageKey() {
  return TOKEN_KEY
}

export function getSessionToken() {
  return store().getItem(TOKEN_KEY) ?? ''
}

export function setSessionToken(token: string) {
  const value = String(token || '')
  if (!value) {
    clearSessionToken()
    return
  }
  store().setItem(TOKEN_KEY, value)
}

export function clearSessionToken() {
  store().removeItem(TOKEN_KEY)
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
  unauthorizedHandler = null
}
