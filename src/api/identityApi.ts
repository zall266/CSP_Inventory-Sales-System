import { isInvalidSessionError, isPublicAuthAction } from '../auth/loginForm.ts'
import { getSessionToken, notifyUnauthorized } from '../auth/tokenStore.ts'
import type { Department, Role, Settings, User, UserAuditLog } from '@/types'

export type IdentitySlice = {
  users: User[]
  roles: Role[]
  departments: Department[]
  settings: Settings
  userAuditLogs: UserAuditLog[]
}

type IdentityPayload = IdentitySlice & { empty?: boolean; settings: Settings | null }

export type Envelope = {
  ok: boolean
  data: IdentityPayload | Record<string, unknown> | null
  error: { code: string; message: string } | null
}

export function identityApiUrl() {
  return String(import.meta.env?.VITE_CSP_API_URL ?? '').trim()
}

function requestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `req-${Date.now()}`
}

function invalidResponse(): Envelope {
  return {
    ok: false,
    data: null,
    error: { code: 'INVALID_RESPONSE', message: 'The server returned an invalid response.' },
  }
}

export async function postIdentityAction(
  action: string,
  payload: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<Envelope> {
  const url = identityApiUrl()
  if (!url) {
    return {
      ok: false,
      data: null,
      error: { code: 'UNAVAILABLE', message: 'The server is not configured.' },
    }
  }

  const token = isPublicAuthAction(action) ? '' : getSessionToken()
  const envelope: Record<string, unknown> = {
    v: 1,
    requestId: requestId(),
    action,
    payload,
  }
  if (idempotencyKey) envelope.idempotencyKey = idempotencyKey
  if (token) envelope.sessionToken = token

  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(envelope),
    })
  } catch {
    return {
      ok: false,
      data: null,
      error: { code: 'NETWORK_ERROR', message: 'Could not reach the server.' },
    }
  }

  let body: Envelope
  try {
    body = (await response.json()) as Envelope
  } catch {
    return invalidResponse()
  }

  if (!body || typeof body !== 'object') return invalidResponse()

  if (!body.ok && isInvalidSessionError(body.error) && !isPublicAuthAction(action)) {
    notifyUnauthorized(action)
  }

  return {
    ok: Boolean(body.ok),
    data: body.data ?? null,
    error: body.error ?? null,
  }
}
