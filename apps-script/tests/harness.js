import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import nodeCrypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const files = [
  'utils/errors.js',
  'utils/receivingPurchaseLink.js',
  'utils/packingMath.js',
  'utils/sessionMath.js',
  'utils/time.js',
  'utils/ids.js',
  'utils/locks.js',
  'utils/envelope.js',
  'utils/log.js',
  'config/config.js',
  'auth/boundary.js',
  'auth/actionPermissions.js',
  'auth/crypto.js',
  'auth/mail.js',
  'repositories/sheetRepository.js',
  'repositories/authRepository.js',
  'repositories/auditRepository.js',
  'repositories/idempotencyRepository.js',
  'repositories/counterRepository.js',
  'storage/driveStorage.js',
  'identity/permissionCatalog.js',
  'repositories/identityRepository.js',
  'repositories/masterRepository.js',
  'repositories/productRepository.js',
  'repositories/partyRepository.js',
  'repositories/inventoryRepository.js',
  'repositories/warehouseRepository.js',
  'repositories/bomRepository.js',
  'repositories/openingBalanceRepository.js',
  'repositories/purchaseRepository.js',
  'repositories/receivingRepository.js',
  'repositories/manufacturingRepository.js',
  'repositories/salesRepository.js',
  'repositories/salesReturnRepository.js',
  'repositories/salesImportRepository.js',
  'repositories/dispatchRepository.js',
  'repositories/opsRepository.js',
  'utils/parsePickingList.js',
  'utils/parseAwb.js',
  'utils/salesImportMath.js',
  'utils/dispatchMath.js',
  'utils/halalMath.js',
  'utils/taskMath.js',
  'utils/reportMath.js',
  'utils/pjkmMath.js',
  'utils/bmrMath.js',
  'services/auditService.js',
  'services/idempotencyService.js',
  'services/counterService.js',
  'services/systemService.js',
  'services/foundationService.js',
  'services/authStore.js',
  'services/authService.js',
  'services/identityService.js',
  'services/masterService.js',
  'services/productService.js',
  'services/partyService.js',
  'services/inventoryService.js',
  'services/warehouseService.js',
  'services/bomService.js',
  'services/openingBalanceService.js',
  'services/purchaseService.js',
  'services/receivingService.js',
  'services/manufacturingService.js',
  'services/salesService.js',
  'services/salesReturnService.js',
  'services/salesImportService.js',
  'services/dispatchService.js',
  'services/opsService.js',
  'services/reportingService.js',
  'app/router.js',
  'app/main.js',
]

export function createNonReentrantScriptLock(options = {}) {
  const events = options.events || []
  const state = options.state || { held: false }
  return {
    events,
    state,
    getScriptLock() {
      events.push('get')
      return {
        tryLock(_timeoutMs) {
          events.push('try')
          if (options.lockFails) {
            events.push('failed')
            return false
          }
          if (state.held) {
            events.push('nested-rejected')
            return false
          }
          state.held = true
          events.push('acquired')
          return true
        },
        releaseLock() {
          state.held = false
          events.push('released')
        },
      }
    },
  }
}

export function gasUtilities() {
  return {
    getUuid() {
      return nodeCrypto.randomUUID()
    },
    computeHmacSha256Signature(value, key) {
      const hmac = nodeCrypto.createHmac('sha256', Buffer.from(valueToBytes(key)))
      hmac.update(Buffer.from(valueToBytes(value)))
      return Array.from(hmac.digest())
    },
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest(algorithm, value) {
      if (algorithm !== 'SHA_256') throw new Error('unsupported digest')
      return Array.from(nodeCrypto.createHash('sha256').update(Buffer.from(valueToBytes(value))).digest())
    },
  }
}

function valueToBytes(value) {
  if (typeof value === 'string') return Buffer.from(value, 'utf8')
  if (value instanceof Uint8Array) return value
  if (Buffer.isBuffer(value)) return value
  if (Array.isArray(value)) return Uint8Array.from(value.map((item) => item & 255))
  return Buffer.from(String(value || ''), 'utf8')
}

export function loadBackend(globals = {}) {
  const context = {
    console,
    JSON,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    Intl,
    crypto,
    Buffer,
    Uint8Array,
    Map,
    Set,
    Infinity,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    unescape,
    Utilities: gasUtilities(),
    ...globals,
  }
  context.globalThis = context
  vm.createContext(context)
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file })
  }
  return context
}

export function memoryProperties(initial) {
  const store = { ...initial }
  return {
    getProperty(key) {
      if (!Object.prototype.hasOwnProperty.call(store, key)) return null
      return store[key]
    },
    setProperty(key, value) {
      store[key] = String(value)
    },
    deleteProperty(key) {
      delete store[key]
    },
  }
}

export function devProperties() {
  return memoryProperties({
    ENVIRONMENT: 'DEV',
    SPREADSHEET_ID: 'sheet-id',
    DRIVE_ROOT_ID: 'drive-id',
    TIMEZONE: 'Asia/Kuala_Lumpur',
  })
}

export function authDevProperties() {
  return memoryProperties({
    ENVIRONMENT: 'DEV',
    SPREADSHEET_ID: 'sheet-id',
    DRIVE_ROOT_ID: 'drive-id',
    TIMEZONE: 'Asia/Kuala_Lumpur',
    AUTH_CREDENTIAL_PEPPER: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  })
}

export function createFakeSpreadsheet(seed = {}, hooks = {}) {
  const store = { Sheet1: [['']], ...seed }
  const numberFormats = []
  function makeSheet(name) {
    return {
      getName() {
        return name
      },
      getLastRow() {
        return store[name].length
      },
      getLastColumn() {
        return store[name].reduce((max, row) => Math.max(max, row.length), 0)
      },
      getRange(row, column, numRows, numColumns) {
        return {
          getValues() {
            const values = []
            for (let r = 0; r < numRows; r += 1) {
              const source = store[name][row - 1 + r] || []
              const slice = []
              for (let c = 0; c < numColumns; c += 1) {
                const cell = source[column - 1 + c]
                slice.push(cell === undefined ? '' : cell)
              }
              values.push(slice)
            }
            return values
          },
          setValues(values) {
            if (typeof hooks.beforeSetValues === 'function') hooks.beforeSetValues(name, row, values)
            for (let r = 0; r < values.length; r += 1) {
              if (!store[name][row - 1 + r]) store[name][row - 1 + r] = []
              for (let c = 0; c < values[r].length; c += 1) {
                store[name][row - 1 + r][column - 1 + c] = values[r][c]
              }
            }
          },
          clearContent() {
            if (typeof hooks.beforeClearContent === 'function') hooks.beforeClearContent(name, row)
            for (let r = 0; r < numRows; r += 1) {
              const source = store[name][row - 1 + r]
              if (!source) continue
              for (let c = 0; c < numColumns; c += 1) source[column - 1 + c] = ''
            }
          },
          setNumberFormat(format) {
            numberFormats.push({
              sheet: name,
              row,
              column,
              numRows,
              numColumns,
              format,
            })
            if (typeof hooks.setNumberFormat === 'function') {
              hooks.setNumberFormat(name, row, column, numRows, numColumns, format)
            }
          },
        }
      },
      appendRow(row) {
        if (typeof hooks.beforeAppendRow === 'function') hooks.beforeAppendRow(name, row)
        store[name].push(row.slice())
      },
    }
  }
  return {
    store,
    numberFormats,
    getName() {
      return 'CSP Inventory & Sales System - Database'
    },
    getSheetByName(name) {
      return store[name] ? makeSheet(name) : null
    },
    insertSheet(name) {
      if (store[name]) throw new Error('exists')
      store[name] = []
      return makeSheet(name)
    },
  }
}

export function createFakeDrive(rootId) {
  const created = []
  const trashed = []
  const files = new Map()
  const children = new Map()

  function makeFile(id, name, mime, bytes, parent) {
    let fileName = name
    const file = {
      getId: () => id,
      getName: () => fileName,
      getMimeType: () => mime,
      getBlob: () => ({
        getContentType: () => mime,
        getBytes: () => bytes,
      }),
      getParents: () => {
        let remaining = 1
        return {
          hasNext: () => remaining > 0,
          next: () => {
            remaining -= 1
            return parent
          },
        }
      },
      setName(next) {
        fileName = next
      },
      setTrashed(value) {
        if (value) trashed.push(id)
      },
    }
    files.set(id, file)
    return file
  }

  function makeFolder(id, name) {
    const folder = {
      getId: () => id,
      getName: () => name,
      getFoldersByName(childName) {
        const child = children.get(childName) || null
        return { hasNext: () => Boolean(child), next: () => child }
      },
      createFolder(childName) {
        created.push(childName)
        const child = makeFolder(`folder-${childName}`, childName)
        children.set(childName, child)
        return child
      },
      createFile(blob) {
        const id = `file-${files.size + 2}`
        const mime = blob && blob.getContentType ? blob.getContentType() : 'application/octet-stream'
        const bytes = blob && blob.getBytes ? blob.getBytes() : new Uint8Array()
        return makeFile(id, 'upload', mime, bytes, folder)
      },
    }
    return folder
  }

  const folder = makeFolder(rootId, 'CSP Inventory & Sales System')
  makeFile('file-1', 'note.txt', 'text/plain', new Uint8Array(), folder)

  return {
    created,
    trashed,
    folder,
    getFolderById(id) {
      if (id !== rootId) {
        const error = new Error('Folder not found')
        throw error
      }
      return folder
    },
    getFileById(id) {
      if (files.has(id)) return files.get(id)
      throw new Error('File not found')
    },
  }
}

export function attachAuthServices(backend, options = {}) {
  const context = backend.context
  const sheets = backend.sheets
  let driveStorage = backend.driveStorage
  if (!driveStorage && backend.drive && typeof context.createDriveStorage === 'function') {
    driveStorage = context.createDriveStorage({
      getRoot: () => backend.drive.getFolderById('drive-id'),
      getFileById: (id) => backend.drive.getFileById(id),
    })
    backend.driveStorage = driveStorage
  }
  const mailbox = options.mailbox || backend.mailbox || []
  backend.mailbox = mailbox
  const sendMail = options.sendMail || ((message) => { mailbox.push(message) })
  const authStore = context.createAuthStore({
    sheetRepository: sheets,
    now: options.now || backend.nowFn || (() => new Date()),
    skipLock: options.skipLock !== false,
    wrapAuthRepository: options.wrapAuthRepository,
  })
  backend.authStore = authStore
  backend.auth = context.createAuthService({
    sheetRepository: sheets,
    driveStorage,
    authStore,
    sendMail,
  })
  backend.identity = context.createIdentityService({
    sheetRepository: sheets,
    driveStorage,
    authStore,
    audit: options.audit,
    wrapIdentityRepository: options.wrapIdentityRepository,
    sendMail,
  })
  backend.defaultActorId = options.defaultActorId || backend.defaultActorId || 'u-aina'
  backend._sessions = Object.create(null)
  backend.sessionFor = (userId) => {
    const id = String(userId || backend.defaultActorId || '')
    if (!id) return ''
    if (!backend._sessions[id]) {
      backend._sessions[id] = authStore.issueSession({ userId: id }).token
    }
    return backend._sessions[id]
  }
  const originalHandle = context.handleRequest
  if (typeof originalHandle === 'function' && !context._authHandleWrapped) {
    context._authHandleWrapped = true
    context.handleRequest = (req, backendArg) => {
      const host = backendArg || backend
      if (!req || typeof req !== 'object' || req.sessionToken !== undefined) {
        return originalHandle(req, host)
      }
      const action = req.action
      const publicAction = typeof context.isPublicAction === 'function' && context.isPublicAction(action)
      if (publicAction) return originalHandle(req, host)
      const actor = (req.payload && req.payload.actorUserId) || host.defaultActorId
      const next = { ...req, sessionToken: host.sessionFor ? host.sessionFor(actor) : '' }
      return originalHandle(next, host)
    }
  }
  return backend
}

function seedActorUserId(payload, backend) {
  const users = Array.isArray(payload.users) ? payload.users : []
  const preferred = payload.actorUserId || backend.defaultActorId
  if (preferred && users.some((user) => user.id === preferred && user.status !== 'inactive')) {
    return preferred
  }
  const owner = users.find((user) => (
    user.status !== 'inactive' && (user.roleId === 'role-owner' || user.role === 'owner')
  ))
  if (owner) return owner.id
  const active = users.find((user) => user.status !== 'inactive')
  return active ? active.id : preferred
}

export function seedIdentity(backend, payload) {
  const next = JSON.parse(JSON.stringify(payload || {}))
  next.actorUserId = seedActorUserId(next, backend)
  const result = backend.identity.dispatch({
    v: 1,
    requestId: 'identity.bootstrap',
    action: 'identity.bootstrap',
    payload: next,
  })
  if (!result || !result.ok) {
    const message = result && result.error && result.error.message ? result.error.message : 'identity bootstrap failed'
    throw new Error(message)
  }
  return result
}

export function authedEnvelope(backend, action, payload = {}, extra = {}) {
  const sessionToken = extra.sessionToken !== undefined
    ? extra.sessionToken
    : extra.anonymous
      ? ''
      : backend.sessionFor(extra.asUser || (payload && payload.actorUserId) || backend.defaultActorId)
  return {
    v: 1,
    requestId: extra.requestId || action,
    action,
    payload,
    idempotencyKey: extra.idempotencyKey,
    sessionToken,
  }
}
