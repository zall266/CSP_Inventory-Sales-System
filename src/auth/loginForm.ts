export const AUTH_GENERIC_LOGIN_MESSAGE = 'Email or password is incorrect.'
export const AUTH_GENERIC_SESSION_MESSAGE = 'The session is not valid.'
export const AUTH_LOGOUT_UNCONFIRMED_MESSAGE =
  'Signed out on this device. The server could not confirm the session was revoked.'
export const AUTH_SESSION_EXPIRED_MESSAGE = 'Your session expired. Sign in again.'
export const AUTH_SESSION_INVALID_MESSAGE = 'Your session is no longer valid. Sign in again.'
export const AUTH_SESSION_NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.'
export const AUTH_GENERIC_REGISTER_MESSAGE =
  'If this email can be registered, the Owner will review it.'
export const AUTH_GENERIC_FORGOT_MESSAGE =
  'If an account exists for this email, reset instructions were sent.'
export const AUTH_GENERIC_RESET_MESSAGE = 'The reset request is not valid.'

export function isRecoverableSessionError(error: { code?: string } | null | undefined) {
  return error?.code === 'NETWORK_ERROR' || error?.code === 'INVALID_RESPONSE'
}

export function validateLoginInput(email: string, password: string) {
  if (!email.trim()) return 'Enter your email.'
  if (!password) return 'Enter your password.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email.'
  return null
}

export function validateRegisterInput(name: string, email: string) {
  if (!name.trim()) return 'Enter your name.'
  if (!email.trim()) return 'Enter your email.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email.'
  return null
}

export function validateForgotInput(email: string) {
  if (!email.trim()) return 'Enter your email.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email.'
  return null
}

export function validateResetInput(email: string, code: string) {
  if (!email.trim()) return 'Enter your email.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email.'
  if (!code.trim()) return 'Enter the reset code from your email.'
  return null
}

const PUBLIC_AUTH_ACTIONS = [
  'auth.login',
  'auth.register',
  'auth.forgotPassword',
  'auth.resetPassword',
  'system.health',
  'system.ping',
] as const

const PUBLIC_AUTH_PATHS = ['/login', '/register', '/forgot-password', '/reset-password'] as const

export function isPublicAuthPath(pathname: string) {
  return (PUBLIC_AUTH_PATHS as readonly string[]).includes(pathname)
}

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
