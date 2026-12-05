import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachAuthServices,
  authDevProperties,
  createFakeDrive,
  createFakeSpreadsheet,
  createNonReentrantScriptLock,
  loadBackend,
  seedIdentity,
} from './harness.js'

const TARGET_NAME = 'Faizal Razak'
const TARGET_EMAIL = 'muhammadfaizal.razak@gmail.com'
const DEMO_EMAIL = 'aina@coolslurppy.my'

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
  const mailbox = options.mailbox || []
  const sendMail = options.sendMail || ((message) => { mailbox.push(message) })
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
    MailApp: options.MailApp || {
      sendEmail(to, subject, body) {
        mailbox.push({ to, subject, body })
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
    mailbox,
  }, {
    defaultActorId: 'u-owner',
    sendMail,
    mailbox,
    wrapAuthRepository: options.wrapAuthRepository,
    skipLock: options.skipLock,
  })
  backend.lockEvents = lockEvents
  backend.properties = properties
  backend.mailbox = mailbox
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

function catchError(fn) {
  try {
    return fn()
  } catch (error) {
    return { ok: false, error: { code: error.code, message: error.message }, data: error.data }
  }
}

function snapshotOf(backend) {
  return backend.context.createIdentityRepository(backend.sheets, backend.driveStorage).load(backend.spreadsheet)
}

function ownerRow(backend) {
  const users = snapshotOf(backend).users
  return users.find((user) => user.email === TARGET_EMAIL)
    || users.find((user) => user.id === 'u-owner')
    || users.find((user) => user.id === 'u-aina')
}

function activeCredential(backend, userId) {
  return backend.authStore.readCredentials().find((row) => row.userId === userId && row.status === 'active')
}

function hexPassword(body) {
  const match = String(body || '').match(/^[0-9a-f]{64}$/m)
  return match ? match[0] : ''
}

function sheetText(backend) {
  return JSON.stringify(backend.spreadsheet.store)
}

function identityPayload(overrides = {}) {
  const user = {
    id: 'u-aina',
    name: TARGET_NAME,
    email: TARGET_EMAIL,
    roleId: 'role-owner',
    departmentId: 'dept-management',
    status: 'active',
    lastLogin: 'Never',
    ...overrides.user,
  }
  return {
    departments: [
      { id: 'dept-management', name: 'Management', status: 'active' },
      { id: 'dept-sales', name: 'Sales', status: 'active' },
    ],
    roles: [
      { id: 'role-owner', name: 'Owner', description: 'Full system access. Protected account.', status: 'active', protected: true, legacyRole: 'owner', createdAt: '2026-08-01T01:15:00.000Z', updatedAt: '2026-08-01T01:15:00.000Z' },
      { id: 'role-staff', name: 'Staff', description: 'Day-to-day operations.', status: 'active', protected: false, legacyRole: 'staff', createdAt: '2026-08-01T01:15:00.000Z', updatedAt: '2026-08-01T01:15:00.000Z' },
    ],
    users: [
      user,
      { id: 'u-mei', name: 'Mei Ling', email: 'mei@coolslurppy.my', roleId: 'role-staff', departmentId: 'dept-sales', status: 'active', lastLogin: 'Never' },
    ],
    settings: {
      businessName: 'Cool Slurppy',
      legalName: 'Cool Slurppy',
      phone: '',
      email: '',
      address: '',
      website: '',
      registrationNo: '',
      bankName: '',
      bankAccount: '',
      paymentTerms: '',
      documentTerms: '',
      currency: 'MYR',
      costingMethod: 'fifo',
      allowNegativeStock: false,
      batchTracking: true,
      expiryTracking: false,
      allowDiscount: true,
      allowReturns: true,
      enabledPaymentMethods: ['cash', 'card'],
      roleMatrix: {},
    },
    userAuditLogs: [],
    ...overrides.payload,
  }
}

function seedUAinaOwner(backend, extra = {}) {
  seedIdentity(backend, identityPayload({ user: extra }))
  return backend.authStore.issueCredential({
    userId: extra.id || 'u-aina',
    username: extra.email || TARGET_EMAIL,
    createdBy: extra.id || 'u-aina',
  })
}

function seedUOwner(backend, extra = {}) {
  return backend.identity.bootstrapFirstOwner({
    name: extra.name || TARGET_NAME,
    email: extra.email || TARGET_EMAIL,
  })
}

function assertNoSecretPersisted(backend, secret, extra) {
  assert.equal(typeof secret, 'string')
  assert.equal(secret.length, 64)
  assert.equal(sheetText(backend).includes(secret), false)
  if (extra !== undefined) assert.equal(JSON.stringify(extra).includes(secret), false)
  const events = JSON.stringify(backend.spreadsheet.store.AuthEvents || [])
  const audits = JSON.stringify(backend.spreadsheet.store.AuditLogs || [])
  assert.equal(events.includes(secret), false)
  assert.equal(audits.includes(secret), false)
}

test('reissueOwnerCredentialAndEmail emails a new password for the u-aina Owner', () => {
  const backend = empty()
  const previous = seedUAinaOwner(backend)
  addUnrelatedStaff(backend)
  const before = ownerRow(backend)
  const session = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: previous.plaintext,
  }, { anonymous: true })
  assert.equal(session.ok, true)
  const pepper = backend.properties.getProperty('AUTH_CREDENTIAL_PEPPER')
  const matrix = snapshotOf(backend).settings.roleMatrix

  const result = backend.identity.reissueOwnerCredentialAndEmail()
  assert.equal(result.ok, true)
  assert.equal(result.email, TARGET_EMAIL)
  assert.equal(result.message, 'Credential email sent.')
  assert.equal(result.secret, undefined)
  assert.equal(result.user.id, 'u-aina')
  assert.equal(result.user.roleId, before.roleId)
  assert.equal(result.user.departmentId, before.departmentId)
  assert.equal(result.user.status, 'active')

  const owner = ownerRow(backend)
  assert.equal(owner.id, 'u-aina')
  assert.equal(owner.name, TARGET_NAME)
  assert.equal(owner.email, TARGET_EMAIL)
  assert.equal(owner.roleId, before.roleId)
  assert.equal(owner.role, before.role)
  assert.equal(owner.departmentId, before.departmentId)
  assert.equal(owner.status, 'active')
  assert.deepEqual(snapshotOf(backend).settings.roleMatrix, matrix)
  assert.equal(snapshotOf(backend).users.find((user) => user.id === 'u-mei').status, 'active')

  assert.equal(backend.mailbox.length, 1)
  assert.equal(backend.mailbox[0].to, TARGET_EMAIL)
  const secret = hexPassword(backend.mailbox[0].body)
  assert.notEqual(secret, previous.plaintext)
  assert.equal(backend.mailbox[0].body.includes(TARGET_NAME), true)

  const stale = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: previous.plaintext,
  }, { anonymous: true })
  assert.equal(stale.ok, false)
  assert.equal(backend.authStore.validateSession(session.data.token), null)

  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.id, 'u-aina')
  assert.equal(backend.properties.getProperty('AUTH_CREDENTIAL_PEPPER'), pepper)
  assertNoSecretPersisted(backend, secret, result)
  assert.equal(JSON.stringify(login).includes(secret), false)
})

test('reissueOwnerCredentialAndEmail emails a new password for the u-owner Owner', () => {
  const backend = empty()
  const previous = seedUOwner(backend)
  const result = backend.identity.reissueOwnerCredentialAndEmail()
  assert.equal(result.ok, true)
  assert.equal(result.user.id, 'u-owner')
  assert.equal(result.secret, undefined)
  const secret = hexPassword(backend.mailbox[0].body)
  const stale = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: previous.secret,
  }, { anonymous: true })
  assert.equal(stale.ok, false)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assert.equal(ownerRow(backend).id, 'u-owner')
  assertNoSecretPersisted(backend, secret, result)
})

test('reissueOwnerCredentialAndEmail editor entrypoint uses MailApp and omits the secret', () => {
  const mailbox = []
  const backend = empty({ mailbox })
  seedUAinaOwner(backend)
  mailbox.length = 0
  const result = backend.context.reissueOwnerCredentialAndEmail()
  assert.equal(result.ok, true)
  assert.equal(result.email, TARGET_EMAIL)
  assert.equal(result.secret, undefined)
  assert.equal(mailbox.length, 1)
  assert.equal(mailbox[0].to, TARGET_EMAIL)
  const secret = hexPassword(mailbox[0].body)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
})

test('reissueOwnerCredentialAndEmail refuses the wrong Owner email', () => {
  const backend = empty()
  seedUOwner(backend, { email: DEMO_EMAIL, name: 'Aina Rahman' })
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'CONFLICT')
  assert.match(failed.error.message, /does not match the verified DEV Owner mailbox/)
  assert.equal(backend.mailbox.length, 0)
  assert.equal(ownerRow(backend).email, DEMO_EMAIL)
})

test('reissueOwnerCredentialAndEmail refuses an inactive Owner', () => {
  const backend = empty()
  seedUAinaOwner(backend)
  const repo = backend.context.createIdentityRepository(backend.sheets, backend.driveStorage)
  const snapshot = repo.load(backend.spreadsheet)
  repo.writeUsers(backend.spreadsheet, snapshot.users.map((user) => (
    user.id === 'u-aina' ? { ...user, status: 'inactive' } : user
  )))
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'CONFLICT')
  assert.match(failed.error.message, /not active/)
  assert.equal(backend.mailbox.length, 0)
})

test('reissueOwnerCredentialAndEmail refuses a non-Owner with the verified email', () => {
  const backend = empty()
  const repo = backend.context.createIdentityRepository(backend.sheets, backend.driveStorage)
  const spreadsheet = backend.spreadsheet
  const stamp = '2026-08-01T01:15:00.000Z'
  repo.ensure(spreadsheet)
  repo.writeRoles(spreadsheet, [{
    id: 'role-staff',
    name: 'Staff',
    description: 'Staff',
    status: 'active',
    protected: false,
    legacyRole: 'staff',
    createdAt: stamp,
    updatedAt: stamp,
  }])
  repo.writeDepartments(spreadsheet, [{ id: 'dept-sales', name: 'Sales', status: 'active' }])
  repo.writeUsers(spreadsheet, [{
    id: 'u-staff',
    name: TARGET_NAME,
    email: TARGET_EMAIL,
    roleId: 'role-staff',
    role: 'staff',
    departmentId: 'dept-sales',
    status: 'active',
    lastLogin: 'Never',
    createdAt: stamp,
    updatedAt: stamp,
  }])
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'FORBIDDEN')
  assert.match(failed.error.message, /Only the Owner/)
  assert.equal(backend.mailbox.length, 0)
})

test('reissueOwnerCredentialAndEmail refuses a non-DEV environment', () => {
  const properties = authDevProperties()
  const backend = empty({ properties })
  seedUAinaOwner(backend)
  properties.setProperty('ENVIRONMENT', 'PROD')
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'FORBIDDEN')
  assert.match(failed.error.message, /DEV only/)
  assert.equal(backend.mailbox.length, 0)
  assert.equal(ownerRow(backend).email, TARGET_EMAIL)
})

test('reissueOwnerCredentialAndEmail restores the previous password when MailApp fails', () => {
  const previous = { plaintext: '' }
  const backend = empty({
    sendMail() {
      throw persistError('MailApp unavailable.')
    },
  })
  const seeded = seedUAinaOwner(backend)
  previous.plaintext = seeded.plaintext
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.match(failed.error.message, /previous Owner password is still active/)
  assert.equal(failed.secret, undefined)
  assert.equal(JSON.stringify(failed).includes(previous.plaintext), false)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: previous.plaintext,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assert.equal(ownerRow(backend).id, 'u-aina')
  assertNoSecretPersisted(backend, previous.plaintext, failed)
})

test('reissueOwnerCredentialAndEmail reports recovery-required when verifier rollback fails', () => {
  const backend = empty({
    sendMail() {
      throw persistError('MailApp unavailable.')
    },
  })
  const seeded = seedUAinaOwner(backend)
  const originalRestore = backend.authStore.restoreCredentialVerifier
  backend.authStore.restoreCredentialVerifier = () => {
    throw persistError('Verifier restore failed.')
  }
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.match(failed.error.message, /could not be restored/)
  assert.match(failed.error.message, /reissueOwnerCredential/)
  backend.authStore.restoreCredentialVerifier = originalRestore
  const stale = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: seeded.plaintext,
  }, { anonymous: true })
  assert.equal(stale.ok, false)
  const recovered = backend.identity.reissueOwnerCredential()
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assertNoSecretPersisted(backend, recovered.secret, failed)
})

test('reissueOwnerCredentialAndEmail reports recovery-required when no previous verifier exists', () => {
  const backend = empty({
    sendMail() {
      throw persistError('MailApp unavailable.')
    },
  })
  seedIdentity(backend, identityPayload())
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.match(failed.error.message, /could not be restored/)
  const recovered = backend.identity.reissueOwnerCredential()
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
})

test('reissueOwnerCredentialAndEmail holds the script lock against a concurrent caller', () => {
  const lockState = { held: false }
  const backend = empty({ lockState, skipLock: true })
  seedUAinaOwner(backend)
  lockState.held = true
  const failed = catchError(() => backend.identity.reissueOwnerCredentialAndEmail())
  assert.equal(failed.error.code, 'CONFLICT')
  assert.match(failed.error.message, /lock/)
  assert.equal(backend.mailbox.length, 0)
})

test('public HTTP cannot call reissueOwnerCredentialAndEmail', () => {
  const backend = empty()
  seedUAinaOwner(backend)
  const anon = call(backend, 'identity.reissueOwnerCredentialAndEmail', {}, { anonymous: true })
  assert.equal(anon.ok, false)
  assert.equal(anon.error.code, 'UNAUTHORIZED')
  const authed = call(backend, 'identity.reissueOwnerCredentialAndEmail', {}, {
    sessionToken: backend.sessionFor('u-aina'),
  })
  assert.equal(authed.error.code, 'UNKNOWN_ACTION')
  assert.equal(backend.context.IDENTITY_ACTIONS['identity.reissueOwnerCredentialAndEmail'], undefined)
  assert.equal(backend.context.getActionAuthorization('identity.reissueOwnerCredentialAndEmail'), null)
  assert.equal(backend.context.getActionAuthorization('auth.reissueOwnerCredentialAndEmail'), null)
  assert.equal(backend.mailbox.length, 0)
})

function addUnrelatedStaff(backend, email = 'staff@coolslurppy.my') {
  const repo = backend.context.createIdentityRepository(backend.sheets, backend.driveStorage)
  const spreadsheet = backend.spreadsheet
  const snapshot = repo.load(spreadsheet)
  const stamp = snapshot.users[0].createdAt
  if (!snapshot.roles.some((role) => role.id === 'role-staff')) {
    repo.writeRoles(spreadsheet, snapshot.roles.concat([{
      id: 'role-staff',
      name: 'Staff',
      description: 'Staff',
      status: 'active',
      protected: false,
      legacyRole: 'staff',
      createdAt: stamp,
      updatedAt: stamp,
    }]))
  }
  repo.writeUsers(spreadsheet, snapshot.users.concat([{
    id: 'u-staff',
    name: 'Staff User',
    email,
    roleId: 'role-staff',
    role: 'staff',
    departmentId: snapshot.users[0].departmentId,
    status: 'active',
    lastLogin: 'Never',
    createdAt: stamp,
    updatedAt: stamp,
  }]))
}
