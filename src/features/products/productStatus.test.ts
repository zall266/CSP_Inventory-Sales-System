import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Role, RolePermissions, User, UserRole } from '../../types/index.ts'
import {
  PRODUCT_PERMISSION_KEYS,
  defaultPermissionsForLegacy,
  fillMissingPermissionDefaults,
  hasPermission,
  normalizePermissions,
} from '../settings/permissions.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), 'utf8')
}

const LEGACY_ROLES: UserRole[] = ['owner', 'admin', 'manager', 'warehouse', 'staff', 'cashier']

function roleFor(legacy: UserRole): Role {
  return {
    id: `role-${legacy}`,
    name: legacy,
    description: '',
    status: 'active',
    protected: legacy === 'owner',
    legacyRole: legacy,
    createdAt: '',
    updatedAt: '',
  }
}

function userFor(legacy: UserRole): User {
  return {
    id: `u-${legacy}`,
    name: legacy,
    email: `${legacy}@coolslurppy.my`,
    roleId: `role-${legacy}`,
    role: legacy,
    departmentId: 'dept-ops',
    status: 'active',
    lastLogin: '',
    createdAt: '',
    updatedAt: '',
  }
}

function omitDeactivate(permissions: RolePermissions): RolePermissions {
  const next = { ...permissions }
  delete (next as Partial<RolePermissions>)['products.deactivate']
  return next
}

function appStateFor(
  legacy: UserRole,
  matrix: Record<string, RolePermissions | Partial<RolePermissions>>,
) {
  const roles = LEGACY_ROLES.map(roleFor)
  const users = LEGACY_ROLES.map(userFor)
  return {
    users,
    roles,
    departments: [],
    settings: { roleMatrix: matrix },
    ui: { currentUserId: `u-${legacy}` },
  } as unknown as Parameters<typeof hasPermission>[0]
}

test('product status uses confirmed buttons and does not delete records', () => {
  const listing = read('features/products/ProductsPage.tsx')
  const page = listing.slice(0, listing.indexOf('export function RawMaterialsPage'))
  assert.equal(page.includes('text-xs font-medium text-rose-600'), false)
  assert.equal(page.includes('ConfirmDialog'), true)
  assert.equal(page.includes('Deactivate Product?'), true)
  assert.equal(page.includes('Activate Product?'), true)
  assert.equal(page.includes('Confirm Deactivation'), true)
  assert.equal(page.includes('Confirm Activation'), true)
  assert.equal(page.includes("variant={p.status === 'active' ? 'danger' : 'secondary'}"), true)
  assert.equal(page.includes("mode: 'edit'"), true)
  assert.equal(page.includes("hasPermission(state, 'products.deactivate')"), true)
  const db = read('store/db.ts')
  assert.equal(db.includes("hasPermission(state, 'products.deactivate')"), true)
  assert.equal(db.includes("queueProductWrite('products.setStatus'"), true)
  assert.equal(db.includes('deleteProduct'), false)
  const service = fs.readFileSync(path.join(root, '../apps-script/services/productService.js'), 'utf8')
  assert.equal(service.includes("requirePermission(spreadsheet, payload.actorUserId, 'products.deactivate'"), true)
  assert.equal(service.includes('if (existing.status === status) return snapshot(assemble(spreadsheet));'), true)
})

test('deactivate defaults stay owner/admin/manager/warehouse, not staff or cashier', () => {
  assert.equal(defaultPermissionsForLegacy('owner')['products.deactivate'], true)
  assert.equal(defaultPermissionsForLegacy('admin')['products.deactivate'], true)
  assert.equal(defaultPermissionsForLegacy('manager')['products.deactivate'], true)
  assert.equal(defaultPermissionsForLegacy('warehouse')['products.deactivate'], true)
  assert.equal(defaultPermissionsForLegacy('staff')['products.deactivate'], false)
  assert.equal(defaultPermissionsForLegacy('cashier')['products.deactivate'], false)
})

test('missing products.deactivate uses legacy defaults without overwriting explicit true/false', () => {
  const roles = LEGACY_ROLES.map(roleFor)
  const sparse = Object.fromEntries(
    LEGACY_ROLES.map((legacy) => [roleFor(legacy).id, omitDeactivate(defaultPermissionsForLegacy(legacy))]),
  )
  const filled = fillMissingPermissionDefaults(roles, sparse, PRODUCT_PERMISSION_KEYS)

  assert.equal(filled['role-admin']['products.deactivate'], true)
  assert.equal(filled['role-manager']['products.deactivate'], true)
  assert.equal(filled['role-warehouse']['products.deactivate'], true)
  assert.equal(filled['role-staff']['products.deactivate'], false)
  assert.equal(filled['role-cashier']['products.deactivate'], false)

  const explicit = {
    'role-admin': { ...omitDeactivate(defaultPermissionsForLegacy('admin')), 'products.deactivate': true },
    'role-manager': { ...omitDeactivate(defaultPermissionsForLegacy('manager')), 'products.deactivate': false },
    'role-warehouse': { ...defaultPermissionsForLegacy('warehouse'), 'products.deactivate': false },
    'role-staff': { ...defaultPermissionsForLegacy('staff'), 'products.deactivate': true },
    'role-cashier': { ...omitDeactivate(defaultPermissionsForLegacy('cashier')), 'products.deactivate': false },
  }
  const explicitFilled = fillMissingPermissionDefaults(roles, explicit, PRODUCT_PERMISSION_KEYS)
  assert.equal(explicitFilled['role-admin']['products.deactivate'], true)
  assert.equal(explicitFilled['role-manager']['products.deactivate'], false)
  assert.equal(explicitFilled['role-warehouse']['products.deactivate'], false)
  assert.equal(explicitFilled['role-staff']['products.deactivate'], true)
  assert.equal(explicitFilled['role-cashier']['products.deactivate'], false)
})

test('hasPermission falls back for missing products.deactivate and preserves explicit values', () => {
  const sparse = Object.fromEntries(
    LEGACY_ROLES.map((legacy) => [roleFor(legacy).id, omitDeactivate(defaultPermissionsForLegacy(legacy))]),
  )

  assert.equal(hasPermission(appStateFor('admin', sparse), 'products.deactivate'), true)
  assert.equal(hasPermission(appStateFor('manager', sparse), 'products.deactivate'), true)
  assert.equal(hasPermission(appStateFor('warehouse', sparse), 'products.deactivate'), true)
  assert.equal(hasPermission(appStateFor('staff', sparse), 'products.deactivate'), false)
  assert.equal(hasPermission(appStateFor('cashier', sparse), 'products.deactivate'), false)
  assert.equal(hasPermission(appStateFor('owner', sparse), 'products.deactivate'), true)

  const explicitTrue = {
    'role-staff': { ...defaultPermissionsForLegacy('staff'), 'products.deactivate': true },
  }
  const explicitFalse = {
    'role-admin': { ...defaultPermissionsForLegacy('admin'), 'products.deactivate': false },
    'role-manager': { ...defaultPermissionsForLegacy('manager'), 'products.deactivate': false },
    'role-warehouse': { ...defaultPermissionsForLegacy('warehouse'), 'products.deactivate': false },
    'role-owner': { ...defaultPermissionsForLegacy('owner'), 'products.deactivate': false },
  }

  assert.equal(hasPermission(appStateFor('staff', explicitTrue), 'products.deactivate'), true)
  assert.equal(hasPermission(appStateFor('admin', explicitFalse), 'products.deactivate'), false)
  assert.equal(hasPermission(appStateFor('manager', explicitFalse), 'products.deactivate'), false)
  assert.equal(hasPermission(appStateFor('warehouse', explicitFalse), 'products.deactivate'), false)
  assert.equal(hasPermission(appStateFor('owner', explicitFalse), 'products.deactivate'), true)
})

test('identity settings fill and matrix save keep intended products.deactivate values', () => {
  const roles = LEGACY_ROLES.map(roleFor)
  const identityMatrix = Object.fromEntries(
    LEGACY_ROLES.map((legacy) => [roleFor(legacy).id, omitDeactivate(defaultPermissionsForLegacy(legacy))]),
  )
  const hydrated = fillMissingPermissionDefaults(roles, identityMatrix, PRODUCT_PERMISSION_KEYS)

  assert.equal(hydrated['role-admin']['products.deactivate'], true)
  assert.equal(hydrated['role-manager']['products.deactivate'], true)
  assert.equal(hydrated['role-warehouse']['products.deactivate'], true)
  assert.equal(hydrated['role-staff']['products.deactivate'], false)
  assert.equal(hydrated['role-cashier']['products.deactivate'], false)

  const saved = Object.fromEntries(
    roles.map((role) => [role.id, normalizePermissions(hydrated[role.id])]),
  ) as Record<string, RolePermissions>
  assert.equal(saved['role-admin']['products.deactivate'], true)
  assert.equal(saved['role-manager']['products.deactivate'], true)
  assert.equal(saved['role-warehouse']['products.deactivate'], true)
  assert.equal(saved['role-staff']['products.deactivate'], false)
  assert.equal(saved['role-cashier']['products.deactivate'], false)

  const unfilledSave = normalizePermissions(identityMatrix['role-admin'])
  assert.equal(unfilledSave['products.deactivate'], false)

  const db = read('store/db.ts')
  assert.equal(db.includes('fillMissingPermissionDefaults(roles, patch.settings.roleMatrix, PRODUCT_PERMISSION_KEYS)'), true)
  const usersRoles = read('features/settings/UsersRolesPage.tsx')
  assert.equal(usersRoles.includes('Boolean(state.settings.roleMatrix[role.id]?.[perm])'), true)
  const permissions = read('features/settings/permissions.ts')
  assert.equal(permissions.includes('if (granted === true) return true'), true)
  assert.equal(permissions.includes('if (granted === false) return false'), true)
  assert.equal(permissions.includes('defaultPermissionsForLegacy(role.legacyRole)[key]'), true)
})
