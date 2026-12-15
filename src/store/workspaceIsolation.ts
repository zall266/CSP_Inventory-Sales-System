import type { AppData } from '../types/index.ts'

export const BUSINESS_CACHE_STORAGE_KEY = 'stockflow-prototype-v8'

export type WorkspaceStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'prototype'

export type WorkspaceSnapshot = {
  status: WorkspaceStatus
  ready: boolean
  ownerUserId: string | null
  generation: number
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

let generation = 0
let ownerUserId: string | null = null
let status: WorkspaceStatus = 'idle'
let cachedSnapshot: WorkspaceSnapshot = {
  status: 'idle',
  ready: false,
  ownerUserId: null,
  generation: 0,
}
const listeners = new Set<() => void>()
let storageOverride: StorageLike | null = null
let apiUrlOverride: (() => string) | null = null

function emit() {
  for (const listener of listeners) listener()
}

function browserLocalStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function store(): StorageLike | null {
  return storageOverride ?? browserLocalStorage()
}

function apiConfigured() {
  if (apiUrlOverride) return Boolean(apiUrlOverride())
  try {
    return Boolean(String((import.meta as { env?: { VITE_CSP_API_URL?: string } }).env?.VITE_CSP_API_URL ?? '').trim())
  } catch {
    return false
  }
}

export function subscribeWorkspace(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function buildWorkspaceSnapshot(): WorkspaceSnapshot {
  if (!apiConfigured()) {
    return { status: 'prototype', ready: true, ownerUserId: null, generation }
  }
  return {
    status,
    ready: status === 'ready' || status === 'failed',
    ownerUserId,
    generation,
  }
}

export function getWorkspaceSnapshot(): WorkspaceSnapshot {
  const next = buildWorkspaceSnapshot()
  if (
    cachedSnapshot.status === next.status &&
    cachedSnapshot.ready === next.ready &&
    cachedSnapshot.ownerUserId === next.ownerUserId &&
    cachedSnapshot.generation === next.generation
  ) {
    return cachedSnapshot
  }
  cachedSnapshot = next
  return cachedSnapshot
}

export function workspaceGeneration() {
  return generation
}

export function isWorkspaceReadyFor(userId: string) {
  if (!apiConfigured()) return true
  return Boolean(userId) && ownerUserId === userId && (status === 'ready' || status === 'failed')
}

export function shouldLoadPersistedBusinessCache() {
  return !apiConfigured()
}

export function shouldPersistBusinessCache() {
  return !apiConfigured()
}

export function isolatedAppData(data: AppData): AppData {
  const next = { ...data }
  for (const key of Object.keys(next) as (keyof AppData)[]) {
    if (Array.isArray(next[key])) {
      ;(next as Record<string, unknown>)[key] = []
    }
  }
  next.settings = { ...data.settings, roleMatrix: {} }
  return next
}

export function readPersistedBusinessCache() {
  try {
    const raw = store()?.getItem(BUSINESS_CACHE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ownerUserId?: string; data?: { sales?: Array<{ invoiceNo?: string }> } }
    return parsed
  } catch {
    return null
  }
}

export function writePersistedBusinessCache(value: string) {
  store()?.setItem(BUSINESS_CACHE_STORAGE_KEY, value)
}

export function clearPersistedBusinessCache() {
  try {
    store()?.removeItem(BUSINESS_CACHE_STORAGE_KEY)
  } catch {
    /* ignore quota / private-mode failures */
  }
}

export function beginWorkspaceForUser(userId: string) {
  const id = userId.trim()
  generation += 1
  ownerUserId = id || null
  status = apiConfigured() ? 'loading' : 'prototype'
  emit()
  return generation
}

export function markWorkspaceReady(userId: string, gen: number) {
  if (gen !== generation || ownerUserId !== userId) return
  status = 'ready'
  emit()
}

export function markWorkspaceFailed(userId: string, gen: number) {
  if (gen !== generation || ownerUserId !== userId) return
  status = 'failed'
  emit()
}

export function isolateWorkspace() {
  generation += 1
  ownerUserId = null
  status = apiConfigured() ? 'idle' : 'prototype'
  clearPersistedBusinessCache()
  emit()
  return generation
}

export function configureWorkspaceIsolation(options: {
  apiUrl?: (() => string) | null
  storage?: StorageLike | null
}) {
  if (options.apiUrl !== undefined) apiUrlOverride = options.apiUrl
  if (options.storage !== undefined) storageOverride = options.storage
}

export function resetWorkspaceIsolationForTests() {
  generation = 0
  ownerUserId = null
  status = 'idle'
  cachedSnapshot = {
    status: 'idle',
    ready: false,
    ownerUserId: null,
    generation: 0,
  }
  storageOverride = null
  apiUrlOverride = null
  listeners.clear()
}
