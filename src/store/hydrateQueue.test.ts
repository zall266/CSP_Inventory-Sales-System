import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  canBootstrapFromRead,
  enqueueHydrate,
  isInvalidSessionLoad,
  isLockContention,
  isPermissionDeniedLoad,
  reportLoadError,
  resetHydrateQueue,
  trackDashboardGet,
  waitForInFlightDashboardGet,
  withConflictRetry,
} from './hydrateQueue.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function conflict() {
  return { ok: false, data: null, error: { code: 'CONFLICT', message: 'The request could not get a lock in time.' } }
}

function ok(data: unknown = { rows: [1] }) {
  return { ok: true, data, error: null }
}

test('isLockContention matches CONFLICT and lock timeout text', () => {
  assert.equal(isLockContention({ code: 'CONFLICT', message: 'busy' }), true)
  assert.equal(isLockContention({ code: 'VALIDATION_ERROR', message: 'The request could not get a lock in time.' }), true)
  assert.equal(isLockContention({ code: 'FORBIDDEN', message: 'You cannot view the dashboard.' }), false)
  assert.equal(isLockContention(null), false)
})

test('canBootstrapFromRead is false after CONFLICT or any failed get', () => {
  assert.equal(canBootstrapFromRead(conflict()), false)
  assert.equal(canBootstrapFromRead({ ok: false, error: { code: 'FORBIDDEN', message: 'no' } }), false)
  assert.equal(canBootstrapFromRead(ok()), true)
})

test('enqueueHydrate runs tasks one at a time', async () => {
  resetHydrateQueue()
  const order: number[] = []
  const started: number[] = []
  const tasks = [0, 1, 2].map((id) =>
    enqueueHydrate(async () => {
      started.push(id)
      order.push(id)
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push(id + 10)
      return id
    }),
  )
  const results = await Promise.all(tasks)
  assert.deepEqual(results, [0, 1, 2])
  assert.deepEqual(started, [0, 1, 2])
  assert.deepEqual(order, [0, 10, 1, 11, 2, 12])
})

test('withConflictRetry retries lock timeouts then succeeds', async () => {
  const sleeps: number[] = []
  let calls = 0
  const result = await withConflictRetry(
    async () => {
      calls += 1
      return calls < 3 ? conflict() : ok({ ready: true })
    },
    { retries: 3, backoffMs: 10, sleep: async (ms) => { sleeps.push(ms) } },
  )
  assert.equal(result.ok, true)
  assert.equal(calls, 3)
  assert.deepEqual(sleeps, [10, 20])
})

test('withConflictRetry stops after retries and does not look like a bootstrapable empty read', async () => {
  let calls = 0
  const result = await withConflictRetry(
    async () => {
      calls += 1
      return conflict()
    },
    { retries: 3, backoffMs: 1, sleep: async () => undefined },
  )
  assert.equal(calls, 4)
  assert.equal(result.ok, false)
  assert.equal(canBootstrapFromRead(result), false)
})

test('background hydration starts products after masters and before parties', () => {
  const db = fs.readFileSync(path.join(root, 'src/store/db.ts'), 'utf8')
  const start = db.indexOf('function startBackgroundModuleHydrations')
  const end = db.indexOf('setAuthenticatedUserListener', start)
  assert.equal(start > 0, true)
  assert.equal(end > start, true)
  const fn = db.slice(start, end)
  const calls = [...fn.matchAll(/start([A-Za-z]+)Hydration\(/g)].map((match) => match[1])
  assert.deepEqual(calls.slice(0, 5), ['Master', 'Product', 'IdentityFull', 'Inventory', 'Party'])
  assert.deepEqual(calls, [
    'Master',
    'Product',
    'IdentityFull',
    'Inventory',
    'Party',
    'Receiving',
    'Warehouse',
    'OpeningBalance',
    'Halal',
    'Task',
    'Expense',
    'Dispatch',
    'SalesImport',
    'SalesReturn',
    'Sales',
    'Purchase',
    'Manufacturing',
    'Bom',
  ])
  const productSync = fs.readFileSync(path.join(root, 'src/store/productSync.ts'), 'utf8')
  assert.equal(productSync.includes('if (mastersHydrated()) return'), true)
  assert.equal(productSync.includes("hydrateRead(postIdentityAction, 'products.list'"), true)
  assert.equal(productSync.includes('parties.get'), false)
  assert.equal(calls.filter((name) => name === 'Product').length, 1)
  assert.equal(fn.includes('startPartyHydration'), true)
  const productAt = calls.indexOf('Product')
  const partyAt = calls.indexOf('Party')
  const fullIdentityAt = calls.indexOf('IdentityFull')
  assert.equal(productAt > calls.indexOf('Master'), true)
  assert.equal(productAt < partyAt, true)
  assert.equal(fullIdentityAt > productAt, true)
  assert.equal(fullIdentityAt < partyAt, true)
  const identitySync = fs.readFileSync(path.join(root, 'src/store/identitySync.ts'), 'utf8')
  assert.equal(identitySync.includes("phase === 'paint' ? { phase: 'paint' } : {}"), true)
  assert.equal(identitySync.includes('export function startIdentityFullHydration'), true)
  const paintFn = identitySync.slice(
    identitySync.indexOf('export function startIdentityHydration'),
    identitySync.indexOf('export function startIdentityFullHydration'),
  )
  const fullFn = identitySync.slice(
    identitySync.indexOf('export function startIdentityFullHydration'),
    identitySync.indexOf('export function queueIdentityWrite'),
  )
  assert.equal(paintFn.includes("loadIdentitySlice('paint')"), true)
  assert.equal(paintFn.includes("loadIdentitySlice()"), false)
  assert.equal(paintFn.includes('enqueueHydrate'), true)
  assert.equal(paintFn.includes('onSettled'), true)
  assert.equal(fullFn.includes("loadIdentitySlice()"), true)
  assert.equal(fullFn.includes("phase: 'paint'"), false)
  assert.equal(fullFn.includes('enqueueHydrate'), true)
  assert.equal(fullFn.includes('onSettled'), false)
  assert.equal(fullFn.includes('waitForInFlightDashboardGet'), true)
  assert.equal(fullFn.indexOf('waitForInFlightDashboardGet') < fullFn.indexOf('loadIdentitySlice()'), true)
  const reportingSync = fs.readFileSync(path.join(root, 'src/store/reportingSync.ts'), 'utf8')
  const dashboardPage = fs.readFileSync(path.join(root, 'src/features/dashboard/DashboardPage.tsx'), 'utf8')
  assert.equal(dashboardPage.includes("useReportingQuery<DashboardOverlay>('dashboard.get'"), true)
  assert.equal(reportingSync.includes("postIdentityAction(action, body)"), true)
  assert.equal(reportingSync.includes("action === 'dashboard.get'"), true)
  assert.equal(reportingSync.includes('trackDashboardGet'), true)
  assert.equal(reportingSync.includes('enqueueHydrate'), false)
})

test('full identity hydration waits for an in-flight dashboard.get before identity.get', async () => {
  resetHydrateQueue()
  let dashboardDone = false
  let identityStarted = false
  let resolveDashboard: () => void = () => undefined
  const dashboard = new Promise<void>((resolve) => {
    resolveDashboard = resolve
  })
  trackDashboardGet(dashboard)

  const order: string[] = []
  let waitingOnDashboard = false
  const product = enqueueHydrate(async () => {
    order.push('product')
  })
  const identity = enqueueHydrate(async () => {
    waitingOnDashboard = true
    await waitForInFlightDashboardGet()
    identityStarted = true
    order.push('identity-full')
    assert.equal(dashboardDone, true)
  })

  await product
  while (!waitingOnDashboard) await Promise.resolve()
  assert.equal(identityStarted, false)
  assert.deepEqual(order, ['product'])

  dashboardDone = true
  resolveDashboard()
  await identity
  assert.equal(identityStarted, true)
  assert.deepEqual(order, ['product', 'identity-full'])
})

test('full identity hydration does not wait when dashboard.get is not in flight', async () => {
  resetHydrateQueue()
  const order: string[] = []
  await enqueueHydrate(async () => {
    await waitForInFlightDashboardGet()
    order.push('identity-full')
  })
  assert.deepEqual(order, ['identity-full'])
})

test('bootstrap paths require a successful get before writing seed data', () => {
  const files = [
    'src/store/productSync.ts',
    'src/store/masterSync.ts',
    'src/store/partySync.ts',
    'src/store/warehouseSync.ts',
    'src/store/bomSync.ts',
    'src/store/identitySync.ts',
  ]
  for (const relative of files) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8')
    assert.equal(source.includes('canBootstrapFromRead'), true, relative)
    assert.equal(source.includes('enqueueHydrate'), true, relative)
  }
  const db = fs.readFileSync(path.join(root, 'src/store/db.ts'), 'utf8')
  assert.equal(db.includes("toast('Could not load from the server'"), true)
  assert.equal(db.includes("toast('Could not save to the server'"), true)
  assert.equal(db.includes('scheduleBackgroundModuleHydrations'), true)
  assert.equal(db.includes('startBackgroundModuleHydrations'), true)
  assert.equal(db.includes('startIdentityHydration'), true)
  const productSync = fs.readFileSync(path.join(root, 'src/store/productSync.ts'), 'utf8')
  const masterSync = fs.readFileSync(path.join(root, 'src/store/masterSync.ts'), 'utf8')
  assert.equal(productSync.includes('mastersHydrated()'), true)
  assert.equal(masterSync.includes('export function mastersHydrated()'), true)
  const salesReturns = fs.readFileSync(path.join(root, 'src/store/salesReturnSync.ts'), 'utf8')
  const opening = fs.readFileSync(path.join(root, 'src/store/openingBalanceSync.ts'), 'utf8')
  assert.equal(salesReturns.includes('reportLoadError'), true)
  assert.equal(opening.includes('reportLoadError'), true)
})

test('permission-denied hydrations do not toast on unrelated pages', () => {
  const loads: string[] = []
  const saves: string[] = []
  reportLoadError(
    { onError: (message) => saves.push(message), onLoadError: (message) => loads.push(message) },
    'You do not have permission to view sales returns.',
  )
  reportLoadError(
    { onError: (message) => saves.push(message), onLoadError: (message) => loads.push(message) },
    'You do not have permission to view opening balance.',
  )
  reportLoadError(
    { onError: (message) => saves.push(message), onLoadError: (message) => loads.push(message) },
    'Could not load manufacturing from the server.',
  )
  assert.equal(isPermissionDeniedLoad('You do not have permission to view sales returns.'), true)
  assert.deepEqual(loads, ['Could not load manufacturing from the server.'])
  assert.deepEqual(saves, [])
})

test('invalid session hydrations do not toast and are not retried as lock contention', async () => {
  const loads: string[] = []
  reportLoadError(
    { onError: () => undefined, onLoadError: (message) => loads.push(message) },
    'The session is not valid.',
  )
  assert.equal(isInvalidSessionLoad({ code: 'UNAUTHORIZED', message: 'The session is not valid.' }), true)
  assert.equal(isLockContention({ code: 'UNAUTHORIZED', message: 'The session is not valid.' }), false)
  assert.deepEqual(loads, [])
})

test('withConflictRetry does not retry FORBIDDEN', async () => {
  let calls = 0
  const result = await withConflictRetry(async () => {
    calls += 1
    return { ok: false, error: { code: 'FORBIDDEN', message: 'You cannot view the dashboard.' } }
  })
  assert.equal(calls, 1)
  assert.equal(result.error?.code, 'FORBIDDEN')
  assert.equal(canBootstrapFromRead(result), false)
})
