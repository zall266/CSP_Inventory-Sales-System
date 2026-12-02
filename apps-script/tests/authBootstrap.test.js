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

function app(options = {}) {
  const spreadsheet = createFakeSpreadsheet()
  const drive = createFakeDrive('drive-id')
  const lockEvents = options.lockEvents || []
  const context = loadBackend({
    PropertiesService: { getScriptProperties: () => options.properties || authDevProperties() },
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
  }, { defaultActorId: 'u-owner' })
  backend.lockEvents = lockEvents
  return backend
}

function empty(options = {}) {
  const backend = app(options)
  backend.foundation.initialize()
  return backend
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
  for (const action of ['auth.bootstrapOwner', 'identity.bootstrapFirstOwner', 'auth.register']) {
    const anon = call(backend, action, ownerInput(), { anonymous: true })
    assert.equal(anon.error.code, 'UNAUTHORIZED', action)
  }
  const created = backend.identity.bootstrapFirstOwner(ownerInput())
  const login = call(backend, 'auth.login', {
    email: 'aina@coolslurppy.my',
    password: created.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  for (const action of ['auth.bootstrapOwner', 'identity.bootstrapFirstOwner']) {
    const authed = call(backend, action, ownerInput(), { sessionToken: login.data.token })
    assert.equal(authed.error.code, 'UNKNOWN_ACTION', action)
  }
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.bootstrapFirstOwner'], undefined)
  assert.equal(backend.context.getActionAuthorization('identity.bootstrapFirstOwner'), null)
  assert.equal(backend.context.getActionAuthorization('auth.bootstrapOwner'), null)
})

test('editor bootstrapFirstOwner entrypoint creates the same Owner', () => {
  const backend = empty()
  const result = backend.context.bootstrapFirstOwner('Aina Rahman', 'Aina@CoolSlurppy.my')
  assert.equal(result.ok, true)
  assert.equal(result.user.email, 'aina@coolslurppy.my')
  assert.equal(result.user.roleId, 'role-owner')
})

function isOwner(snapshot) {
  const user = snapshot.users[0]
  const role = snapshot.roles.find((item) => item.id === user.roleId)
  return Boolean(role && (role.protected || role.legacyRole === 'owner'))
}
