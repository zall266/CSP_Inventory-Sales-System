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

function catchError(fn) {
  try {
    return fn()
  } catch (error) {
    return { ok: false, error: { code: error.code, message: error.message }, data: error.data }
  }
}

function seedDemoOwner(backend, extra = {}) {
  return backend.identity.bootstrapFirstOwner({
    name: extra.name || 'Aina Rahman',
    email: extra.email || DEMO_EMAIL,
  })
}

function addUnrelatedStaff(backend, email = 'staff@coolslurppy.my') {
  const repo = backend.context.createIdentityRepository(backend.sheets, backend.driveStorage)
  const spreadsheet = backend.spreadsheet
  const snapshot = repo.load(spreadsheet)
  const stamp = snapshot.users[0].createdAt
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
  repo.writeDepartments(spreadsheet, snapshot.departments)
}

function snapshotOf(backend) {
  return backend.context.createIdentityRepository(backend.sheets, backend.driveStorage).load(backend.spreadsheet)
}

function oldIdLookup(users) {
  return users.find((user) => user.id === 'u-owner')
}

function oldIsOwnerUser(snapshot, user) {
  if (!user) return false
  const role = snapshot.roles.find((item) => item.id === user.roleId)
  return Boolean(role && (role.protected || role.legacyRole === 'owner')) || user.role === 'owner'
}

function oldReplaceWouldThrow(snapshot) {
  const owner = oldIdLookup(snapshot.users)
  return !owner || owner.status !== 'active' || !oldIsOwnerUser(snapshot, owner)
}

function ownerRow(backend) {
  const users = snapshotOf(backend).users
  return users.find((user) => user.id === 'u-owner')
    || users.find((user) => user.id === 'u-aina')
    || users.find((user) => user.email === DEMO_EMAIL)
    || users.find((user) => user.email === TARGET_EMAIL)
}

function staffRow(backend) {
  return snapshotOf(backend).users.find((user) => user.id === 'u-staff')
}

function activeOwnerCredential(backend) {
  const owner = ownerRow(backend)
  return backend.authStore.readCredentials().find((row) => row.userId === owner.id && row.status === 'active')
}

function frontendDemoPayload() {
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
      { id: 'u-aina', name: 'Aina Rahman', email: DEMO_EMAIL, roleId: 'role-owner', departmentId: 'dept-management', status: 'active', lastLogin: 'Never' },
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
  }
}

function seedDisplayRoleDemoOwner(backend) {
  seedDemoOwner(backend)
  const repo = backend.context.createIdentityRepository(backend.sheets, backend.driveStorage)
  const spreadsheet = backend.spreadsheet
  const snapshot = repo.load(spreadsheet)
  repo.writeUsers(spreadsheet, snapshot.users.map((user) => (
    user.id === 'u-owner'
      ? { ...user, roleId: 'role-owner ', role: 'Owner' }
      : user
  )))
}

function sheetText(backend) {
  return JSON.stringify(backend.spreadsheet.store)
}

function assertNoSecretInState(backend, secret, extra) {
  assert.equal(typeof secret, 'string')
  assert.equal(secret.length > 0, true)
  assert.equal(sheetText(backend).includes(secret), false)
  if (extra) assert.equal(JSON.stringify(extra).includes(secret), false)
}

test('replaceDevDemoOwner swaps the demo Owner, issues a credential, and revokes demo sessions', () => {
  const backend = empty()
  const seeded = seedDemoOwner(backend)
  addUnrelatedStaff(backend)
  const demoLogin = call(backend, 'auth.login', {
    email: DEMO_EMAIL,
    password: seeded.secret,
  }, { anonymous: true })
  assert.equal(demoLogin.ok, true)
  const demoToken = demoLogin.data.token
  const departmentId = ownerRow(backend).departmentId
  const roleId = ownerRow(backend).roleId
  const pepper = backend.properties.getProperty('AUTH_CREDENTIAL_PEPPER')

  const result = backend.identity.replaceDevDemoOwner()
  assert.equal(result.ok, true)
  assert.equal(result.user.id, 'u-owner')
  assert.equal(result.user.name, TARGET_NAME)
  assert.equal(result.user.email, TARGET_EMAIL)
  assert.equal(result.user.roleId, roleId)
  assert.equal(result.user.status, 'active')
  assert.equal(typeof result.secret, 'string')
  assert.equal(result.secret.length, 64)
  assert.notEqual(result.secret, seeded.secret)

  const owner = ownerRow(backend)
  assert.equal(owner.id, 'u-owner')
  assert.equal(owner.name, TARGET_NAME)
  assert.equal(owner.email, TARGET_EMAIL)
  assert.equal(owner.departmentId, departmentId)
  assert.equal(staffRow(backend).email, 'staff@coolslurppy.my')
  assert.equal(staffRow(backend).status, 'active')

  const credential = activeOwnerCredential(backend)
  assert.equal(credential.username, TARGET_EMAIL)
  assert.equal(credential.algorithm, 'hmac-sha256')
  assert.equal(backend.authStore.validateSession(demoToken), null)

  const staleLogin = call(backend, 'auth.login', {
    email: DEMO_EMAIL,
    password: seeded.secret,
  }, { anonymous: true })
  assert.equal(staleLogin.ok, false)

  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: result.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.email, TARGET_EMAIL)
  assert.equal(backend.properties.getProperty('AUTH_CREDENTIAL_PEPPER'), pepper)
  assertNoSecretInState(backend, result.secret, login)
})

test('replaceDevDemoOwner editor entrypoint matches the service', () => {
  const backend = empty()
  seedDemoOwner(backend)
  const result = backend.context.replaceDevDemoOwner()
  assert.equal(result.ok, true)
  assert.equal(result.user.email, TARGET_EMAIL)
  assert.equal(ownerRow(backend).name, TARGET_NAME)
})

test('replaceDevDemoOwner refuses a non-demo Owner', () => {
  const backend = empty()
  seedDemoOwner(backend, { email: 'other-owner@coolslurppy.my' })
  const failed = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(failed.error.code, 'CONFLICT')
  assert.match(failed.error.message, /not the DEV demo account/)
  assert.equal(ownerRow(backend).email, 'other-owner@coolslurppy.my')
  assert.equal(activeOwnerCredential(backend).username, 'other-owner@coolslurppy.my')
})

test('replaceDevDemoOwner refuses when the target email already exists', () => {
  const backend = empty()
  seedDemoOwner(backend)
  addUnrelatedStaff(backend, TARGET_EMAIL)
  const failed = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(failed.error.code, 'CONFLICT')
  assert.match(failed.error.message, /already exists/)
  assert.equal(ownerRow(backend).email, DEMO_EMAIL)
  assert.equal(staffRow(backend).email, TARGET_EMAIL)
  assert.equal(activeOwnerCredential(backend).username, DEMO_EMAIL)
})

test('replaceDevDemoOwner refuses a non-DEV environment', () => {
  const properties = authDevProperties()
  const backend = empty({ properties })
  seedDemoOwner(backend)
  properties.setProperty('ENVIRONMENT', 'PROD')
  const failed = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(failed.error.code, 'FORBIDDEN')
  assert.match(failed.error.message, /DEV only/)
  assert.equal(ownerRow(backend).email, DEMO_EMAIL)
  assert.equal(activeOwnerCredential(backend).username, DEMO_EMAIL)
})

test('replaceDevDemoOwner rolls identity back when credential issuance fails', () => {
  const backend = empty()
  const seeded = seedDemoOwner(backend)
  addUnrelatedStaff(backend)
  const originalIssue = backend.authStore.issueCredential
  backend.authStore.issueCredential = () => {
    throw persistError('Credential store unavailable.')
  }
  const failed = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.equal(ownerRow(backend).email, DEMO_EMAIL)
  assert.equal(ownerRow(backend).name, 'Aina Rahman')
  assert.equal(staffRow(backend).email, 'staff@coolslurppy.my')
  assert.equal(activeOwnerCredential(backend).username, DEMO_EMAIL)
  backend.authStore.issueCredential = originalIssue
  const retry = backend.identity.replaceDevDemoOwner()
  assert.equal(retry.ok, true)
  assert.equal(retry.user.email, TARGET_EMAIL)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: retry.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assert.notEqual(retry.secret, seeded.secret)
})

test('replaceDevDemoOwner keeps the new identity after credential persist then failure', () => {
  const faults = { afterWriteCredentials: false }
  const backend = keyedEmpty({
    wrapAuthRepository: (repo) => {
      const original = {
        writeCredentials: repo.writeCredentials.bind(repo),
      }
      return Object.assign({}, repo, {
        writeCredentials(spreadsheet, records) {
          original.writeCredentials(spreadsheet, records)
          if (faults.afterWriteCredentials) {
            faults.afterWriteCredentials = false
            throw persistError('AuthCredentials write completed then failed')
          }
        },
      })
    },
  })
  seedDemoOwner(backend)
  addUnrelatedStaff(backend)
  faults.afterWriteCredentials = true
  const failed = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(failed.error.code, 'INTERNAL_ERROR')
  assert.match(failed.error.message, /Re-issue/)
  assert.equal(ownerRow(backend).email, TARGET_EMAIL)
  assert.equal(activeOwnerCredential(backend).username, TARGET_EMAIL)
  assert.equal(staffRow(backend).email, 'staff@coolslurppy.my')
  const repeat = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(repeat.error.code, 'CONFLICT')
  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  assertNoSecretInState(backend, recovered.secret, failed)
})

test('replaceDevDemoOwner refuses repeat execution after success', () => {
  const backend = empty()
  seedDemoOwner(backend)
  const first = backend.identity.replaceDevDemoOwner()
  assert.equal(first.ok, true)
  const second = catchError(() => backend.identity.replaceDevDemoOwner())
  assert.equal(second.error.code, 'CONFLICT')
  assert.match(second.error.message, /already been replaced/)
  assert.equal(second.secret, undefined)
  assert.equal(ownerRow(backend).email, TARGET_EMAIL)
  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: first.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true)
})

test('replaceDevDemoOwner recovers the frontend-seeded u-aina demo Owner that the old id lookup missed', () => {
  const backend = empty()
  seedIdentity(backend, frontendDemoPayload())
  const before = snapshotOf(backend)
  assert.equal(oldReplaceWouldThrow(before), true)
  assert.equal(oldIdLookup(before.users), undefined)
  const demo = before.users.find((user) => user.id === 'u-aina')
  assert.equal(demo.email, DEMO_EMAIL)
  assert.equal(demo.status, 'active')
  assert.equal(oldIsOwnerUser(before, demo), true)
  assert.equal(backend.authStore.readCredentials().length, 0)
  assert.equal(before.users.find((user) => user.id === 'u-mei').email, 'mei@coolslurppy.my')

  const result = backend.identity.replaceDevDemoOwner()
  assert.equal(result.ok, true)
  assert.equal(result.user.id, 'u-aina')
  assert.equal(result.user.name, TARGET_NAME)
  assert.equal(result.user.email, TARGET_EMAIL)
  assert.equal(result.user.roleId, 'role-owner')
  assert.equal(typeof result.secret, 'string')
  assert.equal(result.secret.length, 64)

  const owner = ownerRow(backend)
  assert.equal(owner.id, 'u-aina')
  assert.equal(owner.email, TARGET_EMAIL)
  assert.equal(snapshotOf(backend).users.find((user) => user.id === 'u-mei').status, 'active')
  assert.equal(activeOwnerCredential(backend).username, TARGET_EMAIL)
  assert.equal(activeOwnerCredential(backend).algorithm, 'hmac-sha256')

  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: result.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.id, 'u-aina')
  assert.equal(login.data.user.email, TARGET_EMAIL)
  assertNoSecretInState(backend, result.secret, login)

  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  assert.equal(recovered.user.id, 'u-aina')
  const reissuedLogin = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(reissuedLogin.ok, true, reissuedLogin.error && reissuedLogin.error.message)
  assert.notEqual(recovered.secret, result.secret)
})

test('replaceDevDemoOwner recovers a u-owner row whose role mapping failed isOwnerUser', () => {
  const backend = empty()
  seedDisplayRoleDemoOwner(backend)
  const before = snapshotOf(backend)
  const demo = oldIdLookup(before.users)
  assert.equal(demo.id, 'u-owner')
  assert.equal(demo.status, 'active')
  assert.equal(demo.role, 'Owner')
  assert.equal(demo.roleId, 'role-owner ')
  assert.equal(oldIsOwnerUser(before, demo), false)
  assert.equal(oldReplaceWouldThrow(before), true)

  const result = backend.identity.replaceDevDemoOwner()
  assert.equal(result.ok, true)
  assert.equal(result.user.id, 'u-owner')
  assert.equal(result.user.email, TARGET_EMAIL)
  assert.equal(result.user.name, TARGET_NAME)

  const login = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: result.secret,
  }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.id, 'u-owner')
  assertNoSecretInState(backend, result.secret, login)

  const recovered = backend.identity.reissueOwnerCredential()
  assert.equal(recovered.ok, true)
  assert.equal(recovered.user.id, 'u-owner')
  const reissuedLogin = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: recovered.secret,
  }, { anonymous: true })
  assert.equal(reissuedLogin.ok, true)
  const stale = call(backend, 'auth.login', {
    email: TARGET_EMAIL,
    password: result.secret,
  }, { anonymous: true })
  assert.equal(stale.ok, false)
})
