import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { defaultPermissionsForLegacy } from '../settings/permissions.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), 'utf8')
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
