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

function identityPayload() {
  return {
    departments: [
      { id: 'dept-management', name: 'Management', status: 'active' },
      { id: 'dept-sales', name: 'Sales', status: 'active' },
    ],
    roles: [
      { id: 'role-owner', name: 'Owner', description: 'Owner', status: 'active', protected: true, legacyRole: 'owner' },
      { id: 'role-staff', name: 'Staff', description: 'Staff', status: 'active', protected: false, legacyRole: 'staff' },
    ],
    users: [
      { id: 'u-owner', name: 'Owner', email: 'owner@coolslurppy.my', roleId: 'role-owner', departmentId: 'dept-management', status: 'active' },
      { id: 'u-staff', name: 'Existing Staff', email: 'staff@coolslurppy.my', roleId: 'role-staff', departmentId: 'dept-sales', status: 'active' },
    ],
    settings: {
      businessName: 'Cool Slurppy', legalName: 'Cool Slurppy Sdn Bhd', logoUrl: '', phone: '03',
      email: 'hello@coolslurppy.my', address: 'KL', website: '', registrationNo: '', bankName: '',
      bankAccount: '', paymentTerms: 'Net 7 days', documentTerms: 'Terms', currency: 'MYR',
      defaultWarehouseId: 'wh-main', allowNegativeStock: false, costingMethod: 'average',
      batchTracking: true, expiryTracking: true, defaultCustomerId: 'c-walkin', allowDiscount: true,
      allowReturns: true, enabledPaymentMethods: ['cash'], roleMatrix: {},
    },
    userAuditLogs: [],
  }
}

function app(options = {}) {
  const spreadsheet = createFakeSpreadsheet()
  const drive = createFakeDrive('drive-id')
  const mailbox = options.mailbox || []
  const sendMail = options.sendMail || ((message) => { mailbox.push(message) })
  const context = loadBackend({
    PropertiesService: { getScriptProperties: () => options.properties || authDevProperties() },
    LockService: createNonReentrantScriptLock({ events: [], state: { held: false } }),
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
    mailbox,
  }, { defaultActorId: 'u-owner', sendMail, mailbox })
  backend.foundation.initialize()
  seedIdentity(backend, identityPayload())
  backend.authStore.issueCredential({
    userId: 'u-owner',
    username: 'owner@coolslurppy.my',
    createdBy: 'setup',
  })
  backend.staffSecret = backend.authStore.issueCredential({
    userId: 'u-staff',
    username: 'staff@coolslurppy.my',
    createdBy: 'setup',
  })
  return backend
}

function call(backend, action, payload, extra = {}) {
  const next = { ...extra }
  if (next.anonymous) {
    if (next.sessionToken === undefined) next.sessionToken = ''
  } else if (next.sessionToken === undefined) {
    next.sessionToken = backend.sessionFor(next.asUser || 'u-owner')
  }
  return backend.context.handleRequest({
    v: 1,
    requestId: extra.requestId || action,
    action,
    payload: payload || {},
    sessionToken: next.sessionToken,
  }, backend)
}

function secretsIn(value) {
  const text = JSON.stringify(value).toLowerCase()
  return text.includes('plaintext') || text.includes('"secret"') || text.includes('pepper')
}

test('self-registration creates a pending user who cannot log in', () => {
  const backend = app()
  const registered = call(backend, 'auth.register', { name: 'New Staff', email: 'new@coolslurppy.my', note: 'warehouse' }, { anonymous: true })
  assert.equal(registered.ok, true)
  assert.equal(registered.data.received, true)
  assert.equal(registered.data.user, undefined)
  assert.equal(secretsIn(registered), false)
  const users = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users
  const pending = users.find((user) => user.email === 'new@coolslurppy.my')
  assert.equal(pending.status, 'pending')
  assert.equal(pending.roleId, '')
  const login = call(backend, 'auth.login', { email: 'new@coolslurppy.my', password: 'ffff'.repeat(16) }, { anonymous: true })
  assert.equal(login.ok, false)
  assert.equal(login.error.message, 'Email or password is incorrect.')
})

test('duplicate and existing emails return the generic registration response', () => {
  const backend = app()
  const first = call(backend, 'auth.register', { name: 'Mei', email: 'staff@coolslurppy.my' }, { anonymous: true })
  const again = call(backend, 'auth.register', { name: 'Mei 2', email: 'staff@coolslurppy.my' }, { anonymous: true })
  const pending = call(backend, 'auth.register', { name: 'Pat', email: 'pat@coolslurppy.my' }, { anonymous: true })
  const pendingAgain = call(backend, 'auth.register', { name: 'Patricia', email: 'pat@coolslurppy.my' }, { anonymous: true })
  for (const result of [first, again, pending, pendingAgain]) {
    assert.equal(result.ok, true)
    assert.equal(result.data.received, true)
    assert.equal(result.data.message, first.data.message)
  }
  const users = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users
  assert.equal(users.filter((user) => user.email === 'staff@coolslurppy.my').length, 1)
  const pat = users.find((user) => user.email === 'pat@coolslurppy.my')
  assert.equal(pat.name, 'Patricia')
  assert.equal(pat.status, 'pending')
})

test('client-supplied role, status, and actor are ignored on register', () => {
  const backend = app()
  call(backend, 'auth.register', {
    name: 'Sneaky',
    email: 'sneaky@coolslurppy.my',
    roleId: 'role-owner',
    status: 'active',
    actorUserId: 'u-owner',
    permissions: { 'users.view': true },
  }, { anonymous: true })
  const users = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users
  const sneaky = users.find((user) => user.email === 'sneaky@coolslurppy.my')
  assert.equal(sneaky.status, 'pending')
  assert.equal(sneaky.roleId, '')
  assert.equal(sneaky.role, '')
})

test('Owner approval emails a generated password, then the staff member can log in', () => {
  const mailbox = []
  const backend = app({ mailbox })
  call(backend, 'auth.register', { name: 'Approved Staff', email: 'approved@coolslurppy.my' }, { anonymous: true })
  const pending = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users.find((user) => user.email === 'approved@coolslurppy.my')
  const approved = call(backend, 'users.approve', {
    id: pending.id,
    roleId: 'role-staff',
    departmentId: 'dept-sales',
  })
  assert.equal(approved.ok, true, approved.error && approved.error.message)
  const user = approved.data.users.find((item) => item.id === pending.id)
  assert.equal(user.status, 'active')
  assert.equal(user.roleId, 'role-staff')
  assert.equal(user.departmentId, 'dept-sales')
  assert.equal(approved.data.password, undefined)
  assert.equal(approved.data.secret, undefined)
  assert.equal(mailbox.length, 1)
  assert.equal(mailbox[0].to, 'approved@coolslurppy.my')
  const password = mailbox[0].body.match(/^[0-9a-f]{64}$/m)[0]
  assert.equal(JSON.stringify(approved).includes(password), false)
  assert.equal(JSON.stringify(backend.spreadsheet.store).includes(password), false)
  const login = call(backend, 'auth.login', { email: 'approved@coolslurppy.my', password }, { anonymous: true })
  assert.equal(login.ok, true, login.error && login.error.message)
  assert.equal(login.data.user.email, 'approved@coolslurppy.my')
})

test('email failure on approval leaves the user pending without a credential', () => {
  const backend = app({
    sendMail() {
      throw new Error('smtp down')
    },
  })
  call(backend, 'auth.register', { name: 'Fail Staff', email: 'fail@coolslurppy.my' }, { anonymous: true })
  const pending = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users.find((user) => user.email === 'fail@coolslurppy.my')
  const approved = call(backend, 'users.approve', {
    id: pending.id,
    roleId: 'role-staff',
    departmentId: 'dept-sales',
  })
  assert.equal(approved.ok, false)
  assert.equal(approved.error.code, 'INTERNAL_ERROR')
  const after = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users.find((user) => user.id === pending.id)
  assert.equal(after.status, 'pending')
  const creds = backend.authStore.readCredentials().filter((item) => item.userId === pending.id && item.status === 'active')
  assert.equal(creds.length, 0)
})

test('staff cannot approve or reject, and Owner cannot assign the Owner role', () => {
  const backend = app()
  call(backend, 'auth.register', { name: 'Waiter', email: 'wait@coolslurppy.my' }, { anonymous: true })
  const pending = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users.find((user) => user.email === 'wait@coolslurppy.my')
  const staff = call(backend, 'users.approve', {
    id: pending.id,
    roleId: 'role-staff',
    departmentId: 'dept-sales',
  }, { asUser: 'u-staff' })
  assert.equal(staff.ok, false)
  assert.equal(staff.error.code, 'FORBIDDEN')
  const ownerRole = call(backend, 'users.approve', {
    id: pending.id,
    roleId: 'role-owner',
    departmentId: 'dept-management',
  })
  assert.equal(ownerRole.ok, false)
  assert.equal(ownerRole.error.code, 'FORBIDDEN')
})

test('rejected registrations cannot log in, and users.update cannot activate them', () => {
  const backend = app()
  call(backend, 'auth.register', { name: 'No', email: 'no@coolslurppy.my' }, { anonymous: true })
  const pending = backend.identity.dispatch({
    v: 1, requestId: 'list', action: 'users.list', payload: { actorUserId: 'u-owner' },
  }).data.users.find((user) => user.email === 'no@coolslurppy.my')
  const rejected = call(backend, 'users.reject', { id: pending.id })
  assert.equal(rejected.ok, true)
  const login = call(backend, 'auth.login', { email: 'no@coolslurppy.my', password: 'ffff'.repeat(16) }, { anonymous: true })
  assert.equal(login.ok, false)
  const bypass = call(backend, 'users.update', { id: pending.id, patch: { status: 'active', roleId: 'role-staff', departmentId: 'dept-sales' } })
  assert.equal(bypass.ok, false)
})

test('forgot password never reveals whether an email exists', () => {
  const mailbox = []
  const backend = app({ mailbox })
  const missing = call(backend, 'auth.forgotPassword', { email: 'missing@coolslurppy.my' }, { anonymous: true })
  const existing = call(backend, 'auth.forgotPassword', { email: 'staff@coolslurppy.my' }, { anonymous: true })
  assert.equal(missing.ok, true)
  assert.equal(existing.ok, true)
  assert.equal(missing.data.message, existing.data.message)
  assert.equal(missing.data.accepted, true)
  assert.equal(JSON.stringify(missing).includes('staff@coolslurppy.my') === false || missing.data.user == null, true)
  assert.equal(mailbox.length, 1)
  assert.equal(mailbox[0].to, 'staff@coolslurppy.my')
  assert.match(mailbox[0].body, /[0-9a-f]{16}/)
})

test('reset verifies the emailed code, emails a new password, and revokes sessions', () => {
  const mailbox = []
  const backend = app({ mailbox })
  const oldPassword = backend.staffSecret.plaintext
  const session = call(backend, 'auth.login', { email: 'staff@coolslurppy.my', password: oldPassword }, { anonymous: true })
  assert.equal(session.ok, true)
  call(backend, 'auth.forgotPassword', { email: 'staff@coolslurppy.my' }, { anonymous: true })
  const code = mailbox[0].body.match(/[0-9a-f]{16}/)[0]
  const reset = call(backend, 'auth.resetPassword', { email: 'staff@coolslurppy.my', code }, { anonymous: true })
  assert.equal(reset.ok, true, reset.error && reset.error.message)
  assert.equal(reset.data.reset, true)
  assert.equal(reset.data.password, undefined)
  assert.equal(mailbox.length, 2)
  const newPassword = mailbox[1].body.match(/^[0-9a-f]{64}$/m)[0]
  assert.equal(JSON.stringify(reset).includes(newPassword), false)
  const oldLogin = call(backend, 'auth.login', { email: 'staff@coolslurppy.my', password: oldPassword }, { anonymous: true })
  assert.equal(oldLogin.ok, false)
  const still = call(backend, 'auth.session', {}, { sessionToken: session.data.token })
  assert.equal(still.ok, false)
  const nextLogin = call(backend, 'auth.login', { email: 'staff@coolslurppy.my', password: newPassword }, { anonymous: true })
  assert.equal(nextLogin.ok, true)
})

test('invalid reset codes are generic and do not return a password', () => {
  const backend = app()
  const bad = call(backend, 'auth.resetPassword', { email: 'staff@coolslurppy.my', code: 'deadbeefdeadbeef' }, { anonymous: true })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'UNAUTHORIZED')
  assert.equal(bad.error.message, 'The reset request is not valid.')
  assert.equal(bad.data, null)
})

test('deactivating an active user revokes sessions', () => {
  const backend = app()
  const login = call(backend, 'auth.login', {
    email: 'staff@coolslurppy.my',
    password: backend.staffSecret.plaintext,
  }, { anonymous: true })
  assert.equal(login.ok, true)
  const updated = call(backend, 'users.update', { id: 'u-staff', patch: { status: 'inactive' } })
  assert.equal(updated.ok, true)
  const session = call(backend, 'auth.session', {}, { sessionToken: login.data.token })
  assert.equal(session.ok, false)
})
