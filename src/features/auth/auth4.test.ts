import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { canAccessUsersAndRoles, defaultPermissionsForLegacy, hasPermission } from '../settings/permissions.ts'
import { AUTH_GENERIC_LOGIN_MESSAGE, validateLoginInput } from '../../auth/loginForm.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function read(relative: string) {
  return fs.readFileSync(path.join(root, relative), 'utf8')
}

function appStateFor(userId: string) {
  const roles = [
    { id: 'role-owner', name: 'Owner', description: '', status: 'active' as const, protected: true, legacyRole: 'owner' as const, createdAt: '', updatedAt: '' },
    { id: 'role-supervisor', name: 'Supervisor', description: '', status: 'active' as const, protected: false, legacyRole: 'manager' as const, createdAt: '', updatedAt: '' },
    { id: 'role-staff', name: 'Staff', description: '', status: 'active' as const, protected: false, legacyRole: 'staff' as const, createdAt: '', updatedAt: '' },
  ]
  const users = [
    { id: 'u-aina', name: 'Aina Rahman', email: 'aina@coolslurppy.my', roleId: 'role-owner', role: 'owner' as const, departmentId: 'dept-management', status: 'active' as const, lastLogin: '', createdAt: '', updatedAt: '' },
    { id: 'u-hafiz', name: 'Hafiz Malik', email: 'hafiz@coolslurppy.my', roleId: 'role-supervisor', role: 'manager' as const, departmentId: 'dept-production', status: 'active' as const, lastLogin: '', createdAt: '', updatedAt: '' },
    { id: 'u-mei', name: 'Mei Ling', email: 'mei@coolslurppy.my', roleId: 'role-staff', role: 'staff' as const, departmentId: 'dept-sales', status: 'active' as const, lastLogin: '', createdAt: '', updatedAt: '' },
  ]
  return {
    users,
    roles,
    departments: [],
    settings: {
      roleMatrix: {
        'role-owner': defaultPermissionsForLegacy('owner'),
        'role-supervisor': defaultPermissionsForLegacy('manager'),
        'role-staff': defaultPermissionsForLegacy('staff'),
      },
    },
    ui: { currentUserId: userId },
  } as unknown as Parameters<typeof hasPermission>[0]
}

test('AUTH-4 login page uses auth.login and does not expose secrets', () => {
  const login = read('features/auth/LoginPage.tsx')
  const session = read('auth/session.ts')
  const api = read('api/identityApi.ts')
  assert.equal(login.includes('data-login-email'), true)
  assert.equal(login.includes('data-login-password'), true)
  assert.equal(login.includes('data-login-password-toggle'), true)
  assert.equal(login.includes('data-login-submit'), true)
  assert.equal(login.includes('data-login-remember'), true)
  assert.equal(login.includes('Remember me for 180 days'), true)
  assert.equal(login.includes('Show password'), true)
  assert.equal(login.includes('Signing in'), true)
  assert.equal(session.includes("'auth.login'"), true)
  assert.equal(session.includes('rememberMe'), true)
  assert.equal(session.includes("password"), true)
  assert.equal(api.includes('sessionToken'), true)
  assert.equal(api.includes('localStorage'), false)
  assert.equal(session.includes('localStorage'), false)
  assert.equal(login.includes('console.log'), false)
  assert.equal(session.includes('console.log'), false)
  assert.equal(api.includes('console.log'), false)
  assert.equal(login.includes('bootstrapFirstOwner'), false)
  assert.equal(login.includes('auth.register'), false)
  assert.equal(validateLoginInput('', 'x'), 'Enter your email.')
  assert.equal(AUTH_GENERIC_LOGIN_MESSAGE, 'Email or password is incorrect.')
})

test('AUTH-4 session token lives in sessionStorage and is attached by the API client', () => {
  const tokenStore = read('auth/tokenStore.ts')
  const api = read('api/identityApi.ts')
  const session = read('auth/session.ts')
  assert.equal(tokenStore.includes('sessionStorage'), true)
  assert.equal(tokenStore.includes('csp.auth.sessionToken'), true)
  assert.equal(tokenStore.includes('csp.auth.persistentSession'), true)
  assert.equal(tokenStore.includes('HttpOnly'), true)
  assert.equal(tokenStore.includes('browserLocalStorage'), true)
  assert.equal(api.includes('getSessionToken()'), true)
  assert.equal(api.includes('notifyUnauthorized'), true)
  assert.equal(session.includes("'auth.session'"), true)
  assert.equal(session.includes("'auth.logout'"), true)
  assert.equal(session.includes('initializing'), true)
  assert.equal(session.includes('unauthenticated'), true)
  assert.equal(session.includes('authenticated'), true)
  assert.equal(session.includes('expired'), true)
  assert.equal(session.includes('invalid'), true)
  assert.equal(session.includes('logging-out'), true)
  assert.equal(session.includes('network-error'), true)
})

test('AUTH-4 does not render protected screens before session validation', () => {
  const app = read('App.tsx')
  const gate = read('auth/AuthGate.tsx')
  assert.equal(app.includes('path="/login"'), true)
  assert.equal(app.includes('<AuthGate>'), true)
  assert.equal(app.includes('<LoginPage'), true)
  assert.equal(gate.includes('data-auth-initializing'), true)
  assert.equal(gate.includes("status === 'initializing'"), true)
  assert.equal(gate.includes("status === 'network-error'"), true)
  assert.equal(gate.includes('data-auth-network-error'), true)
  assert.equal(gate.includes('data-auth-retry'), true)
  assert.equal(gate.includes('workspace.ready'), true)
  assert.equal(gate.includes("Navigate to=\"/login\""), true)
  assert.equal(gate.includes('AppLayout'), false)
  assert.equal(app.includes('path="/"'), true)
  assert.equal(app.includes('path="/pos"'), true)
  assert.equal(app.includes('path="/sales"'), true)
})

test('AUTH-4 logout uses the existing header account control and auth.logout', () => {
  const header = read('components/layout/Header.tsx')
  const session = read('auth/session.ts')
  assert.equal(header.includes('data-header-user'), true)
  assert.equal(header.includes('Logout'), true)
  assert.equal(header.includes('logoutCurrentSession'), true)
  assert.equal(header.includes('api.switchUser'), false)
  assert.equal(session.includes("'auth.logout'"), true)
  assert.equal(session.includes('logout-failed'), true)
})

test('Owner, Supervisor, and Staff visibility still use the existing permission matrix', () => {
  const sidebar = read('components/layout/Sidebar.tsx')
  assert.equal(sidebar.includes('hasPermission'), true)
  assert.equal(sidebar.includes('canAccessUsersAndRoles'), true)
  assert.equal(sidebar.includes('navItemVisible'), true)
  assert.equal(sidebar.includes('role-owner'), false)

  const owner = appStateFor('u-aina')
  const supervisor = appStateFor('u-hafiz')
  const staff = appStateFor('u-mei')

  assert.equal(hasPermission(owner, 'dashboard.view'), true)
  assert.equal(hasPermission(owner, 'users.view'), true)
  assert.equal(canAccessUsersAndRoles(owner), true)

  assert.equal(hasPermission(supervisor, 'dashboard.view'), true)
  assert.equal(hasPermission(supervisor, 'manufacturing.view'), true)
  assert.equal(hasPermission(supervisor, 'users.view'), false)

  assert.equal(hasPermission(staff, 'dashboard.view'), true)
  assert.equal(hasPermission(staff, 'sales.create'), true)
  assert.equal(hasPermission(staff, 'users.view'), false)
  assert.equal(hasPermission(staff, 'roles.permissions.manage'), false)
})

test('AUTH-4 does not introduce Owner bootstrap endpoints', () => {
  const login = read('features/auth/LoginPage.tsx')
  const session = read('auth/session.ts')
  const api = read('api/identityApi.ts')
  const app = read('App.tsx')
  for (const source of [login, session, api, app]) {
    assert.equal(source.includes('bootstrapFirstOwner'), false)
    assert.equal(source.includes('reissueOwnerCredential'), false)
    assert.equal(source.includes('replaceDevDemoOwner'), false)
    assert.equal(source.includes('reissueOwnerCredentialAndEmail'), false)
  }
  assert.equal(session.includes("'auth.login'"), true)
})

test('AUTH-4 isolates local business cache across users and does not block prototype mode', () => {
  const db = read('store/db.ts')
  const isolation = read('store/workspaceIsolation.ts')
  const gate = read('auth/AuthGate.tsx')
  assert.equal(isolation.includes('isolatedAppData'), true)
  assert.equal(isolation.includes('clearPersistedBusinessCache'), true)
  assert.equal(isolation.includes('shouldLoadPersistedBusinessCache'), true)
  assert.equal(db.includes('isolateLocalWorkspace'), true)
  assert.equal(db.includes('clearLocalBusinessWorkspace'), true)
  assert.equal(db.includes('shouldLoadPersistedBusinessCache'), true)
  assert.equal(db.includes('shouldPersistBusinessCache'), true)
  assert.equal(db.includes('applyHydratedSlice'), true)
  assert.equal(gate.includes('network-error'), true)
  assert.equal(gate.includes('Loading your workspace'), true)
})

test('Owner can revoke another user sessions from Users & Roles', () => {
  const users = read('features/settings/UsersRolesPage.tsx')
  const db = read('store/db.ts')
  assert.equal(users.includes('Revoke sessions'), true)
  assert.equal(users.includes('setRevokeUser'), true)
  assert.equal(db.includes('revokeUserSessions(userId: string)'), true)
  assert.equal(db.includes("postIdentityAction('auth.revokeUserSessions'"), true)
})
