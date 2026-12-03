export const AUTH_GENERIC_LOGIN_MESSAGE = 'Email or password is incorrect.'
export const AUTH_GENERIC_SESSION_MESSAGE = 'The session is not valid.'
export const AUTH_LOGOUT_UNCONFIRMED_MESSAGE =
  'Signed out on this device. The server could not confirm the session was revoked.'
export const AUTH_SESSION_EXPIRED_MESSAGE = 'Your session expired. Sign in again.'
export const AUTH_SESSION_INVALID_MESSAGE = 'Your session is no longer valid. Sign in again.'
export const AUTH_SESSION_NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.'

export function isRecoverableSessionError(error: { code?: string } | null | undefined) {
  return error?.code === 'NETWORK_ERROR' || error?.code === 'INVALID_RESPONSE'
}

export function validateLoginInput(email: string, password: string) {
  if (!email.trim()) return 'Enter your email.'
  if (!password) return 'Enter your password.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email.'
  return null
}

const PUBLIC_AUTH_ACTIONS = ['auth.login', 'system.health', 'system.ping'] as const

export function publicAuthActions() {
  return PUBLIC_AUTH_ACTIONS
}

export function isPublicAuthAction(action: string) {
  return (PUBLIC_AUTH_ACTIONS as readonly string[]).includes(action)
}

export function isInvalidSessionError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  if (error.code !== 'UNAUTHORIZED') return false
  return error.message === AUTH_GENERIC_SESSION_MESSAGE || /session is not valid/i.test(error.message || '')
}
