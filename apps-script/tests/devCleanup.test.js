import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  attachAuthServices,
  createFakeDrive,
  createFakeSpreadsheet,
  loadBackend,
  memoryProperties,
  seedIdentity,
} from './harness.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DEV_SPREADSHEET_ID = '1TPmkASdzlGssGyAisklf4QkLcxWYbHHhUSxntgLha94'
const OWNER_EMAIL = 'muhammadfaizal.razak@gmail.com'

function cleanupProperties(spreadsheetId = DEV_SPREADSHEET_ID) {
  return memoryProperties({
    ENVIRONMENT: 'DEV',
    SPREADSHEET_ID: spreadsheetId,
    DRIVE_ROOT_ID: 'drive-id',
    TIMEZONE: 'Asia/Kuala_Lumpur',
    AUTH_CREDENTIAL_PEPPER: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  })
}

function catchError(fn) {
  try {
    fn()
    return null
  } catch (error) {
    return error
  }
}

function ids(rows) {
  return (rows || []).map((row) => row[0]).filter((value, index) => index > 0 && value)
}

function app(options = {}) {
  const properties = options.properties || cleanupProperties()
  const spreadsheet = options.spreadsheet || createFakeSpreadsheet({}, options.spreadsheetHooks || {})
  const drive = createFakeDrive('drive-id')
  const context = loadBackend({
    PropertiesService: { getScriptProperties: () => properties },
    LockService: {
      getScriptLock() {
        return { tryLock: () => true, releaseLock() {} }
      },
    },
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
    cleanup: context.createDevCleanupService({ sheetRepository: sheets }),
  })
  backend.drive = drive
  backend.properties = properties
  return backend
}

function identityPayload(email = OWNER_EMAIL) {
  return {
    departments: [{ id: 'dept-sales', name: 'Sales', status: 'active' }],
    roles: [
      { id: 'role-owner', name: 'Owner', description: 'Full system access. Protected account.', status: 'active', protected: true, legacyRole: 'owner' },
      { id: 'role-staff', name: 'Staff', description: 'Day-to-day operations.', status: 'active', protected: false, legacyRole: 'staff' },
      { id: 'role_p99ilisvg', name: 'UAT Role', description: 'UAT', status: 'active', protected: false, legacyRole: 'staff' },
    ],
    users: [
      { id: 'u-aina', name: 'Faizal Razak', email, roleId: 'role-owner', departmentId: 'dept-sales', status: 'active' },
      { id: 'u-mei', name: 'Mei Ling', email: 'mei@coolslurppy.my', roleId: 'role-staff', departmentId: 'dept-sales', status: 'active' },
    ],
    settings: {
      businessName: 'Cool Slurppy',
      legalName: 'Cool Slurppy Sdn Bhd',
      logoUrl: '',
      phone: '03',
      email: 'hello@coolslurppy.my',
      address: 'KL',
      website: '',
      registrationNo: '',
      bankName: 'Maybank',
      bankAccount: '1234567890',
      paymentTerms: 'Net 7 days',
      documentTerms: 'Terms',
      currency: 'MYR',
      defaultWarehouseId: 'wh-main',
      allowNegativeStock: false,
      costingMethod: 'average',
      batchTracking: true,
      expiryTracking: true,
      defaultCustomerId: 'c-walkin',
      allowDiscount: true,
      allowReturns: true,
      enabledPaymentMethods: ['cash', 'card'],
      roleMatrix: {},
    },
    userAuditLogs: [],
  }
}

function seedCatalog(backend) {
  const spreadsheet = backend.spreadsheet
  const sheets = backend.sheets
  const products = backend.context.createProductRepository(sheets)
  const parties = backend.context.createPartyRepository(sheets)
  const masters = backend.context.createMasterRepository(sheets)
  const inventory = backend.context.createInventoryRepository(sheets)
  const salesImport = backend.context.createSalesImportRepository(sheets)
  const boms = backend.context.createBomRepository(sheets)
  masters.writeWarehouses(spreadsheet, [
    { id: 'wh-main', name: 'Main Warehouse', code: 'MAIN', kind: 'company' },
    { id: 'wh-shop', name: 'Shop', code: 'SHOP', kind: 'company' },
    { id: 'wh-outlet', name: 'Outlet 1', code: 'OUT1', kind: 'company' },
    { id: 'wh-agent-uat4', name: 'Agent UAT', code: 'UAT4', kind: 'agent' },
  ])
  masters.writeCategories(spreadsheet, [
    { id: 'cat-air', name: 'Air Balang' },
    { id: 'cat_o5gastp7x', name: 'UAT Category Module 2' },
  ])
  products.writeProducts(spreadsheet, [
    {
      id: 'p-cp', name: 'Chocolate Powder', sku: 'CP001', barcode: '', categoryId: 'cat-ing', unit: 'KG',
      purchaseUnit: 'KG', purchaseConversionQty: 1, purchaseCost: 22, costPrice: 22, costSource: 'manual',
      sellingPrice: 35, wholesalePrice: 30, sellable: true, reorderLevel: 1, trackBatch: false,
      trackExpiry: false, status: 'active', accent: '#7C4A1E', imageFileId: '1U6ktcBpm5fKsaS0UqEfgb4Y3gXvwq9R',
    },
    {
      id: 'p-uo-147547', name: 'Usahaone Keep', sku: 'UO147547', barcode: '', categoryId: 'cat-air', unit: 'pcs',
      purchaseUnit: 'pcs', purchaseConversionQty: 1, purchaseCost: 0, costPrice: 0, costSource: 'manual',
      sellingPrice: 1, wholesalePrice: 1, sellable: true, reorderLevel: 0, trackBatch: false,
      trackExpiry: false, status: 'active', accent: '#4F46E5',
    },
    {
      id: 'prd_v61eibokt', name: 'UAT Product', sku: 'UAT1', barcode: '', categoryId: 'cat_o5gastp7x', unit: 'pcs',
      purchaseUnit: 'pcs', purchaseConversionQty: 1, purchaseCost: 0, costPrice: 0, costSource: 'manual',
      sellingPrice: 1, wholesalePrice: 1, sellable: true, reorderLevel: 0, trackBatch: false,
      trackExpiry: false, status: 'active', accent: '#4F46E5',
    },
  ])
  products.writeBalances(spreadsheet, [
    { productId: 'p-cp', warehouseId: 'wh-main', qty: 38 },
    { productId: 'p-uo-147547', warehouseId: 'wh-main', qty: 0 },
    { productId: 'prd_v61eibokt', warehouseId: 'wh-main', qty: 11 },
  ])
  parties.writeCustomers(spreadsheet, [
    { id: 'c-walkin', name: 'Walk-in Customer', phone: '-', email: '', address: '', status: 'active' },
    { id: 'c-abc', name: 'ABC Mart', phone: '', email: '', address: '', status: 'active' },
  ])
  parties.writeSuppliers(spreadsheet, [
    { id: 's-a', name: 'Supplier A', contact: '', phone: '', email: '', status: 'active' },
  ])
  parties.writeAgents(spreadsheet, [
    { id: 'agt_izvkkcrfs', name: 'UAT Agent', code: 'UAT4', warehouseId: 'wh-agent-uat4', status: 'active', createdAt: '', updatedAt: '' },
  ])
  boms.writeBoms(spreadsheet, [
    { id: 'bom-cp', name: 'Chocolate BOM', productId: 'p-cp', outputQty: 1, outputUnit: 'KG', status: 'active', notes: '', items: [] },
  ])
  salesImport.writeAccounts(spreadsheet, [
    { id: 'sia_00b558c6a6', platform: 'shopee', name: 'should-fail', active: true, createdAt: '2026-11-14T06:19:28.312Z' },
    { id: 'sia_d7ff7202b4', platform: 'shopee', name: 'coolslurppypowder', active: true, createdAt: '2026-11-14T06:15:24.849Z' },
  ])
  inventory.writeMovements(spreadsheet, [
    { id: 'mv_b995b5a826fc44ca', date: '2026-09-10', reference: 'UAT', productId: 'p-cp', warehouseId: 'wh-main', type: 'in', stockIn: 38, stockOut: 0, balance: 38, user: 'u-mei', notes: '' },
  ])
  backend.foundation.initialize()
  sheets.ensureSheet(spreadsheet, 'AuthCredentials', [
    'id', 'userId', 'username', 'algorithm', 'secretHash', 'status', 'createdAt', 'updatedAt', 'createdBy', 'rotatedAt'
  ])
  sheets.appendObject(sheets.getSheet(spreadsheet, 'AuthCredentials'), {
    id: 'cred-owner',
    userId: 'u-aina',
    username: OWNER_EMAIL,
    algorithm: 'pbkdf2',
    secretHash: 'preserve-me',
    status: 'active',
    createdAt: '2026-09-10T00:00:00.000Z',
    updatedAt: '2026-09-10T00:00:00.000Z',
    createdBy: 'u-aina',
    rotatedAt: '',
  })
  sheets.ensureSheet(spreadsheet, 'Idempotency', ['idempotencyKey', 'requestId', 'action', 'status', 'response', 'createdAt', 'updatedAt'])
  sheets.appendObject(sheets.getSheet(spreadsheet, 'Idempotency'), {
    idempotencyKey: 'keep-key',
    requestId: 'r1',
    action: 'products.save',
    status: 'ok',
    response: '{}',
    createdAt: '2026-09-10T00:00:00.000Z',
    updatedAt: '2026-09-10T00:00:00.000Z',
  })
}

function ready(options = {}) {
  const backend = app(options)
  seedIdentity(backend, identityPayload(options.ownerEmail))
  seedCatalog(backend)
  return backend
}

function request(action, payload, extra = {}) {
  return { v: 1, requestId: extra.requestId || action, action, payload, idempotencyKey: extra.idempotencyKey, sessionToken: extra.sessionToken }
}

function call(backend, action, payload, extra = {}) {
  const next = { ...extra }
  if (next.anonymous) {
    if (next.sessionToken === undefined) next.sessionToken = ''
  } else if (next.sessionToken === undefined) {
    const actor = next.asUser || (payload && payload.actorUserId) || backend.defaultActorId || 'u-aina'
    next.sessionToken = backend.sessionFor(actor)
  }
  return backend.context.handleRequest(request(action, payload, next), backend)
}

test('cleanup is editor-only and is not an HTTP action', () => {
  const backend = ready()
  const source = fs.readFileSync(path.join(root, 'apps-script/app/main.js'), 'utf8')
  assert.equal(source.includes('function cleanupDevDemoData()'), true)
  assert.equal(source.includes('doGet'), true)
  const anon = call(backend, 'system.cleanupDevDemoData', {}, { anonymous: true })
  const authed = call(backend, 'system.cleanupDevDemoData', {}, { asUser: 'u-aina' })
  const named = call(backend, 'cleanupDevDemoData', {}, { asUser: 'u-aina' })
  assert.equal(anon.error.code, 'UNAUTHORIZED')
  assert.equal(authed.error.code, 'UNKNOWN_ACTION')
  assert.equal(named.error.code, 'UNKNOWN_ACTION')
  assert.equal(backend.context.getActionAuthorization('system.cleanupDevDemoData'), null)
  assert.equal(backend.context.getActionAuthorization('cleanupDevDemoData'), null)
  assert.equal(backend.context.IDENTITY_ACTIONS['system.cleanupDevDemoData'], undefined)
})

test('cleanup refuses a spreadsheet that is not the existing DEV workbook', () => {
  const backend = ready({ properties: cleanupProperties('sheet-id') })
  const error = catchError(() => backend.context.cleanupDevDemoData())
  assert.equal(error.code, 'FORBIDDEN')
  assert.equal(ids(backend.spreadsheet.store.Users).includes('u-mei'), true)
})

test('cleanup refuses to run when the Owner email does not match', () => {
  const backend = ready({ ownerEmail: 'aina@coolslurppy.my' })
  const error = catchError(() => backend.context.cleanupDevDemoData())
  assert.equal(error.code, 'CONFLICT')
  assert.equal(ids(backend.spreadsheet.store.Users).includes('u-mei'), true)
})

test('cleanup deletes the allowlist and preserves Owner, walk-in, Usahaone, and Drive', () => {
  const backend = ready()
  const result = backend.context.cleanupDevDemoData()
  assert.equal(result.ok, true)
  assert.equal(result.alreadyClean, false)
  assert.equal(result.ownerId, 'u-aina')
  assert.equal(result.email, OWNER_EMAIL)
  assert.equal(result.deleted.users, 1)
  assert.equal(result.deleted.roles, 1)
  assert.equal(result.deleted.customers, 1)
  assert.equal(result.deleted.suppliers, 1)
  assert.equal(result.deleted.agents, 1)
  assert.equal(result.deleted.warehouses, 1)
  assert.equal(result.deleted.products, 2)
  assert.equal(result.deleted.boms, 1)
  assert.equal(result.deleted.salesImportAccounts, 1)
  assert.equal(result.deleted.stockMovements, 1)
  assert.deepEqual(result.usahaoneProductIds, ['p-uo-147547'])
  assert.deepEqual(ids(backend.spreadsheet.store.Users), ['u-aina'])
  assert.equal(ids(backend.spreadsheet.store.Roles).includes('role-owner'), true)
  assert.equal(ids(backend.spreadsheet.store.Roles).includes('role_p99ilisvg'), false)
  assert.deepEqual(ids(backend.spreadsheet.store.Customers), ['c-walkin'])
  assert.equal(ids(backend.spreadsheet.store.Suppliers).includes('s-a'), false)
  assert.equal(ids(backend.spreadsheet.store.Warehouses).includes('wh-main'), true)
  assert.equal(ids(backend.spreadsheet.store.Warehouses).includes('wh-shop'), true)
  assert.equal(ids(backend.spreadsheet.store.Warehouses).includes('wh-outlet'), true)
  assert.equal(ids(backend.spreadsheet.store.Warehouses).includes('wh-agent-uat4'), false)
  assert.deepEqual(ids(backend.spreadsheet.store.Products), ['p-uo-147547'])
  assert.equal(ids(backend.spreadsheet.store.SalesImportAccounts).includes('sia_d7ff7202b4'), true)
  assert.equal(ids(backend.spreadsheet.store.SalesImportAccounts).includes('sia_00b558c6a6'), false)
  assert.equal(ids(backend.spreadsheet.store.StockMovements).length, 0)
  const creds = backend.sheets.readObjects(backend.sheets.getSheet(backend.spreadsheet, 'AuthCredentials'))
  assert.equal(creds.some((row) => row.userId === 'u-aina' && row.secretHash === 'preserve-me' && row.status === 'active'), true)
  assert.equal(backend.spreadsheet.store.Idempotency[1][0], 'keep-key')
  assert.equal(backend.drive.trashed.length, 0)
  assert.equal(backend.drive.created.length, 0)
  const again = backend.context.cleanupDevDemoData()
  assert.equal(again.ok, true)
  assert.equal(again.alreadyClean, true)
  assert.equal(ids(backend.spreadsheet.store.Users).includes('u-aina'), true)
})

test('cleanup rolls back when a later sheet write fails', () => {
  let failProducts = false
  const spreadsheet = createFakeSpreadsheet({}, {
    beforeSetValues(name) {
      if (failProducts && name === 'Products') {
        failProducts = false
        throw new Error('forced write failure')
      }
    },
  })
  const backend = ready({ spreadsheet })
  failProducts = true
  const error = catchError(() => backend.context.cleanupDevDemoData())
  assert.ok(error)
  assert.equal(ids(backend.spreadsheet.store.Users).includes('u-mei'), true)
  assert.equal(ids(backend.spreadsheet.store.Products).includes('p-cp'), true)
  assert.equal(ids(backend.spreadsheet.store.Customers).includes('c-abc'), true)
})

test('cleanup skips a sales-import account whose name is no longer the test account', () => {
  const backend = ready()
  const accounts = backend.context.createSalesImportRepository(backend.sheets)
  accounts.writeAccounts(backend.spreadsheet, [
    { id: 'sia_00b558c6a6', platform: 'shopee', name: 'real-now', active: true, createdAt: '2026-11-14T06:19:28.312Z' },
    { id: 'sia_d7ff7202b4', platform: 'shopee', name: 'coolslurppypowder', active: true, createdAt: '2026-11-14T06:15:24.849Z' },
  ])
  const result = backend.context.cleanupDevDemoData()
  assert.equal(result.ok, true)
  assert.equal(result.skipped.some((row) => row.id === 'sia_00b558c6a6'), true)
  assert.equal(ids(backend.spreadsheet.store.SalesImportAccounts).includes('sia_00b558c6a6'), true)
})
