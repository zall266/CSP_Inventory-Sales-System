import assert from 'node:assert/strict'
import test from 'node:test'
import type { AppData } from '../types/index.ts'
import {
  beginWorkspaceForUser,
  clearPersistedBusinessCache,
  configureWorkspaceIsolation,
  getWorkspaceSnapshot,
  isolatedAppData,
  isolateWorkspace,
  markWorkspaceFailed,
  markWorkspaceReady,
  readPersistedBusinessCache,
  resetWorkspaceIsolationForTests,
  shouldLoadPersistedBusinessCache,
  shouldPersistBusinessCache,
  workspaceGeneration,
  writePersistedBusinessCache,
} from './workspaceIsolation.ts'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null
    },
    setItem(key: string, value: string) {
      data.set(key, value)
    },
    removeItem(key: string) {
      data.delete(key)
    },
  }
}

function cachedOwnerData(): AppData {
  return {
    sales: [{ invoiceNo: 'INV-OWNER-SECRET', customerId: 'c-owner-only' }],
    customers: [{ id: 'c-owner-only', name: 'Owner Private Customer' }],
    products: [{ id: 'p-owner-secret', name: 'Owner-only SKU' }],
    users: [{ id: 'u-owner', name: 'Real Owner' }],
    settings: {
      legalName: 'Owner Co',
      roleMatrix: { 'role-owner': { 'users.view': true } },
    },
  } as unknown as AppData
}

test('getWorkspaceSnapshot is referentially stable for useSyncExternalStore', () => {
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({ apiUrl: () => 'https://script.example/exec', storage: memoryStorage() })
  const first = getWorkspaceSnapshot()
  const second = getWorkspaceSnapshot()
  assert.equal(first, second)
  beginWorkspaceForUser('u-staff')
  const afterChange = getWorkspaceSnapshot()
  assert.equal(afterChange === first, false)
  assert.equal(getWorkspaceSnapshot(), afterChange)
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({ apiUrl: () => '', storage: memoryStorage() })
  const proto = getWorkspaceSnapshot()
  assert.equal(getWorkspaceSnapshot(), proto)
  resetWorkspaceIsolationForTests()
})

test('prototype mode still loads and persists local business cache', () => {
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({ apiUrl: () => '', storage: memoryStorage() })
  assert.equal(shouldLoadPersistedBusinessCache(), true)
  assert.equal(shouldPersistBusinessCache(), true)
  assert.equal(getWorkspaceSnapshot().status, 'prototype')
  assert.equal(getWorkspaceSnapshot().ready, true)
  resetWorkspaceIsolationForTests()
})

test('Owner logout followed by Staff login never exposes owner cached data', () => {
  const storage = memoryStorage()
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({
    apiUrl: () => 'https://script.example/exec',
    storage,
  })

  writePersistedBusinessCache(JSON.stringify({
    ownerUserId: 'u-owner',
    data: { sales: [{ invoiceNo: 'INV-OWNER-SECRET' }] },
  }))
  const ownerView = cachedOwnerData()
  assert.equal(ownerView.sales[0]?.invoiceNo, 'INV-OWNER-SECRET')
  assert.equal(readPersistedBusinessCache()?.data?.sales?.[0]?.invoiceNo, 'INV-OWNER-SECRET')

  isolateWorkspace()
  const afterLogout = isolatedAppData(ownerView)
  assert.equal(readPersistedBusinessCache(), null)
  assert.equal(afterLogout.sales.length, 0)
  assert.equal(afterLogout.customers.length, 0)
  assert.equal(afterLogout.products.length, 0)
  assert.equal(JSON.stringify(afterLogout).includes('INV-OWNER-SECRET'), false)
  assert.equal(JSON.stringify(afterLogout).includes('Owner Private Customer'), false)

  const gen = beginWorkspaceForUser('u-staff')
  markWorkspaceReady('u-staff', gen)
  const staffView = isolatedAppData(ownerView)
  assert.equal(staffView.sales.some((sale) => sale.invoiceNo === 'INV-OWNER-SECRET'), false)
  assert.equal(getWorkspaceSnapshot().ownerUserId, 'u-staff')
  assert.equal(readPersistedBusinessCache(), null)
  resetWorkspaceIsolationForTests()
})

test('previous user cached data is not restored after hydration failure', () => {
  const storage = memoryStorage()
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({
    apiUrl: () => 'https://script.example/exec',
    storage,
  })
  writePersistedBusinessCache(JSON.stringify({
    ownerUserId: 'u-owner',
    data: { sales: [{ invoiceNo: 'INV-OWNER-SECRET' }] },
  }))

  isolateWorkspace()
  clearPersistedBusinessCache()
  const gen = beginWorkspaceForUser('u-staff')
  const isolated = isolatedAppData(cachedOwnerData())
  markWorkspaceFailed('u-staff', gen)

  assert.equal(getWorkspaceSnapshot().status, 'failed')
  assert.equal(getWorkspaceSnapshot().ready, true)
  assert.equal(isolated.sales.length, 0)
  assert.equal(readPersistedBusinessCache(), null)
  assert.equal(JSON.stringify(isolated).includes('INV-OWNER-SECRET'), false)
  resetWorkspaceIsolationForTests()
})

test('stale hydration callbacks cannot mark a newer user workspace ready', () => {
  resetWorkspaceIsolationForTests()
  configureWorkspaceIsolation({ apiUrl: () => 'https://script.example/exec', storage: memoryStorage() })
  const ownerGen = beginWorkspaceForUser('u-owner')
  beginWorkspaceForUser('u-staff')
  markWorkspaceReady('u-owner', ownerGen)
  assert.equal(getWorkspaceSnapshot().ownerUserId, 'u-staff')
  assert.equal(getWorkspaceSnapshot().ready, false)
  assert.equal(workspaceGeneration() === ownerGen, false)
  resetWorkspaceIsolationForTests()
})
