import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AUTH_GENERIC_LOGIN_MESSAGE,
  AUTH_GENERIC_SESSION_MESSAGE,
  AUTH_SESSION_NETWORK_MESSAGE,
  validateLoginInput,
} from './loginForm.ts'
import {
  configureAuthSession,
  getSessionSnapshot,
  handleUnauthorizedAction,
  loginWithPassword,
  logoutCurrentSession,
  resetAuthSessionForTests,
  restoreSession,
} from './session.ts'
import {
  clearSessionToken,
  configurePersistentTokenStorage,
  configureTokenStorage,
  getSessionToken,
  persistentSessionStorageKey,
  resetTokenStoreForTests,
  sessionTokenStorageKey,
  setSessionToken,
} from './tokenStore.ts'

type Envelope = {
  ok: boolean
  data?: unknown
  error?: { code?: string; message?: string } | null
}

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null
    },
    setItem(key: string, value: string) {
      data.set(key, value)
    },
    removeItem(key: string) {
      data.delete(key)
    },
    dump() {
      return Object.fromEntries(data)
    },
  }
}

const owner = { id: 'u-owner', name: 'Real Owner', email: 'owner@coolslurppy.my', roleId: 'role-owner' }

function loginOk(): Envelope {
  return {
    ok: true,
    data: {
      token: 'tok-live-owner',
      sessionId: 'sess-1',
      expiresAt: '2026-12-03T00:00:00.000Z',
      idleExpiresAt: '2026-12-02T19:00:00.000Z',
      user: owner,
    },
  }
}

async function withAuth(post: (action: string, payload: Record<string, unknown>) => Promise<Envelope>, run: () => Promise<void>) {
  const storage = memoryStorage()
  resetTokenStoreForTests()
  resetAuthSessionForTests()
  configureTokenStorage(storage)
  configureAuthSession({
    apiUrl: () => 'https://script.example/exec',
    post,
  })
  try {
    await run()
  } finally {
    resetAuthSessionForTests()
    resetTokenStoreForTests()
  }
}

test('login validation requires email and password without leaking secrets', () => {
  assert.equal(validateLoginInput('', 'secret'), 'Enter your email.')
  assert.equal(validateLoginInput('owner@coolslurppy.my', ''), 'Enter your password.')
  assert.equal(validateLoginInput('not-an-email', 'secret'), 'Enter a valid email.')
  assert.equal(validateLoginInput('owner@coolslurppy.my', 'secret'), null)
})

test('successful login stores the token in session storage and returns the public user', async () => {
  const calls: Array<{ action: string; payload: Record<string, unknown> }> = []
  await withAuth(async (action, payload) => {
    calls.push({ action, payload })
    return loginOk()
  }, async () => {
    const result = await loginWithPassword('owner@coolslurppy.my', 'ab'.repeat(32))
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.deepEqual(result.user, owner)
    assert.equal(getSessionToken(), 'tok-live-owner')
    assert.equal(getSessionSnapshot().status, 'authenticated')
    assert.equal(getSessionSnapshot().user?.id, 'u-owner')
    assert.equal(JSON.stringify(getSessionSnapshot()).includes('tok-live-owner'), false)
    assert.equal(JSON.stringify(calls[0]?.payload).includes('tok-live-owner'), false)
    assert.equal(calls[0]?.action, 'auth.login')
    assert.equal(calls[0]?.payload.email, 'owner@coolslurppy.my')
    assert.equal(calls[0]?.payload.password, 'ab'.repeat(32))
  })
})

test('invalid credentials keep the generic failure and store no token', async () => {
  await withAuth(async () => ({
    ok: false,
    error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_LOGIN_MESSAGE },
  }), async () => {
    const result = await loginWithPassword('owner@coolslurppy.my', 'wrong-password')
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.message, AUTH_GENERIC_LOGIN_MESSAGE)
    assert.equal(getSessionToken(), '')
    assert.equal(getSessionSnapshot().status, 'unauthenticated')
    assert.equal(JSON.stringify(result).includes('wrong-password'), false)
  })
})

test('missing email or password does not call the backend', async () => {
  let calls = 0
  await withAuth(async () => {
    calls += 1
    return loginOk()
  }, async () => {
    const missingEmail = await loginWithPassword('', 'secret')
    const missingPassword = await loginWithPassword('owner@coolslurppy.my', '')
    assert.equal(missingEmail.ok, false)
    assert.equal(missingPassword.ok, false)
    assert.equal(calls, 0)
  })
})

test('duplicate login submissions are ignored while a request is in flight', async () => {
  let releases: Array<(value: Envelope) => void> = []
  await withAuth(async () => new Promise((resolve) => {
    releases.push(resolve)
  }), async () => {
    const first = loginWithPassword('owner@coolslurppy.my', 'secret-one')
    const second = loginWithPassword('owner@coolslurppy.my', 'secret-two')
    const blocked = await second
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.equal(blocked.message, 'Signing in…')
    releases[0]?.(loginOk())
    const ok = await first
    assert.equal(ok.ok, true)
    assert.equal(releases.length, 1)
  })
})

test('restoreSession requires backend validation and does not trust a stored token', async () => {
  await withAuth(async (action) => {
    assert.equal(action, 'auth.session')
    return { ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }
  }, async () => {
    setSessionToken('tok-stale')
    const snap = await restoreSession()
    assert.equal(snap.status, 'expired')
    assert.equal(getSessionToken(), '')
    assert.equal(snap.user, null)
  })
})

test('restoreSession recovers an authenticated user after refresh', async () => {
  await withAuth(async (action) => {
    assert.equal(action, 'auth.session')
    return { ok: true, data: { sessionId: 'sess-1', user: owner } }
  }, async () => {
    setSessionToken('tok-live-owner')
    const snap = await restoreSession()
    assert.equal(snap.status, 'authenticated')
    assert.equal(snap.user?.email, 'owner@coolslurppy.my')
    assert.equal(getSessionToken(), 'tok-live-owner')
  })
})

test('revoked or invalid sessions clear local state', async () => {
  await withAuth(async () => ({
    ok: false,
    error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE },
  }), async () => {
    setSessionToken('tok-revoked')
    configureAuthSession({
      apiUrl: () => 'https://script.example/exec',
      post: async () => ({ ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }),
    })
    await restoreSession()
    assert.equal(getSessionToken(), '')
    assert.equal(['expired', 'invalid', 'unauthenticated'].includes(getSessionSnapshot().status), true)
  })
})

test('logout calls auth.logout, drops the token, and still clears locally when the network fails', async () => {
  const actions: string[] = []
  await withAuth(async (action) => {
    actions.push(action)
    return { ok: true, data: { revoked: true } }
  }, async () => {
    setSessionToken('tok-live-owner')
    const result = await logoutCurrentSession()
    assert.equal(result.revoked, true)
    assert.equal(result.localCleared, true)
    assert.deepEqual(actions, ['auth.logout'])
    assert.equal(getSessionToken(), '')
    assert.equal(getSessionSnapshot().status, 'unauthenticated')
    assert.equal(getSessionSnapshot().user, null)
  })

  await withAuth(async () => {
    throw new Error('network down')
  }, async () => {
    setSessionToken('tok-live-owner')
    const result = await logoutCurrentSession()
    assert.equal(result.revoked, false)
    assert.equal(result.localCleared, true)
    assert.equal(getSessionToken(), '')
    assert.equal(getSessionSnapshot().notice, 'logout-failed')
  })
})

test('an unauthorized business action expires the local session without using localStorage', async () => {
  const storage = memoryStorage()
  resetTokenStoreForTests()
  resetAuthSessionForTests()
  configureTokenStorage(storage)
  configureAuthSession({
    apiUrl: () => 'https://script.example/exec',
    post: async () => loginOk(),
  })
  await loginWithPassword('owner@coolslurppy.my', 'secret')
  assert.equal(storage.getItem(sessionTokenStorageKey()), 'tok-live-owner')
  handleUnauthorizedAction('identity.get')
  assert.equal(getSessionToken(), '')
  assert.equal(getSessionSnapshot().status, 'expired')
  assert.equal(Object.prototype.hasOwnProperty.call(storage.dump(), 'stockflow-prototype-v8'), false)
  resetAuthSessionForTests()
  resetTokenStoreForTests()
})

test('old tokens are not treated as valid after confirmed logout', async () => {
  const tokens: string[] = []
  let revoked = false
  await withAuth(async (action) => {
    if (action === 'auth.login') return loginOk()
    if (action === 'auth.logout') {
      revoked = true
      return { ok: true, data: { revoked: true } }
    }
    if (action === 'identity.get') {
      tokens.push(getSessionToken())
      if (revoked) return { ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }
      return { ok: true, data: { users: [] } }
    }
    return { ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }
  }, async () => {
    await loginWithPassword('owner@coolslurppy.my', 'secret')
    const before = getSessionToken()
    await logoutCurrentSession()
    assert.equal(before, 'tok-live-owner')
    assert.equal(getSessionToken(), '')
    handleUnauthorizedAction('identity.get')
    assert.equal(getSessionSnapshot().status, 'unauthenticated')
  })
})

test('network failure during session restoration keeps the token and is retryable', async () => {
  let calls = 0
  await withAuth(async () => {
    calls += 1
    if (calls === 1) {
      return { ok: false, error: { code: 'NETWORK_ERROR', message: AUTH_SESSION_NETWORK_MESSAGE } }
    }
    return { ok: true, data: { sessionId: 'sess-1', user: owner } }
  }, async () => {
    setSessionToken('tok-live-owner')
    const first = await restoreSession()
    assert.equal(first.status, 'network-error')
    assert.equal(first.user, null)
    assert.equal(getSessionToken(), 'tok-live-owner')
    assert.equal(['authenticated', 'unauthenticated'].includes(first.status), false)

    const second = await restoreSession()
    assert.equal(second.status, 'authenticated')
    assert.equal(second.user?.id, 'u-owner')
    assert.equal(getSessionToken(), 'tok-live-owner')
    assert.equal(calls, 2)
  })
})

test('invalid session still clears the token after a network retry path', async () => {
  await withAuth(async () => ({
    ok: false,
    error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE },
  }), async () => {
    setSessionToken('tok-revoked')
    const snap = await restoreSession()
    assert.equal(snap.status, 'expired')
    assert.equal(getSessionToken(), '')
    assert.equal(snap.user, null)
  })
})

test('retry does not create duplicate session requests while one is in flight', async () => {
  let calls = 0
  let release: ((value: Envelope) => void) | undefined
  await withAuth(async () => {
    calls += 1
    return new Promise((resolve) => {
      release = resolve
    })
  }, async () => {
    setSessionToken('tok-live-owner')
    const first = restoreSession()
    const second = restoreSession()
    await Promise.resolve()
    assert.equal(calls, 1)
    release?.({ ok: false, error: { code: 'INVALID_RESPONSE', message: 'The server returned an invalid response.' } })
    const [a, b] = await Promise.all([first, second])
    assert.equal(a.status, 'network-error')
    assert.equal(b.status, 'network-error')
    assert.equal(getSessionToken(), 'tok-live-owner')
    assert.equal(calls, 1)
  })
})

test('token helpers never write localStorage keys', () => {
  assert.equal(sessionTokenStorageKey().includes('localStorage'), false)
  assert.equal(sessionTokenStorageKey(), 'csp.auth.sessionToken')
  assert.equal(persistentSessionStorageKey(), 'csp.auth.persistentSession')
  clearSessionToken()
})

test('Remember Me persists only the opaque token and survives a sessionStorage restart', async () => {
  const live = memoryStorage()
  const persist = memoryStorage()
  resetTokenStoreForTests()
  resetAuthSessionForTests()
  configureTokenStorage(live)
  configurePersistentTokenStorage(persist)
  configureAuthSession({
    apiUrl: () => 'https://script.example/exec',
    post: async (action, payload) => {
      if (action === 'auth.login') {
        assert.equal(payload.rememberMe, true)
        assert.equal(Object.prototype.hasOwnProperty.call(payload, 'password'), true)
        return loginOk()
      }
      if (action === 'auth.session') {
        return { ok: true, data: { sessionId: 'sess-1', user: owner } }
      }
      return { ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }
    },
  })
  try {
    const result = await loginWithPassword('owner@coolslurppy.my', 'ab'.repeat(32), { rememberMe: true })
    assert.equal(result.ok, true)
    assert.equal(live.getItem(sessionTokenStorageKey()), 'tok-live-owner')
    assert.equal(persist.getItem(persistentSessionStorageKey()), 'tok-live-owner')
    assert.equal(JSON.stringify(persist.dump()).includes('ab'.repeat(32)), false)
    assert.equal(JSON.stringify(live.dump()).includes('password'), false)

    live.removeItem(sessionTokenStorageKey())
    assert.equal(getSessionToken(), 'tok-live-owner')
    assert.equal(live.getItem(sessionTokenStorageKey()), 'tok-live-owner')

    const restored = await restoreSession()
    assert.equal(restored.status, 'authenticated')
    assert.equal(restored.user?.id, 'u-owner')
  } finally {
    resetAuthSessionForTests()
    resetTokenStoreForTests()
  }
})

test('standard login does not persist the session token', async () => {
  const live = memoryStorage()
  const persist = memoryStorage()
  resetTokenStoreForTests()
  resetAuthSessionForTests()
  configureTokenStorage(live)
  configurePersistentTokenStorage(persist)
  configureAuthSession({
    apiUrl: () => 'https://script.example/exec',
    post: async () => loginOk(),
  })
  try {
    await loginWithPassword('owner@coolslurppy.my', 'ab'.repeat(32))
    assert.equal(live.getItem(sessionTokenStorageKey()), 'tok-live-owner')
    assert.equal(persist.getItem(persistentSessionStorageKey()), null)
  } finally {
    resetAuthSessionForTests()
    resetTokenStoreForTests()
  }
})

test('logout and unauthorized clear both live and persisted tokens', async () => {
  const live = memoryStorage()
  const persist = memoryStorage()
  resetTokenStoreForTests()
  resetAuthSessionForTests()
  configureTokenStorage(live)
  configurePersistentTokenStorage(persist)
  configureAuthSession({
    apiUrl: () => 'https://script.example/exec',
    post: async (action) => {
      if (action === 'auth.login') return loginOk()
      if (action === 'auth.logout') return { ok: true, data: { revoked: true } }
      return { ok: false, error: { code: 'UNAUTHORIZED', message: AUTH_GENERIC_SESSION_MESSAGE } }
    },
  })
  try {
    await loginWithPassword('owner@coolslurppy.my', 'ab'.repeat(32), { rememberMe: true })
    assert.equal(persist.getItem(persistentSessionStorageKey()), 'tok-live-owner')
    await logoutCurrentSession()
    assert.equal(live.getItem(sessionTokenStorageKey()), null)
    assert.equal(persist.getItem(persistentSessionStorageKey()), null)

    await loginWithPassword('owner@coolslurppy.my', 'ab'.repeat(32), { rememberMe: true })
    assert.equal(persist.getItem(persistentSessionStorageKey()), 'tok-live-owner')
    handleUnauthorizedAction('identity.get')
    assert.equal(getSessionToken(), '')
    assert.equal(persist.getItem(persistentSessionStorageKey()), null)
  } finally {
    resetAuthSessionForTests()
    resetTokenStoreForTests()
  }
})
