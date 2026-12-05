import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachAuthServices,
  authDevProperties,
  createFakeDrive,
  createFakeSpreadsheet,
  createNonReentrantScriptLock,
  loadBackend,
  memoryProperties,
  seedIdentity,
} from './harness.js'

function persistError(message) {
  const error = new Error(message)
  error.code = 'INTERNAL_ERROR'
  error.expose = true
  return error
}

function app(options = {}) {
  const properties = options.properties || authDevProperties()
  const spreadsheet = options.spreadsheet || createFakeSpreadsheet({}, options.spreadsheetHooks || {})
  const drive = createFakeDrive('drive-id')
  const lockEvents = options.lockEvents || []
  const context = loadBackend({
    PropertiesService: { getScriptProperties: () => properties },
    LockService: createNonReentrantScriptLock({
      events: lockEvents,
      state: options.lockState || { held: false },
    }),
    SpreadsheetApp: { openById: () => spreadsheet },
    DriveApp: drive,
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(text) {
        return { text, setMimeType() { return this } }
      },
    },
    ...(options.globals || {}),
  })
  const sheets = context.createSheetRepository({ openSpreadsheet: () => spreadsheet })
  const driveStorage = context.createDriveStorage({
    getRoot: () => drive.getFolderById('drive-id'),
    getFileById: (id) => drive.getFileById(id),
  })
  const backend = attachAuthServices({
    sheets,
    drive,
    spreadsheet,
    context,
    driveStorage,
    system: context.createSystemService({ sheetRepository: sheets, driveStorage }),
    idempotency: context.createIdempotencyService(sheets),
    foundation: context.createFoundationService(sheets),
    identity: context.createIdentityService({ sheetRepository: sheets, driveStorage }),
  }, {
    defaultActorId: 'u-owner',
    wrapAuthRepository: options.wrapAuthRepository,
    wrapIdentityRepository: options.wrapIdentityRepository,
    audit: options.audit,
    skipLock: options.skipLock,
  })
  backend.lockEvents = lockEvents
  backend.properties = properties
  return backend
}

function empty(options = {}) {
  const backend = app(options)
  backend.foundation.initialize()
  return backend
}

function keyedEmpty(options = {}) {
  return empty({
    ...options,
    globals: { crypto: {}, ...(options.globals || {}) },
    skipLock: false,
  })
}

function request(action, payload, extra = {}) {
  return {
    v: 1,
    requestId: extra.requestId || action,
    action,
    payload: payload || {},
    sessionToken: extra.sessionToken,
  }
}

function call(backend, action, payload, extra = {}) {
  const next = { ...extra }
  if (next.anonymous) {
    if (next.sessionToken === undefined) next.sessionToken = ''
  } else if (next.sessionToken === undefined) {
    next.sessionToken = backend.sessionFor(next.asUser || 'u-owner')
  }
  return backend.context.handleRequest(request(action, payload, next), backend)
}

function ownerInput(extra = {}) {
  return { name: 'Aina Rahman', email: 'aina@coolslurppy.my', ...extra }
}

function catchError(fn) {
  try {
    return fn()
  } catch (error) {
    return { ok: false, error: { code: error.code, message: error.message }, data: error.data }
  }
}

function seedPayload() {
  return {
    departments: [{ id: 'dept-management', name: 'Management', status: 'active' }],
    roles: [
      { id: 'role-owner', name: 'Owner', description: 'Owner', status: 'active', protected: true, legacyRole: 'owner' },
    ],
    users: [
      { id: 'u-owner', name: 'Owner', email: 'owner@coolslurppy.my', roleId: 'role-owner', departmentId: 'dept-management', status: 'active' },
    ],
    settings: {
      businessName: 'Cool Slurppy', legalName: '', logoUrl: '', phone: '', email: '', address: '', website: '',
      registrationNo: '', bankName: 'Maybank', bankAccount: '1234567890', paymentTerms: '', documentTerms: '',
      currency: 'MYR', defaultWarehouseId: '', allowNegativeStock: false, costingMethod: 'average',
      batchTracking: false, expiryTracking: false, defaultCustomerId: '', allowDiscount: false, allowReturns: false,
      enabledPaymentMethods: ['cash'], roleMatrix: {},
    },
    userAuditLogs: [],
  }
}

function sheetText(backend) {
  return JSON.stringify(backend.spreadsheet.store)
}

test('bootstrapFirstOwner succeeds on a genuinely empty identity store', () => {
  const backend = empty()
  const result = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(result.ok, true)
  assert.equal(result.user.id, 'u-owner')
  assert.equal(result.user.name, 'Aina Rahman')
  assert.equal(result.user.email, 'aina@coolslurppy.my')
  assert.equal(result.user.roleId, 'role-owner')
  assert.equal(result.user.status, 'active')
  assert.equal(typeof result.secret, 'string')
  assert.equal(result.secret.length, 64)
  const snapshot = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  })
  assert.equal(snapshot.ok, true)
  assert.equal(snapshot.data.users.length, 1)
  assert.equal(snapshot.data.roles[0].legacyRole, 'owner')
  assert.equal(snapshot.data.roles[0].protected, true)
  assert.equal(snapshot.data.departments[0].id, 'dept-management')
  assert.equal(isOwner(snapshot.data), true)
})

test('first Owner receives the Owner role and can log in with the issued secret', () => {
  const backend = empty()
  const result = backend.identity.bootstrapFirstOwner(ownerInput())
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: result.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.id, 'u-owner')
  assert.equal(login.data.user.roleId, 'role-owner')
  assert.equal(Boolean(login.data.token), true)
  const session = call(backend, 'auth.session', {}, { sessionToken: login.data.token })
  assert.equal(session.ok, true)
  assert.equal(session.data.user.email, 'aina@coolslurppy.my')
})

test('credential is stored only in the AUTH-1 hashed format with no plaintext', () => {
  const backend = empty()
  const result = backend.identity.bootstrapFirstOwner(ownerInput({
    role: 'staff',
    roleId: 'role-staff',
    permissions: { 'users.create': true },
    isOwner: false,
    actorUserId: 'forged',
  }))
  const rows = backend.authStore.readCredentials()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].userId, 'u-owner')
  assert.equal(rows[0].username, 'aina@coolslurppy.my')
  assert.equal(rows[0].algorithm, 'hmac-sha256')
  assert.equal(rows[0].secretHash.length, 64)
  assert.notEqual(rows[0].secretHash, result.secret)
  assert.equal(Object.prototype.hasOwnProperty.call(rows[0], 'password'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(rows[0], 'plaintext'), false)
  const stored = sheetText(backend)
  assert.equal(stored.includes(result.secret), false)
  assert.equal(stored.toLowerCase().includes('password'), false)
  const snapshot = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  })
  assert.equal(snapshot.data.users[0].role, 'owner')
  assert.equal(snapshot.data.roles[0].id, 'role-owner')
})

test('bootstrap fails if any user already exists or identity is already initialized', () => {
  const backend = empty()
  seedIdentity(backend, seedPayload())
  const again = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput({
    email: 'second@coolslurppy.my',
  })))
  assert.equal(again.error.code, 'CONFLICT')
  assert.equal(backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  }).data.users.length, 1)
})

test('bootstrap fails if identity data is partially initialized', () => {
  const rolesOnly = empty()
  rolesOnly.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  rolesOnly.spreadsheet.store.Roles.push([
    'role-staff', 'Staff', '', 'active', false, 'staff', '', '',
  ])
  const roleFail = catchError(() => rolesOnly.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(roleFail.error.code, 'CONFLICT')
  assert.equal(rolesOnly.spreadsheet.store.Users.length, 1)

  const settingsOnly = empty()
  settingsOnly.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  const header = settingsOnly.spreadsheet.store.Settings[0]
  const row = header.map((key) => (key === 'id' ? 'settings' : key === 'costingMethod' ? 'average' : key === 'enabledPaymentMethods' ? '[]' : ''))
  settingsOnly.spreadsheet.store.Settings.push(row)
  const settingsFail = catchError(() => settingsOnly.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(settingsFail.error.code, 'CONFLICT')

  const credsOnly = empty()
  credsOnly.authStore.issueCredential({
    userId: 'orphan',
    username: 'orphan@coolslurppy.my',
    createdBy: 'setup',
  })
  const credFail = catchError(() => credsOnly.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(credFail.error.code, 'CONFLICT')
  assert.equal((credsOnly.spreadsheet.store.Users || [['id']]).length, 1)

  const sessionsOnly = empty()
  sessionsOnly.authStore.issueSession({ userId: 'orphan-session' })
  const sessionFail = catchError(() => sessionsOnly.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(sessionFail.error.code, 'CONFLICT')
  assert.equal((sessionsOnly.spreadsheet.store.Users || [['id']]).length, 1)
})

test('second bootstrap attempt is rejected after a successful first setup', () => {
  const backend = empty()
  const first = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(first.ok, true)
  const second = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput({
    name: 'Other Owner',
    email: 'other@coolslurppy.my',
  })))
  assert.equal(second.error.code, 'CONFLICT')
  const snapshot = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  })
  assert.equal(snapshot.data.users.length, 1)
  assert.equal(snapshot.data.users[0].email, 'aina@coolslurppy.my')
  assert.equal(backend.authStore.readCredentials().length, 1)
})

test('concurrent bootstrap attempts cannot create two Owners', () => {
  const lockState = { held: true }
  const blocked = empty({ lockState })
  const busy = catchError(() => blocked.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(busy.error.code, 'CONFLICT')
  assert.equal((blocked.spreadsheet.store.Users || [['id']]).length, 1)

  lockState.held = false
  const first = blocked.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(first.ok, true)
  lockState.held = true
  const concurrent = catchError(() => blocked.identity.bootstrapFirstOwner(ownerInput({
    email: 'second@coolslurppy.my',
  })))
  assert.equal(concurrent.error.code, 'CONFLICT')
  lockState.held = false
  assert.equal(blocked.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  }).data.users.length, 1)
})

test('missing or invalid required input is rejected and leaves no Owner', () => {
  const backend = empty()
  for (const input of [
    {},
    { name: 'Aina' },
    { email: 'aina@coolslurppy.my' },
    { name: '  ', email: 'aina@coolslurppy.my' },
    { name: 'Aina', email: 'not-an-email' },
    { name: 'Aina', email: '' },
  ]) {
    const failed = catchError(() => backend.identity.bootstrapFirstOwner(input))
    assert.equal(failed.error.code, 'VALIDATION_ERROR', JSON.stringify(input))
  }
  assert.equal((backend.spreadsheet.store.Users || [['id']]).length, 1)
  assert.equal((backend.spreadsheet.store.AuthCredentials || [['id']]).length, 1)
})

test('credential issuance failure rolls back identity rows so bootstrap can retry', () => {
  const backend = empty()
  const originalIssue = backend.authStore.issueCredential
  backend.authStore.issueCredential = () => {
    throw Object.assign(new Error('Credential store unavailable.'), { code: 'INTERNAL_ERROR' })
  }
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal(leftover.ok, true)
  assert.equal((leftover.data.users || []).length, 0)
  assert.equal((leftover.data.roles || []).length, 0)
  assert.equal((leftover.data.departments || []).length, 0)
  assert.equal(backend.authStore.readCredentials().length, 0)
  backend.authStore.issueCredential = originalIssue
  const retry = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(retry.ok, true)
  assert.equal(retry.user.id, 'u-owner')
})

test('missing pepper fails closed without creating an Owner', () => {
  const backend = empty({
    properties: memoryProperties({
      ENVIRONMENT: 'DEV',
      SPREADSHEET_ID: 'sheet-id',
      DRIVE_ROOT_ID: 'drive-id',
      TIMEZONE: 'Asia/Kuala_Lumpur',
    }),
  })
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal((backend.spreadsheet.store.Users || [['id']]).length, 1)
  assert.equal((backend.spreadsheet.store.AuthCredentials || [['id']]).length, 1)
})

test('no secrets appear in logs, audit rows, or HTTP responses', () => {
  const logs = []
  const original = console.log
  console.log = (...args) => { logs.push(args.map(String).join(' ')) }
  try {
    const backend = empty()
    const result = backend.identity.bootstrapFirstOwner(ownerInput())
    const login = call(backend, 'auth.login', {
      email: 'aina@coolslurppy.my',
      password: result.secret,
    }, { anonymous: true })
    assert.equal(login.ok, true)
    assert.equal(JSON.stringify(login).includes(result.secret), false)
    const stored = sheetText(backend)
    assert.equal(stored.includes(result.secret), false)
    const joined = logs.join('\n')
    assert.equal(joined.includes(result.secret), false)
    assert.equal(stored.includes(result.secret), false)
  } finally {
    console.log = original
  }
})

test('public HTTP cannot register an Owner or call bootstrapFirstOwner', () => {
  const backend = empty()
  for (const action of ['auth.bootstrapOwner', 'identity.bootstrapFirstOwner', 'auth.bootstrapConfiguredOwner', 'identity.bootstrapConfiguredOwner', 'auth.replaceDevDemoOwner', 'identity.replaceDevDemoOwner', 'auth.reissueOwnerCredentialAndEmail', 'identity.reissueOwnerCredentialAndEmail']) {
    const anon = call(backend, action, ownerInput(), { anonymous: true })
    assert.equal(anon.error.code, 'UNAUTHORIZED', action)
  }
  const register = call(backend, 'auth.register', ownerInput(), { anonymous: true })
  assert.equal(register.ok, true)
  assert.equal(register.data.received, true)
  const usersSheet = backend.spreadsheet.store.Users || []
  assert.equal(usersSheet.length <= 1, true)
  const created = backend.identity.bootstrapFirstOwner(ownerInput())
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: created.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  for (const action of ['auth.bootstrapOwner', 'identity.bootstrapFirstOwner', 'identity.reissueOwnerCredential', 'auth.bootstrapConfiguredOwner', 'identity.bootstrapConfiguredOwner', 'auth.replaceDevDemoOwner', 'identity.replaceDevDemoOwner', 'identity.reissueOwnerCredentialAndEmail', 'auth.reissueOwnerCredentialAndEmail']) {
    const authed = call(backend, action, ownerInput(), { sessionToken: login.data.token })
    assert.equal(authed.error.code, 'UNKNOWN_ACTION', action)
  }
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.bootstrapFirstOwner'], undefined)
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.reissueOwnerCredential'], undefined)
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.bootstrapConfiguredOwner'], undefined)
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.replaceDevDemoOwner'], undefined)
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.reissueOwnerCredentialAndEmail'], undefined)
  assert.equal(backend.context.getActionAuthorization('identity.bootstrapFirstOwner'), null)
  assert.equal(backend.context.getActionAuthorization('identity.reissueOwnerCredential'), null)
  assert.equal(backend.context.getActionAuthorization('auth.bootstrapOwner'), null)
  assert.equal(backend.context.getActionAuthorization('identity.bootstrapConfiguredOwner'), null)
  assert.equal(backend.context.getActionAuthorization('auth.bootstrapConfiguredOwner'), null)
  assert.equal(backend.context.getActionAuthorization('identity.replaceDevDemoOwner'), null)
  assert.equal(backend.context.getActionAuthorization('auth.replaceDevDemoOwner'), null)
  assert.equal(backend.context.getActionAuthorization('identity.reissueOwnerCredentialAndEmail'), null)
  assert.equal(backend.context.getActionAuthorization('auth.reissueOwnerCredentialAndEmail'), null)
})

test('editor bootstrapFirstOwner entrypoint creates the same Owner', () => {
  const backend = empty()
  const result = backend.context.bootstrapFirstOwner('Aina Rahman', 'Aina@CoolSlurppy.my')
  assert.equal(result.ok, true)
  assert.equal(result.user.email, 'aina@coolslurppy.my')
  assert.equal(result.user.roleId, 'role-owner')
})

test('bootstrapConfiguredOwner rejects missing Script Properties', () => {
  for (const extra of [
    {},
    { OWNER_BOOTSTRAP_NAME: 'Aina Rahman' },
    { OWNER_BOOTSTRAP_EMAIL: 'aina@coolslurppy.my' },
    { OWNER_BOOTSTRAP_NAME: '  ', OWNER_BOOTSTRAP_EMAIL: 'aina@coolslurppy.my' },
    { OWNER_BOOTSTRAP_NAME: 'Aina Rahman', OWNER_BOOTSTRAP_EMAIL: '  ' },
  ]) {
    const properties = authDevProperties()
    for (const [key, value] of Object.entries(extra)) properties.setProperty(key, value)
    const backend = empty({ properties })
    const failed = catchError(() => backend.context.bootstrapConfiguredOwner())
    assert.equal(failed.error.code, 'VALIDATION_ERROR', JSON.stringify(extra))
    assert.match(failed.error.message, /OWNER_BOOTSTRAP_NAME and OWNER_BOOTSTRAP_EMAIL/)
    assert.equal((backend.spreadsheet.store.Users || [['id']]).length, 1)
    assert.equal(properties.getProperty('AUTH_CREDENTIAL_PEPPER') != null, true)
    if (extra.OWNER_BOOTSTRAP_NAME !== undefined) {
      assert.equal(properties.getProperty('OWNER_BOOTSTRAP_NAME'), extra.OWNER_BOOTSTRAP_NAME)
    }
    if (extra.OWNER_BOOTSTRAP_EMAIL !== undefined) {
      assert.equal(properties.getProperty('OWNER_BOOTSTRAP_EMAIL'), extra.OWNER_BOOTSTRAP_EMAIL)
    }
  }
})

test('bootstrapConfiguredOwner creates the Owner and deletes bootstrap properties', () => {
  const properties = authDevProperties()
  properties.setProperty('OWNER_BOOTSTRAP_NAME', 'Aina Rahman')
  properties.setProperty('OWNER_BOOTSTRAP_EMAIL', 'Aina@CoolSlurppy.my')
  const backend = empty({ properties })
  const result = backend.context.bootstrapConfiguredOwner()
  assert.equal(result.ok, true)
  assert.equal(result.user.name, 'Aina Rahman')
  assert.equal(result.user.email, 'aina@coolslurppy.my')
  assert.equal(result.user.roleId, 'role-owner')
  assert.equal(typeof result.secret, 'string')
  assert.equal(result.secret.length, 64)
  assert.equal(properties.getProperty('OWNER_BOOTSTRAP_NAME'), null)
  assert.equal(properties.getProperty('OWNER_BOOTSTRAP_EMAIL'), null)
  assert.equal(typeof properties.getProperty('AUTH_CREDENTIAL_PEPPER'), 'string')
  assert.equal(properties.getProperty('AUTH_CREDENTIAL_PEPPER').length > 0, true)
})

test('bootstrapConfiguredOwner keeps bootstrap properties when bootstrap fails', () => {
  const properties = authDevProperties()
  properties.setProperty('OWNER_BOOTSTRAP_NAME', 'Aina Rahman')
  properties.setProperty('OWNER_BOOTSTRAP_EMAIL', 'aina@coolslurppy.my')
  const backend = empty({ properties })
  backend.identity.bootstrapFirstOwner(ownerInput())
  const conflict = catchError(() => backend.context.bootstrapConfiguredOwner())
  assert.equal(conflict.error.code, 'CONFLICT')
  assert.equal(properties.getProperty('OWNER_BOOTSTRAP_NAME'), 'Aina Rahman')
  assert.equal(properties.getProperty('OWNER_BOOTSTRAP_EMAIL'), 'aina@coolslurppy.my')
  assert.equal(typeof properties.getProperty('AUTH_CREDENTIAL_PEPPER'), 'string')

  const invalid = authDevProperties()
  invalid.setProperty('OWNER_BOOTSTRAP_NAME', 'Aina Rahman')
  invalid.setProperty('OWNER_BOOTSTRAP_EMAIL', 'not-an-email')
  const invalidBackend = empty({ properties: invalid })
  const failed = catchError(() => invalidBackend.context.bootstrapConfiguredOwner())
  assert.equal(failed.error.code, 'VALIDATION_ERROR')
  assert.equal(invalid.getProperty('OWNER_BOOTSTRAP_NAME'), 'Aina Rahman')
  assert.equal(invalid.getProperty('OWNER_BOOTSTRAP_EMAIL'), 'not-an-email')
  assert.equal((invalidBackend.spreadsheet.store.Users || [['id']]).length, 1)
})

function faultingWrap(faults) {
  return (repo) => {
    const original = {
      appendEvent: repo.appendEvent.bind(repo),
      writeCredentials: repo.writeCredentials.bind(repo),
      writeSessions: repo.writeSessions.bind(repo),
    }
    return Object.assign({}, repo, {
      appendEvent(spreadsheet, record) {
        if (faults.kdfAdvance && record.eventType === 'kdf_advance') {
          faults.kdfAdvance = false
          throw persistError('kdf_advance failed')
        }
        if (faults.credentialIssued && record.eventType === 'credential_issued') {
          faults.credentialIssued = false
          throw persistError('credential_issued failed')
        }
        return original.appendEvent(spreadsheet, record)
      },
      writeCredentials(spreadsheet, records) {
        if (faults.writeCredentials) {
          faults.writeCredentials = false
          throw persistError('AuthCredentials write failed')
        }
        original.writeCredentials(spreadsheet, records)
        if (faults.afterWriteCredentials) {
          faults.afterWriteCredentials = false
          throw persistError('AuthCredentials write completed then failed')
        }
      },
      writeSessions(spreadsheet, records) {
        if (faults.revokeSessions) {
          faults.revokeSessions = false
          throw persistError('session revocation failed')
        }
        return original.writeSessions(spreadsheet, records)
      },
    })
  }
}

function kdfReasons(backend) {
  return backend.authStore.readEvents()
    .filter((item) => item.eventType === 'kdf_advance')
    .map((item) => item.reason)
}

function activeCredentials(backend) {
  return backend.authStore.readCredentials().filter((row) => row.status === 'active')
}

function identityUsers(backend) {
  return backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: { actorUserId: 'u-owner' },
  })
}

function seedUnrelatedRevoked(backend) {
  backend.authStore.issueCredential({
    userId: 'u-staff',
    username: 'staff@coolslurppy.my',
    createdBy: 'setup',
  })
  backend.authStore.revokeActiveCredentialsForUser('u-staff', 'seed')
  backend.authStore.issueSession({ userId: 'u-staff' })
  backend.authStore.revokeUserSessions('u-staff', 'seed')
  return {
    credential: backend.authStore.readCredentials().find((row) => row.userId === 'u-staff'),
    session: backend.authStore.readSessions().find((row) => row.userId === 'u-staff'),
  }
}

function assertUnrelatedPreserved(backend, unrelated) {
  const credential = backend.authStore.readCredentials().find((row) => row.userId === 'u-staff')
  const session = backend.authStore.readSessions().find((row) => row.userId === 'u-staff')
  assert.equal(Boolean(credential), true)
  assert.equal(credential.id, unrelated.credential.id)
  assert.equal(credential.secretHash, unrelated.credential.secretHash)
  assert.equal(credential.status, 'revoked')
  assert.equal(Boolean(session), true)
  assert.equal(session.id, unrelated.session.id)
  assert.equal(session.tokenHash, unrelated.session.tokenHash)
  assert.equal(Boolean(session.revokedAt), true)
}

function assertNoSecretInState(backend, secret, extra) {
  if (!secret) return
  assert.equal(sheetText(backend).includes(secret), false)
  if (extra !== undefined) assert.equal(JSON.stringify(extra).includes(secret), false)
}

test('KDF advancement failure rolls back identity and does not reuse the counter', () => {
  const properties = authDevProperties()
  const setProperty = properties.setProperty.bind(properties)
  let fail = false
  properties.setProperty = (key, value) => {
    const result = setProperty(key, value)
    if (fail && key === 'AUTH_KDF_INITIALIZED') {
      fail = false
      throw persistError('KDF advancement failed')
    }
    return result
  }
  const backend = keyedEmpty({ properties })
  const unrelated = seedUnrelatedRevoked(backend)
  fail = true
  const before = properties.getProperty('AUTH_KDF_COUNTER')
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal((leftover.data.users || []).length, 0)
  assert.equal(activeCredentials(backend).length, 0)
  assertUnrelatedPreserved(backend, unrelated)
  const retry = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(retry.ok, true)
  assert.notEqual(properties.getProperty('AUTH_KDF_COUNTER'), before)
  assert.equal(kdfReasons(backend).includes(properties.getProperty('AUTH_KDF_COUNTER')), true)
  assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
  assertNoSecretInState(backend, retry.secret, failed)
  assertUnrelatedPreserved(backend, unrelated)
})

test('AuthEvents kdf_advance failure rolls back identity and skips the used counter', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapAuthRepository: faultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  faults.kdfAdvance = true
  const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(activeCredentials(backend).length, 0)
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal((leftover.data.users || []).length, 0)
  assertUnrelatedPreserved(backend, unrelated)
  const retry = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(retry.ok, true)
  assert.notEqual(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
  assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
  assertNoSecretInState(backend, retry.secret, failed)
})

test('AuthCredentials write failure rolls back identity and leaves no Owner credential', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapAuthRepository: faultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  faults.writeCredentials = true
  const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(activeCredentials(backend).length, 0)
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal((leftover.data.users || []).length, 0)
  assertUnrelatedPreserved(backend, unrelated)
  const retry = backend.identity.bootstrapFirstOwner(ownerInput())
  assert.equal(retry.ok, true)
  assert.notEqual(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
  assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
  assertNoSecretInState(backend, retry.secret, failed)
})

test('failure after AuthCredentials persist keeps Owner identity and does not leave an orphan', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapAuthRepository: faultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  faults.afterWriteCredentials = true
  const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(failed.error.message.includes('Re-issue'), true)
  const snapshot = identityUsers(backend)
  assert.equal(snapshot.ok, true)
  assert.equal(snapshot.data.users.length, 1)
  assert.equal(snapshot.data.users[0].id, 'u-owner')
  const active = activeCredentials(backend)
  assert.equal(active.length, 1)
  assert.equal(active[0].userId, 'u-owner')
  assert.equal(active[0].algorithm, 'hmac-sha256')
  assertUnrelatedPreserved(backend, unrelated)
  const retry = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput({
    email: 'second@coolslurppy.my',
  })))
  assert.equal(retry.error.code, 'CONFLICT')
  assert.equal(identityUsers(backend).data.users.length, 1)
  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  assert.notEqual(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
  assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assertNoSecretInState(backend, recovered.secret, failed)
  assertUnrelatedPreserved(backend, unrelated)
})

test('session revocation failure after credential persist keeps Owner and preserves unrelated rows', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapAuthRepository: faultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  faults.revokeSessions = true
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(identityUsers(backend).data.users[0].id, 'u-owner')
  assert.equal(activeCredentials(backend)[0].userId, 'u-owner')
  assertUnrelatedPreserved(backend, unrelated)
  const retry = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(retry.error.code, 'CONFLICT')
  const recovered = backend.context.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assertNoSecretInState(backend, recovered.secret, failed)
  assertUnrelatedPreserved(backend, unrelated)
})

test('credential_issued event failure keeps Owner credential and requires reissue, not bootstrap', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapAuthRepository: faultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  faults.credentialIssued = true
  const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(activeCredentials(backend)[0].userId, 'u-owner')
  assert.equal(identityUsers(backend).data.users.length, 1)
  assertUnrelatedPreserved(backend, unrelated)
  const retry = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(retry.error.code, 'CONFLICT')
  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  assert.notEqual(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
  assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
  assertNoSecretInState(backend, recovered.secret, failed)
})

test('identity audit failure after credential issuance keeps Owner and documents reissue recovery', () => {
  const backend = keyedEmpty()
  const realAudit = backend.context.createAuditService(backend.sheets)
  let failAudit = true
  backend.identity = backend.context.createIdentityService({
    sheetRepository: backend.sheets,
    driveStorage: backend.driveStorage,
    authStore: backend.authStore,
    audit: {
      append(entry) {
        if (failAudit && entry.action === 'identity.bootstrapFirstOwner') {
          failAudit = false
          throw persistError('identity audit failed')
        }
        return realAudit.append(entry)
      },
    },
  })
  const unrelated = seedUnrelatedRevoked(backend)
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(failed.error.message.includes('Re-issue'), true)
  assert.equal(identityUsers(backend).data.users[0].id, 'u-owner')
  assert.equal(activeCredentials(backend)[0].userId, 'u-owner')
  assertUnrelatedPreserved(backend, unrelated)
  const retry = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(retry.error.code, 'CONFLICT')
  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assertNoSecretInState(backend, recovered.secret, failed)
})

function identityFaultingWrap(faults) {
  return (repo) => {
    const original = {
      writeDepartments: repo.writeDepartments.bind(repo),
      writeRoles: repo.writeRoles.bind(repo),
      writeUsers: repo.writeUsers.bind(repo),
      writeSettings: repo.writeSettings.bind(repo),
      writeAudits: repo.writeAudits.bind(repo),
    }
    function persistThenThrow(flag, fn) {
      return function (spreadsheet, records) {
        const result = fn(spreadsheet, records)
        if (faults[flag]) {
          faults[flag] = false
          throw persistError(flag + ' write completed then failed')
        }
        return result
      }
    }
    return Object.assign({}, repo, {
      writeDepartments: persistThenThrow('afterDepartments', original.writeDepartments),
      writeRoles: persistThenThrow('afterRoles', original.writeRoles),
      writeUsers(spreadsheet, users) {
        if (faults.rollbackUsers && (!users || !users.length)) {
          faults.rollbackUsers = false
          throw persistError('rollback users failed')
        }
        original.writeUsers(spreadsheet, users)
        if (faults.afterUsers) {
          faults.afterUsers = false
          throw persistError('afterUsers write completed then failed')
        }
      },
      writeSettings: persistThenThrow('afterSettings', original.writeSettings),
      writeAudits: persistThenThrow('afterAudits', original.writeAudits),
    })
  }
}

function assertIdentityRolledBack(backend) {
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal(leftover.ok, true)
  assert.equal((leftover.data.users || []).length, 0)
  assert.equal((leftover.data.roles || []).length, 0)
  assert.equal((leftover.data.departments || []).length, 0)
  assert.equal((leftover.data.userAuditLogs || []).length, 0)
  assert.equal(Boolean(leftover.data.settings), false)
  assert.equal(activeCredentials(backend).length, 0)
}

const identityWriteBoundaries = [
  ['afterDepartments', 'department write'],
  ['afterRoles', 'role write'],
  ['afterUsers', 'user write'],
  ['afterSettings', 'settings write'],
  ['afterAudits', 'user audit write'],
]

for (const [flag, label] of identityWriteBoundaries) {
  test(`${label} persist-then-throw rolls identity back so bootstrap can retry`, () => {
    const faults = {}
    const backend = keyedEmpty({ wrapIdentityRepository: identityFaultingWrap(faults) })
    const unrelated = seedUnrelatedRevoked(backend)
    const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
    faults[flag] = true
    const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
    assert.equal(failed.error.code, 'INTERNAL_ERROR')
    assert.equal(failed.error.message.includes('rollback did not finish'), false)
    assertIdentityRolledBack(backend)
    assertUnrelatedPreserved(backend, unrelated)
    assert.equal(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
    const retry = backend.identity.bootstrapFirstOwner(ownerInput())
    assert.equal(retry.ok, true)
    assert.equal(retry.user.id, 'u-owner')
    assert.equal(new Set(kdfReasons(backend)).size, kdfReasons(backend).length)
    assertNoSecretInState(backend, retry.secret, failed)
    assertUnrelatedPreserved(backend, unrelated)
  })
}

test('identity rollback failure is reported and does not claim a clean empty store', () => {
  const faults = {}
  const backend = keyedEmpty({ wrapIdentityRepository: identityFaultingWrap(faults) })
  const unrelated = seedUnrelatedRevoked(backend)
  const before = backend.properties.getProperty('AUTH_KDF_COUNTER')
  faults.afterDepartments = true
  faults.rollbackUsers = true
  const failed = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(failed.error.message.includes('identity rollback did not finish'), true)
  assert.equal(failed.error.message.includes('Re-issue the Owner credential'), false)
  const leftover = backend.identity.dispatch({
    v: 1, requestId: 'identity.get', action: 'identity.get', payload: {},
  })
  assert.equal(leftover.ok, true)
  assert.equal((leftover.data.departments || []).length, 1)
  assert.equal(activeCredentials(backend).length, 0)
  assertUnrelatedPreserved(backend, unrelated)
  assert.equal(backend.properties.getProperty('AUTH_KDF_COUNTER'), before)
  const retry = catchError(() => backend.identity.bootstrapFirstOwner(ownerInput()))
  assert.equal(retry.error.code, 'CONFLICT')
  const reissue = catchError(() => backend.identity.reissueOwnerCredential())
  assert.equal(reissue.error.code, 'CONFLICT')
})

function isOwner(snapshot) {
  const user = snapshot.users[0]
  const role = snapshot.roles.find((item) => item.id === user.roleId)
  return Boolean(role && (role.protected || role.legacyRole === 'owner'))
}
