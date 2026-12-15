import { identityApiUrl, postIdentityAction } from '@/api/identityApi'
import { getSessionSnapshot, setAuthenticatedUserListener, subscribeSession } from '@/auth/session'
import { createSeedData, CURRENT_USER } from '@/data/seed'
import {
  beginWorkspaceForUser,
  clearPersistedBusinessCache,
  isolateWorkspace,
  isolatedAppData,
  markWorkspaceFailed,
  markWorkspaceReady,
  shouldLoadPersistedBusinessCache,
  shouldPersistBusinessCache,
  workspaceGeneration,
} from '@/store/workspaceIsolation'
import { queueIdentityWrite, queueSettingsPatch, startIdentityFullHydration, startIdentityHydration } from '@/store/identitySync'
import { queueMasterWrite, startMasterHydration } from '@/store/masterSync'
import { queueProductWrite, startProductHydration } from '@/store/productSync'
import { queuePartyWrite, startPartyHydration } from '@/store/partySync'
import { queueInventoryWrite, refreshInventory, startInventoryHydration } from '@/store/inventorySync'
import { queueWarehouseWrite, startWarehouseHydration } from '@/store/warehouseSync'
import { bomCostsReady, markBomCostsReady, queueBomWrite, startBomHydration } from '@/store/bomSync'
import {
  markOpeningBalanceConfirmAfterSave,
  queueOpeningBalanceWrite,
  startOpeningBalanceHydration,
} from '@/store/openingBalanceSync'
import { queuePurchaseWrite, startPurchaseHydration } from '@/store/purchaseSync'
import { queueSalesWrite, startSalesHydration } from '@/store/salesSync'
import { queueSalesReturnWrite, startSalesReturnHydration } from '@/store/salesReturnSync'
import { queueSalesImportWrite, startSalesImportHydration } from '@/store/salesImportSync'
import { queueDispatchWrite, startDispatchHydration } from '@/store/dispatchSync'
import {
  queueExpenseWrite,
  queueHalalWrite,
  queueTaskWrite,
  startExpenseHydration,
  startHalalHydration,
  startTaskHydration,
} from '@/store/opsSync'
import { queueReceivingWrite, startReceivingHydration } from '@/store/receivingSync'
import { queueManufacturingWrite, startManufacturingHydration } from '@/store/manufacturingSync'
import {
  applyDisplayDelta,
  createMainWarehouseLayout,
  DISPLAY_STOCK_DESTINATION,
  generateGenericSlots,
  generateRackSlots,
  nextGenericSlot,
  migrateFinishedGoodsStorage,
  seedWarehouseOccupancy,
  unplacedPacks,
  WAREHOUSE_MAP_KEYS,
  isActiveBalanceStorageBox,
} from '@/features/warehouse/warehouseModel'
import {
  CUSTOMER_PRICING_PERMISSION_KEYS,
  customerPricingAuditNo,
  customerWholesalePriceRow,
  resolveWholesaleUnitPrice,
  sellableProductsForCustomerPricing,
} from '@/features/customers/customerPricingModel'
import { AGENT_PERMISSION_KEYS, agentBankDetailsComplete, agentLinkedWarehouseName, agentPriceAboveSellingMessage, agentPriceExceedsSellingPrice, belowAgentPriceMessage, calcAgentSaleDocument, canUserRequestWithdrawalForAgent, companyWarehouses, configuredAgentPrice, currentLinkedAgent, hasSaleEarningLedger, hasWithdrawalCancelledLedger, hasWithdrawalPaidLedger, hasWithdrawalPendingLedger, isAgentWarehouseId, isCompanyWarehouseId, linkedAgentForUser, nextAgentWarehouseId, normalizeAgentSaleItems, parseAgentPriceWrite, parseWithdrawalAmount, parseWithdrawalPaymentDate, parseWithdrawalPaymentReference, parseWithdrawalReceipt, SALE_EARNING_KIND, saleIsAgentSale, snapshotAgentBankDetails, summarizeAgentEarnings, WITHDRAWAL_CANCELLED_KIND, WITHDRAWAL_PAID_KIND, WITHDRAWAL_PENDING_KIND } from '@/features/agent/agentModel'
import {
  OPENING_BALANCE_ORIGIN_DATE,
  OPENING_BALANCE_PERMISSION_KEYS,
  buildOpeningBalanceLines,
} from '@/features/openingBalance/openingBalanceModel'
import {
  SALES_RETURN_PERMISSION_KEYS,
  defaultReturnReasons,
  defaultReturnSources,
  hydrateSalesReturn,
  hydrateSalesReturns,
  isLegacyEvidenceFileId,
  listSalesReturnEvidenceFiles,
  parseReturnPhoto,
  purgeSalesReturnEvidenceFiles,
  stampSalesReturnEvidence,
  validateReturnEvidence,
  slugifyMasterName,
  validateSalesReturnInput,
} from '@/features/returns/salesReturnModel'
import {
  RECEIVING_PERMISSION_KEYS,
  buildReceivingLines,
  parseReceivingPhoto,
  receivingPurchaseMismatchMessage,
} from '@/features/receiving/receivingModel'
import { INVENTORY_USAGE_PERMISSION_KEYS, activeStockOrder } from '@/features/inventory/toOrderModel'
import {
  HALAL_CERTIFICATE_KIND,
  certificatePeriodMatches,
  findCertificateByPeriod,
  findManufacturerByName,
  isDateKey,
  validateHalalDocument,
} from '@/features/halal/halalModel'
import {
  TASK_PERMISSION_KEYS,
  defaultStaffTaskCategories,
  missingTaskOccurrences,
  parseTaskCompletionPhoto,
  parseTaskTime,
  resolveTaskReference,
} from '@/features/tasks/taskModel'
import { clearAttachmentBlobs, deleteAttachmentBlob, putAttachmentBlob } from '@/store/attachmentBlobs'
import { applyBomCosts, hydrateProducts, normalizeUnit, parseNonNegativeMoney, productHasBom, productIsSellable, productIsUsed, purchaseQtyToBaseQty, qtyToBaseUnit, resolveProductSku, skuIsUnique, validatePurchaseConversion } from '@/features/products/masterData'
import {
  PRODUCT_IMAGE_API_MISSING,
  PRODUCT_IMAGE_PERMISSION_ERROR,
  PRODUCT_IMAGE_REPLACE_ACTION,
  PRODUCT_IMAGE_REMOVE_ACTION,
  PRODUCT_IMAGE_SAVE_ERROR,
  PRODUCT_IMAGE_TYPE_ERROR,
  PRODUCT_IMAGE_UPLOAD_ACTION,
  dropProductImageCache,
  imageFileIdFromProductSnapshot,
  mutateProductImage,
  parseProductImage,
  storeProductImageCache,
} from '@/features/products/productImage'
import { inactiveSalesComponent, salesComponentSnapshot, salesComponentsOf, validateSalesComponents } from '@/features/products/salesComponents'
import { isDispatchDate, snapshotDispatchLines, validateDispatchLines, validateInspectionGroup } from '@/features/dispatch/dispatchModel'
import { parseAwb } from '@/features/salesImport/parseAwb'
import { parsePickingList, type TextItem } from '@/features/salesImport/parsePickingList'
import { reconcileAwbLines, shipmentLinkStatus } from '@/features/salesImport/reconcileAwb'
import { mappingIdentity, mappingIsActive, mappingKeyLabel } from '@/features/salesImport/mapping'
import { externalLabel } from '@/features/salesImport/mapping'
import {
  SALES_IMPORT_WAREHOUSE_ID,
  assessSalesImport,
  deriveBatchStatus,
  liveOrderStatus,
  materializeOrders,
  saleReference,
  takenOrderIds,
} from '@/features/salesImport/review'
import { autoConsumptions, bomConsumptionMethod, bomLinesForQty, consumptionCost, hasShortage, hydrateBoms, materialAvailability, sessionComponentIsManual } from '@/features/manufacturing/helpers'
import {
  activeBomsForProduct,
  captureBomSnapshot,
  hydratePackingAssemblies,
  packingBomChanged,
  packingConsumptionsFromPreview,
  packingHasCircularBom,
  packingLinesFromSnapshot,
  packingWarehouseError,
  validatePackingQuantities,
} from '@/features/manufacturing/packingModel'
import { canStartProductionWithPhoto } from '@/features/manufacturing/recipePhoto'
import { buildSessionPlan, canAmendPlanStatus, canEditSession, canRunProduction, canStartAcceptedSession, currentUser, hydrateProductionSessions, isCarryForwardResumed, isRawStorePickingLine, isSessionOperationalToday, mergePicking, remainingTargetQty, systemProductionDate, todaySessions } from '@/features/manufacturing/sessionPlan'
import { buildSessionMaterialClosing, closingLineFromInput, isSignificantVariance } from '@/features/manufacturing/materialClosing'
import {
  defaultPermissionsForLegacy,
  displayRoleName,
  emptyPermissions,
  fillMissingPermissionDefaults,
  hasPermission,
  isOwnerRole,
  isOwnerUser,
  HALAL_PERMISSION_KEYS,
  MANUFACTURING_PLAN_PERMISSION_KEYS,
  PRODUCT_PERMISSION_KEYS,
  normalizePermissions,
  roleById,
  roleName,
} from '@/features/settings/permissions'
import {
  canApproveRegistrations,
  canAssignRole,
  canChangeUserRole,
  canCreateRole,
  canCreateUser,
  canDeactivateRole,
  canDeactivateUser,
  canEditRoleRecord,
  canEditUserRecord,
  canManagePermissions,
  canRenameRole,
} from '@/features/settings/userPermissions'
import { buildDocumentLines, DEFAULT_DOCUMENT_TERMS, defaultDueDate, totalsFromLines } from '@/features/documents/documentModel'
import type {
  AppData,
  AppState,
  AdjustmentType,
  Agent,
  AgentEarningLedger,
  AgentInput,
  AgentSale,
  AgentStatus,
  AgentWithdrawal,
  BomInput,
  DeliveryOrder,
  DeliveryOrderInput,
  DeliveryOrderStatus,
  DispatchCourierKey,
  DispatchRecord,
  DocumentAuditAction,
  DocumentAuditLog,
  DrawerState,
  Expense,
  ExpenseCategory,
  InspectionGroup,
  InventoryRow,
  LineItem,
  MovementType,
  OpeningBalance,
  OpeningBalanceInput,
  PackingAssembly,
  PackingInput,
  ProductionOrder,
  PaymentMethod,
  PermissionKey,
  ProductInput,
  ProductStatus,
  ProductionInput,
  ProductionWastage,
  Purchase,
  PurchaseInput,
  PurchaseReturn,
  PurchaseStatus,
  Payment,
  Receiving,
  ReceivingInput,
  QuickModal,
  Quotation,
  QuotationInput,
  QuotationStatus,
  Role,
  RolePermissions,
  RoleStatus,
  Sale,
  SaleInput,
  SaleStatus,
  ImportBatch,
  ImportFile,
  SalesImportAccount,
  SalesImportLine,
  SalesImportMapping,
  SalesImportOrder,
  SalesImportPlatform,
  SalesReturn,
  SalesReturnEvidence,
  SalesReturnInput,
  Settings,
  StaffTask,
  StaffTaskInput,
  StockOrder,
  StockStatus,
  StorageLocationType,
  ToastTone,
  UiState,
  User,
  UserAuditAction,
  UserAuditLog,
  UserStatus,
  Vehicle,
  WastageKind,
  BalanceUsageReason,
  HalalCertificate,
  HalalVerificationStatus,
  Manufacturer,
  RawMaterialHalalCompliance,
  ProductionMaterialAllocation,
  ProductionMaterialAudit,
  ProductionMaterialAllocationSource,
} from '@/types'
import { mergeUsahaoneUatProducts } from '@/data/usahaoneProductImport'
import { calendarDatesEqual, canonicalCalendarDate, nextDatedDocNo, nextDocNo, PROTOTYPE_TODAY, formatMoney, formatQty, round2, stockStatus, systemDateKey, uid } from '@/utils/format'

const STORAGE_KEY = 'stockflow-prototype-v8'

function blobToDataUrl(blob: Blob): Promise<string> {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
    return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`
  })
}

function staffTaskWritePayload(task: Pick<StaffTask, 'title' | 'description' | 'categoryId' | 'assignedTo' | 'departmentId' | 'priority' | 'frequency' | 'weekDay' | 'monthDay' | 'annualMonth' | 'annualDay' | 'specificDate' | 'time' | 'photoRequirement' | 'referenceType' | 'referenceId' | 'referenceNo'>) {
  return {
    title: task.title,
    description: task.description,
    categoryId: task.categoryId,
    assignedTo: task.assignedTo,
    departmentId: task.departmentId,
    priority: task.priority,
    frequency: task.frequency,
    weekDay: task.weekDay,
    monthDay: task.monthDay,
    annualMonth: task.annualMonth,
    annualDay: task.annualDay,
    specificDate: task.specificDate,
    time: task.time,
    photoRequirement: task.photoRequirement,
    referenceType: task.referenceType,
    referenceId: task.referenceId,
    referenceNo: task.referenceNo,
  }
}

const defaultUi = (): UiState => ({
  toasts: [],
  drawer: null,
  quickModal: null,
  warehouseFilter: 'all',
  sidebarCollapsed: false,
  mobileNavOpen: false,
  datePreset: '30d',
  customFrom: '2026-08-12',
  customTo: '2026-09-10',
  currentUserId: 'u-admin',
})

function cloneData(data: AppData): AppData {
  return structuredClone(data)
}

function loadPersisted(): { data: AppData; currentUserId?: string } | null {
  if (!shouldLoadPersistedBusinessCache()) return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { version?: number; data?: AppData & { ui?: UiState }; currentUserId?: string }
    if (parsed.version !== 1 || !parsed.data?.products) return null
    const { ui: _ignored, ...data } = parsed.data
    return { data: data as AppData, currentUserId: parsed.currentUserId ?? parsed.data.ui?.currentUserId }
  } catch {
    return null
  }
}

let lastPersistFailed = false

function persist(data: AppData) {
  if (!shouldPersistBusinessCache()) return
  try {
    const { ui: _ignored, ...rest } = data as AppData & { ui?: UiState }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, data: rest, currentUserId: state.ui.currentUserId }),
    )
    lastPersistFailed = false
  } catch {
    lastPersistFailed = true
  }
}

function hydrateData(data: AppData): AppData {
  data = mergeUsahaoneUatProducts(data)
  const seedLayout = createMainWarehouseLayout('2026-09-08T09:15:00+08:00')
  const seedOccupancy = seedWarehouseOccupancy('2026-09-08T16:15:00+08:00', 'Admin')
  const boms = hydrateBoms(data.boms)
  const roles = data.roles ?? seed.roles
  const roleMatrix = fillMissingPermissionDefaults(
    roles,
    data.settings?.roleMatrix,
    [...WAREHOUSE_MAP_KEYS, ...AGENT_PERMISSION_KEYS, ...TASK_PERMISSION_KEYS, ...RECEIVING_PERMISSION_KEYS, ...OPENING_BALANCE_PERMISSION_KEYS, ...SALES_RETURN_PERMISSION_KEYS, ...CUSTOMER_PRICING_PERMISSION_KEYS, ...MANUFACTURING_PLAN_PERMISSION_KEYS, ...INVENTORY_USAGE_PERMISSION_KEYS, ...HALAL_PERMISSION_KEYS, ...PRODUCT_PERMISSION_KEYS],
  )
  const migrated = migrateFinishedGoodsStorage(
    {
      storageLocations: data.storageLocations?.length ? data.storageLocations : seedLayout.storageLocations,
      storageSlots: data.storageSlots?.length ? data.storageSlots : seedLayout.storageSlots,
      slotOccupancies: data.slotOccupancies ?? (data.storageLocations?.length ? [] : seedOccupancy.slotOccupancies),
      displayStocks: data.displayStocks,
    },
    '2026-09-08T16:15:00+08:00',
  )
  return {
    ...data,
    warehouses: (data.warehouses ?? []).map((warehouse) => ({
      ...warehouse,
      kind: warehouse.kind === 'agent' ? 'agent' : 'company',
    })),
    products: hydrateProducts(
      (data.products ?? []).map((product) => ({
        ...product,
        agentPrice: product.agentPrice,
      })),
      boms,
    ),
    boms,
    sales: (data.sales ?? []).map((sale) => ({
      ...sale,
      shipping: sale.shipping ?? 0,
      pricingMode: sale.pricingMode,
    })),
    customerWholesalePrices: data.customerWholesalePrices ?? [],
    agents: data.agents ?? [],
    agentSales: data.agentSales ?? [],
    agentEarningLedgers: data.agentEarningLedgers ?? [],
    agentWithdrawals: (data.agentWithdrawals ?? []).map((row) => ({
      ...row,
      bankName: row.bankName ?? '',
      accountHolder: row.accountHolder ?? '',
      accountNumber: row.accountNumber ?? '',
      requestedBy: row.requestedBy ?? '',
      paymentReference: row.paymentReference,
      paymentDate: row.paymentDate,
      receiptUrl: row.receiptUrl,
      receiptName: row.receiptName,
    })),
    quotations: (data.quotations ?? []).map((row) => ({
      ...row,
      shipping: row.shipping ?? 0,
      total: round2((row.subtotal ?? 0) - (row.discount ?? 0) + (row.tax ?? 0) + (row.shipping ?? 0)),
    })),
    deliveryOrders: data.deliveryOrders ?? [],
    documentAuditLogs: data.documentAuditLogs ?? [],
    storageLocations: migrated.storageLocations,
    storageSlots: migrated.storageSlots,
    slotOccupancies: migrated.slotOccupancies,
    displayStocks: migrated.displayStocks,
    placementLogs: data.placementLogs ?? (data.storageLocations?.length ? [] : seedOccupancy.placementLogs),
    balanceUsageLogs: data.balanceUsageLogs ?? [],
    staffTaskCategories: data.staffTaskCategories ?? defaultStaffTaskCategories(PROTOTYPE_TODAY.toISOString()),
    staffTasks: data.staffTasks ?? [],
    staffTaskOccurrences: missingTaskOccurrences(data.staffTasks ?? [], data.staffTaskOccurrences ?? [], PROTOTYPE_TODAY),
    receivings: data.receivings ?? [],
    stockOrders: data.stockOrders ?? [],
    openingBalances: data.openingBalances ?? [],
    salesImportAccounts: data.salesImportAccounts ?? [],
    salesImportBatches: data.salesImportBatches ?? [],
    salesImportFiles: data.salesImportFiles ?? [],
    salesImportOrders: data.salesImportOrders ?? [],
    salesImportLines: data.salesImportLines ?? [],
    salesImportMappings: data.salesImportMappings ?? [],
    salesImportShipments: data.salesImportShipments ?? [],
    vehicles: data.vehicles ?? [],
    dispatches: data.dispatches ?? [],
    inspectionGroups: data.inspectionGroups ?? [],
    manufacturers: data.manufacturers ?? [],
    halalCertificates: data.halalCertificates ?? [],
    halalCompliances: data.halalCompliances ?? [],
    packingAssemblies: hydratePackingAssemblies(data.packingAssemblies),
    salesReturns: hydrateSalesReturns(data.salesReturns),
    returnSources: data.returnSources ?? defaultReturnSources(PROTOTYPE_TODAY.toISOString()),
    returnReasons: data.returnReasons ?? defaultReturnReasons(PROTOTYPE_TODAY.toISOString()),
    productionSessions: hydrateProductionSessions((data.productionSessions ?? []).map((session) => ({
      ...session,
      productionDate: canonicalCalendarDate(session.productionDate) ?? session.productionDate,
      items: session.items.map((item) => ({
        ...item,
        displayQty: item.displayQty ?? 0,
        cartonQty: item.cartonQty ?? 0,
        carryForward: item.carryForward ?? false,
      })),
      targetChanges: session.targetChanges ?? [],
    }))),
    settings: {
      ...data.settings,
      legalName: data.settings.legalName ?? '',
      logoUrl: data.settings.logoUrl ?? '',
      website: data.settings.website ?? '',
      registrationNo: data.settings.registrationNo ?? '',
      bankName: data.settings.bankName ?? '',
      bankAccount: data.settings.bankAccount ?? '',
      paymentTerms: data.settings.paymentTerms ?? 'Net 7 days',
      documentTerms: data.settings.documentTerms ?? DEFAULT_DOCUMENT_TERMS,
      roleMatrix,
    },
  }
}

let seed = createSeedData()
const loaded = loadPersisted()
let state: AppState = {
  ...hydrateData(loaded?.data ?? cloneData(seed)),
  ui: {
    ...defaultUi(),
    currentUserId: loaded?.currentUserId && (loaded.data.users ?? seed.users).some((user) => user.id === loaded.currentUserId)
      ? loaded.currentUserId
      : 'u-admin',
  },
}

const listeners = new Set<() => void>()
let hydrationsForUser = ''

function emit() {
  persist(state)
  listeners.forEach((listener) => listener())
}

function setData(patch: Partial<AppData>) {
  state = { ...state, ...patch }
  emit()
}

function applyHydratedSlice(gen: number, patch: Partial<AppData>) {
  if (identityApiUrl() && gen !== workspaceGeneration()) return
  if (patch.settings) {
    const roles = patch.roles ?? state.roles
    patch = {
      ...patch,
      settings: {
        ...patch.settings,
        roleMatrix: fillMissingPermissionDefaults(roles, patch.settings.roleMatrix, PRODUCT_PERMISSION_KEYS),
      },
    }
  }
  setData(patch)
}

function isolateLocalWorkspace(userId: string) {
  if (!identityApiUrl()) {
    isolateWorkspace()
    return workspaceGeneration()
  }
  clearPersistedBusinessCache()
  const gen = beginWorkspaceForUser(userId)
  const isolated = isolatedAppData(hydrateData(cloneData(seed)))
  state = {
    ...isolated,
    ui: {
      ...defaultUi(),
      toasts: [],
      currentUserId: userId || '',
    },
  }
  listeners.forEach((listener) => listener())
  return gen
}

function clearLocalBusinessWorkspace() {
  hydrationsForUser = ''
  isolateWorkspace()
  if (!identityApiUrl()) return
  const isolated = isolatedAppData(hydrateData(cloneData(seed)))
  state = {
    ...isolated,
    ui: {
      ...defaultUi(),
      toasts: [],
      currentUserId: '',
    },
  }
  listeners.forEach((listener) => listener())
}

function setUi(patch: Partial<UiState>) {
  state = { ...state, ui: { ...state.ui, ...patch } }
  if ('currentUserId' in patch) persist(state)
  listeners.forEach((listener) => listener())
}

function nowIso() {
  return PROTOTYPE_TODAY.toISOString()
}

function makeAudit(input: {
  action: UserAuditAction
  userId: string
  userName: string
  field: string
  oldValue?: string
  newValue?: string
  changedBy: string
}): UserAuditLog {
  return {
    id: uid('ual'),
    action: input.action,
    userId: input.userId,
    userName: input.userName,
    field: input.field,
    oldValue: input.oldValue ?? '',
    newValue: input.newValue ?? '',
    changedBy: input.changedBy,
    changedAt: nowIso(),
  }
}

function uniqueRoleName(name: string, excludeId?: string) {
  const needle = name.trim().toLowerCase()
  return !state.roles.some((role) => role.id !== excludeId && role.name.trim().toLowerCase() === needle)
}

function makeDocAudit(input: {
  action: DocumentAuditAction
  documentType: DocumentAuditLog['documentType']
  documentId: string
  documentNo: string
  field?: string
  oldValue?: string
  newValue?: string
}): DocumentAuditLog {
  return {
    id: uid('dal'),
    action: input.action,
    documentType: input.documentType,
    documentId: input.documentId,
    documentNo: input.documentNo,
    field: input.field ?? '',
    oldValue: input.oldValue ?? '',
    newValue: input.newValue ?? '',
    changedBy: currentUser(state).name,
    changedAt: nowIso(),
  }
}

function pushDocAudit(log: DocumentAuditLog) {
  return [log, ...(state.documentAuditLogs ?? [])]
}

function getQty(productId: string, warehouseId: string) {
  return state.inventory.find((row) => row.productId === productId && row.warehouseId === warehouseId)?.qty ?? 0
}

function linkedAgentDenied(agentId?: string) {
  const linked = currentLinkedAgent(state)
  if (!linked) return false
  if (linked.id === agentId) return false
  toast('Permission denied', 'You can only access your own Agent documents.', 'danger')
  return true
}

function validateAgentDocumentLines(
  items: Array<{ productId: string; qty: number; price: number }>,
  warehouseId: string,
  options?: { skipStock?: boolean },
) {
  const used = new Map<string, number>()
  for (const line of items) {
    const product = productById(line.productId)
    if (!product) {
      toast('Please select a product.', undefined, 'warning')
      return 'missing'
    }
    if (!productIsSellable(product)) {
      toast('This item is not sellable.', product.name, 'warning')
      return 'sellable'
    }
    const agentPrice = configuredAgentPrice(product)
    if (agentPrice === null) {
      toast('Agent Price must be configured', `Set Agent Price on ${product.name} before quoting.`, 'warning')
      return 'price'
    }
    if (round2(line.price) < agentPrice) {
      toast(belowAgentPriceMessage(agentPrice), product.name, 'warning')
      return 'below'
    }
    if (!options?.skipStock) {
      const needed = (used.get(product.id) ?? 0) + line.qty
      used.set(product.id, needed)
      const available = getQty(product.id, warehouseId)
      if (needed > available) {
        toast('Insufficient Agent stock.', `Available: ${formatQty(available)}`, 'danger')
        return 'stock'
      }
    }
  }
  return null
}

function applyWarehouseTransfer(input: {
  fromWarehouseId: string
  toWarehouseId: string
  productId: string
  qty: number
  notes?: string
}) {
  const reference = nextDocNo(
    state.stockMovements.filter((m) => m.reference.startsWith('TRF-')).map((m) => m.reference),
    'TRF-',
    4,
  )
  const date = nowIso()
  const fromName = state.warehouses.find((warehouse) => warehouse.id === input.fromWarehouseId)?.name ?? input.fromWarehouseId
  const toName = state.warehouses.find((warehouse) => warehouse.id === input.toWarehouseId)?.name ?? input.toWarehouseId
  const note = input.notes?.trim()
  const outMove = addMovement(state.stockMovements, state.inventory, {
    date,
    reference,
    productId: input.productId,
    warehouseId: input.fromWarehouseId,
    type: 'transfer_out',
    stockIn: 0,
    stockOut: input.qty,
    notes: [note, `To ${toName}`].filter(Boolean).join(' — '),
  })
  const inMove = addMovement(outMove.movements, outMove.inventory, {
    date,
    reference,
    productId: input.productId,
    warehouseId: input.toWarehouseId,
    type: 'transfer_in',
    stockIn: input.qty,
    stockOut: 0,
    notes: [note, `From ${fromName}`].filter(Boolean).join(' — '),
  })
  setData({ inventory: inMove.inventory, stockMovements: inMove.movements })
  return reference
}

function productById(id: string) {
  return state.products.find((product) => product.id === id)
}

function addMovement(
  movements: typeof state.stockMovements,
  inventory: InventoryRow[],
  input: {
    date: string
    reference: string
    productId: string
    warehouseId: string
    type: MovementType
    stockIn: number
    stockOut: number
    notes?: string
    skipInventory?: boolean
  },
) {
  const current = inventory.find((row) => row.productId === input.productId && row.warehouseId === input.warehouseId)?.qty ?? 0
  const balance = input.skipInventory ? current : round2(current + input.stockIn - input.stockOut)
  const nextInventory = input.skipInventory
    ? inventory
    : inventory.some((row) => row.productId === input.productId && row.warehouseId === input.warehouseId)
      ? inventory.map((row) =>
          row.productId === input.productId && row.warehouseId === input.warehouseId ? { ...row, qty: balance } : row,
        )
      : [...inventory, { productId: input.productId, warehouseId: input.warehouseId, qty: balance }]
  const actor = state.users.find((user) => user.id === state.ui.currentUserId)?.name ?? CURRENT_USER.name
  const movement = {
    id: uid('mv'),
    date: input.date,
    reference: input.reference,
    productId: input.productId,
    warehouseId: input.warehouseId,
    type: input.type,
    stockIn: input.stockIn,
    stockOut: input.stockOut,
    balance,
    user: actor,
    notes: input.notes,
  }
  return { inventory: nextInventory, movements: [movement, ...movements] }
}

function toast(title: string, description?: string, tone: ToastTone = 'success') {
  const item = { id: uid('toast'), title, description, tone }
  setUi({ toasts: [...state.ui.toasts, item] })
  window.setTimeout(() => {
    setUi({ toasts: state.ui.toasts.filter((t) => t.id !== item.id) })
  }, 3200)
}

function notify(type: AppState['notifications'][number]['type'], title: string, body: string, href?: string) {
  state = {
    ...state,
    notifications: [
      { id: uid('nt'), type, title, body, date: nowIso(), read: false, href },
      ...state.notifications,
    ],
  }
}

function makeLines(
  items: Array<{ productId: string; qty: number; price: number; discount?: number; batchNo?: string; expiry?: string; description?: string }>,
): LineItem[] {
  return items.map((item) => ({
    productId: item.productId,
    qty: item.qty,
    price: item.price,
    discount: item.discount ?? 0,
    total: round2(item.qty * item.price - (item.discount ?? 0)),
    returnedQty: 0,
    batchNo: item.batchNo,
    expiry: item.expiry,
    description: item.description,
  }))
}

function maybeStockAlerts(productId: string, warehouseId: string, qty: number) {
  const product = productById(productId)
  if (!product) return
  const warehouse = state.warehouses.find((w) => w.id === warehouseId)
  if (qty <= 0) {
    notify('out_of_stock', 'Out of stock', `${product.name} is out of stock at ${warehouse?.name ?? 'warehouse'}.`, '/inventory')
  } else if (qty <= product.reorderLevel) {
    notify('low_stock', 'Low stock', `${product.name} is below reorder level.`, '/inventory')
  }
}

function postConversionMovements(input: {
  date: string
  reference: string
  warehouseId: string
  components: Array<{ productId: string; qty: number }>
  outputProductId: string
  outputQty: number
  inventory: InventoryRow[]
  movements: AppState['stockMovements']
}) {
  let inventory = input.inventory
  let movements = input.movements
  for (const line of input.components) {
    if (!(line.qty > 0)) continue
    const applied = addMovement(movements, inventory, {
      date: input.date,
      reference: input.reference,
      productId: line.productId,
      warehouseId: input.warehouseId,
      type: 'production_out',
      stockIn: 0,
      stockOut: line.qty,
      notes: 'Packing / assembly consumption',
    })
    inventory = applied.inventory
    movements = applied.movements
  }
  const output = addMovement(movements, inventory, {
    date: input.date,
    reference: input.reference,
    productId: input.outputProductId,
    warehouseId: input.warehouseId,
    type: 'production_in',
    stockIn: input.outputQty,
    stockOut: 0,
    notes: 'Packing / assembly output',
  })
  return { inventory: output.inventory, movements: output.movements }
}

function buildPackingDraft(input: PackingInput, existing?: PackingAssembly, options?: { refreshBom?: boolean }) {
  const product = productById(input.productId)
  if (!product) {
    toast('Select an output product', undefined, 'warning')
    return null
  }
  if (product.status !== 'active') {
    toast('Output product is inactive.', product.name, 'warning')
    return null
  }
  const warehouseError = packingWarehouseError(state, input.warehouseId)
  if (warehouseError) {
    toast(warehouseError, undefined, 'warning')
    return null
  }
  const qtyError = validatePackingQuantities(input.plannedQty, input.actualQty, product.unit)
  if (qtyError) {
    toast(qtyError, undefined, 'warning')
    return null
  }
  const active = activeBomsForProduct(state.boms, input.productId)
  if (!active.length) {
    toast('This product has no active BOM.', product.name, 'warning')
    return null
  }
  if (!input.bomId) {
    toast(active.length > 1 ? 'Select a BOM' : 'This product has no active BOM.', undefined, 'warning')
    return null
  }
  if (active.length > 1 && !active.some((bom) => bom.id === input.bomId)) {
    toast('Select a BOM', 'This product has more than one active BOM.', 'warning')
    return null
  }
  const bom = state.boms.find((row) => row.id === input.bomId)
  if (!bom || bom.productId !== input.productId) {
    toast('Select a BOM', undefined, 'warning')
    return null
  }
  if (bom.status !== 'active') {
    toast('This product has no active BOM.', bom.name, 'warning')
    return null
  }
  const capturedAt = nowIso()
  const keepSnapshot = Boolean(
    existing
      && !options?.refreshBom
      && existing.bomId === input.bomId
      && existing.productId === input.productId
      && existing.bomSnapshot?.items?.length,
  )
  const snapshot = keepSnapshot ? existing!.bomSnapshot : captureBomSnapshot(bom, state.products, capturedAt)
  if (!snapshot.items.length) {
    toast('This BOM has no components.', bom.name, 'warning')
    return null
  }
  if (packingHasCircularBom(state.boms, input.productId, snapshot.items)) {
    toast('Packing cannot be completed because the BOM contains a circular dependency.', undefined, 'danger')
    return null
  }
  const preview = packingLinesFromSnapshot(snapshot, input.actualQty, state.products, state.inventory, input.warehouseId)
  if (!preview.ok) {
    toast(preview.conversionError || 'Cannot convert packing units.', undefined, 'danger')
    return null
  }
  const inactiveComponent = preview.lines.find((line) => {
    const component = productById(line.productId)
    return !component || component.status !== 'active'
  })
  if (inactiveComponent) {
    toast(`Component ${inactiveComponent.name} is inactive.`, undefined, 'warning')
    return null
  }
  const user = currentUser(state)
  const packingNo = existing?.packingNo ?? nextDocNo((state.packingAssemblies ?? []).map((row) => row.packingNo), 'PA-', 4)
  const packing: PackingAssembly = {
    id: existing?.id ?? uid('pak'),
    packingNo,
    date: existing?.date ?? capturedAt,
    productId: input.productId,
    bomId: bom.id,
    warehouseId: input.warehouseId,
    plannedQty: input.plannedQty,
    actualQty: input.actualQty,
    unit: product.unit,
    status: 'draft',
    posted: false,
    notes: input.notes?.trim() ?? '',
    createdBy: existing?.createdBy ?? user.name,
    createdAt: existing?.createdAt ?? capturedAt,
    costEstimate: preview.costEstimate,
    bomSnapshot: snapshot,
    consumptions: packingConsumptionsFromPreview(preview),
  }
  return packing
}

function postPackingAssembly(existing: PackingAssembly, options: { acceptSnapshot: boolean }) {
  const product = productById(existing.productId)
  if (!product) {
    toast('Select an output product', undefined, 'warning')
    return null
  }
  if (product.status !== 'active') {
    toast('Output product is inactive.', product.name, 'warning')
    return null
  }
  const warehouseError = packingWarehouseError(state, existing.warehouseId)
  if (warehouseError) {
    toast(warehouseError, undefined, 'warning')
    return null
  }
  const qtyError = validatePackingQuantities(existing.plannedQty, existing.actualQty, product.unit)
  if (qtyError) {
    toast(qtyError, undefined, 'warning')
    return null
  }
  const liveBom = state.boms.find((row) => row.id === existing.bomId)
  if (!liveBom || liveBom.status !== 'active' || liveBom.productId !== existing.productId) {
    toast('This product has no active BOM.', undefined, 'warning')
    return null
  }
  if (packingBomChanged(existing.bomSnapshot, liveBom) && !options.acceptSnapshot) {
    toast('The BOM has changed since this packing was created.', 'Refresh the BOM or confirm using the saved snapshot.', 'warning')
    return null
  }
  const snapshot = existing.bomSnapshot
  if (!snapshot.items.length) {
    toast('This BOM has no components.', snapshot.name, 'warning')
    return null
  }
  if (packingHasCircularBom(state.boms, existing.productId, snapshot.items)) {
    toast('Packing cannot be completed because the BOM contains a circular dependency.', undefined, 'danger')
    return null
  }
  const preview = packingLinesFromSnapshot(snapshot, existing.actualQty, state.products, state.inventory, existing.warehouseId)
  if (!preview.ok) {
    toast(preview.conversionError || 'Cannot convert packing units.', undefined, 'danger')
    return null
  }
  const inactiveComponent = preview.lines.find((line) => {
    const component = productById(line.productId)
    return !component || component.status !== 'active'
  })
  if (inactiveComponent) {
    toast(`Component ${inactiveComponent.name} is inactive.`, undefined, 'warning')
    return null
  }
  if (preview.hasShortage && !state.settings.allowNegativeStock) {
    const short = preview.lines.find((line) => line.shortage > 0)
    toast(
      `Insufficient stock for ${short?.name ?? 'component'}. Required: ${short?.requiredQty}. Available: ${short?.onHand}.`,
      undefined,
      'danger',
    )
    return null
  }
  const date = nowIso()
  const user = currentUser(state)
  const posted = postConversionMovements({
    date,
    reference: existing.packingNo,
    warehouseId: existing.warehouseId,
    components: preview.lines
      .filter((line) => line.consumptionMethod !== 'MANUAL')
      .map((line) => ({ productId: line.productId, qty: line.requiredQty })),
    outputProductId: existing.productId,
    outputQty: existing.actualQty,
    inventory: state.inventory,
    movements: state.stockMovements,
  })
  const packing: PackingAssembly = {
    ...existing,
    status: 'confirmed',
    posted: true,
    confirmedBy: user.name,
    confirmedAt: date,
    costEstimate: preview.costEstimate,
    bomSnapshot: snapshot,
    consumptions: packingConsumptionsFromPreview(preview),
  }
  setData({
    inventory: posted.inventory,
    stockMovements: posted.movements,
    packingAssemblies: (state.packingAssemblies ?? []).map((row) => (row.id === existing.id ? packing : row)),
  })
  for (const line of preview.lines) {
    const qty = posted.inventory.find((row) => row.productId === line.productId && row.warehouseId === existing.warehouseId)?.qty ?? 0
    maybeStockAlerts(line.productId, existing.warehouseId, qty)
  }
  if (!identityApiUrl()) toast('Packing confirmed', `${packing.packingNo} · ${formatQty(existing.actualQty)} ${existing.unit}`)
  return packing
}

let agentSaleInFlight = false
let openingBalanceInFlight = false
let purchasePostInFlight = false
let receivingPostInFlight = false
let salesPostInFlight = false
let salesQueuePaused = false

function beginReceivingPost() {
  if (receivingPostInFlight) {
    toast('Already posting', 'Wait for the current receiving update to finish.', 'warning')
    return false
  }
  receivingPostInFlight = true
  return true
}

function beginPurchasePost() {
  if (purchasePostInFlight) {
    toast('Already posting', 'Wait for the current purchase update to finish.', 'warning')
    return false
  }
  purchasePostInFlight = true
  return true
}

function beginSalesPost() {
  if (salesPostInFlight) {
    toast('Already posting', 'Wait for the current sales update to finish.', 'warning')
    return false
  }
  salesPostInFlight = true
  return true
}

function beginOpeningBalancePost() {
  if (openingBalanceInFlight) {
    toast('Already posting', 'Wait for the current opening balance to finish.', 'warning')
    return false
  }
  openingBalanceInFlight = true
  return true
}
let inventoryPostInFlight = false
let warehousePostInFlight = false
let bomPostInFlight = false

function beginInventoryPost() {
  if (inventoryPostInFlight) {
    toast('Already posting', 'Wait for the current inventory update to finish.', 'warning')
    return false
  }
  inventoryPostInFlight = true
  return true
}

function beginWarehousePost() {
  if (warehousePostInFlight) {
    toast('Already posting', 'Wait for the current warehouse update to finish.', 'warning')
    return false
  }
  warehousePostInFlight = true
  return true
}

function beginBomPost() {
  if (bomPostInFlight) {
    toast('Already posting', 'Wait for the current recipe update to finish.', 'warning')
    return false
  }
  bomPostInFlight = true
  return true
}
let salesImportConfirmInFlight = false
let salesReturnInFlight = false

function salesReturnRemotePayload(doc: SalesReturn): Record<string, unknown> {
  return {
    id: doc.id,
    clientId: doc.id,
    returnDate: doc.returnDate,
    sourceId: doc.sourceId,
    originalSaleId: doc.originalSaleId,
    originalDocumentNo: doc.originalDocumentNo,
    customerId: doc.customerId,
    reasonId: doc.reasonId,
    warehouseId: doc.warehouseId,
    notes: doc.notes,
    photoUrl: doc.photoUrl,
    photoName: doc.photoName,
    evidence: doc.evidence,
    items: doc.items.map((line) => ({
      productId: line.productId,
      returnedQty: line.returnedQty,
      unit: line.unit,
      goodQty: line.goodQty,
      repackQty: line.repackQty,
      repackRecoveredGrams: line.repackRecoveredGrams,
      repackStorageBoxId: line.repackStorageBoxId,
      wasteQty: line.wasteQty,
      wasteReason: line.wasteReason,
      notes: line.notes,
    })),
  }
}
let packingConfirmInFlight = false
let manufacturingPostInFlight = false

function beginManufacturingPost() {
  if (manufacturingPostInFlight || packingConfirmInFlight) {
    toast('Already posting', 'Wait for the current manufacturing update to finish.', 'warning')
    return false
  }
  manufacturingPostInFlight = true
  return true
}

function queueSessionWrite(action: string, payload: Record<string, unknown>, idempotencyKey?: string) {
  if (identityApiUrl()) queueManufacturingWrite(action, payload, idempotencyKey)
}

function postConfirmedOpeningBalance(doc: OpeningBalance) {
  const actor = currentUser(state)
  let inventory = state.inventory
  let movements = state.stockMovements
  let balances = state.productionBalances ?? []
  let displayStocks = state.displayStocks ?? []
  let storageSlots = state.storageSlots
  let occupancies = state.slotOccupancies
  let placementLogs = state.placementLogs ?? []
  const date = doc.date

  for (const line of doc.items) {
    if (doc.type === 'production_balance') {
      balances = [
        {
          id: uid('pb'),
          productId: line.productId,
          quantity: line.baseQty,
          unit: 'g',
          location: state.warehouses.find((row) => row.id === line.warehouseId)?.name ?? 'Main Warehouse',
          container: line.container || 'Box 1',
          warehouseId: line.warehouseId,
          productionDate: OPENING_BALANCE_ORIGIN_DATE,
          productionReference: doc.documentNo,
          status: 'available' as const,
        },
        ...balances,
      ]
      const applied = addMovement(movements, inventory, {
        date,
        reference: doc.documentNo,
        productId: line.productId,
        warehouseId: line.warehouseId,
        type: 'production_balance_in',
        stockIn: line.baseQty,
        stockOut: 0,
        notes: `Opening balance ${line.container}`,
        skipInventory: true,
      })
      inventory = applied.inventory
      movements = applied.movements
      continue
    }

    const applied = addMovement(movements, inventory, {
      date,
      reference: doc.documentNo,
      productId: line.productId,
      warehouseId: line.warehouseId,
      type: 'opening_balance',
      stockIn: line.baseQty,
      stockOut: 0,
      notes: line.batchNo ? `Lot ${line.batchNo}` : doc.type === 'finished_goods' ? 'Finished goods opening balance' : 'Stock item opening balance',
    })
    inventory = applied.inventory
    movements = applied.movements

    if (doc.type === 'finished_goods' && line.locationKind === 'display') {
      displayStocks = applyDisplayDelta(displayStocks, line.productId, line.warehouseId, line.baseQty, date, uid('ds'))
    }

    if (doc.type === 'finished_goods' && line.locationId && line.locationKind && line.locationKind !== 'inventory' && line.locationKind !== 'display') {
      const location = state.storageLocations.find((row) => row.id === line.locationId && row.active)
      if (location && location.type !== 'BALANCE_AREA' && location.type !== 'DISPLAY') {
        let slot = storageSlots.find(
          (row) => row.locationId === location.id && row.active && !occupancies.some((occ) => occ.slotId === row.id),
        )
        if (!slot && (location.type === 'PALLET' || location.type === 'FLOOR')) {
          slot = nextGenericSlot(location.id, storageSlots)
          storageSlots = [...storageSlots, slot]
        }
        if (slot) {
          occupancies = [
            ...occupancies,
            {
              id: uid('occ'),
              slotId: slot.id,
              productId: line.productId,
              quantityPacks: line.baseQty,
              batchRef: line.batchNo || doc.documentNo,
              productionSessionRef: '',
              placedBy: actor.name,
              placedAt: date,
              updatedAt: date,
            },
          ]
          placementLogs = [
            {
              id: uid('pl'),
              action: 'PLACED' as const,
              productId: line.productId,
              quantity: line.baseQty,
              fromSlotId: '',
              toSlotId: slot.id,
              batchRef: line.batchNo || doc.documentNo,
              referenceId: doc.documentNo,
              performedBy: actor.name,
              performedAt: date,
              reason: 'Opening balance',
            },
            ...placementLogs,
          ]
        }
      }
    }
  }

  const confirmed: OpeningBalance = {
    ...doc,
    status: 'confirmed',
    confirmedBy: actor.id,
    confirmedAt: nowIso(),
  }
  setData({
    openingBalances: (state.openingBalances ?? []).map((row) => (row.id === doc.id ? confirmed : row)),
    inventory,
    stockMovements: movements,
    productionBalances: balances,
    displayStocks,
    storageSlots,
    slotOccupancies: occupancies,
    placementLogs,
    documentAuditLogs: pushDocAudit(
      makeDocAudit({
        action: 'opening_balance_confirmed',
        documentType: 'opening_balance',
        documentId: doc.id,
        documentNo: doc.documentNo,
        field: 'status',
        oldValue: 'draft',
        newValue: 'confirmed',
      }),
    ),
  })
  toast('Opening balance confirmed', doc.documentNo)
  return true
}

function resolveSalesReturnEvidence(
  input: SalesReturnInput,
  current: SalesReturn | undefined,
  returnDate: string,
  actorName: string,
):
  | { ok: true; evidence?: SalesReturnEvidence; photoUrl?: string; photoName?: string }
  | { ok: false; reason: 'photo' | string } {
  if (input.evidence) {
    const stamped = stampSalesReturnEvidence(input.evidence, returnDate, actorName, nowIso())
    const valid = validateReturnEvidence(stamped)
    if (!valid.ok) return valid
    const keepLegacy = (stamped?.photos ?? []).some((file) => isLegacyEvidenceFileId(file.fileId))
    return {
      ok: true,
      evidence: stamped,
      photoUrl: keepLegacy ? current?.photoUrl ?? input.photoUrl : undefined,
      photoName: keepLegacy ? current?.photoName ?? input.photoName : undefined,
    }
  }
  if (input.photoUrl) {
    const parsed = parseReturnPhoto(input.photoUrl, input.photoName)
    if (!parsed.ok) return { ok: false, reason: 'photo' }
    return { ok: true, photoUrl: parsed.url, photoName: parsed.name, evidence: current?.evidence }
  }
  return {
    ok: true,
    evidence: current?.evidence,
    photoUrl: current?.photoUrl,
    photoName: current?.photoName,
  }
}

function releaseOrphanReturnEvidence(previous: SalesReturn | undefined, next: SalesReturn) {
  if (!previous) return
  const keep = new Set(listSalesReturnEvidenceFiles(next.evidence).map((file) => file.fileId))
  for (const file of listSalesReturnEvidenceFiles(previous.evidence)) {
    if (keep.has(file.fileId) || isLegacyEvidenceFileId(file.fileId)) continue
    void deleteAttachmentBlob(file.fileId)
  }
}

function postConfirmedSalesReturn(doc: SalesReturn) {
  const actor = currentUser(state)
  const warehouse = state.warehouses.find((row) => row.id === doc.warehouseId)
  if (!warehouse || warehouse.kind === 'agent') {
    toast('Sales Return cannot post into an Agent warehouse.', undefined, 'danger')
    return false
  }
  if (doc.originalSaleId) {
    const sale = state.sales.find((row) => row.id === doc.originalSaleId)
    if (sale && saleIsAgentSale(state, sale)) {
      toast('Agent sales cannot be returned in this version.', undefined, 'warning')
      return false
    }
  }

  let inventory = state.inventory
  let movements = state.stockMovements
  let balances = state.productionBalances ?? []
  let sales = state.sales
  const date = doc.returnDate || doc.date

  for (const line of doc.items) {
    if (line.goodQty > 0) {
      const applied = addMovement(movements, inventory, {
        date,
        reference: doc.returnNo,
        productId: line.productId,
        warehouseId: doc.warehouseId,
        type: 'sales_return_good',
        stockIn: line.goodQty,
        stockOut: 0,
        notes: `Good ${line.goodQty} ${line.unit}`,
      })
      inventory = applied.inventory
      movements = applied.movements
    }

    if (line.repackQty > 0) {
      const grams = line.repackRecoveredGrams ?? 0
      const box = line.repackStorageBoxId || 'Box 1'
      const applied = addMovement(movements, inventory, {
        date,
        reference: doc.returnNo,
        productId: line.productId,
        warehouseId: doc.warehouseId,
        type: 'sales_return_repack',
        stockIn: 0,
        stockOut: 0,
        notes: `Repack ${line.repackQty} ${line.unit} → ${grams} G · ${box}`,
        skipInventory: true,
      })
      inventory = applied.inventory
      movements = applied.movements
      balances = [
        {
          id: uid('pb'),
          productId: line.productId,
          quantity: grams,
          unit: 'g',
          location: warehouse.name,
          container: box,
          warehouseId: doc.warehouseId,
          productionDate: date,
          productionReference: doc.returnNo,
          status: 'available' as const,
        },
        ...balances,
      ]
      const pbMove = addMovement(movements, inventory, {
        date,
        reference: doc.returnNo,
        productId: line.productId,
        warehouseId: doc.warehouseId,
        type: 'production_balance_in',
        stockIn: grams,
        stockOut: 0,
        notes: `Sales return recover ${box}`,
        skipInventory: true,
      })
      inventory = pbMove.inventory
      movements = pbMove.movements
    }

    if (line.wasteQty > 0) {
      const applied = addMovement(movements, inventory, {
        date,
        reference: doc.returnNo,
        productId: line.productId,
        warehouseId: doc.warehouseId,
        type: 'sales_return_waste',
        stockIn: 0,
        stockOut: line.wasteQty,
        notes: line.wasteReason || `Waste ${line.wasteQty} ${line.unit}`,
        skipInventory: true,
      })
      inventory = applied.inventory
      movements = applied.movements
    }
  }

  if (doc.originalSaleId) {
    sales = state.sales.map((item) => {
      if (item.id !== doc.originalSaleId) return item
      const nextItems = item.items.map((saleLine) => {
        const ret = doc.items.find((row) => row.productId === saleLine.productId)
        return ret ? { ...saleLine, returnedQty: saleLine.returnedQty + ret.returnedQty } : saleLine
      })
      const fullyReturned = nextItems.every((line) => line.returnedQty >= line.qty)
      return { ...item, items: nextItems, status: fullyReturned ? 'returned' : item.status }
    })
  }

  const confirmed: SalesReturn = {
    ...doc,
    status: 'confirmed',
    confirmedBy: actor.id,
    confirmedAt: nowIso(),
  }
  setData({
    salesReturns: (state.salesReturns ?? []).map((row) => (row.id === doc.id ? confirmed : row)),
    inventory,
    stockMovements: movements,
    productionBalances: balances,
    sales,
    documentAuditLogs: pushDocAudit(
      makeDocAudit({
        action: 'sales_return_confirmed',
        documentType: 'sales_return',
        documentId: doc.id,
        documentNo: doc.returnNo,
        field: 'status',
        oldValue: 'draft',
        newValue: 'confirmed',
      }),
    ),
  })
  if (!identityApiUrl()) toast('Return confirmed', doc.returnNo)
  return true
}

function syncStaffTaskOccurrencesInternal() {
  const existing = state.staffTaskOccurrences ?? []
  const next = missingTaskOccurrences(state.staffTasks ?? [], existing, nowIso())
  if (next === existing) return existing
  setData({ staffTaskOccurrences: next })
  return next
}

function scheduleSummary(task: Pick<StaffTask, 'frequency' | 'weekDay' | 'monthDay' | 'annualMonth' | 'annualDay' | 'specificDate' | 'time'>) {
  return [task.frequency, task.weekDay, task.monthDay, task.annualMonth, task.annualDay, task.specificDate, task.time].join('|')
}

function canWorkOnStaffTask(task: StaffTask) {
  if (hasPermission(state, 'task.edit')) return true
  return hasPermission(state, 'task.complete') && task.assignedTo === currentUser(state).id
}

function normalizedStaffTaskFields(input: StaffTaskInput, existing?: StaffTask) {
  const title = input.title.trim()
  if (!title) {
    toast('Task title is required', undefined, 'warning')
    return null
  }
  const category = (state.staffTaskCategories ?? []).find((row) => row.id === input.categoryId)
  if (!category) {
    toast('Select a task category', undefined, 'warning')
    return null
  }
  if (category.status !== 'active' && existing?.categoryId !== category.id) {
    toast('This category is inactive', 'Choose an active category.', 'warning')
    return null
  }
  const assignee = state.users.find((user) => user.id === input.assignedTo)
  if (!assignee || assignee.status !== 'active') {
    toast('Select a staff member', undefined, 'warning')
    return null
  }
  const time = parseTaskTime(input.time)
  if (time === null) {
    toast('Enter a valid time', 'Use HH:MM or leave blank.', 'warning')
    return null
  }
  if (input.frequency === 'specific_date') {
    const specificDate = (input.specificDate ?? '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
      toast('Select a specific date', undefined, 'warning')
      return null
    }
  }
  const referenceType = input.referenceType ?? ''
  const resolved = referenceType
    ? resolveTaskReference(state, referenceType, input.referenceNo ?? '', input.referenceId)
    : { id: '', no: '' }
  return {
    title,
    description: (input.description ?? '').trim(),
    categoryId: category.id,
    assignedTo: assignee.id,
    departmentId: (input.departmentId ?? assignee.departmentId ?? '').trim(),
    priority: input.priority ?? existing?.priority ?? 'normal',
    frequency: input.frequency,
    weekDay: input.frequency === 'weekly' ? (input.weekDay ?? 1) : (existing?.weekDay ?? 1),
    monthDay: input.frequency === 'monthly' ? (input.monthDay ?? 1) : (existing?.monthDay ?? 1),
    annualMonth: input.frequency === 'annually' ? (input.annualMonth ?? 3) : (existing?.annualMonth ?? 3),
    annualDay: input.frequency === 'annually' ? (input.annualDay ?? 15) : (existing?.annualDay ?? 15),
    specificDate: input.frequency === 'specific_date' ? (input.specificDate ?? '').trim() : '',
    time,
    photoRequirement: input.photoRequirement ?? existing?.photoRequirement ?? 'none',
    referenceType,
    referenceId: resolved.id,
    referenceNo: resolved.no,
  }
}
let lastAgentSale: { key: string; sale: Sale; at: number } | null = null

function agentSaleRequestKey(input: { requestId?: string }) {
  return input.requestId?.trim() || ''
}

function withSaleEarningLedger(ledgers: AgentEarningLedger[], row: AgentEarningLedger) {
  const agentSaleId = row.relatedAgentSaleId
  if (!agentSaleId || hasSaleEarningLedger(ledgers, agentSaleId)) return ledgers
  return [row, ...ledgers]
}

function postAgentSale(input: {
  agentId: string
  items?: Array<{ productId: string; qty: number; sellingPrice: number }>
  productId?: string
  qty?: number
  sellingPrice?: number
  delivery?: number
  customerId?: string
  paymentMethod?: PaymentMethod
  notes?: string
  requestId?: string
  quotationId?: string
  quotationNo?: string
  paidAmount?: number
}) {
  const requestKey = agentSaleRequestKey(input)
  if (requestKey && lastAgentSale && lastAgentSale.key === requestKey) {
    return lastAgentSale.sale
  }
  const linked = currentLinkedAgent(state)
  if (linked) {
    if (linked.id !== input.agentId) {
      toast('Permission denied', 'You can only sell from your own Agent stock.', 'danger')
      return null
    }
  } else if (!hasPermission(state, 'agent.sale.create')) {
    toast('Permission denied', 'You cannot create an agent sale.', 'danger')
    return null
  }
  const agent = (state.agents ?? []).find((item) => item.id === input.agentId)
  if (!agent) {
    toast('Unable to complete sale. Please try again.', undefined, 'danger')
    return null
  }
  if (agent.status !== 'active') {
    toast('This agent is inactive and cannot create a sale.', undefined, 'warning')
    return null
  }
  if (!isAgentWarehouseId(state.warehouses, agent.warehouseId)) {
    toast('Unable to complete sale. Please try again.', undefined, 'danger')
    return null
  }
  const rawLines = normalizeAgentSaleItems(input)
  if (!rawLines.length) {
    toast('Please select a product.', undefined, 'warning')
    return null
  }
  const resolved: Array<{
    productId: string
    qty: number
    sellingPrice: number
    agentPrice: number
    productMarkup: number
    name: string
    unit: string
  }> = []
  const used = new Map<string, number>()
  for (const line of rawLines) {
    const product = productById(line.productId)
    if (!product) {
      toast('Please select a product.', undefined, 'warning')
      return null
    }
    if (!productIsSellable(product)) {
      toast('This item is not sellable.', product.name, 'warning')
      return null
    }
    const agentPrice = configuredAgentPrice(product)
    if (agentPrice === null) {
      toast('Agent Price has not been configured for this product.', product.name, 'warning')
      return null
    }
    const qty = Number(line.qty)
    if (!Number.isFinite(qty) || !(qty > 0)) {
      toast('Quantity must be greater than 0.', undefined, 'warning')
      return null
    }
    const sellingPrice = round2(Number(line.sellingPrice))
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      toast('Unable to complete sale. Please try again.', undefined, 'warning')
      return null
    }
    if (sellingPrice < agentPrice) {
      toast(belowAgentPriceMessage(agentPrice), product.name, 'warning')
      return null
    }
    const needed = (used.get(product.id) ?? 0) + qty
    used.set(product.id, needed)
    const available = getQty(product.id, agent.warehouseId)
    if (needed > available) {
      toast('Insufficient Agent stock.', `Available: ${formatQty(available)}`, 'danger')
      return null
    }
    resolved.push({
      productId: product.id,
      qty,
      sellingPrice,
      agentPrice,
      productMarkup: round2((sellingPrice - agentPrice) * qty),
      name: product.name,
      unit: product.unit,
    })
  }
  const deliveryRaw = Number(input.delivery ?? 0)
  if (!Number.isFinite(deliveryRaw) || deliveryRaw < 0) {
    toast('Unable to complete sale. Please try again.', undefined, 'warning')
    return null
  }
  const delivery = round2(deliveryRaw)
  const customerId = input.customerId?.trim() || state.settings.defaultCustomerId
  if (!state.customers.some((customer) => customer.id === customerId)) {
    toast('Unable to complete sale. Please try again.', undefined, 'warning')
    return null
  }
  const paymentMethod = input.paymentMethod ?? 'cash'
  const earnings = calcAgentSaleDocument({
    lines: resolved.map((line) => ({ agentPrice: line.agentPrice, sellingPrice: line.sellingPrice, qty: line.qty })),
    delivery,
  })
  const productSubtotal = round2(resolved.reduce((sum, line) => sum + line.sellingPrice * line.qty, 0))
  const customerTotal = earnings.customerPays
  const paidAmount = input.paidAmount === undefined ? customerTotal : Math.min(input.paidAmount, customerTotal)
  const balance = round2(customerTotal - paidAmount)
  const date = nowIso()
  const invoiceNo = nextDocNo(
    state.sales.filter((sale) => sale.invoiceNo.startsWith('SAL-')).map((sale) => sale.invoiceNo),
    'SAL-',
  )
  const lines = makeLines(resolved.map((line) => ({ productId: line.productId, qty: line.qty, price: line.sellingPrice })))
  const sale = {
    id: uid('sal'),
    invoiceNo,
    date,
    customerId,
    warehouseId: agent.warehouseId,
    salesperson: currentUser(state).name,
    items: lines,
    subtotal: productSubtotal,
    discount: 0,
    tax: 0,
    shipping: delivery,
    total: customerTotal,
    paid: paidAmount,
    balance,
    status: (paidAmount >= customerTotal ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid') as SaleStatus,
    paymentMethod,
    notes: input.notes?.trim() || undefined,
    quotationId: input.quotationId,
    quotationNo: input.quotationNo,
  }
  let inventory = state.inventory
  let movements = state.stockMovements
  for (const line of resolved) {
    const applied = addMovement(movements, inventory, {
      date,
      reference: invoiceNo,
      productId: line.productId,
      warehouseId: agent.warehouseId,
      type: 'sale',
      stockIn: 0,
      stockOut: line.qty,
      notes: `Agent sale · ${agent.name}`,
    })
    inventory = applied.inventory
    movements = applied.movements
  }
  const agentSale: AgentSale = {
    id: uid('ags'),
    saleId: sale.id,
    agentId: agent.id,
    warehouseId: agent.warehouseId,
    date,
    customerId,
    items: resolved.map((line) => ({
      productId: line.productId,
      qty: line.qty,
      agentPrice: line.agentPrice,
      sellingPrice: line.sellingPrice,
      productMarkup: line.productMarkup,
    })),
    cspAmount: earnings.cspAmount,
    productMarkup: earnings.productMarkup,
    deliveryEarnings: earnings.deliveryEarnings,
    totalEarnings: earnings.totalEarnings,
    customerPaid: customerTotal,
    notes: sale.notes,
    createdAt: date,
  }
  const ledger: AgentEarningLedger = {
    id: uid('ael'),
    agentId: agent.id,
    date,
    kind: SALE_EARNING_KIND,
    amount: earnings.totalEarnings,
    availableDelta: earnings.totalEarnings,
    pendingDelta: 0,
    paidDelta: 0,
    relatedSaleId: sale.id,
    relatedAgentSaleId: agentSale.id,
    notes: `Sale earning · ${invoiceNo}`,
    createdAt: date,
  }
  const payments = [...state.payments]
  if (paidAmount > 0) {
    payments.unshift({
      id: uid('pay'),
      paymentNo: nextDocNo(state.payments.map((payment) => payment.paymentNo), 'PAY-'),
      date,
      partyType: 'customer',
      partyId: customerId,
      invoiceId: sale.id,
      invoiceNo,
      method: paymentMethod,
      amount: paidAmount,
      status: 'completed',
    })
  }
  const summary = resolved.map((line) => `${line.name} · ${formatQty(line.qty)} ${line.unit}`).join(', ')
  const audit = makeDocAudit({
    action: 'agent_sale_created',
    documentType: 'agent_sale',
    documentId: sale.id,
    documentNo: invoiceNo,
    field: 'CREATE_AGENT_SALE',
    newValue: `${agent.name} · ${summary}`,
  })
  state = {
    ...state,
    sales: [sale, ...state.sales],
    agentSales: [agentSale, ...(state.agentSales ?? [])],
    inventory,
    stockMovements: movements,
    payments,
    agentEarningLedgers: withSaleEarningLedger(state.agentEarningLedgers ?? [], ledger),
    documentAuditLogs: pushDocAudit(audit),
  }
  emit()
  lastAgentSale = { key: requestKey, sale, at: Date.now() }
  toast('Sale completed', invoiceNo)
  return sale
}

let agentWithdrawalInFlight = false
let lastAgentWithdrawal: { key: string; withdrawal: AgentWithdrawal; at: number } | null = null

function agentWithdrawalRequestKey(input: { requestId?: string }) {
  return input.requestId?.trim() || ''
}

function withWithdrawalPendingLedger(ledgers: AgentEarningLedger[], row: AgentEarningLedger) {
  const withdrawalId = row.relatedWithdrawalId
  if (!withdrawalId || hasWithdrawalPendingLedger(ledgers, withdrawalId)) return ledgers
  return [row, ...ledgers]
}

function postAgentWithdrawal(input: {
  agentId: string
  amount: number
  notes?: string
  requestId?: string
}) {
  const requestKey = agentWithdrawalRequestKey(input)
  if (requestKey && lastAgentWithdrawal && lastAgentWithdrawal.key === requestKey) {
    return lastAgentWithdrawal.withdrawal
  }
  if (!hasPermission(state, 'agent.withdrawal.create')) {
    toast('Permission denied', 'You cannot request an agent withdrawal.', 'danger')
    return null
  }
  const agent = (state.agents ?? []).find((item) => item.id === input.agentId)
  if (!agent) {
    toast('Agent not found', undefined, 'warning')
    return null
  }
  const actor = currentUser(state)
  if (!canUserRequestWithdrawalForAgent(state.agents ?? [], actor.id, agent.id)) {
    toast('You can only request a withdrawal for your own agent.', undefined, 'danger')
    return null
  }
  if (agent.status !== 'active') {
    toast('This agent is inactive and cannot request a withdrawal.', undefined, 'warning')
    return null
  }
  if (!agentBankDetailsComplete(agent)) {
    toast(
      'Complete bank/payment information first',
      'Add bank name, account holder, and account number on the agent profile before requesting a withdrawal.',
      'warning',
    )
    return null
  }
  const parsed = parseWithdrawalAmount(input.amount)
  if (!parsed.ok) {
    toast('Withdrawal amount must be greater than 0.', undefined, 'warning')
    return null
  }
  const amount = parsed.value
  const earnings = summarizeAgentEarnings(state.agentEarningLedgers ?? [], agent.id)
  if (amount > earnings.available) {
    toast('Withdrawal amount cannot exceed available earnings.', `Available: ${formatMoney(earnings.available)}.`, 'danger')
    return null
  }
  const date = nowIso()
  const bank = snapshotAgentBankDetails(agent)
  const withdrawal: AgentWithdrawal = {
    id: uid('agw'),
    agentId: agent.id,
    amount,
    status: 'requested',
    bankName: bank.bankName,
    accountHolder: bank.accountHolder,
    accountNumber: bank.accountNumber,
    requestedAt: date,
    requestedBy: actor.id,
    notes: input.notes?.trim() || undefined,
    createdAt: date,
    updatedAt: date,
  }
  const ledger: AgentEarningLedger = {
    id: uid('ael'),
    agentId: agent.id,
    date,
    kind: WITHDRAWAL_PENDING_KIND,
    amount,
    availableDelta: round2(-amount),
    pendingDelta: amount,
    paidDelta: 0,
    relatedWithdrawalId: withdrawal.id,
    notes: `Withdrawal pending · ${formatMoney(amount)}`,
    createdAt: date,
  }
  state = {
    ...state,
    agentWithdrawals: [withdrawal, ...(state.agentWithdrawals ?? [])],
    agentEarningLedgers: withWithdrawalPendingLedger(state.agentEarningLedgers ?? [], ledger),
  }
  emit()
  lastAgentWithdrawal = { key: requestKey, withdrawal, at: Date.now() }
  toast('Withdrawal requested', formatMoney(amount))
  return withdrawal
}

function canProcessAgentWithdrawals() {
  if (!hasPermission(state, 'agent.withdrawal.process')) return false
  return !linkedAgentForUser(state.agents ?? [], currentUser(state).id)
}

function withWithdrawalKindLedger(
  ledgers: AgentEarningLedger[],
  row: AgentEarningLedger,
  exists: (entries: AgentEarningLedger[], withdrawalId: string) => boolean,
) {
  const withdrawalId = row.relatedWithdrawalId
  if (!withdrawalId || exists(ledgers, withdrawalId)) return ledgers
  return [row, ...ledgers]
}

let agentWithdrawalPayInFlight = false
let lastAgentWithdrawalPay: { key: string; withdrawal: AgentWithdrawal; at: number } | null = null
let agentWithdrawalCancelInFlight = false
let lastAgentWithdrawalCancel: { key: string; withdrawal: AgentWithdrawal; at: number } | null = null

function postPayAgentWithdrawal(input: {
  withdrawalId: string
  paymentReference: string
  paymentDate: string
  receiptUrl: string
  receiptName?: string
  requestId?: string
}) {
  const requestKey = input.requestId?.trim() || ''
  if (requestKey && lastAgentWithdrawalPay && lastAgentWithdrawalPay.key === requestKey) {
    return lastAgentWithdrawalPay.withdrawal
  }
  if (!canProcessAgentWithdrawals()) {
    toast('Permission denied', 'You cannot process agent withdrawals.', 'danger')
    return null
  }
  const current = (state.agentWithdrawals ?? []).find((row) => row.id === input.withdrawalId)
  if (!current) {
    toast('Withdrawal not found', undefined, 'warning')
    return null
  }
  const paidLedger = (state.agentEarningLedgers ?? []).find(
    (row) => row.kind === WITHDRAWAL_PAID_KIND && row.relatedWithdrawalId === current.id,
  )
  if (current.status === 'paid' || paidLedger) {
    return current.status === 'paid' ? current : { ...current, status: 'paid' as const }
  }
  if (current.status === 'cancelled' || hasWithdrawalCancelledLedger(state.agentEarningLedgers ?? [], current.id)) {
    toast('This withdrawal cannot be paid.', undefined, 'warning')
    return null
  }
  if (current.status !== 'requested') {
    toast('Only requested withdrawals can be paid.', undefined, 'warning')
    return null
  }
  const reference = parseWithdrawalPaymentReference(input.paymentReference)
  if (!reference.ok) {
    toast('Payment reference is required.', undefined, 'warning')
    return null
  }
  const paymentDate = parseWithdrawalPaymentDate(input.paymentDate)
  if (!paymentDate.ok) {
    toast('Payment date is required.', undefined, 'warning')
    return null
  }
  const receipt = parseWithdrawalReceipt(input.receiptUrl, input.receiptName)
  if (!receipt.ok) {
    toast('Payment receipt is required.', 'Upload a PNG, JPG or WebP image up to 5 MB.', 'warning')
    return null
  }
  const date = nowIso()
  const actor = currentUser(state)
  const amount = round2(current.amount)
  const next: AgentWithdrawal = {
    ...current,
    status: 'paid',
    paymentReference: reference.value,
    paymentDate: paymentDate.value,
    receiptUrl: receipt.url,
    receiptName: receipt.name,
    processedAt: date,
    paidAt: date,
    processedBy: actor.id,
    updatedAt: date,
  }
  const ledger: AgentEarningLedger = {
    id: uid('ael'),
    agentId: current.agentId,
    date,
    kind: WITHDRAWAL_PAID_KIND,
    amount,
    availableDelta: 0,
    pendingDelta: round2(-amount),
    paidDelta: amount,
    relatedWithdrawalId: current.id,
    notes: `Withdrawal paid · ${reference.value}`,
    createdAt: date,
  }
  const audit = makeDocAudit({
    action: 'agent_withdrawal_paid',
    documentType: 'agent_withdrawal',
    documentId: current.id,
    documentNo: current.id,
    field: 'PAY_AGENT_WITHDRAWAL',
    oldValue: 'requested',
    newValue: `${formatMoney(amount)} · ${reference.value} · ${paymentDate.value}`,
  })
  state = {
    ...state,
    agentWithdrawals: (state.agentWithdrawals ?? []).map((row) => (row.id === current.id ? next : row)),
    agentEarningLedgers: withWithdrawalKindLedger(state.agentEarningLedgers ?? [], ledger, hasWithdrawalPaidLedger),
    documentAuditLogs: pushDocAudit(audit),
  }
  emit()
  lastAgentWithdrawalPay = { key: requestKey, withdrawal: next, at: Date.now() }
  toast('Withdrawal paid', formatMoney(amount))
  return next
}

function postCancelAgentWithdrawal(input: { withdrawalId: string; requestId?: string }) {
  const requestKey = input.requestId?.trim() || ''
  if (requestKey && lastAgentWithdrawalCancel && lastAgentWithdrawalCancel.key === requestKey) {
    return lastAgentWithdrawalCancel.withdrawal
  }
  if (!canProcessAgentWithdrawals()) {
    toast('Permission denied', 'You cannot process agent withdrawals.', 'danger')
    return null
  }
  const current = (state.agentWithdrawals ?? []).find((row) => row.id === input.withdrawalId)
  if (!current) {
    toast('Withdrawal not found', undefined, 'warning')
    return null
  }
  const cancelledLedger = (state.agentEarningLedgers ?? []).find(
    (row) => row.kind === WITHDRAWAL_CANCELLED_KIND && row.relatedWithdrawalId === current.id,
  )
  if (current.status === 'cancelled' || cancelledLedger) {
    return current.status === 'cancelled' ? current : { ...current, status: 'cancelled' as const }
  }
  if (current.status === 'paid' || hasWithdrawalPaidLedger(state.agentEarningLedgers ?? [], current.id)) {
    toast('This withdrawal cannot be cancelled.', undefined, 'warning')
    return null
  }
  if (current.status !== 'requested') {
    toast('Only requested withdrawals can be cancelled.', undefined, 'warning')
    return null
  }
  const date = nowIso()
  const actor = currentUser(state)
  const amount = round2(current.amount)
  const next: AgentWithdrawal = {
    ...current,
    status: 'cancelled',
    cancelledAt: date,
    processedAt: date,
    processedBy: actor.id,
    updatedAt: date,
  }
  const ledger: AgentEarningLedger = {
    id: uid('ael'),
    agentId: current.agentId,
    date,
    kind: WITHDRAWAL_CANCELLED_KIND,
    amount,
    availableDelta: amount,
    pendingDelta: round2(-amount),
    paidDelta: 0,
    relatedWithdrawalId: current.id,
    notes: `Withdrawal cancelled · ${formatMoney(amount)}`,
    createdAt: date,
  }
  const audit = makeDocAudit({
    action: 'agent_withdrawal_cancelled',
    documentType: 'agent_withdrawal',
    documentId: current.id,
    documentNo: current.id,
    field: 'CANCEL_AGENT_WITHDRAWAL',
    oldValue: 'requested',
    newValue: formatMoney(amount),
  })
  state = {
    ...state,
    agentWithdrawals: (state.agentWithdrawals ?? []).map((row) => (row.id === current.id ? next : row)),
    agentEarningLedgers: withWithdrawalKindLedger(state.agentEarningLedgers ?? [], ledger, hasWithdrawalCancelledLedger),
    documentAuditLogs: pushDocAudit(audit),
  }
  emit()
  lastAgentWithdrawalCancel = { key: requestKey, withdrawal: next, at: Date.now() }
  toast('Withdrawal cancelled', formatMoney(amount))
  return next
}

function makeMaterialAudit(
  input: Omit<ProductionMaterialAudit, 'id' | 'createdBy' | 'createdAt'> & { createdBy?: string; createdAt?: string },
): ProductionMaterialAudit {
  const user = currentUser(state)
  return {
    id: uid('pmu'),
    createdBy: input.createdBy ?? user.name,
    createdAt: input.createdAt ?? nowIso(),
    ...input,
  }
}

function pickingAllocationFromLine(
  sessionId: string,
  line: { productId: string; qtyToPick: number; unit: string },
): ProductionMaterialAllocation {
  const product = productById(line.productId)
  const purchaseQty = line.qtyToPick
  const purchaseUnit = line.unit
  const baseQty = round2(product ? qtyToBaseUnit(purchaseQty, purchaseUnit, product) ?? purchaseQty : purchaseQty)
  const user = currentUser(state)
  const at = nowIso()
  return {
    id: uid('pma'),
    sessionId,
    productId: line.productId,
    source: 'picking',
    purchaseQty,
    purchaseUnit,
    baseQty,
    baseUnit: product?.unit || purchaseUnit,
    createdBy: user.name,
    createdAt: at,
  }
}

function salesImportCreateDenied() {
  if (hasPermission(state, 'sales.create')) return false
  toast('Permission denied', 'You cannot import sales.', 'danger')
  return true
}

function salesImportAccount(accountId: string) {
  return (state.salesImportAccounts ?? []).find((account) => account.id === accountId && account.active)
}

function takenSalesImportOrders(platform: SalesImportPlatform, accountId: string, exceptBatchId?: string) {
  const account = (state.salesImportAccounts ?? []).find((item) => item.id === accountId)
  if (!account) return new Set<string>()
  return takenOrderIds({
    platform,
    accountId,
    accountName: account.name,
    exceptBatchId,
    orders: state.salesImportOrders ?? [],
    batches: state.salesImportBatches ?? [],
    sales: state.sales,
  })
}

function rememberExactImportMappings(platform: SalesImportPlatform, accountId: string, lines: SalesImportLine[]) {
  let mappings = state.salesImportMappings ?? []
  let changed = false
  for (const line of lines) {
    if (!line.mappedProductId) continue
    const identity = mappingIdentity(line)
    if (identity.keyType !== 'sku') continue
    const product = state.products.find((item) => item.id === line.mappedProductId && item.status === 'active' && item.sku.trim() === identity.key)
    if (!product) continue
    const exists = mappings.some((row) => row.platform === platform && row.accountId === accountId && row.keyType === 'sku' && row.key === identity.key)
    if (exists) continue
    mappings = [
      { id: uid('sim'), platform, accountId, keyType: 'sku', key: identity.key, productId: product.id, createdAt: nowIso() },
      ...mappings,
    ]
    changed = true
  }
  if (changed) setData({ salesImportMappings: mappings })
}

function refreshSalesImportShipmentLinks(platform: SalesImportPlatform, accountId: string, accountName: string, reviewOrderIds: Set<string>) {
  const known = new Set<string>()
  for (const order of state.salesImportOrders ?? []) {
    const owner = (state.salesImportBatches ?? []).find((item) => item.id === order.batchId)
    if (owner?.platform === platform && owner.accountId === accountId) known.add(order.externalOrderId)
  }
  const prefix = `${platform.toUpperCase()}:${accountName.trim()}:`
  for (const sale of state.sales) {
    if (sale.status === 'voided' || !sale.reference?.startsWith(prefix)) continue
    known.add(sale.reference.slice(prefix.length))
  }
  const mine = (state.salesImportShipments ?? []).filter((shipment) => shipment.platform === platform && shipment.accountId === accountId)
  setData({
    salesImportShipments: (state.salesImportShipments ?? []).map((shipment) => {
      if (shipment.platform !== platform || shipment.accountId !== accountId) return shipment
      const linkStatus = shipmentLinkStatus({
        externalOrderId: shipment.externalOrderId,
        trackingNumber: shipment.trackingNumber,
        knownOrderIds: known,
        siblingTrackings: mine.filter((item) => item.externalOrderId === shipment.externalOrderId).map((item) => item.trackingNumber),
        reviewOrderIds,
      })
      return linkStatus === shipment.linkStatus ? shipment : { ...shipment, linkStatus, updatedAt: nowIso() }
    }),
  })
}

function replaceOpenSalesImportOrders(batchId: string) {
  const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
  if (!batch) return
  const existing = (state.salesImportOrders ?? []).filter((order) => order.batchId === batchId)
  const confirmed = existing.filter((order) => order.status === 'confirmed' && order.saleId)
  const confirmedKeys = new Set(confirmed.map((order) => order.externalOrderId))
  const dropIds = new Set(existing.filter((order) => !confirmedKeys.has(order.externalOrderId) || !order.saleId).map((order) => order.id))
  const drafts = materializeOrders({
    files: (state.salesImportFiles ?? []).filter((file) => file.batchId === batchId),
    mappings: state.salesImportMappings ?? [],
    products: state.products,
    platform: batch.platform,
    accountId: batch.accountId,
    takenOrderIds: takenSalesImportOrders(batch.platform, batch.accountId, batchId),
  }).filter((draft) => !confirmedKeys.has(draft.externalOrderId))
  const orders: SalesImportOrder[] = drafts.map((draft) => ({
    id: uid('sio'),
    batchId,
    externalOrderId: draft.externalOrderId,
    customerMessage: draft.customerMessage,
    status: draft.status,
    fileId: draft.fileId,
  }))
  const lines: SalesImportLine[] = []
  drafts.forEach((draft, index) => {
    const order = orders[index]
    for (const line of draft.lines) {
      lines.push({
        id: uid('sil'),
        orderId: order.id,
        externalProductName: line.externalProductName,
        variationText: line.variationText,
        parentSku: line.parentSku,
        externalSku: line.externalSku,
        quantity: line.quantity,
        quantitySource: 'picking',
        mappedProductId: line.mappedProductId,
        unallocated: line.unallocated || undefined,
        sharedOrderCount: line.sharedOrderCount,
      })
    }
  })
  const keptOrders = [...(state.salesImportOrders ?? []).filter((order) => !dropIds.has(order.id)), ...orders]
  const keptLines = [...(state.salesImportLines ?? []).filter((line) => !dropIds.has(line.orderId)), ...lines]
  const account = salesImportAccount(batch.accountId)
  const accountOrderIds = new Set(
    keptOrders
      .filter((order) => {
        const owner = (state.salesImportBatches ?? []).find((item) => item.id === order.batchId)
        return owner?.platform === batch.platform && owner.accountId === batch.accountId
      })
      .map((order) => order.id),
  )
  const reconciled = reconcileAwbLines({
    orders: keptOrders.filter((order) => accountOrderIds.has(order.id)),
    lines: keptLines.filter((line) => accountOrderIds.has(line.orderId)),
    shipments: (state.salesImportShipments ?? []).filter((shipment) => shipment.platform === batch.platform && shipment.accountId === batch.accountId),
  })
  const reconciledLineIds = new Set(reconciled.lines.map((line) => line.id))
  setData({
    salesImportOrders: keptOrders,
    salesImportLines: [...keptLines.filter((line) => !reconciledLineIds.has(line.id)), ...reconciled.lines],
  })
  if (account) refreshSalesImportShipmentLinks(batch.platform, batch.accountId, account.name, reconciled.reviewOrderIds)
  rememberExactImportMappings(batch.platform, batch.accountId, lines)
  const files = (state.salesImportFiles ?? []).filter((file) => file.batchId === batchId)
  const nextOrders = (state.salesImportOrders ?? []).filter((order) => order.batchId === batchId)
  const taken = takenSalesImportOrders(batch.platform, batch.accountId, batchId)
  const refreshed = nextOrders.map((order) => {
    if (order.status === 'confirmed' && order.saleId) return order
    const status = liveOrderStatus(order, state.salesImportLines ?? [], taken)
    return status === order.status ? order : { ...order, status }
  })
  setData({
    salesImportOrders: (state.salesImportOrders ?? []).map((order) => refreshed.find((item) => item.id === order.id) ?? order),
    salesImportBatches: (state.salesImportBatches ?? []).map((item) =>
      item.id === batchId ? { ...item, status: deriveBatchStatus(refreshed, files.length) } : item,
    ),
  })
}

export const db = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot() {
    return state
  },
  toast,
  dismissToast(id: string) {
    setUi({ toasts: state.ui.toasts.filter((item) => item.id !== id) })
  },
  openDrawer(drawer: DrawerState) {
    setUi({ drawer, mobileNavOpen: false })
  },
  closeDrawer() {
    setUi({ drawer: null })
  },
  openModal(quickModal: QuickModal) {
    setUi({ quickModal, mobileNavOpen: false })
  },
  closeModal() {
    setUi({ quickModal: null, payInvoiceId: undefined })
  },
  openPaymentForSale(invoiceId: string) {
    setUi({ quickModal: 'payment', payInvoiceId: invoiceId })
  },
  setWarehouseFilter(warehouseFilter: string) {
    setUi({ warehouseFilter })
  },
  setSidebarCollapsed(sidebarCollapsed: boolean) {
    setUi({ sidebarCollapsed })
  },
  setMobileNavOpen(mobileNavOpen: boolean) {
    setUi({ mobileNavOpen })
  },
  switchUser(currentUserId: string) {
    if (identityApiUrl()) return
    const user = state.users.find((item) => item.id === currentUserId)
    if (!user) return
    if (user.status !== 'active') {
      toast('User is inactive', 'Inactive users cannot be used in the prototype switcher.', 'warning')
      return
    }
    setUi({ currentUserId })
    toast('Viewing as ' + user.name, displayRoleName(state, user), 'info')
  },
  applyAuthenticatedUser(userId: string) {
    const id = userId.trim()
    if (!id) return
    if (state.ui.currentUserId === id) return
    setUi({ currentUserId: id })
  },
  clearAuthenticatedUser() {
    if (state.ui.currentUserId === defaultUi().currentUserId) return
    setUi({ currentUserId: defaultUi().currentUserId })
  },
  setDatePreset(datePreset: UiState['datePreset'], customFrom?: string, customTo?: string) {
    setUi({
      datePreset,
      customFrom: customFrom ?? state.ui.customFrom,
      customTo: customTo ?? state.ui.customTo,
    })
  },
  markNotificationRead(id: string) {
    setData({
      notifications: state.notifications.map((item) => (item.id === id ? { ...item, read: true } : item)),
    })
  },
  markAllNotificationsRead() {
    setData({ notifications: state.notifications.map((item) => ({ ...item, read: true })) })
  },
  resetDemo() {
    seed = createSeedData()
    state = { ...hydrateData(cloneData(seed)), ui: { ...defaultUi(), toasts: [] } }
    persist(state)
    listeners.forEach((listener) => listener())
    void clearAttachmentBlobs()
    toast('Demo data reset', 'All prototype data is back to the original sample.', 'info')
  },

  getProductQty(productId: string, warehouseId?: string) {
    if (warehouseId && warehouseId !== 'all') return getQty(productId, warehouseId)
    return round2(
      state.inventory
        .filter((row) => row.productId === productId && isCompanyWarehouseId(state.warehouses, row.warehouseId))
        .reduce((sum, row) => sum + row.qty, 0),
    )
  },

  getProductStockStatus(productId: string, warehouseId?: string): StockStatus {
    const product = productById(productId)
    const qty = this.getProductQty(productId, warehouseId)
    return stockStatus(qty, product?.reorderLevel ?? 0)
  },

  createProduct(input: ProductInput) {
    const name = input.name.trim()
    if (!name) {
      toast('Product name is required', undefined, 'warning')
      return null
    }
    const unit = normalizeUnit(input.unit) || input.unit.trim()
    if (!unit) {
      toast('Base Unit is required.', undefined, 'warning')
      return null
    }
    const purchaseUnit = normalizeUnit(input.purchaseUnit || unit) || unit
    const conversion = validatePurchaseConversion({
      baseUnit: unit,
      purchaseUnit,
      conversionQty: input.purchaseConversionQty ?? 1,
    })
    if (!conversion.ok) {
      toast(conversion.reason, undefined, 'warning')
      return null
    }
    const selling = parseNonNegativeMoney(input.sellingPrice)
    if (!selling.ok) {
      toast('Selling Price cannot be negative.', undefined, 'warning')
      return null
    }
    const wholesale = parseNonNegativeMoney(input.wholesalePrice ?? 0)
    if (!wholesale.ok) {
      toast('Wholesale price cannot be negative.', undefined, 'warning')
      return null
    }
    const enteredCost = input.purchaseCost ?? input.costPrice ?? 0
    const purchaseCost = parseNonNegativeMoney(enteredCost)
    if (!purchaseCost.ok) {
      toast('Cost Price cannot be negative.', undefined, 'warning')
      return null
    }
    const skuResult = resolveProductSku(input.sku, state.products.map((product) => product.sku))
    if (!skuResult.ok) {
      toast('Unable to generate a unique SKU', skuResult.reason, 'danger')
      return null
    }
    if (!skuIsUnique(skuResult.sku, state.products)) {
      toast('SKU already exists', `${skuResult.sku} is already used.`, 'danger')
      return null
    }
    let agentPrice = input.agentPrice
    if (agentPrice !== undefined) {
      if (!hasPermission(state, 'agent.manage')) {
        toast('Permission denied', 'You cannot change Agent Price.', 'danger')
        return null
      }
      const parsed = parseAgentPriceWrite(agentPrice)
      if (!parsed.ok) {
        toast('Agent Price cannot be negative.', undefined, 'warning')
        return null
      }
      agentPrice = parsed.value
    }
    const costPrice = round2(purchaseCost.value / conversion.value)
    const id = uid('prd')
    const componentCheck = validateSalesComponents(id, input.salesComponents, state.products)
    if (!componentCheck.ok) {
      toast(componentCheck.reason, undefined, 'warning')
      return null
    }
    const product = {
      id,
      name,
      sku: skuResult.sku,
      barcode: input.barcode?.trim() ?? '',
      categoryId: input.categoryId,
      unit,
      purchaseUnit,
      purchaseConversionQty: conversion.value,
      purchaseCost: purchaseCost.value,
      costPrice,
      costSource: 'manual' as const,
      sellingPrice: selling.value,
      wholesalePrice: wholesale.value,
      agentPrice,
      sellable: input.sellable ?? true,
      reorderLevel: input.reorderLevel ?? 0,
      trackBatch: Boolean(input.trackBatch),
      trackExpiry: Boolean(input.trackExpiry),
      status: input.status ?? 'active',
      accent: '#4F46E5',
      salesComponents: componentCheck.items,
    }
    if (identityApiUrl()) {
      queueProductWrite('products.create', { ...product, skuGenerated: skuResult.generated })
      return product
    }
    const inventory = [
      ...state.inventory,
      ...companyWarehouses(state.warehouses).map((warehouse) => ({ productId: product.id, warehouseId: warehouse.id, qty: 0 })),
    ]
    setData({ products: applyBomCosts([product, ...state.products], state.boms), inventory })
    toast('Product added', skuResult.generated ? `${product.name} · SKU ${product.sku}` : `${product.name} is now in the catalogue.`)
    return product
  },

  updateProduct(id: string, patch: Partial<ProductInput>) {
    const current = state.products.find((product) => product.id === id)
    if (!current) return false
    if (Object.prototype.hasOwnProperty.call(patch, 'agentPrice')) {
      if (!hasPermission(state, 'agent.manage')) {
        toast('Permission denied', 'You cannot change Agent Price.', 'danger')
        return false
      }
      const parsed = parseAgentPriceWrite(patch.agentPrice)
      if (!parsed.ok) {
        toast('Agent Price cannot be negative.', undefined, 'warning')
        return false
      }
      patch = { ...patch, agentPrice: parsed.value }
    }
    const name = patch.name !== undefined ? patch.name.trim() : current.name
    if (!name) {
      toast('Product name is required', undefined, 'warning')
      return false
    }
    let sku = current.sku
    if (Object.prototype.hasOwnProperty.call(patch, 'sku')) {
      const nextSku = (patch.sku ?? '').trim()
      if (nextSku && nextSku !== current.sku) {
        if (productIsUsed(state, id)) {
          toast('SKU cannot be changed', 'This product is already used in transactions.', 'warning')
          return false
        }
        if (!skuIsUnique(nextSku, state.products, id)) {
          toast('SKU already exists', `${nextSku} is already used.`, 'danger')
          return false
        }
        sku = nextSku
      }
    }
    if (patch.sellingPrice !== undefined) {
      const selling = parseNonNegativeMoney(patch.sellingPrice)
      if (!selling.ok) {
        toast('Selling Price cannot be negative.', undefined, 'warning')
        return false
      }
      patch = { ...patch, sellingPrice: selling.value }
    }
    if (patch.wholesalePrice !== undefined) {
      const wholesale = parseNonNegativeMoney(patch.wholesalePrice)
      if (!wholesale.ok) {
        toast('Wholesale price cannot be negative.', undefined, 'warning')
        return false
      }
      patch = { ...patch, wholesalePrice: wholesale.value }
    }
    const unitTouched = ['unit', 'purchaseUnit', 'purchaseConversionQty', 'purchaseCost', 'costPrice'].some((key) =>
      Object.prototype.hasOwnProperty.call(patch, key),
    )
    const unit = normalizeUnit(patch.unit ?? current.unit) || (patch.unit ?? current.unit)
    const purchaseUnit = normalizeUnit(patch.purchaseUnit ?? current.purchaseUnit ?? unit) || unit
    const conversion = validatePurchaseConversion({
      baseUnit: unit,
      purchaseUnit,
      conversionQty: patch.purchaseConversionQty ?? current.purchaseConversionQty ?? 1,
    })
    if (!conversion.ok) {
      toast(conversion.reason, undefined, 'warning')
      return false
    }
    const hasBom = productHasBom(state.boms, id)
    let purchaseCost = current.purchaseCost ?? current.costPrice
    let costPrice = current.costPrice
    let costSource = hasBom ? ('bom' as const) : ('manual' as const)
    if (!hasBom && unitTouched) {
      if (patch.purchaseCost !== undefined) {
        const parsedCost = parseNonNegativeMoney(patch.purchaseCost)
        if (!parsedCost.ok) {
          toast('Cost Price cannot be negative.', undefined, 'warning')
          return false
        }
        purchaseCost = parsedCost.value
        costPrice = round2(purchaseCost / conversion.value)
      } else if (patch.costPrice !== undefined) {
        const parsedCost = parseNonNegativeMoney(patch.costPrice)
        if (!parsedCost.ok) {
          toast('Cost Price cannot be negative.', undefined, 'warning')
          return false
        }
        costPrice = parsedCost.value
        purchaseCost = round2(costPrice * conversion.value)
      } else {
        purchaseCost = current.purchaseCost ?? current.costPrice
        costPrice = round2(purchaseCost / conversion.value)
      }
    }
    let salesComponents = salesComponentsOf(current)
    if (Object.prototype.hasOwnProperty.call(patch, 'salesComponents')) {
      const checked = validateSalesComponents(id, patch.salesComponents, state.products)
      if (!checked.ok) {
        toast(checked.reason, undefined, 'warning')
        return false
      }
      salesComponents = checked.items
    }
    const next = {
      ...current,
      ...patch,
      name,
      sku,
      unit: unitTouched ? unit : current.unit,
      purchaseUnit: unitTouched ? purchaseUnit : current.purchaseUnit ?? current.unit,
      purchaseConversionQty: unitTouched ? conversion.value : current.purchaseConversionQty ?? 1,
      purchaseCost: hasBom ? current.purchaseCost ?? current.costPrice : unitTouched ? purchaseCost : current.purchaseCost ?? current.costPrice,
      costPrice: hasBom ? current.costPrice : unitTouched ? costPrice : current.costPrice,
      costSource,
      barcode: patch.barcode !== undefined ? patch.barcode : current.barcode,
      sellingPrice: patch.sellingPrice ?? current.sellingPrice,
      wholesalePrice: patch.wholesalePrice ?? current.wholesalePrice,
      agentPrice: Object.prototype.hasOwnProperty.call(patch, 'agentPrice') ? patch.agentPrice : current.agentPrice,
      sellable: patch.sellable ?? current.sellable ?? true,
      reorderLevel: patch.reorderLevel ?? current.reorderLevel,
      trackBatch: patch.trackBatch ?? current.trackBatch,
      trackExpiry: patch.trackExpiry ?? current.trackExpiry,
      status: patch.status ?? current.status,
      salesComponents,
    }
    if (identityApiUrl()) {
      queueProductWrite('products.update', {
        id,
        ...patch,
        name,
        sku,
        ...(Object.prototype.hasOwnProperty.call(patch, 'agentPrice') ? { agentPrice: patch.agentPrice ?? null } : {}),
      })
      return true
    }
    setData({
      products: applyBomCosts(
        state.products.map((product) => (product.id === id ? next : product)),
        state.boms,
      ),
    })
    toast('Product updated')
    return true
  },

  saveAgentPrices(rows: Array<{ productId: string; agentPrice?: unknown; sellingPrice?: unknown; wholesalePrice?: unknown }>) {
    if (!hasPermission(state, 'agent.manage')) {
      toast('Permission denied', 'You cannot change product prices.', 'danger')
      return false
    }
    if (!rows.length) {
      toast('No price changes to save.', undefined, 'info')
      return false
    }
    const agentUpdates = new Map<string, number | undefined>()
    const sellingUpdates = new Map<string, number>()
    const wholesaleUpdates = new Map<string, number>()
    for (const row of rows) {
      const product = state.products.find((item) => item.id === row.productId)
      if (!product) {
        toast('Product not found', undefined, 'warning')
        return false
      }
      if (Object.prototype.hasOwnProperty.call(row, 'agentPrice')) {
        const parsed = parseAgentPriceWrite(row.agentPrice)
        if (!parsed.ok) {
          toast('Agent Price cannot be negative.', product.name, 'warning')
          return false
        }
        agentUpdates.set(product.id, parsed.value)
      }
      if (Object.prototype.hasOwnProperty.call(row, 'sellingPrice')) {
        const parsed = parseNonNegativeMoney(row.sellingPrice)
        if (!parsed.ok) {
          toast('Selling Price cannot be negative.', product.name, 'warning')
          return false
        }
        sellingUpdates.set(product.id, parsed.value)
      }
      if (Object.prototype.hasOwnProperty.call(row, 'wholesalePrice')) {
        const parsed = parseNonNegativeMoney(row.wholesalePrice)
        if (!parsed.ok) {
          toast('Wholesale Price cannot be negative.', product.name, 'warning')
          return false
        }
        wholesaleUpdates.set(product.id, parsed.value)
      }
      if (!agentUpdates.has(product.id) && !sellingUpdates.has(product.id) && !wholesaleUpdates.has(product.id)) {
        toast('No price changes to save.', product.name, 'info')
        return false
      }
      const nextSelling = sellingUpdates.has(product.id) ? sellingUpdates.get(product.id)! : product.sellingPrice
      const nextAgent = agentUpdates.has(product.id) ? agentUpdates.get(product.id) : product.agentPrice
      if (agentPriceExceedsSellingPrice(nextAgent, nextSelling)) {
        toast(agentPriceAboveSellingMessage(), product.name, 'warning')
        return false
      }
    }
    if (identityApiUrl()) {
      queueProductWrite('products.saveAgentPrices', { rows })
      return true
    }
    setData({
      products: applyBomCosts(
        state.products.map((product) => {
          if (!agentUpdates.has(product.id) && !sellingUpdates.has(product.id) && !wholesaleUpdates.has(product.id)) return product
          return {
            ...product,
            agentPrice: agentUpdates.has(product.id) ? agentUpdates.get(product.id) : product.agentPrice,
            sellingPrice: sellingUpdates.has(product.id) ? sellingUpdates.get(product.id)! : product.sellingPrice,
            wholesalePrice: wholesaleUpdates.has(product.id) ? wholesaleUpdates.get(product.id)! : product.wholesalePrice,
          }
        }),
        state.boms,
      ),
    })
    const count = new Set([...agentUpdates.keys(), ...sellingUpdates.keys(), ...wholesaleUpdates.keys()]).size
    toast('Prices saved', `${count} product(s) updated.`)
    return true
  },

  async setProductStatus(id: string, status: ProductStatus) {
    if (!hasPermission(state, 'products.deactivate')) {
      toast('Permission denied', 'You cannot change product status.', 'danger')
      return false
    }
    const current = state.products.find((product) => product.id === id)
    if (!current) return false
    if (current.status === status) return true
    if (identityApiUrl()) {
      return queueProductWrite('products.setStatus', { id, status })
    }
    setData({
      products: state.products.map((product) => (product.id === id ? { ...product, status } : product)),
    })
    toast(status === 'inactive' ? 'Product deactivated' : 'Product activated')
    return true
  },

  applyProductImageFileId(productId: string, imageFileId: string | undefined) {
    setData({
      products: state.products.map((product) => {
        if (product.id !== productId) return product
        if (imageFileId) return { ...product, imageFileId }
        const next = { ...product }
        delete next.imageFileId
        return next
      }),
    })
  },

  async uploadProductImage(productId: string, dataUrl: string, fileName: string) {
    if (!hasPermission(state, 'products.edit')) {
      toast('Permission denied', PRODUCT_IMAGE_PERMISSION_ERROR, 'danger')
      return { ok: false as const }
    }
    const current = state.products.find((product) => product.id === productId)
    if (!current) {
      toast('Could not upload product image', 'Product was not found.', 'danger')
      return { ok: false as const }
    }
    if (current.imageFileId) {
      toast('Could not upload product image', 'Product already has an image.', 'warning')
      return { ok: false as const }
    }
    const parsed = parseProductImage(dataUrl, fileName)
    if (!parsed.ok) {
      toast('Could not upload product image', parsed.error || PRODUCT_IMAGE_TYPE_ERROR, 'warning')
      return { ok: false as const }
    }
    if (!identityApiUrl()) {
      toast('Could not upload product image', PRODUCT_IMAGE_API_MISSING, 'danger')
      return { ok: false as const }
    }
    try {
      const result = await mutateProductImage(
        PRODUCT_IMAGE_UPLOAD_ACTION,
        {
          productId,
          actorUserId: currentUser(state).id,
          dataUrl: parsed.dataUrl,
          fileName: parsed.name,
        },
        postIdentityAction,
      )
      if (!result.ok) {
        toast('Could not upload product image', result.error?.message || PRODUCT_IMAGE_SAVE_ERROR, 'danger')
        return { ok: false as const }
      }
      const imageFileId = imageFileIdFromProductSnapshot(result.data, productId)
      if (!imageFileId) {
        toast(
          'Could not upload product image',
          'The image may have been stored without updating the product record. Refresh and retry if the image is missing.',
          'danger',
        )
        return { ok: false as const }
      }
      this.applyProductImageFileId(productId, imageFileId)
      storeProductImageCache(productId, imageFileId, {
        productId,
        fileName: parsed.name,
        mimeType: parsed.mime,
        dataUrl: parsed.dataUrl,
      })
      toast('Product image uploaded')
      return { ok: true as const, imageFileId }
    } catch {
      toast('Could not upload product image', PRODUCT_IMAGE_SAVE_ERROR, 'danger')
      return { ok: false as const }
    }
  },

  async replaceProductImage(productId: string, dataUrl: string, fileName: string) {
    if (!hasPermission(state, 'products.edit')) {
      toast('Permission denied', PRODUCT_IMAGE_PERMISSION_ERROR, 'danger')
      return { ok: false as const }
    }
    const current = state.products.find((product) => product.id === productId)
    if (!current?.imageFileId) {
      toast('Could not replace product image', 'Product image was not found.', 'danger')
      return { ok: false as const }
    }
    const parsed = parseProductImage(dataUrl, fileName)
    if (!parsed.ok) {
      toast('Could not replace product image', parsed.error || PRODUCT_IMAGE_TYPE_ERROR, 'warning')
      return { ok: false as const }
    }
    if (!identityApiUrl()) {
      toast('Could not replace product image', PRODUCT_IMAGE_API_MISSING, 'danger')
      return { ok: false as const }
    }
    try {
      const result = await mutateProductImage(
        PRODUCT_IMAGE_REPLACE_ACTION,
        {
          productId,
          actorUserId: currentUser(state).id,
          dataUrl: parsed.dataUrl,
          fileName: parsed.name,
        },
        postIdentityAction,
      )
      if (!result.ok) {
        toast('Could not replace product image', result.error?.message || PRODUCT_IMAGE_SAVE_ERROR, 'danger')
        return { ok: false as const }
      }
      const imageFileId = imageFileIdFromProductSnapshot(result.data, productId)
      if (!imageFileId) {
        toast('Could not replace product image', PRODUCT_IMAGE_SAVE_ERROR, 'danger')
        return { ok: false as const }
      }
      this.applyProductImageFileId(productId, imageFileId)
      storeProductImageCache(productId, imageFileId, {
        productId,
        fileName: parsed.name,
        mimeType: parsed.mime,
        dataUrl: parsed.dataUrl,
      })
      toast('Product image replaced')
      return { ok: true as const, imageFileId }
    } catch {
      toast('Could not replace product image', PRODUCT_IMAGE_SAVE_ERROR, 'danger')
      return { ok: false as const }
    }
  },

  async removeProductImage(productId: string) {
    if (!hasPermission(state, 'products.edit')) {
      toast('Permission denied', PRODUCT_IMAGE_PERMISSION_ERROR, 'danger')
      return { ok: false as const }
    }
    const current = state.products.find((product) => product.id === productId)
    if (!current?.imageFileId) {
      toast('Could not remove product image', 'Product image was not found.', 'danger')
      return { ok: false as const }
    }
    if (!identityApiUrl()) {
      toast('Could not remove product image', PRODUCT_IMAGE_API_MISSING, 'danger')
      return { ok: false as const }
    }
    try {
      const result = await mutateProductImage(
        PRODUCT_IMAGE_REMOVE_ACTION,
        {
          productId,
          actorUserId: currentUser(state).id,
        },
        postIdentityAction,
      )
      if (!result.ok) {
        toast('Could not remove product image', result.error?.message || PRODUCT_IMAGE_SAVE_ERROR, 'danger')
        return { ok: false as const }
      }
      this.applyProductImageFileId(productId, undefined)
      dropProductImageCache(productId)
      toast('Product image removed')
      return { ok: true as const }
    } catch {
      toast('Could not remove product image', PRODUCT_IMAGE_SAVE_ERROR, 'danger')
      return { ok: false as const }
    }
  },

  createCategory(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return null
    const category = { id: uid('cat'), name: trimmed }
    if (identityApiUrl()) {
      queueMasterWrite('categories.create', { id: category.id, name: category.name })
      return category
    }
    setData({ categories: [...state.categories, category] })
    toast('Category added', trimmed)
    return category
  },

  renameCategory(id: string, name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    if (identityApiUrl()) {
      queueMasterWrite('categories.rename', { id, name: trimmed })
      return
    }
    setData({
      categories: state.categories.map((category) => (category.id === id ? { ...category, name: trimmed } : category)),
    })
    toast('Category renamed')
  },

  createCustomer(input: { name: string; phone: string; email: string; address?: string }) {
    const customer = { id: uid('cus'), status: 'active' as const, address: input.address ?? '', ...input }
    if (identityApiUrl()) {
      queuePartyWrite('customers.create', customer)
      return customer
    }
    setData({ customers: [customer, ...state.customers] })
    toast('Customer added', customer.name)
    return customer
  },

  saveCustomerWholesalePrice(input: { customerId: string; productId: string; price: unknown; active?: boolean }) {
    if (!hasPermission(state, 'customer.pricing.manage')) {
      toast('Permission denied', 'You cannot manage customer pricing.', 'danger')
      return null
    }
    const customer = state.customers.find((item) => item.id === input.customerId)
    if (!customer) {
      toast('Customer not found', undefined, 'warning')
      return null
    }
    const product = state.products.find((item) => item.id === input.productId)
    if (!product) {
      toast('Product not found', undefined, 'warning')
      return null
    }
    const parsed = parseNonNegativeMoney(input.price)
    if (!parsed.ok) {
      toast('Custom Wholesale Price cannot be negative.', product.name, 'warning')
      return null
    }
    const active = input.active !== false
    const actor = currentUser(state)
    const now = nowIso()
    const existing = customerWholesalePriceRow(state.customerWholesalePrices, customer.id, product.id)
    if (!existing && !sellableProductsForCustomerPricing(state.products).some((item) => item.id === product.id)) {
      toast('This item is not sellable.', product.name, 'warning')
      return null
    }
    if (existing) {
      const next = {
        ...existing,
        price: parsed.value,
        active,
        updatedAt: now,
        updatedBy: actor.id,
      }
      const action = !existing.active && active
        ? ('customer_wholesale_price_created' as const)
        : existing.active && !active
          ? ('customer_wholesale_price_deactivated' as const)
          : ('customer_wholesale_price_updated' as const)
      if (identityApiUrl()) {
        queuePartyWrite('customers.saveWholesalePrice', {
          id: next.id,
          customerId: customer.id,
          productId: product.id,
          price: parsed.value,
          active,
          customerName: customer.name,
          productName: product.name,
        })
        return next
      }
      setData({
        customerWholesalePrices: (state.customerWholesalePrices ?? []).map((row) => (row.id === existing.id ? next : row)),
        documentAuditLogs: pushDocAudit(
          makeDocAudit({
            action,
            documentType: 'customer_wholesale_price',
            documentId: next.id,
            documentNo: customerPricingAuditNo(customer.name, product.sku),
            field: action === 'customer_wholesale_price_deactivated' ? 'status' : 'price',
            oldValue: existing.active ? String(existing.price) : '',
            newValue: active ? String(parsed.value) : '',
          }),
        ),
      })
      toast(active ? 'Custom price saved' : 'Custom price removed', `${customer.name} · ${product.name}`)
      return next
    }
    const created = {
      id: uid('cwp'),
      customerId: customer.id,
      productId: product.id,
      price: parsed.value,
      active,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.id,
      updatedBy: actor.id,
    }
    if (identityApiUrl()) {
      queuePartyWrite('customers.saveWholesalePrice', {
        id: created.id,
        customerId: customer.id,
        productId: product.id,
        price: parsed.value,
        active,
        customerName: customer.name,
        productName: product.name,
      })
      return created
    }
    setData({
      customerWholesalePrices: [created, ...(state.customerWholesalePrices ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: active ? 'customer_wholesale_price_created' : 'customer_wholesale_price_deactivated',
          documentType: 'customer_wholesale_price',
          documentId: created.id,
          documentNo: customerPricingAuditNo(customer.name, product.sku),
          field: 'price',
          newValue: active ? String(parsed.value) : '',
        }),
      ),
    })
    toast('Custom price saved', `${customer.name} · ${product.name}`)
    return created
  },

  deactivateCustomerWholesalePrice(id: string) {
    if (!hasPermission(state, 'customer.pricing.manage')) {
      toast('Permission denied', 'You cannot manage customer pricing.', 'danger')
      return false
    }
    const current = (state.customerWholesalePrices ?? []).find((row) => row.id === id)
    if (!current) {
      toast('Custom price not found', undefined, 'warning')
      return false
    }
    if (!current.active) return true
    const customer = state.customers.find((item) => item.id === current.customerId)
    const product = state.products.find((item) => item.id === current.productId)
    const actor = currentUser(state)
    const next = { ...current, active: false, updatedAt: nowIso(), updatedBy: actor.id }
    if (identityApiUrl()) {
      queuePartyWrite('customers.deactivateWholesalePrice', {
        id,
        customerName: customer?.name ?? 'Customer',
        productName: product?.name ?? 'Product',
      })
      return true
    }
    setData({
      customerWholesalePrices: (state.customerWholesalePrices ?? []).map((row) => (row.id === id ? next : row)),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'customer_wholesale_price_deactivated',
          documentType: 'customer_wholesale_price',
          documentId: next.id,
          documentNo: customerPricingAuditNo(customer?.name ?? current.customerId, product?.sku ?? current.productId),
          field: 'status',
          oldValue: String(current.price),
          newValue: '',
        }),
      ),
    })
    toast('Custom price removed', `${customer?.name ?? 'Customer'} · ${product?.name ?? 'Product'}`)
    return true
  },

  createSupplier(input: { name: string; contact: string; phone: string; email: string }) {
    const supplier = { id: uid('sup'), status: 'active' as const, ...input }
    if (identityApiUrl()) {
      queuePartyWrite('suppliers.create', supplier)
      return supplier
    }
    setData({ suppliers: [supplier, ...state.suppliers] })
    toast('Supplier added', supplier.name)
    return supplier
  },

  createAgent(input: AgentInput) {
    if (!hasPermission(state, 'agent.manage')) {
      toast('Permission denied', 'You cannot manage agents.', 'danger')
      return null
    }
    const name = input.name.trim()
    const code = input.code.trim().toUpperCase()
    if (!name) {
      toast('Agent name is required', undefined, 'warning')
      return null
    }
    if (!code) {
      toast('Agent code is required', undefined, 'warning')
      return null
    }
    const agents = state.agents ?? []
    if (agents.some((agent) => agent.code.trim().toLowerCase() === code.toLowerCase())) {
      toast('Agent code already exists', code, 'warning')
      return null
    }
    if (state.warehouses.some((warehouse) => warehouse.code.trim().toLowerCase() === code.toLowerCase())) {
      toast('Warehouse code already exists', code, 'warning')
      return null
    }
    const warehouseId = nextAgentWarehouseId(state.warehouses, code)
    if (
      state.warehouses.some((warehouse) => warehouse.id === warehouseId) ||
      agents.some((agent) => agent.warehouseId === warehouseId)
    ) {
      toast('Linked warehouse already exists', warehouseId, 'warning')
      return null
    }
    const userId = input.userId?.trim() || undefined
    if (userId) {
      const user = state.users.find((item) => item.id === userId)
      if (!user) {
        toast('User not found', undefined, 'warning')
        return null
      }
      if (agents.some((agent) => agent.userId === userId)) {
        toast('User already linked to an agent', user.name, 'warning')
        return null
      }
    }
    const stamp = nowIso()
    const warehouse = {
      id: warehouseId,
      name: agentLinkedWarehouseName(name),
      code,
      kind: 'agent' as const,
    }
    const agent: Agent = {
      id: uid('agt'),
      name,
      code,
      warehouseId,
      userId,
      bankName: input.bankName?.trim() ?? '',
      accountHolder: input.accountHolder?.trim() ?? '',
      bankAccount: input.bankAccount?.trim() ?? '',
      status: 'active',
      createdAt: stamp,
      updatedAt: stamp,
    }
    if (identityApiUrl()) {
      queuePartyWrite('agents.create', {
        id: agent.id,
        name: agent.name,
        code: agent.code,
        warehouseId: agent.warehouseId,
        userId: agent.userId ?? '',
        bankName: agent.bankName,
        accountHolder: agent.accountHolder,
        bankAccount: agent.bankAccount,
      })
      return agent
    }
    setData({
      agents: [agent, ...agents],
      warehouses: [...state.warehouses, warehouse],
    })
    toast('Agent added', agent.name)
    return agent
  },

  updateAgent(id: string, patch: AgentInput) {
    if (!hasPermission(state, 'agent.manage')) {
      toast('Permission denied', 'You cannot manage agents.', 'danger')
      return false
    }
    const current = (state.agents ?? []).find((agent) => agent.id === id)
    if (!current) return false
    const name = patch.name.trim()
    const code = patch.code.trim().toUpperCase()
    if (!name) {
      toast('Agent name is required', undefined, 'warning')
      return false
    }
    if (!code) {
      toast('Agent code is required', undefined, 'warning')
      return false
    }
    if ((state.agents ?? []).some((agent) => agent.id !== id && agent.code.trim().toLowerCase() === code.toLowerCase())) {
      toast('Agent code already exists', code, 'warning')
      return false
    }
    const userId = patch.userId?.trim() || undefined
    if (userId) {
      const user = state.users.find((item) => item.id === userId)
      if (!user) {
        toast('User not found', undefined, 'warning')
        return false
      }
      if ((state.agents ?? []).some((agent) => agent.id !== id && agent.userId === userId)) {
        toast('User already linked to an agent', user.name, 'warning')
        return false
      }
    }
    const next: Agent = {
      ...current,
      name,
      code,
      userId,
      bankName: patch.bankName?.trim() ?? '',
      accountHolder: patch.accountHolder?.trim() ?? '',
      bankAccount: patch.bankAccount?.trim() ?? '',
      warehouseId: current.warehouseId,
      updatedAt: nowIso(),
    }
    if (identityApiUrl()) {
      queuePartyWrite('agents.update', {
        id,
        name: next.name,
        code: next.code,
        userId: next.userId ?? '',
        bankName: next.bankName,
        accountHolder: next.accountHolder,
        bankAccount: next.bankAccount,
      })
      return true
    }
    setData({
      agents: (state.agents ?? []).map((agent) => (agent.id === id ? next : agent)),
      warehouses: state.warehouses.map((warehouse) =>
        warehouse.id === current.warehouseId ? { ...warehouse, name: agentLinkedWarehouseName(name) } : warehouse,
      ),
    })
    toast('Agent updated', next.name)
    return true
  },

  setAgentStatus(id: string, status: AgentStatus) {
    if (!hasPermission(state, 'agent.manage')) {
      toast('Permission denied', 'You cannot manage agents.', 'danger')
      return false
    }
    const current = (state.agents ?? []).find((agent) => agent.id === id)
    if (!current) return false
    if (current.status === status) return true
    if (identityApiUrl()) {
      queuePartyWrite('agents.setStatus', { id, status, name: current.name })
      return true
    }
    setData({
      agents: (state.agents ?? []).map((agent) =>
        agent.id === id ? { ...agent, status, updatedAt: nowIso() } : agent,
      ),
    })
    toast(status === 'inactive' ? 'Agent deactivated' : 'Agent activated', current.name)
    return true
  },

  createUser(input: { name: string; email: string; roleId: string; departmentId: string; status?: UserStatus }) {
    const actor = currentUser(state)
    if (!canCreateUser(state, actor)) {
      toast('Permission denied', 'You cannot add users.', 'danger')
      return null
    }
    const name = input.name.trim()
    const email = input.email.trim().toLowerCase()
    if (!name || !email) {
      toast('Name and email are required', undefined, 'warning')
      return null
    }
    const role = roleById(state, input.roleId)
    if (!role || !canAssignRole(state, actor, role)) {
      toast('Permission denied', 'You cannot assign that role.', 'danger')
      return null
    }
    const department = state.departments.find((item) => item.id === input.departmentId && item.status === 'active')
    if (!department) {
      toast('Department is required', 'Choose an active department.', 'warning')
      return null
    }
    if (state.users.some((item) => item.email.trim().toLowerCase() === email)) {
      toast('Email already in use', email, 'warning')
      return null
    }
    const stamp = nowIso()
    const user: User = {
      id: uid('usr'),
      name,
      email,
      roleId: role.id,
      role: role.legacyRole,
      departmentId: department.id,
      status: input.status ?? 'active',
      lastLogin: 'Never',
      createdAt: stamp,
      updatedAt: stamp,
    }
    const log = makeAudit({
      action: 'user_created',
      userId: user.id,
      userName: user.name,
      field: 'user',
      newValue: `${user.name} · ${role.name} · ${department.name} · ${user.status}`,
      changedBy: actor.name,
    })
    setData({ users: [user, ...state.users], userAuditLogs: [log, ...(state.userAuditLogs ?? [])] })
    queueIdentityWrite('users.create', {
      id: user.id,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      departmentId: user.departmentId,
      status: user.status,
    })
    toast('User created', user.name)
    return user
  },

  updateUser(id: string, patch: { name?: string; email?: string; roleId?: string; departmentId?: string; status?: UserStatus }) {
    const actor = currentUser(state)
    const target = state.users.find((item) => item.id === id)
    if (!target) return false
    if (target.status === 'pending' || target.status === 'rejected') {
      toast('Pending registrations must be approved or rejected.', undefined, 'warning')
      return false
    }
    if (!canEditUserRecord(state, actor) && patch.status === undefined) {
      toast('Permission denied', 'You cannot edit users.', 'danger')
      return false
    }
    const nextName = patch.name?.trim() ?? target.name
    const nextEmail = (patch.email ?? target.email).trim().toLowerCase()
    const nextRoleId = patch.roleId ?? target.roleId
    const nextDepartmentId = patch.departmentId ?? target.departmentId
    const nextStatus = patch.status ?? target.status
    if (!nextName || !nextEmail) {
      toast('Name and email are required', undefined, 'warning')
      return false
    }
    if (state.users.some((item) => item.id !== id && item.email.trim().toLowerCase() === nextEmail)) {
      toast('Email already in use', nextEmail, 'warning')
      return false
    }
    const nextRole = roleById(state, nextRoleId)
    if (nextRoleId !== target.roleId && !canChangeUserRole(state, actor, target, nextRole)) {
      toast('Permission denied', 'You cannot change that user\'s role.', 'danger')
      return false
    }
    if (nextRoleId === target.roleId && !nextRole) {
      toast('Role not found', undefined, 'danger')
      return false
    }
    const nextDepartment = state.departments.find((item) => item.id === nextDepartmentId)
    if (!nextDepartment || (nextDepartment.status !== 'active' && nextDepartmentId !== target.departmentId)) {
      toast('Department is required', 'Choose an active department.', 'warning')
      return false
    }
    if (nextStatus !== target.status && nextStatus === 'inactive' && !canDeactivateUser(state, actor, target)) {
      toast('Permission denied', 'You cannot deactivate this user.', 'danger')
      return false
    }
    if (nextStatus === 'inactive' && isOwnerUser(state, target) && !isOwnerUser(state, actor)) {
      toast('Permission denied', 'Admin cannot deactivate Owner.', 'danger')
      return false
    }
    if (!canEditUserRecord(state, actor) && nextStatus === target.status) {
      toast('Permission denied', 'You cannot edit users.', 'danger')
      return false
    }
    const stamp = nowIso()
    const logs: UserAuditLog[] = []
    const push = (action: UserAuditAction, field: string, oldValue: string, newValue: string) => {
      logs.push(makeAudit({ action, userId: target.id, userName: nextName, field, oldValue, newValue, changedBy: actor.name }))
    }
    if (nextRoleId !== target.roleId) push('role_changed', 'role', roleName(state, target.roleId), nextRole!.name)
    if (nextDepartmentId !== target.departmentId) {
      const oldDept = state.departments.find((item) => item.id === target.departmentId)?.name ?? target.departmentId
      push('department_changed', 'department', oldDept, nextDepartment.name)
    }
    if (nextStatus !== target.status) push(nextStatus === 'inactive' ? 'user_deactivated' : 'user_reactivated', 'status', target.status, nextStatus)
    if (nextName !== target.name) push('user_updated', 'name', target.name, nextName)
    if (nextEmail !== target.email) push('user_updated', 'email', target.email, nextEmail)
    if (!logs.length) return true
    setData({
      users: state.users.map((item) =>
        item.id === id
          ? {
              ...item,
              name: nextName,
              email: nextEmail,
              roleId: nextRole!.id,
              role: nextRole!.legacyRole,
              departmentId: nextDepartment.id,
              status: nextStatus,
              updatedAt: stamp,
            }
          : item,
      ),
      userAuditLogs: [...logs, ...(state.userAuditLogs ?? [])],
    })
    queueIdentityWrite('users.update', {
      id,
      patch: {
        name: nextName,
        email: nextEmail,
        roleId: nextRoleId,
        departmentId: nextDepartmentId,
        status: nextStatus,
      },
    })
    toast('User updated', nextName)
    return true
  },

  revokeUserSessions(userId: string) {
    const actor = currentUser(state)
    if (!isOwnerUser(state, actor)) {
      toast('Permission denied', 'Only the Owner can revoke user sessions.', 'danger')
      return false
    }
    const target = state.users.find((item) => item.id === userId)
    if (!target) return false
    if (identityApiUrl()) {
      void postIdentityAction('auth.revokeUserSessions', { userId: target.id })
        .then((result) => {
          if (!result.ok) {
            toast('Could not revoke sessions', result.error?.message || 'The server rejected the request.', 'danger')
            return
          }
          toast('Sessions revoked', target.name)
        })
        .catch(() => {
          toast('Could not revoke sessions', 'Could not reach the server.', 'danger')
        })
    } else {
      toast('Sessions revoked', target.name)
    }
    return true
  },

  approvePendingUser(id: string, input: { roleId: string; departmentId: string }) {
    const actor = currentUser(state)
    if (!canApproveRegistrations(state, actor)) {
      toast('Permission denied', 'Only the Owner can approve registrations.', 'danger')
      return false
    }
    const target = state.users.find((item) => item.id === id)
    if (!target || target.status !== 'pending') {
      toast('That registration is not pending', undefined, 'warning')
      return false
    }
    const role = roleById(state, input.roleId)
    if (!role || role.status !== 'active' || isOwnerRole(role)) {
      toast('Choose an existing non-Owner role', undefined, 'warning')
      return false
    }
    const department = state.departments.find((item) => item.id === input.departmentId && item.status === 'active')
    if (!department) {
      toast('Department is required', 'Choose an active department.', 'warning')
      return false
    }
    const stamp = nowIso()
    setData({
      users: state.users.map((item) =>
        item.id === id
          ? {
              ...item,
              roleId: role.id,
              role: role.legacyRole,
              departmentId: department.id,
              status: 'active',
              updatedAt: stamp,
            }
          : item,
      ),
      userAuditLogs: [
        makeAudit({
          action: 'user_approved',
          userId: target.id,
          userName: target.name,
          field: 'status',
          oldValue: 'pending',
          newValue: 'active',
          changedBy: actor.name,
        }),
        ...(state.userAuditLogs ?? []),
      ],
    })
    queueIdentityWrite('users.approve', { id, roleId: role.id, departmentId: department.id })
    toast('Registration approved', 'A generated password was emailed. It is not shown here.')
    return true
  },

  rejectPendingUser(id: string) {
    const actor = currentUser(state)
    if (!canApproveRegistrations(state, actor)) {
      toast('Permission denied', 'Only the Owner can reject registrations.', 'danger')
      return false
    }
    const target = state.users.find((item) => item.id === id)
    if (!target || target.status !== 'pending') {
      toast('That registration is not pending', undefined, 'warning')
      return false
    }
    const stamp = nowIso()
    setData({
      users: state.users.map((item) => (item.id === id ? { ...item, status: 'rejected' as const, updatedAt: stamp } : item)),
      userAuditLogs: [
        makeAudit({
          action: 'user_rejected',
          userId: target.id,
          userName: target.name,
          field: 'status',
          oldValue: 'pending',
          newValue: 'rejected',
          changedBy: actor.name,
        }),
        ...(state.userAuditLogs ?? []),
      ],
    })
    queueIdentityWrite('users.reject', { id })
    toast('Registration rejected', target.name)
    return true
  },

  createRole(input: { name: string; description: string; status?: RoleStatus }) {
    const actor = currentUser(state)
    if (!canCreateRole(state, actor)) {
      toast('Permission denied', 'You cannot create roles.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Role name is required', undefined, 'warning')
      return null
    }
    if (!uniqueRoleName(name)) {
      toast('Role name already exists', 'Choose a unique role name.', 'warning')
      return null
    }
    const stamp = nowIso()
    const role: Role = {
      id: uid('role'),
      name,
      description: input.description.trim(),
      status: input.status ?? 'active',
      protected: false,
      legacyRole: 'staff',
      createdAt: stamp,
      updatedAt: stamp,
    }
    const log = makeAudit({
      action: 'role_created',
      userId: role.id,
      userName: role.name,
      field: 'role',
      newValue: `${role.name} · ${role.status}`,
      changedBy: actor.name,
    })
    setData({
      roles: [...state.roles, role],
      settings: {
        ...state.settings,
        roleMatrix: { ...state.settings.roleMatrix, [role.id]: emptyPermissions() },
      },
      userAuditLogs: [log, ...(state.userAuditLogs ?? [])],
    })
    queueIdentityWrite('roles.create', {
      id: role.id,
      name: role.name,
      description: role.description,
      status: role.status,
    })
    toast('Role created', role.name)
    return role
  },

  updateRole(id: string, patch: { name?: string; description?: string }) {
    const actor = currentUser(state)
    const role = roleById(state, id)
    if (!role) return false
    if (!canEditRoleRecord(state, actor)) {
      toast('Permission denied', 'You cannot edit roles.', 'danger')
      return false
    }
    if (isOwnerRole(role) && patch.name !== undefined && patch.name.trim() !== role.name) {
      toast('Permission denied', 'The Owner role cannot be renamed.', 'danger')
      return false
    }
    if (patch.name !== undefined && !canRenameRole(state, actor, role) && patch.name.trim() !== role.name) {
      toast('Permission denied', 'You cannot rename this role.', 'danger')
      return false
    }
    const nextName = (patch.name ?? role.name).trim()
    const nextDescription = patch.description !== undefined ? patch.description.trim() : role.description
    if (!nextName) {
      toast('Role name is required', undefined, 'warning')
      return false
    }
    if (!uniqueRoleName(nextName, role.id)) {
      toast('Role name already exists', 'Choose a unique role name.', 'warning')
      return false
    }
    const stamp = nowIso()
    const logs: UserAuditLog[] = []
    if (nextName !== role.name) {
      logs.push(makeAudit({ action: 'role_renamed', userId: role.id, userName: nextName, field: 'name', oldValue: role.name, newValue: nextName, changedBy: actor.name }))
    }
    if (nextDescription !== role.description) {
      logs.push(makeAudit({ action: 'role_updated', userId: role.id, userName: nextName, field: 'description', oldValue: role.description, newValue: nextDescription, changedBy: actor.name }))
    }
    if (!logs.length) return true
    setData({
      roles: state.roles.map((item) => (item.id === id ? { ...item, name: nextName, description: nextDescription, updatedAt: stamp } : item)),
      userAuditLogs: [...logs, ...(state.userAuditLogs ?? [])],
    })
    queueIdentityWrite('roles.update', { id, patch: { name: nextName, description: nextDescription } })
    toast('Role updated', nextName)
    return true
  },

  setRoleStatus(id: string, status: RoleStatus) {
    const actor = currentUser(state)
    const role = roleById(state, id)
    if (!role) return false
    if (!canDeactivateRole(state, actor, role) && status === 'inactive') {
      toast('Permission denied', 'You cannot deactivate this role.', 'danger')
      return false
    }
    if (!canEditRoleRecord(state, actor) && status === 'active') {
      toast('Permission denied', 'You cannot reactivate this role.', 'danger')
      return false
    }
    if (isOwnerRole(role) && status === 'inactive') {
      toast('Permission denied', 'The Owner role cannot be deactivated.', 'danger')
      return false
    }
    if (role.status === status) return true
    const stamp = nowIso()
    const assigned = state.users.filter((user) => user.roleId === role.id).length
    const log = makeAudit({
      action: status === 'inactive' ? 'role_deactivated' : 'role_reactivated',
      userId: role.id,
      userName: role.name,
      field: 'status',
      oldValue: role.status,
      newValue: status,
      changedBy: actor.name,
    })
    setData({
      roles: state.roles.map((item) => (item.id === id ? { ...item, status, updatedAt: stamp } : item)),
      userAuditLogs: [log, ...(state.userAuditLogs ?? [])],
    })
    queueIdentityWrite('roles.setStatus', { id, status })
    toast(status === 'inactive' ? 'Role deactivated' : 'Role reactivated', assigned ? `${assigned} user(s) still reference this role.` : role.name)
    return true
  },

  saveRolePermissions(roleId: string, permissions: RolePermissions) {
    const actor = currentUser(state)
    if (!canManagePermissions(state, actor)) {
      toast('Permission denied', 'You cannot manage role permissions.', 'danger')
      return false
    }
    const role = roleById(state, roleId)
    if (!role) return false
    if (isOwnerRole(role)) {
      toast('Permission denied', 'Owner always has full access. Permissions cannot be reduced.', 'danger')
      return false
    }
    const previous = normalizePermissions(state.settings.roleMatrix[roleId] ?? defaultPermissionsForLegacy(role.legacyRole))
    const next = normalizePermissions(permissions)
    const logs: UserAuditLog[] = []
    ;(Object.keys(next) as PermissionKey[]).forEach((key) => {
      if (previous[key] === next[key]) return
      logs.push(
        makeAudit({
          action: 'role_permissions_changed',
          userId: role.id,
          userName: role.name,
          field: key,
          oldValue: previous[key] ? 'ON' : 'OFF',
          newValue: next[key] ? 'ON' : 'OFF',
          changedBy: actor.name,
        }),
      )
    })
    if (!logs.length) return true
    setData({
      settings: { ...state.settings, roleMatrix: { ...state.settings.roleMatrix, [roleId]: next } },
      userAuditLogs: [...logs, ...(state.userAuditLogs ?? [])],
    })
    queueIdentityWrite('roles.savePermissions', { roleId, permissions: next })
    toast('Permissions saved', role.name)
    return true
  },

  updateRoleMatrix(matrix: Settings['roleMatrix']) {
    const actor = currentUser(state)
    if (!canManagePermissions(state, actor)) {
      toast('Permission denied', 'You cannot manage role permissions.', 'danger')
      return
    }
    const logs: UserAuditLog[] = []
    const nextMatrix = { ...state.settings.roleMatrix }
    for (const role of state.roles) {
      if (isOwnerRole(role)) {
        nextMatrix[role.id] = normalizePermissions(state.settings.roleMatrix[role.id] ?? defaultPermissionsForLegacy('owner'))
        continue
      }
      const previous = normalizePermissions(state.settings.roleMatrix[role.id])
      const next = normalizePermissions(matrix[role.id])
      nextMatrix[role.id] = next
      ;(Object.keys(next) as PermissionKey[]).forEach((key) => {
        if (previous[key] === next[key]) return
        logs.push(
          makeAudit({
            action: 'role_permissions_changed',
            userId: role.id,
            userName: role.name,
            field: key,
            oldValue: previous[key] ? 'ON' : 'OFF',
            newValue: next[key] ? 'ON' : 'OFF',
            changedBy: actor.name,
          }),
        )
      })
    }
    setData({
      settings: { ...state.settings, roleMatrix: nextMatrix },
      userAuditLogs: logs.length ? [...logs, ...(state.userAuditLogs ?? [])] : state.userAuditLogs,
    })
    if (logs.length) toast('Permission matrix updated')
    queueIdentityWrite('roles.updateMatrix', { matrix: nextMatrix })
  },

  updateSettings(patch: Partial<Settings>) {
    setData({ settings: { ...state.settings, ...patch } })
    queueSettingsPatch(patch)
  },

  createQuotation(input: QuotationInput) {
    if (!hasPermission(state, 'sales.quotation.create')) {
      toast('Permission denied', 'You cannot create quotations.', 'danger')
      return null
    }
    const customer = state.customers.find((item) => item.id === input.customerId)
    if (!customer) {
      toast('Select a customer', undefined, 'warning')
      return null
    }
    const items = buildDocumentLines(state, input.items)
    if (!items.length) {
      toast('Add at least one item', undefined, 'warning')
      return null
    }
    const linked = currentLinkedAgent(state)
    const agentId = input.agentId ?? linked?.id
    const shipping = round2(Math.max(0, Number(input.shipping ?? 0)))
    if (agentId) {
      const agent = (state.agents ?? []).find((item) => item.id === agentId)
      if (!agent) {
        toast('Unable to save quotation.', undefined, 'danger')
        return null
      }
      if (linked && linked.id !== agentId) {
        toast('Permission denied', 'You can only quote from your own Agent stock.', 'danger')
        return null
      }
      const blocked = validateAgentDocumentLines(items, agent.warehouseId)
      if (blocked) return null
    } else {
      for (const line of items) {
        const product = productById(line.productId)
        if (product && !productIsSellable(product)) {
          toast('This item is not sellable.', product.name, 'warning')
          return null
        }
      }
    }
    const date = input.date ?? nowIso()
    const totals = totalsFromLines(items, input.discount ?? 0, input.tax ?? 0, shipping)
    const quotation: Quotation = {
      id: uid('qt'),
      quotationNo: nextDatedDocNo((state.quotations ?? []).map((row) => row.quotationNo), 'QT-', date),
      date,
      validUntil: input.validUntil ?? defaultDueDate(date, 14),
      customerId: customer.id,
      salesperson: input.salesperson ?? currentUser(state).name,
      reference: input.reference?.trim() ?? '',
      notes: input.notes?.trim() ?? '',
      terms: input.terms?.trim() || state.settings.documentTerms,
      items,
      ...totals,
      status: input.status ?? 'draft',
      agentId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    setData({
      quotations: [quotation, ...(state.quotations ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'quotation_created',
          documentType: 'quotation',
          documentId: quotation.id,
          documentNo: quotation.quotationNo,
          newValue: `${customer.name} · ${quotation.total}`,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('quotations.create', {
        clientId: quotation.id,
        customerId: quotation.customerId,
        date: quotation.date,
        validUntil: quotation.validUntil,
        salesperson: quotation.salesperson,
        reference: quotation.reference,
        notes: quotation.notes,
        terms: quotation.terms,
        items: input.items,
        discount: input.discount ?? 0,
        tax: input.tax ?? 0,
        shipping,
        agentId: agentId ?? '',
        status: quotation.status,
      })
    } else {
      toast('Quotation created', quotation.quotationNo)
    }
    return quotation
  },

  updateQuotation(id: string, input: QuotationInput) {
    if (!hasPermission(state, 'sales.quotation.edit')) {
      toast('Permission denied', 'You cannot edit quotations.', 'danger')
      return false
    }
    const current = (state.quotations ?? []).find((item) => item.id === id)
    if (!current) return false
    if (linkedAgentDenied(current.agentId)) return false
    if (current.status === 'cancelled' || current.convertedSaleId) {
      toast('This quotation cannot be edited', undefined, 'warning')
      return false
    }
    const items = buildDocumentLines(state, input.items)
    if (!items.length) {
      toast('Add at least one item', undefined, 'warning')
      return false
    }
    const shipping = round2(Math.max(0, Number(input.shipping ?? current.shipping ?? 0)))
    const agentId = input.agentId ?? current.agentId
    if (agentId) {
      const agent = (state.agents ?? []).find((item) => item.id === agentId)
      if (!agent) return false
      const linked = currentLinkedAgent(state)
      if (linked && linked.id !== agentId) {
        toast('Permission denied', 'You can only quote from your own Agent stock.', 'danger')
        return false
      }
      if (validateAgentDocumentLines(items, agent.warehouseId)) return false
    } else {
      for (const line of items) {
        const product = productById(line.productId)
        if (product && !productIsSellable(product)) {
          toast('This item is not sellable.', product.name, 'warning')
          return false
        }
      }
    }
    const totals = totalsFromLines(items, input.discount ?? 0, input.tax ?? 0, shipping)
    setData({
      quotations: state.quotations.map((item) =>
        item.id === id
          ? {
              ...item,
              customerId: input.customerId || item.customerId,
              validUntil: input.validUntil ?? item.validUntil,
              salesperson: input.salesperson ?? item.salesperson,
              reference: input.reference ?? item.reference,
              notes: input.notes ?? item.notes,
              terms: input.terms ?? item.terms,
              items,
              ...totals,
              agentId,
              updatedAt: nowIso(),
            }
          : item,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'quotation_edited',
          documentType: 'quotation',
          documentId: current.id,
          documentNo: current.quotationNo,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('quotations.update', {
        id,
        customerId: input.customerId,
        validUntil: input.validUntil,
        salesperson: input.salesperson,
        reference: input.reference,
        notes: input.notes,
        terms: input.terms,
        items: input.items,
        discount: input.discount ?? 0,
        tax: input.tax ?? 0,
        shipping,
        agentId: agentId ?? '',
      })
    } else {
      toast('Quotation updated', current.quotationNo)
    }
    return true
  },

  setQuotationStatus(id: string, status: QuotationStatus) {
    const current = (state.quotations ?? []).find((item) => item.id === id)
    if (!current) return false
    if (linkedAgentDenied(current.agentId)) return false
    if (status === 'sent' && !hasPermission(state, 'sales.quotation.issue')) {
      toast('Permission denied', 'You cannot issue quotations.', 'danger')
      return false
    }
    if (status === 'cancelled' && !hasPermission(state, 'sales.quotation.cancel')) {
      toast('Permission denied', 'You cannot cancel quotations.', 'danger')
      return false
    }
    if (status !== 'sent' && status !== 'cancelled' && !hasPermission(state, 'sales.quotation.edit') && !hasPermission(state, 'sales.quotation.issue')) {
      toast('Permission denied', 'You cannot update this quotation.', 'danger')
      return false
    }
    const action: DocumentAuditAction =
      status === 'sent' ? 'quotation_issued' : status === 'cancelled' ? 'quotation_cancelled' : 'quotation_edited'
    setData({
      quotations: state.quotations.map((item) => (item.id === id ? { ...item, status, updatedAt: nowIso() } : item)),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action,
          documentType: 'quotation',
          documentId: current.id,
          documentNo: current.quotationNo,
          field: 'status',
          oldValue: current.status,
          newValue: status,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('quotations.setStatus', { id, status })
    } else {
      toast('Quotation updated', `${current.quotationNo} · ${status}`)
    }
    return true
  },

  convertQuotationToInvoice(id: string) {
    if (!hasPermission(state, 'sales.invoice.create') && !hasPermission(state, 'sales.create')) {
      toast('Permission denied', 'You cannot convert this quotation to an invoice.', 'danger')
      return null
    }
    const quotation = (state.quotations ?? []).find((item) => item.id === id)
    if (!quotation) return null
    if (linkedAgentDenied(quotation.agentId)) return null
    if (quotation.convertedSaleId) {
      toast('Already converted', quotation.convertedInvoiceNo, 'info')
      return state.sales.find((item) => item.id === quotation.convertedSaleId) ?? null
    }
    if (quotation.status === 'cancelled') {
      toast('Cancelled quotations cannot be converted', undefined, 'warning')
      return null
    }
    if (quotation.agentId) {
      const agent = (state.agents ?? []).find((item) => item.id === quotation.agentId)
      if (!agent) {
        toast('Unable to convert quotation.', undefined, 'danger')
        return null
      }
      const sale = this.createAgentSale({
        agentId: agent.id,
        items: quotation.items.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          sellingPrice: line.price,
        })),
        delivery: quotation.shipping ?? 0,
        customerId: quotation.customerId,
        notes: quotation.notes,
        quotationId: quotation.id,
        quotationNo: quotation.quotationNo,
        paidAmount: 0,
      })
      if (!sale) return null
      setData({
        quotations: state.quotations.map((item) =>
          item.id === id
            ? {
                ...item,
                status: 'accepted' as const,
                convertedSaleId: sale.id,
                convertedInvoiceNo: sale.invoiceNo,
                updatedAt: nowIso(),
              }
            : item,
        ),
        documentAuditLogs: pushDocAudit(
          makeDocAudit({
            action: 'quotation_converted',
            documentType: 'quotation',
            documentId: quotation.id,
            documentNo: quotation.quotationNo,
            newValue: sale.invoiceNo,
          }),
        ),
      })
      toast('Quotation converted', sale.invoiceNo)
      return sale
    }
    salesQueuePaused = true
    let sale: Sale | null = null
    try {
      sale = this.createSale({
        customerId: quotation.customerId,
        warehouseId: state.settings.defaultWarehouseId,
        salesperson: quotation.salesperson,
        items: quotation.items.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          price: line.price,
          discount: line.discount,
          description: line.description,
        })),
        discount: quotation.discount,
        tax: quotation.tax,
        shipping: quotation.shipping ?? 0,
        paidAmount: 0,
        notes: quotation.notes,
        reference: quotation.reference,
        datedInvoiceNo: true,
        quotationId: quotation.id,
        quotationNo: quotation.quotationNo,
        dueDate: defaultDueDate(nowIso(), 7),
        paymentTerms: state.settings.paymentTerms,
      })
    } finally {
      salesQueuePaused = false
    }
    if (!sale) return null
    setData({
      quotations: state.quotations.map((item) =>
        item.id === id
          ? { ...item, status: 'accepted', convertedSaleId: sale.id, convertedInvoiceNo: sale.invoiceNo, updatedAt: nowIso() }
          : item,
      ),
      documentAuditLogs: [
        makeDocAudit({
          action: 'quotation_converted',
          documentType: 'quotation',
          documentId: quotation.id,
          documentNo: quotation.quotationNo,
          oldValue: quotation.quotationNo,
          newValue: sale.invoiceNo,
        }),
        makeDocAudit({
          action: 'invoice_created',
          documentType: 'invoice',
          documentId: sale.id,
          documentNo: sale.invoiceNo,
          newValue: `From ${quotation.quotationNo}`,
        }),
        ...(state.documentAuditLogs ?? []),
      ],
    })
    if (identityApiUrl()) {
      if (!beginSalesPost()) return sale
      queueSalesWrite('quotations.convert', { id, clientSaleId: sale.id }, crypto.randomUUID())
    } else {
      toast('Converted to invoice', sale.invoiceNo)
    }
    return sale
  },

  createDeliveryOrder(input: DeliveryOrderInput) {
    if (!hasPermission(state, 'sales.delivery.create')) {
      toast('Permission denied', 'You cannot create delivery orders.', 'danger')
      return null
    }
    const customer = state.customers.find((item) => item.id === input.customerId)
    if (!customer) {
      toast('Select a customer', undefined, 'warning')
      return null
    }
    const sale = input.saleId ? state.sales.find((item) => item.id === input.saleId) : undefined
    const quotation = input.quotationId ? (state.quotations ?? []).find((item) => item.id === input.quotationId) : undefined
    const items = (input.items.length
      ? input.items
      : sale
        ? sale.items.map((line) => {
            const product = state.products.find((row) => row.id === line.productId)
            return {
              productId: line.productId,
              description: line.description || product?.name,
              qty: line.qty,
              unit: product?.unit,
            }
          })
        : []
    ).filter((line) => line.qty > 0 && line.productId)
    if (!items.length) {
      toast('Add at least one item', undefined, 'warning')
      return null
    }
    const date = input.date ?? nowIso()
    const order: DeliveryOrder = {
      id: uid('do'),
      doNo: nextDatedDocNo((state.deliveryOrders ?? []).map((row) => row.doNo), 'DO-', date),
      date,
      customerId: customer.id,
      deliveryAddress: input.deliveryAddress?.trim() || customer.address || state.settings.address,
      contactPerson: input.contactPerson?.trim() || customer.name,
      contactNumber: input.contactNumber?.trim() || customer.phone,
      saleId: sale?.id,
      invoiceNo: sale?.invoiceNo,
      quotationId: quotation?.id ?? sale?.quotationId,
      quotationNo: quotation?.quotationNo ?? sale?.quotationNo,
      transport: input.transport?.trim() ?? '',
      preparedBy: input.preparedBy?.trim() || currentUser(state).name,
      notes: input.notes?.trim() ?? '',
      items: items.map((line) => ({
        productId: line.productId,
        description: line.description?.trim() || state.products.find((product) => product.id === line.productId)?.name || 'Item',
        qty: line.qty,
        unit: line.unit || state.products.find((product) => product.id === line.productId)?.unit || 'pcs',
      })),
      status: input.status ?? 'draft',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    setData({
      deliveryOrders: [order, ...(state.deliveryOrders ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'delivery_created',
          documentType: 'delivery',
          documentId: order.id,
          documentNo: order.doNo,
          newValue: order.invoiceNo || customer.name,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('deliveries.create', {
        clientId: order.id,
        customerId: order.customerId,
        date: order.date,
        deliveryAddress: order.deliveryAddress,
        contactPerson: order.contactPerson,
        contactNumber: order.contactNumber,
        saleId: order.saleId,
        quotationId: order.quotationId,
        transport: order.transport,
        preparedBy: order.preparedBy,
        notes: order.notes,
        items: order.items,
        status: order.status,
      })
    } else {
      toast('Delivery order created', order.doNo)
    }
    return order
  },

  updateDeliveryOrder(id: string, input: Partial<DeliveryOrderInput>) {
    if (!hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot edit delivery orders.', 'danger')
      return false
    }
    const current = (state.deliveryOrders ?? []).find((item) => item.id === id)
    if (!current || current.status === 'cancelled' || current.status === 'delivered') {
      toast('This delivery order cannot be edited', undefined, 'warning')
      return false
    }
    const items = input.items
      ? input.items
          .filter((line) => line.qty > 0 && line.productId)
          .map((line) => ({
            productId: line.productId,
            description: line.description?.trim() || state.products.find((product) => product.id === line.productId)?.name || 'Item',
            qty: line.qty,
            unit: line.unit || state.products.find((product) => product.id === line.productId)?.unit || 'pcs',
          }))
      : current.items
    setData({
      deliveryOrders: state.deliveryOrders.map((item) =>
        item.id === id
          ? {
              ...item,
              deliveryAddress: input.deliveryAddress ?? item.deliveryAddress,
              contactPerson: input.contactPerson ?? item.contactPerson,
              contactNumber: input.contactNumber ?? item.contactNumber,
              transport: input.transport ?? item.transport,
              notes: input.notes ?? item.notes,
              items,
              updatedAt: nowIso(),
            }
          : item,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'delivery_edited',
          documentType: 'delivery',
          documentId: current.id,
          documentNo: current.doNo,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('deliveries.update', {
        id,
        deliveryAddress: input.deliveryAddress,
        contactPerson: input.contactPerson,
        contactNumber: input.contactNumber,
        transport: input.transport,
        notes: input.notes,
        items: input.items,
      })
    } else {
      toast('Delivery order updated', current.doNo)
    }
    return true
  },

  setDeliveryOrderStatus(id: string, status: DeliveryOrderStatus) {
    const current = (state.deliveryOrders ?? []).find((item) => item.id === id)
    if (!current) return false
    if (status === 'issued' && !hasPermission(state, 'sales.delivery.issue')) {
      toast('Permission denied', 'You cannot issue delivery orders.', 'danger')
      return false
    }
    if (status === 'cancelled' && !hasPermission(state, 'sales.delivery.cancel')) {
      toast('Permission denied', 'You cannot cancel delivery orders.', 'danger')
      return false
    }
    if (status === 'delivered' && !hasPermission(state, 'sales.delivery.issue') && !hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot mark this delivery order delivered.', 'danger')
      return false
    }
    const action: DocumentAuditAction =
      status === 'issued' ? 'delivery_issued' : status === 'cancelled' ? 'delivery_cancelled' : status === 'delivered' ? 'delivery_delivered' : 'delivery_edited'
    setData({
      deliveryOrders: state.deliveryOrders.map((item) => (item.id === id ? { ...item, status, updatedAt: nowIso() } : item)),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action,
          documentType: 'delivery',
          documentId: current.id,
          documentNo: current.doNo,
          field: 'status',
          oldValue: current.status,
          newValue: status,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesWrite('deliveries.setStatus', { id, status })
    } else {
      toast('Delivery order updated', `${current.doNo} · ${status}`)
    }
    return true
  },

  recordDocumentPrint(type: 'quotation' | 'invoice' | 'delivery', id: string) {
    const key =
      type === 'quotation' ? 'sales.quotation.print' : type === 'invoice' ? 'sales.invoice.print' : 'sales.delivery.print'
    if (!hasPermission(state, key)) {
      toast('Permission denied', 'You cannot print this document.', 'danger')
      return false
    }
    const row =
      type === 'quotation'
        ? (state.quotations ?? []).find((item) => item.id === id)
        : type === 'invoice'
          ? state.sales.find((item) => item.id === id)
          : (state.deliveryOrders ?? []).find((item) => item.id === id)
    if (!row) return false
    const documentNo = ('doNo' in row ? row.doNo : 'quotationNo' in row ? row.quotationNo : row.invoiceNo) || id
    const action: DocumentAuditAction = type === 'quotation' ? 'quotation_printed' : type === 'invoice' ? 'invoice_printed' : 'delivery_printed'
    setData({
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action,
          documentType: type,
          documentId: id,
          documentNo,
        }),
      ),
    })
    if (identityApiUrl()) queueSalesWrite('documents.recordPrint', { type, id })
    return true
  },

  createSale(input: SaleInput) {
    const items = makeLines(input.items).filter((item) => item.qty > 0)
    if (!items.length) {
      toast('Cart is empty', 'Add at least one product.', 'warning')
      return null
    }
    const warehouseId = input.warehouseId
    if (isAgentWarehouseId(state.warehouses, warehouseId)) {
      toast('Use Agent POS', 'Agent stock sales must use the Agent sale flow.', 'warning')
      return null
    }
    for (const item of items) {
      const product = productById(item.productId)
      if (product && !productIsSellable(product)) {
        toast('This item is not sellable.', product.name, 'warning')
        return null
      }
    }
    for (const item of items) {
      const product = productById(item.productId)
      const inactive = inactiveSalesComponent(product, state.products)
      if (inactive) {
        toast('Sale blocked', `${inactive} is inactive.`, 'danger')
        return null
      }
    }
    const postedItems = items.map((item) => {
      const product = productById(item.productId)
      if (!product || !salesComponentsOf(product).length) return item
      return {
        ...item,
        salesComponentsSnapshot: salesComponentSnapshot(product, state.products, item.qty),
      }
    })
    const usesComponents = postedItems.some((item) => item.salesComponentsSnapshot?.length)
    if (!state.settings.allowNegativeStock) {
      if (!usesComponents) {
        for (const item of postedItems) {
          const available = getQty(item.productId, warehouseId)
          if (item.qty > available) {
            const product = productById(item.productId)
            toast('Insufficient stock', `${product?.name ?? 'Item'} has ${available} available.`, 'danger')
            return null
          }
        }
      } else {
        const required = new Map<string, number>()
        for (const item of postedItems) {
          const outs = item.salesComponentsSnapshot?.length
            ? item.salesComponentsSnapshot.map((row) => ({ productId: row.productId, qty: row.qty }))
            : [{ productId: item.productId, qty: item.qty }]
          for (const row of outs) {
            required.set(row.productId, round2((required.get(row.productId) ?? 0) + row.qty))
          }
        }
        for (const [productId, qty] of required) {
          const available = getQty(productId, warehouseId)
          if (qty > available) {
            const product = productById(productId)
            toast('Insufficient stock', `${product?.name ?? 'Item'} has ${available} available. Required: ${qty}.`, 'danger')
            return null
          }
        }
      }
    }
    const subtotal = round2(items.reduce((sum, item) => sum + item.total, 0))
    const discount = input.discount ?? 0
    const tax = input.tax ?? 0
    const shipping = input.shipping ?? 0
    const total = round2(subtotal - discount + tax + shipping)
    const paidAmount = Math.min(input.paidAmount ?? 0, total)
    const balance = round2(total - paidAmount)
    const date = input.date ?? nowIso()
    const invoiceNo = input.datedInvoiceNo
      ? nextDatedDocNo(state.sales.map((s) => s.invoiceNo), 'INV-', date)
      : nextDocNo(state.sales.map((s) => s.invoiceNo), 'INV-')
    const sale = {
      id: uid('sal'),
      invoiceNo,
      date,
      customerId: input.customerId,
      warehouseId,
      salesperson: input.salesperson ?? currentUser(state).name,
      items: postedItems,
      subtotal,
      discount,
      tax,
      shipping,
      total,
      paid: paidAmount,
      balance,
      status: (paidAmount >= total ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid') as SaleStatus,
      paymentMethod: input.paymentMethod,
      notes: input.notes,
      quotationId: input.quotationId,
      quotationNo: input.quotationNo,
      dueDate: input.dueDate,
      paymentTerms: input.paymentTerms ?? state.settings.paymentTerms,
      reference: input.reference,
      pricingMode: input.pricingMode,
    }

    let inventory = state.inventory
    let movements = state.stockMovements
    for (const item of postedItems) {
      const outs = item.salesComponentsSnapshot?.length
        ? item.salesComponentsSnapshot.map((row) => ({ productId: row.productId, qty: row.qty, notes: `Sales component · ${productById(item.productId)?.name ?? item.productId}` }))
        : [{ productId: item.productId, qty: item.qty, notes: undefined as string | undefined }]
      for (const row of outs) {
        if (!(row.qty > 0)) continue
        const applied = addMovement(movements, inventory, {
          date,
          reference: invoiceNo,
          productId: row.productId,
          warehouseId,
          type: 'sale',
          stockIn: 0,
          stockOut: row.qty,
          notes: row.notes,
        })
        inventory = applied.inventory
        movements = applied.movements
      }
    }

    const payments = [...state.payments]
    if (paidAmount > 0 && input.paymentMethod) {
      payments.unshift({
        id: uid('pay'),
        paymentNo: nextDocNo(state.payments.map((p) => p.paymentNo), 'PAY-'),
        date,
        partyType: 'customer',
        partyId: input.customerId,
        invoiceId: sale.id,
        invoiceNo,
        method: input.paymentMethod,
        amount: paidAmount,
        status: 'completed',
      })
    }

    state = { ...state, sales: [sale, ...state.sales], inventory, stockMovements: movements, payments }
    const alerted = new Set<string>()
    for (const item of postedItems) {
      const ids = item.salesComponentsSnapshot?.length
        ? item.salesComponentsSnapshot.map((row) => row.productId)
        : [item.productId]
      for (const productId of ids) {
        if (alerted.has(productId)) continue
        alerted.add(productId)
        const qty = inventory.find((row) => row.productId === productId && row.warehouseId === warehouseId)?.qty ?? 0
        maybeStockAlerts(productId, warehouseId, qty)
      }
    }
    emit()
    if (identityApiUrl() && !salesQueuePaused) {
      if (!beginSalesPost()) return sale
      queueSalesWrite(
        input.pricingMode === 'wholesale' ? 'sales.createWholesale' : 'sales.create',
        {
          clientId: sale.id,
          customerId: input.customerId,
          warehouseId,
          salesperson: sale.salesperson,
          items: postedItems.map((item) => ({
            productId: item.productId,
            qty: item.qty,
            price: item.price,
            discount: item.discount,
            description: item.description,
          })),
          discount,
          tax,
          shipping,
          paymentMethod: input.paymentMethod,
          paidAmount,
          notes: input.notes,
          reference: input.reference,
          date,
          datedInvoiceNo: Boolean(input.datedInvoiceNo),
          quotationId: input.quotationId,
          quotationNo: input.quotationNo,
          dueDate: input.dueDate,
          paymentTerms: sale.paymentTerms,
          pricingMode: input.pricingMode,
        },
        crypto.randomUUID(),
      )
    } else if (!salesQueuePaused) {
      toast('Sale completed', `${invoiceNo} · ${sale.status === 'paid' ? 'Paid' : 'Recorded'}`)
    }
    return sale
  },

  createWholesaleSale(input: {
    customerId: string
    warehouseId?: string
    items: Array<{ productId: string; qty: number; price?: number; discount?: number }>
    paymentMethod?: PaymentMethod
    paidAmount?: number
    notes?: string
  }) {
    if (currentLinkedAgent(state)) {
      toast('Use Agent POS', 'Agent stock sales must use the Agent sale flow.', 'warning')
      return null
    }
    if (!hasPermission(state, 'sales.create') && !hasPermission(state, 'sales.invoice.create')) {
      toast('Permission denied', 'You cannot create invoices.', 'danger')
      return null
    }
    const warehouseId = input.warehouseId || state.settings.defaultWarehouseId
    const items = input.items.map((item) => ({
      productId: item.productId,
      qty: item.qty,
      discount: item.discount,
      price: item.price !== undefined && item.price !== null
        ? item.price
        : resolveWholesaleUnitPrice(state, input.customerId, item.productId),
    }))
    return this.createSale({
      customerId: input.customerId,
      warehouseId,
      items,
      paymentMethod: input.paymentMethod,
      paidAmount: input.paidAmount,
      notes: input.notes,
      pricingMode: 'wholesale',
    })
  },

  voidSale(id: string) {
    const sale = state.sales.find((item) => item.id === id)
    if (!sale || sale.status === 'voided') return
    if (saleIsAgentSale(state, sale)) {
      toast('Agent sales cannot be voided in this version.', undefined, 'warning')
      return
    }
    let inventory = state.inventory
    let movements = state.stockMovements
    for (const item of sale.items) {
      const remainingRatio = item.qty > 0 ? (item.qty - item.returnedQty) / item.qty : 0
      if (!(remainingRatio > 0)) continue
      const restores = item.salesComponentsSnapshot?.length
        ? item.salesComponentsSnapshot.map((row) => ({ productId: row.productId, qty: round2(row.qty * remainingRatio) }))
        : [{ productId: item.productId, qty: round2(item.qty - item.returnedQty) }]
      for (const row of restores) {
        if (!(row.qty > 0)) continue
        const applied = addMovement(movements, inventory, {
          date: nowIso(),
          reference: `${sale.invoiceNo}-VOID`,
          productId: row.productId,
          warehouseId: sale.warehouseId,
          type: 'sales_return',
          stockIn: row.qty,
          stockOut: 0,
          notes: 'Voided sale',
        })
        inventory = applied.inventory
        movements = applied.movements
      }
    }
    setData({
      sales: state.sales.map((item) => (item.id === id ? { ...item, status: 'voided', balance: 0 } : item)),
      inventory,
      stockMovements: movements,
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'invoice_cancelled',
          documentType: 'invoice',
          documentId: sale.id,
          documentNo: sale.invoiceNo,
          field: 'status',
          oldValue: sale.status,
          newValue: 'cancelled',
        }),
      ),
    })
    if (identityApiUrl()) {
      if (!beginSalesPost()) return
      queueSalesWrite('sales.void', { id }, crypto.randomUUID())
    } else {
      toast('Sale voided', sale.invoiceNo, 'warning')
    }
  },

  createPurchase(input: PurchaseInput) {
    const items = makeLines(input.items).filter((item) => item.qty > 0)
    if (!items.length) {
      toast('Add products', 'A purchase needs at least one line.', 'warning')
      return null
    }
    const linkedReceiving = input.receivingId
      ? (state.receivings ?? []).find((row) => row.id === input.receivingId)
      : undefined
    if (input.receivingId && !linkedReceiving) {
      toast('Receiving not found', undefined, 'warning')
      return null
    }
    if (linkedReceiving?.purchaseId) {
      toast('Receiving already linked', linkedReceiving.receivingNo, 'warning')
      return null
    }
    if (linkedReceiving) {
      const mismatch = receivingPurchaseMismatchMessage(linkedReceiving, {
        warehouseId: input.warehouseId,
        items: items.map((item) => ({ productId: item.productId, qty: item.qty, price: 0, discount: 0, total: 0, returnedQty: 0 })),
      })
      if (mismatch) {
        toast('Cannot link purchase', mismatch, 'warning')
        return null
      }
    }
    const allowedInactive = new Set((linkedReceiving?.items ?? []).map((item) => item.productId))
    for (const item of items) {
      const product = productById(item.productId)
      if (!product) {
        toast('Choose a valid product', undefined, 'warning')
        return null
      }
      if (product.status !== 'active' && !allowedInactive.has(product.id)) {
        toast(`${product.name} is inactive and cannot be purchased.`, undefined, 'warning')
        return null
      }
    }
    const subtotal = round2(items.reduce((sum, item) => sum + item.total, 0))
    const discount = input.discount ?? 0
    const tax = input.tax ?? 0
    const shipping = input.shipping ?? 0
    const total = round2(subtotal - discount + tax + shipping)
    const paidAmount = Math.min(input.paidAmount ?? 0, total)
    const purchaseNo = nextDocNo(state.purchases.map((p) => p.purchaseNo), 'PUR-')
    const date = input.date ?? nowIso()
    const status = input.receive ? (paidAmount >= total ? 'paid' : paidAmount > 0 ? 'partial' : 'received') : 'draft'
    const purchase = {
      id: uid('pur'),
      purchaseNo,
      date,
      supplierId: input.supplierId,
      warehouseId: input.warehouseId,
      invoiceNumber: input.invoiceNumber || purchaseNo,
      items,
      subtotal,
      discount,
      tax,
      shipping,
      total,
      paid: paidAmount,
      balance: round2(total - paidAmount),
      status: status as PurchaseStatus,
      notes: input.notes,
      receivingId: linkedReceiving?.id,
    }

    let inventory = state.inventory
    let movements = state.stockMovements
    const skipStock = Boolean(linkedReceiving)
    if (input.receive && !skipStock) {
      for (const item of items) {
        const product = productById(item.productId)
        const stockIn = purchaseQtyToBaseQty(item.qty, product ?? { unit: 'PCS', purchaseUnit: 'PCS', purchaseConversionQty: 1 })
        const applied = addMovement(movements, inventory, {
          date,
          reference: purchaseNo,
          productId: item.productId,
          warehouseId: input.warehouseId,
          type: 'purchase',
          stockIn,
          stockOut: 0,
        })
        inventory = applied.inventory
        movements = applied.movements
      }
    }

    const payments = [...state.payments]
    if (paidAmount > 0) {
      payments.unshift({
        id: uid('pay'),
        paymentNo: nextDocNo(state.payments.map((p) => p.paymentNo), 'PAY-'),
        date,
        partyType: 'supplier',
        partyId: input.supplierId,
        invoiceId: purchase.id,
        invoiceNo: purchaseNo,
        method: 'bank_transfer',
        amount: paidAmount,
        status: 'completed',
      })
    }

    const receivings = linkedReceiving
      ? (state.receivings ?? []).map((row) =>
          row.id === linkedReceiving.id ? { ...row, purchaseId: purchase.id, purchaseNo } : row,
        )
      : state.receivings ?? []

    setData({ purchases: [purchase, ...state.purchases], inventory, stockMovements: movements, payments, receivings })
    if (identityApiUrl()) {
      queuePurchaseWrite('purchases.create', {
        clientId: purchase.id,
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        invoiceNumber: input.invoiceNumber,
        date: purchase.date,
        items: input.items,
        discount: input.discount ?? 0,
        tax: input.tax ?? 0,
        shipping: input.shipping ?? 0,
        receive: input.receive,
        paidAmount: input.paidAmount ?? 0,
        notes: input.notes ?? '',
        receivingId: input.receivingId ?? '',
      })
    } else {
      toast(
        skipStock ? 'Purchase saved — stock already received' : input.receive ? 'Purchase received' : 'Draft saved',
        purchaseNo,
      )
    }
    return purchase
  },

  receivePurchase(id: string) {
    const purchase = state.purchases.find((item) => item.id === id)
    if (!purchase || purchase.status !== 'draft') {
      toast('Already received', undefined, 'info')
      return
    }
    if (identityApiUrl()) {
      if (!beginPurchasePost()) return
      queuePurchaseWrite('purchases.receive', { id }, crypto.randomUUID())
      return
    }
    let inventory = state.inventory
    let movements = state.stockMovements
    const skipStock = Boolean(purchase.receivingId)
    if (!skipStock) {
      for (const item of purchase.items) {
        const product = productById(item.productId)
        const stockIn = purchaseQtyToBaseQty(item.qty, product ?? { unit: 'PCS', purchaseUnit: 'PCS', purchaseConversionQty: 1 })
        const applied = addMovement(movements, inventory, {
          date: nowIso(),
          reference: purchase.purchaseNo,
          productId: item.productId,
          warehouseId: purchase.warehouseId,
          type: 'purchase',
          stockIn,
          stockOut: 0,
        })
        inventory = applied.inventory
        movements = applied.movements
      }
    }
    setData({
      purchases: state.purchases.map((item) =>
        item.id === id ? { ...item, status: item.paid >= item.total ? 'paid' : item.paid > 0 ? 'partial' : 'received' } : item,
      ),
      inventory,
      stockMovements: movements,
    })
    toast(skipStock ? 'Purchase marked received — stock already in' : 'Purchase received', purchase.purchaseNo)
  },

  createReceiving(input: ReceivingInput) {
    if (!hasPermission(state, 'receiving.create')) {
      toast('Permission denied', 'You cannot receive raw materials.', 'danger')
      return null
    }
    if (!isCompanyWarehouseId(state.warehouses, input.warehouseId)) {
      toast('Choose a company warehouse', undefined, 'warning')
      return null
    }
    const built = buildReceivingLines(state, input.items)
    if (!built.ok) {
      toast('Cannot complete receiving', built.reason, 'warning')
      return null
    }
    let photoUrl: string | undefined
    let photoName: string | undefined
    if (input.photoUrl) {
      const parsed = parseReceivingPhoto(input.photoUrl, input.photoName)
      if (!parsed.ok) {
        toast('Use a JPG, PNG, or WebP image up to 5 MB.', undefined, 'warning')
        return null
      }
      photoUrl = parsed.url
      photoName = parsed.name
    }
    const actor = currentUser(state)
    const date = new Date().toISOString()
    const receivingNo = nextDocNo((state.receivings ?? []).map((row) => row.receivingNo), 'RCV-')
    const receiving: Receiving = {
      id: uid('rcv'),
      receivingNo,
      date,
      warehouseId: input.warehouseId,
      source: input.source ?? 'other',
      supplierId: input.supplierId || undefined,
      supplierNote: input.supplierNote?.trim() || undefined,
      items: built.lines,
      photoUrl,
      photoName,
      notes: input.notes?.trim() || undefined,
      receivedBy: actor.id,
      receivedByName: actor.name,
      status: 'completed',
      stockOrderId: input.stockOrderId || undefined,
    }

    let inventory = state.inventory
    let movements = state.stockMovements
    for (const line of built.lines) {
      const applied = addMovement(movements, inventory, {
        date,
        reference: receivingNo,
        productId: line.productId,
        warehouseId: input.warehouseId,
        type: 'receiving',
        stockIn: line.baseQty,
        stockOut: 0,
        notes: [line.batchNo && `Lot ${line.batchNo}`, line.expiry && `Exp ${line.expiry}`].filter(Boolean).join(' · ') || undefined,
      })
      inventory = applied.inventory
      movements = applied.movements
    }

    const previousReceivings = state.receivings ?? []
    const previousInventory = state.inventory
    const previousMovements = state.stockMovements
    const previousOrders = state.stockOrders ?? []
    const previousAudits = state.documentAuditLogs ?? []
    let stockOrders = previousOrders
    let documentAuditLogs = previousAudits
    const linkedOrder = input.stockOrderId
      ? previousOrders.find((row) => row.id === input.stockOrderId && row.status === 'ordered')
      : undefined
    const receivedLine = linkedOrder
      ? built.lines.find((line) => line.productId === linkedOrder.productId)
      : undefined
    if (linkedOrder && receivedLine && linkedOrder.warehouseId === input.warehouseId) {
      stockOrders = previousOrders.map((row) =>
        row.id === linkedOrder.id
          ? {
              ...row,
              status: 'received' as const,
              receivedBy: actor.name,
              receivedAt: date,
              receivingId: receiving.id,
              receivingNo,
              receivedQty: receivedLine.baseQty,
            }
          : row,
      )
      documentAuditLogs = [
        makeDocAudit({
          action: 'stock_order_received',
          documentType: 'stock_order',
          documentId: linkedOrder.id,
          documentNo: receivingNo,
          field: 'status',
          oldValue: 'ordered',
          newValue: 'received',
        }),
        ...documentAuditLogs,
      ]
    }

    setData({
      receivings: [receiving, ...previousReceivings],
      inventory,
      stockMovements: movements,
      stockOrders,
      documentAuditLogs,
    })
    if (lastPersistFailed) {
      setData({
        receivings: previousReceivings,
        inventory: previousInventory,
        stockMovements: previousMovements,
        stockOrders: previousOrders,
        documentAuditLogs: previousAudits,
      })
      toast('Receiving could not be saved', 'Storage is full or unavailable. Stock was not updated.', 'danger')
      return null
    }
    if (identityApiUrl()) {
      if (!beginReceivingPost()) return null
      queueReceivingWrite('receivings.create', {
        clientId: receiving.id,
        warehouseId: input.warehouseId,
        source: input.source ?? 'other',
        supplierId: input.supplierId ?? '',
        supplierNote: input.supplierNote ?? '',
        notes: input.notes ?? '',
        photoUrl: input.photoUrl ?? '',
        photoName: input.photoName ?? '',
        stockOrderId: input.stockOrderId ?? '',
        items: input.items,
        idempotencyKey: crypto.randomUUID(),
      })
    } else {
      toast('Receiving completed', `${receivingNo} — stock increased.`)
    }
    return receiving
  },

  linkReceivingToPurchase(receivingId: string, purchaseId: string) {
    if (!hasPermission(state, 'receiving.link_purchase')) {
      toast('Permission denied', 'You cannot link receiving to a purchase.', 'danger')
      return false
    }
    const receiving = (state.receivings ?? []).find((row) => row.id === receivingId)
    const purchase = state.purchases.find((row) => row.id === purchaseId)
    if (!receiving || !purchase) {
      toast('Record not found', undefined, 'warning')
      return false
    }
    if (receiving.purchaseId && receiving.purchaseId !== purchaseId) {
      toast('Already linked', `This receiving is linked to ${receiving.purchaseNo}.`, 'warning')
      return false
    }
    if (purchase.receivingId && purchase.receivingId !== receivingId) {
      toast('Purchase already linked', 'This purchase is already linked to another receiving.', 'warning')
      return false
    }
    if (purchase.status !== 'draft' && purchase.receivingId !== receivingId) {
      toast('Link a draft purchase', 'This purchase already posted stock. Create a new purchase from the receiving instead.', 'warning')
      return false
    }
    const mismatch = receivingPurchaseMismatchMessage(receiving, purchase)
    if (mismatch) {
      toast('Cannot link purchase', mismatch, 'warning')
      return false
    }
    const inventoryFingerprint = state.inventory.map((row) => `${row.productId}:${row.warehouseId}:${row.qty}`).join('|')
    setData({
      receivings: (state.receivings ?? []).map((row) =>
        row.id === receivingId ? { ...row, purchaseId: purchase.id, purchaseNo: purchase.purchaseNo } : row,
      ),
      purchases: state.purchases.map((row) => (row.id === purchaseId ? { ...row, receivingId: receiving.id } : row)),
    })
    const after = state.inventory.map((row) => `${row.productId}:${row.warehouseId}:${row.qty}`).join('|')
    if (after !== inventoryFingerprint) {
      toast('Link failed', 'Inventory must not change when linking a purchase.', 'danger')
      return false
    }
    if (identityApiUrl()) {
      if (!beginReceivingPost()) return false
      queueReceivingWrite('receivings.linkPurchase', {
        receivingId,
        purchaseId,
        idempotencyKey: crypto.randomUUID(),
      })
    } else {
      toast('Receiving linked', `${receiving.receivingNo} → ${purchase.purchaseNo}`)
    }
    return true
  },

  saveOpeningBalance(input: OpeningBalanceInput) {
    if (!hasPermission(state, 'opening_balance.create')) {
      toast('Permission denied', 'You cannot create opening balance.', 'danger')
      return null
    }
    const built = buildOpeningBalanceLines(state, input.type, input.items)
    if (!built.ok) {
      toast('Cannot save opening balance', built.reason, 'warning')
      return null
    }
    const actor = currentUser(state)
    const date = input.date ?? nowIso()
    const documentNo = nextDocNo((state.openingBalances ?? []).map((row) => row.documentNo), 'OB-')
    const doc: OpeningBalance = {
      id: uid('ob'),
      documentNo,
      date,
      type: input.type,
      status: 'draft',
      items: built.lines,
      notes: input.notes?.trim() || undefined,
      createdBy: actor.id,
      createdByName: actor.name,
      createdAt: nowIso(),
    }
    setData({
      openingBalances: [doc, ...(state.openingBalances ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'opening_balance_created',
          documentType: 'opening_balance',
          documentId: doc.id,
          documentNo: doc.documentNo,
          field: 'status',
          oldValue: '',
          newValue: 'draft',
        }),
      ),
    })
    if (identityApiUrl()) {
      queueOpeningBalanceWrite('openingBalances.save', {
        clientId: doc.id,
        type: input.type,
        date: doc.date,
        notes: input.notes ?? '',
        items: input.items,
      })
    }
    toast('Opening balance saved', documentNo)
    return doc
  },

  updateOpeningBalance(id: string, input: OpeningBalanceInput) {
    if (!hasPermission(state, 'opening_balance.create')) {
      toast('Permission denied', 'You cannot update opening balance.', 'danger')
      return null
    }
    const current = (state.openingBalances ?? []).find((row) => row.id === id)
    if (!current) {
      toast('Opening balance not found', undefined, 'warning')
      return null
    }
    if (current.status === 'confirmed') {
      toast('Already confirmed', `${current.documentNo} is locked.`, 'info')
      return null
    }
    const built = buildOpeningBalanceLines(state, input.type, input.items)
    if (!built.ok) {
      toast('Cannot update opening balance', built.reason, 'warning')
      return null
    }
    const doc: OpeningBalance = {
      ...current,
      type: input.type,
      items: built.lines,
      notes: input.notes?.trim() || undefined,
      date: input.date ?? current.date,
    }
    setData({
      openingBalances: (state.openingBalances ?? []).map((row) => (row.id === id ? doc : row)),
    })
    if (identityApiUrl()) {
      queueOpeningBalanceWrite('openingBalances.update', {
        id,
        type: input.type,
        date: doc.date,
        notes: input.notes ?? '',
        items: input.items,
      })
    }
    toast('Opening balance updated', doc.documentNo)
    return doc
  },

  confirmOpeningBalance(id: string) {
    if (!hasPermission(state, 'opening_balance.create')) {
      toast('Permission denied', 'You cannot confirm opening balance.', 'danger')
      return false
    }
    if (openingBalanceInFlight) {
      toast('Already posting', 'Wait for the current opening balance to finish.', 'warning')
      return false
    }
    const doc = (state.openingBalances ?? []).find((row) => row.id === id)
    if (!doc) {
      toast('Opening balance not found', undefined, 'warning')
      return false
    }
    if (doc.status === 'confirmed') {
      toast('Already confirmed', `${doc.documentNo} is locked.`, 'info')
      return false
    }
    if (identityApiUrl()) {
      if (!beginOpeningBalancePost()) return false
      queueOpeningBalanceWrite('openingBalances.confirm', { id }, crypto.randomUUID())
      return true
    }
    openingBalanceInFlight = true
    try {
      return postConfirmedOpeningBalance(doc)
    } finally {
      openingBalanceInFlight = false
    }
  },

  createOpeningBalance(input: OpeningBalanceInput) {
    if (openingBalanceInFlight) {
      toast('Already posting', 'Wait for the current opening balance to finish.', 'warning')
      return null
    }
    if (identityApiUrl()) {
      if (!beginOpeningBalancePost()) return null
      const saved = this.saveOpeningBalance(input)
      if (!saved) {
        openingBalanceInFlight = false
        return null
      }
      markOpeningBalanceConfirmAfterSave(saved.id)
      return saved
    }
    openingBalanceInFlight = true
    try {
      const saved = this.saveOpeningBalance(input)
      if (!saved) return null
      const ok = postConfirmedOpeningBalance(saved)
      return ok ? (state.openingBalances ?? []).find((row) => row.id === saved.id) ?? saved : null
    } finally {
      openingBalanceInFlight = false
    }
  },

  adjustStock(input: {
    warehouseId: string
    productId: string
    type: AdjustmentType
    qty: number
    reason: string
    notes?: string
  }) {
    if (input.qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const current = getQty(input.productId, input.warehouseId)
    const stockIn = input.type === 'increase' ? input.qty : 0
    const stockOut = input.type === 'decrease' ? input.qty : 0
    if (input.type === 'decrease' && !state.settings.allowNegativeStock && input.qty > current) {
      toast('Not enough stock', `Current stock is ${current}.`, 'danger')
      return false
    }
    if (identityApiUrl()) {
      if (!beginInventoryPost()) return false
      queueInventoryWrite('inventory.adjust', {
        warehouseId: input.warehouseId,
        productId: input.productId,
        type: input.type,
        qty: input.qty,
        reason: input.reason,
        notes: input.notes ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const applied = addMovement(state.stockMovements, state.inventory, {
      date: nowIso(),
      reference: nextDocNo(
        state.stockMovements.filter((m) => m.reference.startsWith('ADJ-')).map((m) => m.reference),
        'ADJ-',
        4,
      ),
      productId: input.productId,
      warehouseId: input.warehouseId,
      type: 'adjustment',
      stockIn,
      stockOut,
      notes: input.reason + (input.notes ? ` — ${input.notes}` : ''),
    })
    setData({ inventory: applied.inventory, stockMovements: applied.movements })
    const product = productById(input.productId)
    toast('Stock adjusted', `${product?.name ?? 'Product'} updated.`)
    return true
  },

  recordStockUsage(input: { productId: string; warehouseId: string; qty: number; notes?: string; reason?: string; date?: string }) {
    if (!hasPermission(state, 'inventory.usage')) {
      toast('Permission denied', 'You cannot record stock usage.', 'danger')
      return null
    }
    if (!isCompanyWarehouseId(state.warehouses, input.warehouseId)) {
      toast('Choose a company warehouse', undefined, 'warning')
      return null
    }
    const qty = Number(input.qty)
    if (!Number.isFinite(qty) || !(qty > 0)) {
      toast('Enter a quantity', undefined, 'warning')
      return null
    }
    const product = productById(input.productId)
    if (!product || product.status !== 'active') {
      toast('Choose a product', undefined, 'warning')
      return null
    }
    const current = getQty(input.productId, input.warehouseId)
    if (!state.settings.allowNegativeStock && qty > current) {
      toast('Not enough stock', `Current stock is ${current}.`, 'danger')
      return null
    }
    if (identityApiUrl()) {
      if (!beginInventoryPost()) return null
      queueInventoryWrite('inventory.usage', {
        productId: input.productId,
        warehouseId: input.warehouseId,
        qty,
        notes: input.notes ?? '',
        reason: input.reason ?? '',
        date: input.date ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return {
        id: 'pending',
        date: input.date || nowIso(),
        reference: '',
        productId: input.productId,
        warehouseId: input.warehouseId,
        type: 'stock_usage',
        stockIn: 0,
        stockOut: qty,
        balance: current,
        user: currentUser(state).name,
      }
    }
    const reference = nextDocNo(
      state.stockMovements.filter((row) => row.reference.startsWith('USE-')).map((row) => row.reference),
      'USE-',
      4,
    )
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')
      ? `${input.date}T08:00:00.000+08:00`
      : input.date && !Number.isNaN(Date.parse(input.date))
        ? input.date
        : nowIso()
    const noteParts = [input.reason?.trim(), input.notes?.trim()].filter(Boolean)
    const applied = addMovement(state.stockMovements, state.inventory, {
      date,
      reference,
      productId: input.productId,
      warehouseId: input.warehouseId,
      type: 'stock_usage',
      stockIn: 0,
      stockOut: qty,
      notes: noteParts.length ? noteParts.join(' — ') : undefined,
    })
    const nextQty = applied.inventory.find((row) => row.productId === input.productId && row.warehouseId === input.warehouseId)?.qty ?? current - qty
    setData({
      inventory: applied.inventory,
      stockMovements: applied.movements,
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'stock_usage_recorded',
          documentType: 'stock_usage',
          documentId: applied.movements[0].id,
          documentNo: reference,
          field: 'qty',
          oldValue: String(current),
          newValue: String(nextQty),
        }),
      ),
    })
    toast('Stock usage recorded', `${product.name} −${formatQty(qty)} ${product.unit}`)
    return applied.movements[0]
  },

  markStockOrdered(input: { productId: string; warehouseId: string; channel?: string; remark?: string; orderedQty?: number }) {
    if (!hasPermission(state, 'inventory.adjust')) {
      toast('Permission denied', 'You cannot mark items as ordered.', 'danger')
      return null
    }
    if (!isCompanyWarehouseId(state.warehouses, input.warehouseId)) {
      toast('Choose a company warehouse', undefined, 'warning')
      return null
    }
    const product = productById(input.productId)
    if (!product || product.status !== 'active') {
      toast('Choose a product', undefined, 'warning')
      return null
    }
    const existing = activeStockOrder(state, input.productId, input.warehouseId)
    if (existing) {
      toast('Already ordered', 'This item is already awaiting receiving.', 'info')
      return existing
    }
    const actor = currentUser(state)
    const qty = Number(input.orderedQty)
    const order: StockOrder = {
      id: uid('sord'),
      productId: input.productId,
      warehouseId: input.warehouseId,
      status: 'ordered',
      channel: input.channel?.trim() || undefined,
      remark: input.remark?.trim() || undefined,
      orderedQty: Number.isFinite(qty) && qty > 0 ? qty : undefined,
      markedOrderedBy: actor.name,
      markedOrderedAt: nowIso(),
    }
    setData({
      stockOrders: [order, ...(state.stockOrders ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'stock_order_marked',
          documentType: 'stock_order',
          documentId: order.id,
          documentNo: product.sku || product.name,
          field: 'status',
          oldValue: 'low_stock',
          newValue: 'ordered',
        }),
      ),
    })
    if (identityApiUrl()) {
      queueInventoryWrite('inventory.markOrdered', {
        productId: input.productId,
        warehouseId: input.warehouseId,
        channel: input.channel ?? '',
        remark: input.remark ?? '',
        orderedQty: input.orderedQty ?? '',
      })
    } else {
      toast('Marked as ordered', product.name)
    }
    return order
  },

  cancelStockOrder(id: string, reason?: string) {
    if (!hasPermission(state, 'inventory.adjust')) {
      toast('Permission denied', 'You cannot cancel an ordered item.', 'danger')
      return false
    }
    const current = (state.stockOrders ?? []).find((row) => row.id === id)
    if (!current || current.status !== 'ordered') {
      toast('Order not found', undefined, 'warning')
      return false
    }
    const actor = currentUser(state)
    const cancelReason = reason?.trim() || undefined
    setData({
      stockOrders: (state.stockOrders ?? []).map((row) =>
        row.id === id
          ? {
              ...row,
              status: 'cancelled' as const,
              cancelledBy: actor.name,
              cancelledAt: nowIso(),
              cancelReason,
            }
          : row,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'stock_order_cancelled',
          documentType: 'stock_order',
          documentId: current.id,
          documentNo: productById(current.productId)?.sku || current.id,
          field: 'status',
          oldValue: 'ordered',
          newValue: 'cancelled',
        }),
      ),
    })
    if (identityApiUrl()) {
      queueInventoryWrite('inventory.cancelOrder', { id, reason: cancelReason ?? '' })
    } else {
      toast('Order cancelled', cancelReason)
    }
    return true
  },

  transferStock(input: { fromWarehouseId: string; toWarehouseId: string; productId: string; qty: number; notes?: string }) {
    if (input.fromWarehouseId === input.toWarehouseId) {
      toast('Choose different warehouses', undefined, 'warning')
      return false
    }
    if (input.qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const current = getQty(input.productId, input.fromWarehouseId)
    if (!state.settings.allowNegativeStock && input.qty > current) {
      toast('Not enough stock at source', `Available: ${current}.`, 'danger')
      return false
    }
    if (identityApiUrl()) {
      if (!beginInventoryPost()) return false
      queueInventoryWrite('inventory.transfer', {
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        productId: input.productId,
        qty: input.qty,
        notes: input.notes ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    applyWarehouseTransfer(input)
    toast('Transfer complete', `${input.qty} moved.`)
    return true
  },

  transferStockToAgent(input: { agentId: string; fromWarehouseId: string; productId: string; qty: number; notes?: string }) {
    if (!hasPermission(state, 'agent.stock.transfer')) {
      toast('Permission denied', 'You cannot transfer agent stock.', 'danger')
      return false
    }
    const agent = (state.agents ?? []).find((item) => item.id === input.agentId)
    if (!agent) {
      toast('Agent not found', undefined, 'warning')
      return false
    }
    if (agent.status !== 'active') {
      toast('Inactive agents cannot receive stock.', undefined, 'warning')
      return false
    }
    if (!input.fromWarehouseId) {
      toast('Select a source warehouse', undefined, 'warning')
      return false
    }
    if (!isCompanyWarehouseId(state.warehouses, input.fromWarehouseId)) {
      toast('Source must be a company warehouse', undefined, 'warning')
      return false
    }
    if (!input.productId) {
      toast('Select a product', undefined, 'warning')
      return false
    }
    if (!(input.qty > 0)) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const available = getQty(input.productId, input.fromWarehouseId)
    if (input.qty > available) {
      toast('Insufficient stock.', `Available: ${available}.`, 'danger')
      return false
    }
    applyWarehouseTransfer({
      fromWarehouseId: input.fromWarehouseId,
      toWarehouseId: agent.warehouseId,
      productId: input.productId,
      qty: input.qty,
      notes: input.notes,
    })
    toast('Stock transferred successfully.')
    return true
  },

  createAgentSale(input: {
    agentId: string
    items?: Array<{ productId: string; qty: number; sellingPrice: number }>
    productId?: string
    qty?: number
    sellingPrice?: number
    delivery?: number
    customerId?: string
    paymentMethod?: PaymentMethod
    notes?: string
    requestId?: string
    quotationId?: string
    quotationNo?: string
    paidAmount?: number
  }) {
    if (agentSaleInFlight) {
      toast('Unable to complete sale. Please try again.', undefined, 'warning')
      return null
    }
    agentSaleInFlight = true
    try {
      return postAgentSale(input)
    } finally {
      agentSaleInFlight = false
    }
  },

  creditAgentSaleEarning(agentSaleId: string) {
    const existing = (state.agentEarningLedgers ?? []).find(
      (row) => row.kind === SALE_EARNING_KIND && row.relatedAgentSaleId === agentSaleId,
    )
    if (existing) return existing
    return null
  },

  requestAgentWithdrawal(input: {
    agentId: string
    amount: number
    notes?: string
    requestId?: string
  }) {
    if (agentWithdrawalInFlight) {
      toast('Unable to complete withdrawal. Please try again.', undefined, 'warning')
      return null
    }
    agentWithdrawalInFlight = true
    try {
      return postAgentWithdrawal(input)
    } finally {
      agentWithdrawalInFlight = false
    }
  },

  creditAgentWithdrawalPending(withdrawalId: string) {
    const existing = (state.agentEarningLedgers ?? []).find(
      (row) => row.kind === WITHDRAWAL_PENDING_KIND && row.relatedWithdrawalId === withdrawalId,
    )
    if (existing) return existing
    return null
  },

  payAgentWithdrawal(input: {
    withdrawalId: string
    paymentReference: string
    paymentDate: string
    receiptUrl: string
    receiptName?: string
    requestId?: string
  }) {
    if (agentWithdrawalPayInFlight) {
      toast('Unable to complete payout. Please try again.', undefined, 'warning')
      return null
    }
    agentWithdrawalPayInFlight = true
    try {
      return postPayAgentWithdrawal(input)
    } finally {
      agentWithdrawalPayInFlight = false
    }
  },

  cancelAgentWithdrawal(input: { withdrawalId: string; requestId?: string }) {
    if (agentWithdrawalCancelInFlight) {
      toast('Unable to cancel withdrawal. Please try again.', undefined, 'warning')
      return null
    }
    agentWithdrawalCancelInFlight = true
    try {
      return postCancelAgentWithdrawal(input)
    } finally {
      agentWithdrawalCancelInFlight = false
    }
  },

  creditAgentWithdrawalPaid(withdrawalId: string) {
    const existing = (state.agentEarningLedgers ?? []).find(
      (row) => row.kind === WITHDRAWAL_PAID_KIND && row.relatedWithdrawalId === withdrawalId,
    )
    if (existing) return existing
    return null
  },

  creditAgentWithdrawalCancelled(withdrawalId: string) {
    const existing = (state.agentEarningLedgers ?? []).find(
      (row) => row.kind === WITHDRAWAL_CANCELLED_KIND && row.relatedWithdrawalId === withdrawalId,
    )
    if (existing) return existing
    return null
  },

  completeStockCount(input: { warehouseId: string; counts: Array<{ productId: string; countedQty: number }> }) {
    if (identityApiUrl()) {
      if (!beginInventoryPost()) return false
      queueInventoryWrite('inventory.count', {
        warehouseId: input.warehouseId,
        counts: input.counts,
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    let inventory = state.inventory
    let movements = state.stockMovements
    const reference = nextDocNo(
      state.stockMovements.filter((m) => m.reference.startsWith('CNT-')).map((m) => m.reference),
      'CNT-',
      4,
    )
    const date = nowIso()
    let changes = 0
    for (const row of input.counts) {
      const system = inventory.find((item) => item.productId === row.productId && item.warehouseId === input.warehouseId)?.qty ?? 0
      const diff = round2(row.countedQty - system)
      if (diff === 0) continue
      changes += 1
      const applied = addMovement(movements, inventory, {
        date,
        reference,
        productId: row.productId,
        warehouseId: input.warehouseId,
        type: 'stock_count',
        stockIn: diff > 0 ? diff : 0,
        stockOut: diff < 0 ? Math.abs(diff) : 0,
        notes: 'Physical count',
      })
      inventory = applied.inventory
      movements = applied.movements
    }
    setData({ inventory, stockMovements: movements })
    toast('Stock count complete', changes ? `${changes} SKUs adjusted.` : 'No differences found.', changes ? 'success' : 'info')
    return true
  },

  createSalesReturn(input: SalesReturnInput) {
    if (salesReturnInFlight) {
      toast('Already posting', 'Wait for the current sales return to finish.', 'warning')
      return null
    }
    salesReturnInFlight = true
    try {
      const saved = this.saveSalesReturn(input, { sync: false })
      if (!saved) return null
      const ok = postConfirmedSalesReturn(saved)
      if (ok && identityApiUrl()) {
        queueSalesReturnWrite('salesReturns.confirm', salesReturnRemotePayload(saved), crypto.randomUUID())
      }
      return ok ? (state.salesReturns ?? []).find((row) => row.id === saved.id) ?? saved : null
    } finally {
      salesReturnInFlight = false
    }
  },

  saveSalesReturn(input: SalesReturnInput, options?: { sync?: boolean }) {
    if (!hasPermission(state, 'sales_return.create')) {
      toast('Permission denied', 'You cannot create a sales return.', 'danger')
      return null
    }
    if (!state.settings.allowReturns) {
      toast('Returns disabled', 'Enable returns in Sales Settings.', 'warning')
      return null
    }
    const returnDate = input.returnDate || nowIso()
    const built = validateSalesReturnInput(state, { ...input, returnDate })
    if (!built.ok) {
      toast('Cannot save return', built.reason, 'warning')
      return null
    }
    const actor = currentUser(state)
    const evidenceSaved = resolveSalesReturnEvidence(input, undefined, returnDate, actor.name)
    if (!evidenceSaved.ok) {
      toast(
        evidenceSaved.reason === 'photo' ? 'Photo could not be saved' : 'Evidence could not be saved',
        evidenceSaved.reason === 'photo' ? 'Use a JPG, PNG, or WebP image up to 5 MB.' : evidenceSaved.reason,
        'danger',
      )
      return null
    }
    const returnNo = nextDocNo(
      (state.salesReturns ?? []).map((row) => row.returnNo).filter((no) => no.startsWith('RT-')),
      'RT-',
    )
    const doc = hydrateSalesReturn({
      id: uid('sret'),
      returnNo,
      returnDate,
      date: returnDate,
      sourceId: built.source.id,
      sourceNameSnapshot: built.source.name,
      originalSaleId: built.saleId,
      originalDocumentNo: built.documentNo,
      saleId: built.saleId,
      customerId: built.customerId,
      customerNameSnapshot: built.customerName,
      reasonId: built.reason.id,
      reasonNameSnapshot: built.reason.name,
      reason: built.reason.name,
      warehouseId: built.warehouseId,
      items: built.lines,
      status: 'draft',
      notes: input.notes?.trim() || undefined,
      photoUrl: evidenceSaved.photoUrl,
      photoName: evidenceSaved.photoName,
      evidence: evidenceSaved.evidence,
      createdBy: actor.id,
      createdByName: actor.name,
      createdAt: nowIso(),
      total: 0,
    })
    setData({
      salesReturns: [doc, ...(state.salesReturns ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'sales_return_created',
          documentType: 'sales_return',
          documentId: doc.id,
          documentNo: doc.returnNo,
          field: 'status',
          oldValue: '',
          newValue: 'draft',
        }),
      ),
    })
    if (lastPersistFailed) {
      setData({
        salesReturns: (state.salesReturns ?? []).filter((row) => row.id !== doc.id),
        documentAuditLogs: (state.documentAuditLogs ?? []).filter((row) => row.documentId !== doc.id),
      })
      toast('Photo could not be saved', 'Storage is full or unavailable. The photo was not kept.', 'danger')
      return null
    }
    if (options?.sync !== false && identityApiUrl()) queueSalesReturnWrite('salesReturns.save', salesReturnRemotePayload(doc))
    else if (!identityApiUrl()) toast('Return saved', returnNo)
    return doc
  },

  updateSalesReturn(id: string, input: SalesReturnInput) {
    if (!hasPermission(state, 'sales_return.create')) {
      toast('Permission denied', 'You cannot update a sales return.', 'danger')
      return null
    }
    const current = (state.salesReturns ?? []).find((row) => row.id === id)
    if (!current) {
      toast('Return not found', undefined, 'warning')
      return null
    }
    if (current.status === 'confirmed') {
      toast('Already confirmed', `${current.returnNo} is locked.`, 'info')
      return null
    }
    if (current.status === 'cancelled') {
      toast('Return cancelled', `${current.returnNo} cannot be edited.`, 'warning')
      return null
    }
    const built = validateSalesReturnInput(state, input, current)
    if (!built.ok) {
      toast('Cannot update return', built.reason, 'warning')
      return null
    }
    const actor = currentUser(state)
    const returnDate = input.returnDate || current.returnDate
    const evidenceSaved = resolveSalesReturnEvidence(input, current, returnDate, actor.name)
    if (!evidenceSaved.ok) {
      toast(
        evidenceSaved.reason === 'photo' ? 'Photo could not be saved' : 'Evidence could not be saved',
        evidenceSaved.reason === 'photo' ? 'Use a JPG, PNG, or WebP image up to 5 MB.' : evidenceSaved.reason,
        'danger',
      )
      return null
    }
    const doc = hydrateSalesReturn({
      ...current,
      returnDate,
      date: returnDate,
      sourceId: built.source.id,
      sourceNameSnapshot: built.source.name,
      originalSaleId: built.saleId,
      originalDocumentNo: built.documentNo,
      saleId: built.saleId,
      customerId: built.customerId,
      customerNameSnapshot: built.customerName,
      reasonId: built.reason.id,
      reasonNameSnapshot: built.reason.name,
      reason: built.reason.name,
      warehouseId: built.warehouseId,
      items: built.lines,
      notes: input.notes?.trim() || undefined,
      photoUrl: evidenceSaved.photoUrl,
      photoName: evidenceSaved.photoName,
      evidence: evidenceSaved.evidence,
      total: 0,
    })
    setData({
      salesReturns: (state.salesReturns ?? []).map((row) => (row.id === id ? doc : row)),
    })
    releaseOrphanReturnEvidence(current, doc)
    if (identityApiUrl()) queueSalesReturnWrite('salesReturns.update', salesReturnRemotePayload(doc))
    else toast('Return updated', doc.returnNo)
    return doc
  },

  confirmSalesReturn(id: string) {
    if (!hasPermission(state, 'sales_return.create')) {
      toast('Permission denied', 'You cannot confirm a sales return.', 'danger')
      return false
    }
    if (salesReturnInFlight) {
      toast('Already posting', 'Wait for the current sales return to finish.', 'warning')
      return false
    }
    const doc = (state.salesReturns ?? []).find((row) => row.id === id)
    if (!doc) {
      toast('Return not found', undefined, 'warning')
      return false
    }
    if (doc.status === 'confirmed') {
      toast('Already confirmed', `${doc.returnNo} is locked.`, 'info')
      return false
    }
    if (doc.status === 'cancelled') {
      toast('Return cancelled', `${doc.returnNo} cannot be confirmed.`, 'warning')
      return false
    }
    const built = validateSalesReturnInput(
      state,
      {
        returnDate: doc.returnDate,
        sourceId: doc.sourceId,
        originalSaleId: doc.originalSaleId,
        originalDocumentNo: doc.originalDocumentNo,
        customerId: doc.customerId,
        reasonId: doc.reasonId,
        warehouseId: doc.warehouseId,
        notes: doc.notes,
        items: doc.items.map((line) => ({
          productId: line.productId,
          returnedQty: line.returnedQty,
          unit: line.unit,
          goodQty: line.goodQty,
          repackQty: line.repackQty,
          repackRecoveredGrams: line.repackRecoveredGrams,
          repackStorageBoxId: line.repackStorageBoxId,
          wasteQty: line.wasteQty,
          wasteReason: line.wasteReason,
          notes: line.notes,
        })),
      },
      doc,
    )
    if (!built.ok) {
      toast('Cannot confirm return', built.reason, 'warning')
      return false
    }
    salesReturnInFlight = true
    try {
      const confirmed = { ...doc, items: built.lines, warehouseId: built.warehouseId }
      const ok = postConfirmedSalesReturn(confirmed)
      if (ok && identityApiUrl()) {
        queueSalesReturnWrite('salesReturns.confirm', salesReturnRemotePayload(confirmed), crypto.randomUUID())
      }
      return ok
    } finally {
      salesReturnInFlight = false
    }
  },

  cancelSalesReturn(id: string) {
    if (!hasPermission(state, 'sales_return.manage') && !hasPermission(state, 'sales_return.create')) {
      toast('Permission denied', 'You cannot cancel a sales return.', 'danger')
      return false
    }
    const doc = (state.salesReturns ?? []).find((row) => row.id === id)
    if (!doc) {
      toast('Return not found', undefined, 'warning')
      return false
    }
    if (doc.status === 'confirmed') {
      toast('Already confirmed', `${doc.returnNo} is locked.`, 'info')
      return false
    }
    if (doc.status === 'cancelled') {
      toast('Already cancelled', doc.returnNo, 'info')
      return false
    }
    const actor = currentUser(state)
    setData({
      salesReturns: (state.salesReturns ?? []).map((row) =>
        row.id === id
          ? { ...row, status: 'cancelled' as const, cancelledBy: actor.id, cancelledAt: nowIso() }
          : row,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'sales_return_cancelled',
          documentType: 'sales_return',
          documentId: doc.id,
          documentNo: doc.returnNo,
          field: 'status',
          oldValue: doc.status,
          newValue: 'cancelled',
        }),
      ),
    })
    if (identityApiUrl()) queueSalesReturnWrite('salesReturns.cancel', { id })
    else toast('Return cancelled', doc.returnNo)
    return true
  },

  upsertReturnSource(input: { id?: string; name: string; active?: boolean }) {
    if (!hasPermission(state, 'return_source.manage')) {
      toast('Permission denied', 'You cannot manage Return Sources.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Source name is required', undefined, 'warning')
      return null
    }
    const existing = (state.returnSources ?? []).find((row) => row.id === input.id)
    const clash = (state.returnSources ?? []).find(
      (row) => row.id !== input.id && row.name.trim().toLowerCase() === name.toLowerCase(),
    )
    if (clash) {
      toast('Source already exists', clash.name, 'warning')
      return null
    }
    const stamp = nowIso()
    if (existing) {
      const next = { ...existing, name, active: input.active ?? existing.active, updatedAt: stamp }
      setData({
        returnSources: (state.returnSources ?? []).map((row) => (row.id === existing.id ? next : row)),
      })
      if (identityApiUrl()) queueSalesReturnWrite('returnSources.upsert', { id: next.id, name: next.name, active: next.active })
      else toast('Return Source updated', next.name)
      return next
    }
    const created = {
      id: uid(`rs-${slugifyMasterName(name)}`),
      name,
      active: input.active ?? true,
      createdAt: stamp,
      updatedAt: stamp,
    }
    setData({ returnSources: [...(state.returnSources ?? []), created] })
    if (identityApiUrl()) queueSalesReturnWrite('returnSources.upsert', { id: created.id, clientId: created.id, name: created.name, active: created.active })
    else toast('Return Source added', created.name)
    return created
  },

  setReturnSourceActive(id: string, active: boolean) {
    if (!hasPermission(state, 'return_source.manage')) {
      toast('Permission denied', 'You cannot manage Return Sources.', 'danger')
      return false
    }
    const existing = (state.returnSources ?? []).find((row) => row.id === id)
    if (!existing) {
      toast('Return Source not found', undefined, 'warning')
      return false
    }
    setData({
      returnSources: (state.returnSources ?? []).map((row) =>
        row.id === id ? { ...row, active, updatedAt: nowIso() } : row,
      ),
    })
    if (identityApiUrl()) queueSalesReturnWrite('returnSources.setActive', { id, active })
    else toast(active ? 'Return Source activated' : 'Return Source deactivated', existing.name)
    return true
  },

  upsertReturnReason(input: { id?: string; name: string; active?: boolean }) {
    if (!hasPermission(state, 'return_reason.manage')) {
      toast('Permission denied', 'You cannot manage Return Reasons.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Reason name is required', undefined, 'warning')
      return null
    }
    const existing = (state.returnReasons ?? []).find((row) => row.id === input.id)
    const clash = (state.returnReasons ?? []).find(
      (row) => row.id !== input.id && row.name.trim().toLowerCase() === name.toLowerCase(),
    )
    if (clash) {
      toast('Reason already exists', clash.name, 'warning')
      return null
    }
    const stamp = nowIso()
    if (existing) {
      const next = { ...existing, name, active: input.active ?? existing.active, updatedAt: stamp }
      setData({
        returnReasons: (state.returnReasons ?? []).map((row) => (row.id === existing.id ? next : row)),
      })
      if (identityApiUrl()) queueSalesReturnWrite('returnReasons.upsert', { id: next.id, name: next.name, active: next.active })
      else toast('Return Reason updated', next.name)
      return next
    }
    const created = {
      id: uid(`rr-${slugifyMasterName(name)}`),
      name,
      active: input.active ?? true,
      createdAt: stamp,
      updatedAt: stamp,
    }
    setData({ returnReasons: [...(state.returnReasons ?? []), created] })
    if (identityApiUrl()) queueSalesReturnWrite('returnReasons.upsert', { id: created.id, clientId: created.id, name: created.name, active: created.active })
    else toast('Return Reason added', created.name)
    return created
  },

  setReturnReasonActive(id: string, active: boolean) {
    if (!hasPermission(state, 'return_reason.manage')) {
      toast('Permission denied', 'You cannot manage Return Reasons.', 'danger')
      return false
    }
    const existing = (state.returnReasons ?? []).find((row) => row.id === id)
    if (!existing) {
      toast('Return Reason not found', undefined, 'warning')
      return false
    }
    setData({
      returnReasons: (state.returnReasons ?? []).map((row) =>
        row.id === id ? { ...row, active, updatedAt: nowIso() } : row,
      ),
    })
    if (identityApiUrl()) queueSalesReturnWrite('returnReasons.setActive', { id, active })
    else toast(active ? 'Return Reason activated' : 'Return Reason deactivated', existing.name)
    return true
  },

  createPurchaseReturn(input: { purchaseId: string; items: Array<{ productId: string; qty: number }>; reason: string }) {
    const purchase = state.purchases.find((item) => item.id === input.purchaseId)
    if (!purchase) return null
    const returning = input.items.filter((item) => item.qty > 0)
    if (!returning.length) {
      toast('Select quantities to return', undefined, 'warning')
      return null
    }
    for (const row of returning) {
      const line = purchase.items.find((item) => item.productId === row.productId)
      const available = (line?.qty ?? 0) - (line?.returnedQty ?? 0)
      if (row.qty > available) {
        toast('Return qty too high', undefined, 'danger')
        return null
      }
      const onHand = getQty(row.productId, purchase.warehouseId)
      if (!state.settings.allowNegativeStock && row.qty > onHand) {
        toast('Not enough stock to return', undefined, 'danger')
        return null
      }
    }
    if (identityApiUrl() && !beginPurchasePost()) return null
    const returnNo = nextDocNo(state.purchaseReturns.map((item) => item.returnNo), 'PR-')
    const date = nowIso()
    let inventory = state.inventory
    let movements = state.stockMovements
    const items = returning.map((row) => {
      const line = purchase.items.find((item) => item.productId === row.productId)!
      const applied = addMovement(movements, inventory, {
        date,
        reference: returnNo,
        productId: row.productId,
        warehouseId: purchase.warehouseId,
        type: 'purchase_return',
        stockIn: 0,
        stockOut: row.qty,
        notes: input.reason,
      })
      inventory = applied.inventory
      movements = applied.movements
      return { productId: row.productId, qty: row.qty, price: line.price }
    })
    const total = round2(items.reduce((sum, item) => sum + item.qty * item.price, 0))
    const purchases = state.purchases.map((item) => {
      if (item.id !== purchase.id) return item
      const nextItems = item.items.map((line) => {
        const ret = returning.find((row) => row.productId === line.productId)
        return ret ? { ...line, returnedQty: line.returnedQty + ret.qty } : line
      })
      return { ...item, items: nextItems }
    })
    setData({
      purchases,
      inventory,
      stockMovements: movements,
      purchaseReturns: [
        {
          id: uid('pret'),
          returnNo,
          date,
          purchaseId: purchase.id,
          warehouseId: purchase.warehouseId,
          items,
          reason: input.reason,
          total,
        },
        ...state.purchaseReturns,
      ],
    })
    if (identityApiUrl()) {
      queuePurchaseWrite(
        'purchaseReturns.create',
        { purchaseId: input.purchaseId, items: input.items, reason: input.reason },
        crypto.randomUUID(),
      )
    } else {
      toast('Purchase return processed', returnNo)
    }
    return returnNo
  },

  recordPayment(input: {
    kind: 'customer' | 'supplier'
    invoiceId: string
    method: PaymentMethod
    amount: number
  }) {
    if (input.amount <= 0) {
      toast('Enter an amount', undefined, 'warning')
      return false
    }
    if (input.kind === 'customer') {
      const sale = state.sales.find((item) => item.id === input.invoiceId)
      if (!sale || sale.balance <= 0) {
        toast('Nothing to collect', undefined, 'info')
        return false
      }
      const amount = Math.min(input.amount, sale.balance)
      const paid = round2(sale.paid + amount)
      const balance = round2(sale.total - paid)
      const payment = {
        id: uid('pay'),
        paymentNo: nextDocNo(state.payments.map((p) => p.paymentNo), 'PAY-'),
        date: nowIso(),
        partyType: 'customer' as const,
        partyId: sale.customerId,
        invoiceId: sale.id,
        invoiceNo: sale.invoiceNo,
        method: input.method,
        amount,
        status: 'completed' as const,
      }
      if (identityApiUrl()) {
        if (!beginSalesPost()) return false
        queueSalesWrite(
          'sales.recordPayment',
          { invoiceId: input.invoiceId, method: input.method, amount: input.amount },
          crypto.randomUUID(),
        )
        return true
      }
      setData({
        sales: state.sales.map((item) =>
          item.id === sale.id
            ? { ...item, paid, balance, status: balance <= 0 ? 'paid' : 'partial', paymentMethod: input.method }
            : item,
        ),
        payments: [payment, ...state.payments],
      })
      toast('Payment recorded', `${payment.paymentNo} · ${sale.invoiceNo}`)
      return true
    }
    const purchase = state.purchases.find((item) => item.id === input.invoiceId)
    if (!purchase || purchase.balance <= 0) {
      toast('Nothing to pay', undefined, 'info')
      return false
    }
    if (identityApiUrl()) {
      if (!beginPurchasePost()) return false
      queuePurchaseWrite(
        'purchases.recordPayment',
        { invoiceId: input.invoiceId, method: input.method, amount: input.amount },
        crypto.randomUUID(),
      )
      return true
    }
    const amount = Math.min(input.amount, purchase.balance)
    const paid = round2(purchase.paid + amount)
    const balance = round2(purchase.total - paid)
    const payment = {
      id: uid('pay'),
      paymentNo: nextDocNo(state.payments.map((p) => p.paymentNo), 'PAY-'),
      date: nowIso(),
      partyType: 'supplier' as const,
      partyId: purchase.supplierId,
      invoiceId: purchase.id,
      invoiceNo: purchase.purchaseNo,
      method: input.method,
      amount,
      status: 'completed' as const,
    }
    setData({
      purchases: state.purchases.map((item) =>
        item.id === purchase.id ? { ...item, paid, balance, status: balance <= 0 ? 'paid' : 'partial' } : item,
      ),
      payments: [payment, ...state.payments],
    })
    toast('Supplier payment recorded', payment.paymentNo)
    return true
  },

  createExpense(input: {
    date: string
    category: ExpenseCategory
    description: string
    amount: number
    paymentMethod: PaymentMethod
    notes: string
  }) {
    if (!hasPermission(state, 'expenses.manage')) {
      toast('Permission denied', 'You cannot manage expenses.', 'danger')
      return null
    }
    if (!input.description || input.amount <= 0) {
      toast('Enter description and amount', undefined, 'warning')
      return null
    }
    const expense: Expense = { id: uid('exp'), ...input }
    setData({ expenses: [expense, ...state.expenses] })
    if (identityApiUrl()) {
      queueExpenseWrite('expenses.create', {
        clientId: expense.id,
        date: input.date,
        category: input.category,
        description: input.description,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        notes: input.notes,
      })
    } else {
      toast('Expense added', input.description)
    }
    return expense
  },

  createBom(input: BomInput) {
    if (!input.productId || !input.items.length) {
      toast('Add components', 'A BOM needs a finished product and at least one material.', 'warning')
      return null
    }
    const output = productById(input.productId)
    if (output && output.status !== 'active') {
      toast('This product is inactive.', output.name, 'warning')
      return null
    }
    const inactiveMaterial = input.items.find((item) => productById(item.productId)?.status !== 'active')
    if (inactiveMaterial) {
      toast('This product is inactive.', productById(inactiveMaterial.productId)?.name, 'warning')
      return null
    }
    if (identityApiUrl()) {
      if (!beginBomPost()) return null
      queueBomWrite('boms.create', { ...input, idempotencyKey: crypto.randomUUID() })
      return null
    }
    const product = productById(input.productId)
    const bom = {
      id: uid('bom'),
      name: input.name || `${product?.name ?? 'Product'} BOM`,
      productId: input.productId,
      outputQty: input.outputQty,
      outputUnit: input.outputUnit || product?.unit || 'KG',
      bulkYieldGrams: input.bulkYieldGrams,
      status: 'active' as const,
      notes: input.notes,
      items: input.items.filter((item) => item.qty > 0).map((item) => ({
        id: uid('bi'),
        productId: item.productId,
        qty: item.qty,
        unit: item.unit,
        wastagePct: item.wastagePct,
        notes: item.notes,
        consumptionMethod: bomConsumptionMethod(item),
      })),
    }
    setData({ boms: [bom, ...state.boms], products: applyBomCosts(state.products, [bom, ...state.boms]) })
    toast('BOM created', bom.name)
    return bom
  },

  updateBom(id: string, input: BomInput) {
    const existing = state.boms.find((bom) => bom.id === id)
    if (!existing) return
    if (identityApiUrl()) {
      if (!beginBomPost()) return
      queueBomWrite('boms.update', { id, ...input, idempotencyKey: crypto.randomUUID() })
      return
    }
    const boms = state.boms.map((bom) =>
      bom.id === id
        ? {
            ...bom,
            name: input.name,
            productId: input.productId,
            outputQty: input.outputQty,
            outputUnit: input.outputUnit,
            bulkYieldGrams: input.bulkYieldGrams ?? bom.bulkYieldGrams,
            notes: input.notes,
            items: input.items.filter((item) => item.qty > 0).map((item) => ({
              id: uid('bi'),
              productId: item.productId,
              qty: item.qty,
              unit: item.unit,
              wastagePct: item.wastagePct,
              notes: item.notes,
              consumptionMethod: bomConsumptionMethod(item),
            })),
          }
        : bom,
    )
    setData({
      boms,
      products: applyBomCosts(state.products, boms),
    })
    toast('BOM updated')
  },

  setBomStatus(id: string, status: 'active' | 'inactive') {
    if (identityApiUrl()) {
      if (!beginBomPost()) return
      queueBomWrite('boms.setStatus', { id, status, idempotencyKey: crypto.randomUUID() })
      return
    }
    const boms = state.boms.map((bom) => (bom.id === id ? { ...bom, status } : bom))
    setData({
      boms,
      products: applyBomCosts(state.products, boms),
    })
    toast(status === 'inactive' ? 'BOM deactivated' : 'BOM activated')
  },

  createPackingAssembly(input: PackingInput) {
    if (!hasPermission(state, 'manufacturing.create')) {
      toast('Permission denied', 'You cannot create packing / assembly.', 'danger')
      return null
    }
    if (identityApiUrl() && !beginManufacturingPost()) return null
    const built = buildPackingDraft(input)
    if (!built) {
      manufacturingPostInFlight = false
      return null
    }
    setData({ packingAssemblies: [built, ...(state.packingAssemblies ?? [])] })
    if (identityApiUrl()) {
      queueManufacturingWrite('packing.create', {
        clientId: built.id,
        productId: input.productId,
        bomId: input.bomId,
        warehouseId: input.warehouseId,
        plannedQty: input.plannedQty,
        actualQty: input.actualQty,
        notes: input.notes ?? '',
      })
    } else {
      toast('Packing saved', built.packingNo)
    }
    return built
  },

  updatePackingAssembly(id: string, input: PackingInput, options?: { refreshBom?: boolean }) {
    if (!hasPermission(state, 'manufacturing.edit')) {
      toast('Permission denied', 'You cannot edit packing / assembly.', 'danger')
      return null
    }
    const existing = (state.packingAssemblies ?? []).find((row) => row.id === id)
    if (!existing) {
      toast('Packing not found', undefined, 'warning')
      return null
    }
    if (existing.posted || existing.status !== 'draft') {
      toast('This packing can no longer be edited', undefined, 'warning')
      return null
    }
    const built = buildPackingDraft(input, existing, options)
    if (!built) return null
    const packing: PackingAssembly = {
      ...built,
      id: existing.id,
      packingNo: existing.packingNo,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
    }
    setData({
      packingAssemblies: (state.packingAssemblies ?? []).map((row) => (row.id === id ? packing : row)),
    })
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return packing
      queueManufacturingWrite(options?.refreshBom ? 'packing.refresh' : 'packing.update', {
        id,
        productId: packing.productId,
        bomId: packing.bomId,
        warehouseId: packing.warehouseId,
        plannedQty: packing.plannedQty,
        actualQty: packing.actualQty,
        notes: packing.notes,
      })
    } else {
      toast('Packing updated', packing.packingNo)
    }
    return packing
  },

  refreshPackingBom(id: string) {
    if (!hasPermission(state, 'manufacturing.edit')) {
      toast('Permission denied', 'You cannot edit packing / assembly.', 'danger')
      return null
    }
    const existing = (state.packingAssemblies ?? []).find((row) => row.id === id)
    if (!existing || existing.posted || existing.status !== 'draft') {
      toast('This packing can no longer be edited', undefined, 'warning')
      return null
    }
    return this.updatePackingAssembly(id, {
      productId: existing.productId,
      bomId: existing.bomId,
      warehouseId: existing.warehouseId,
      plannedQty: existing.plannedQty,
      actualQty: existing.actualQty,
      notes: existing.notes,
    }, { refreshBom: true })
  },

  cancelPackingAssembly(id: string) {
    if (!hasPermission(state, 'manufacturing.edit')) {
      toast('Permission denied', 'You cannot cancel packing / assembly.', 'danger')
      return false
    }
    const existing = (state.packingAssemblies ?? []).find((row) => row.id === id)
    if (!existing) {
      toast('Packing not found', undefined, 'warning')
      return false
    }
    if (existing.posted || existing.status === 'confirmed') {
      toast('Confirmed packing cannot be cancelled', undefined, 'warning')
      return false
    }
    if (existing.status === 'cancelled') return true
    setData({
      packingAssemblies: (state.packingAssemblies ?? []).map((row) =>
        row.id === id ? { ...row, status: 'cancelled' as const } : row,
      ),
    })
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return true
      queueManufacturingWrite('packing.cancel', { id })
    } else {
      toast('Packing cancelled', existing.packingNo, 'warning')
    }
    return true
  },

  confirmPackingAssembly(id: string, options?: { acceptSnapshot?: boolean }) {
    if (!hasPermission(state, 'manufacturing.complete')) {
      toast('Permission denied', 'You cannot confirm packing / assembly.', 'danger')
      return null
    }
    if (packingConfirmInFlight) {
      toast('Already posting', 'Wait for the current packing confirmation to finish.', 'warning')
      return null
    }
    const existing = (state.packingAssemblies ?? []).find((row) => row.id === id)
    if (!existing) {
      toast('Packing not found', undefined, 'warning')
      return null
    }
    if (existing.posted || existing.status === 'confirmed') {
      toast('This packing transaction has already been confirmed.', undefined, 'info')
      return existing
    }
    if (existing.status !== 'draft') {
      toast('Only draft packing can be confirmed', undefined, 'warning')
      return null
    }
    packingConfirmInFlight = true
    try {
      const posted = postPackingAssembly(existing, { acceptSnapshot: options?.acceptSnapshot === true })
      if (posted && identityApiUrl()) {
        if (!manufacturingPostInFlight) manufacturingPostInFlight = true
        queueManufacturingWrite('packing.confirm', {
          id,
          acceptSnapshot: options?.acceptSnapshot === true,
        })
      }
      return posted
    } finally {
      if (!identityApiUrl()) packingConfirmInFlight = false
    }
  },

  createAndConfirmPackingAssembly(input: PackingInput) {
    const created = this.createPackingAssembly(input)
    if (!created) return null
    const confirmed = this.confirmPackingAssembly(created.id)
    return confirmed ?? (state.packingAssemblies ?? []).find((row) => row.id === created.id) ?? created
  },

  createProductionOrder(input: ProductionInput) {
    if (!hasPermission(state, 'manufacturing.create')) {
      toast('Permission denied', 'You cannot create production.', 'danger')
      return null
    }
    const bom = state.boms.find((item) => item.id === input.bomId)
    const product = productById(input.productId)
    if (!bom || !product) {
      toast('Select product and BOM', undefined, 'warning')
      return null
    }
    if (product.status !== 'active') {
      toast('This product is inactive.', product.name, 'warning')
      return null
    }
    if (input.plannedQty <= 0) {
      toast('Enter a planned quantity', undefined, 'warning')
      return null
    }
    const consumptions = bomLinesForQty(bom, input.plannedQty)
    const sku = (product.sku.match(/[A-Za-z]+/)?.[0] ?? 'FG').slice(0, 4).toUpperCase()
    const stamp = '20260910'
    const seq = String(state.productionOrders.length + 1).padStart(3, '0')
    const order = {
      id: uid('po'),
      orderNo: nextDocNo(state.productionOrders.map((item) => item.orderNo), 'PO-', 4),
      date: nowIso(),
      productId: input.productId,
      bomId: input.bomId,
      warehouseId: input.warehouseId,
      plannedQty: input.plannedQty,
      actualQty: 0,
      unit: product.unit,
      plannedStart: input.plannedStart,
      plannedEnd: input.plannedEnd,
      status: input.status ?? 'planned',
      batchNo: `${sku}-2026-${stamp.slice(4)}-${seq}`,
      expiryDate: '2027-03-10',
      operator: input.operator || CURRENT_USER.name,
      notes: input.notes,
      consumptions,
      wastage: [],
      consumptionConfirmed: false,
      posted: false,
      costEstimate: consumptionCost(state, consumptions),
    }
    setData({ productionOrders: [order, ...state.productionOrders] })
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return order
      queueManufacturingWrite('productionOrders.create', {
        clientId: order.id,
        productId: input.productId,
        bomId: input.bomId,
        warehouseId: input.warehouseId,
        plannedQty: input.plannedQty,
        plannedStart: input.plannedStart,
        plannedEnd: input.plannedEnd,
        operator: input.operator,
        notes: input.notes,
        status: input.status ?? 'planned',
        batchNo: order.batchNo,
        expiryDate: order.expiryDate,
      })
    } else {
      toast('Production order created', order.orderNo)
    }
    return order
  },

  updateProductionOrder(id: string, patch: Partial<ProductionInput> & { plannedQty?: number; bomId?: string }) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.posted || order.status === 'completed' || order.status === 'cancelled') {
      toast('This order can no longer be edited', undefined, 'warning')
      return
    }
    const bomId = patch.bomId ?? order.bomId
    const plannedQty = patch.plannedQty ?? order.plannedQty
    const bom = state.boms.find((item) => item.id === bomId)
    const consumptions = bom ? bomLinesForQty(bom, plannedQty) : order.consumptions
    setData({
      productionOrders: state.productionOrders.map((item) =>
        item.id === id
          ? {
              ...item,
              productId: patch.productId ?? item.productId,
              bomId,
              warehouseId: patch.warehouseId ?? item.warehouseId,
              plannedQty,
              plannedStart: patch.plannedStart ?? item.plannedStart,
              plannedEnd: patch.plannedEnd ?? item.plannedEnd,
              operator: patch.operator ?? item.operator,
              notes: patch.notes ?? item.notes,
              unit: productById(patch.productId ?? item.productId)?.unit ?? item.unit,
              consumptions,
              consumptionConfirmed: false,
              costEstimate: consumptionCost(state, consumptions),
            }
          : item,
      ),
    })
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return
      queueManufacturingWrite('productionOrders.update', { id, ...patch })
    } else {
      toast('Production order updated')
    }
  },

  startProduction(id: string, options?: { ignoreShortage?: boolean }) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.posted) return false
    if (order.status === 'cancelled' || order.status === 'completed') return false
    const rows = materialAvailability(
      state,
      order.warehouseId,
      autoConsumptions(state.boms.find((item) => item.id === order.bomId), order.consumptions),
    )
    if (hasShortage(rows) && !options?.ignoreShortage) {
      toast('Material shortage', 'Resolve shortages or create a purchase request before starting.', 'danger')
      return false
    }
    if (hasShortage(rows) && options?.ignoreShortage) {
      toast('Started with shortage', 'Prototype allowed start despite missing materials.', 'warning')
    }
    setData({
      productionOrders: state.productionOrders.map((item) =>
        item.id === id
          ? { ...item, status: 'in_progress' as const, actualStart: item.actualStart ?? nowIso() }
          : item,
      ),
    })
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return true
      queueManufacturingWrite('productionOrders.start', { id, ignoreShortage: options?.ignoreShortage === true })
    } else {
      toast('Production started', order.orderNo)
    }
    return true
  },

  pauseProduction(id: string) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.status !== 'in_progress') {
      toast('Only in-progress orders can be paused', undefined, 'info')
      return
    }
    setData({
      productionOrders: state.productionOrders.map((item) => (item.id === id ? { ...item, status: 'paused' as const } : item)),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.pause', { id })
    else toast('Production paused', order.orderNo, 'info')
  },

  resumeProduction(id: string) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.status !== 'paused') return
    setData({
      productionOrders: state.productionOrders.map((item) => (item.id === id ? { ...item, status: 'in_progress' as const } : item)),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.resume', { id })
    else toast('Production resumed', order.orderNo)
  },

  cancelProduction(id: string) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.posted || order.status === 'completed') {
      toast('Completed orders cannot be cancelled', undefined, 'warning')
      return
    }
    setData({
      productionOrders: state.productionOrders.map((item) => (item.id === id ? { ...item, status: 'cancelled' as const } : item)),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.cancel', { id })
    else toast('Production cancelled', order.orderNo, 'warning')
  },

  updateConsumption(id: string, lines: Array<{ productId: string; actualQty: number; notes?: string }>) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.posted) return
    const consumptions = order.consumptions.map((line) => {
      const next = lines.find((item) => item.productId === line.productId)
      return next ? { ...line, actualQty: next.actualQty, notes: next.notes ?? line.notes } : line
    })
    setData({
      productionOrders: state.productionOrders.map((item) =>
        item.id === id
          ? { ...item, consumptions, consumptionConfirmed: false, costEstimate: consumptionCost(state, consumptions) }
          : item,
      ),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.updateConsumption', { id, lines })
  },

  addConsumptionLine(id: string, productId: string, qty: number) {
    const order = state.productionOrders.find((item) => item.id === id)
    const product = productById(productId)
    if (!order || !product || order.posted) return
    if (order.consumptions.some((line) => line.productId === productId)) {
      toast('Material already on this order', undefined, 'info')
      return
    }
    const consumptions = [
      ...order.consumptions,
      { productId, expectedQty: 0, actualQty: qty, unit: product.unit, notes: 'Extra material' },
    ]
    setData({
      productionOrders: state.productionOrders.map((item) =>
        item.id === id ? { ...item, consumptions, consumptionConfirmed: false, costEstimate: consumptionCost(state, consumptions) } : item,
      ),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.addLine', { id, productId, qty })
    else toast('Extra material added', product.name)
  },

  confirmConsumption(id: string) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.posted) return
    setData({
      productionOrders: state.productionOrders.map((item) => (item.id === id ? { ...item, consumptionConfirmed: true } : item)),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.confirmConsumption', { id })
    else toast('Consumption confirmed', order.orderNo)
  },

  recordWastage(id: string, input: { kind: WastageKind; productId?: string; qty: number; unit: string; reason: string; notes: string }) {
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order || order.status === 'cancelled') return
    if (input.qty <= 0) {
      toast('Enter a wastage quantity', undefined, 'warning')
      return
    }
    const row: ProductionWastage = { id: uid('wst'), ...input }
    setData({
      productionOrders: state.productionOrders.map((item) => (item.id === id ? { ...item, wastage: [...item.wastage, row] } : item)),
    })
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.recordWastage', { id, ...input })
    else toast('Wastage recorded')
  },

  completeProduction(id: string, input: { actualQty: number; batchNo: string; expiryDate?: string }) {
    if (!hasPermission(state, 'manufacturing.complete')) {
      toast('Permission denied', 'You cannot complete production.', 'danger')
      return false
    }
    const order = state.productionOrders.find((item) => item.id === id)
    if (!order) return false
    if (order.posted || order.status === 'completed') {
      toast('Already posted', undefined, 'info')
      return false
    }
    if (order.status !== 'in_progress' && order.status !== 'paused') {
      toast('Start production first', undefined, 'warning')
      return false
    }
    if (input.actualQty <= 0) {
      toast('Enter actual quantity', undefined, 'warning')
      return false
    }
    if (!state.settings.allowNegativeStock) {
      for (const line of autoConsumptions(state.boms.find((item) => item.id === order.bomId), order.consumptions)) {
        const available = getQty(line.productId, order.warehouseId)
        if (line.actualQty > available) {
          const product = productById(line.productId)
          toast('Insufficient material', `${product?.name ?? 'Item'} has ${available} ${line.unit}.`, 'danger')
          return false
        }
      }
    }
    const date = nowIso()
    let inventory = state.inventory
    let movements = state.stockMovements
    for (const line of autoConsumptions(state.boms.find((item) => item.id === order.bomId), order.consumptions)) {
      if (line.actualQty <= 0) continue
      const applied = addMovement(movements, inventory, {
        date,
        reference: order.orderNo,
        productId: line.productId,
        warehouseId: order.warehouseId,
        type: 'production_out',
        stockIn: 0,
        stockOut: line.actualQty,
        notes: 'Material consumption',
      })
      inventory = applied.inventory
      movements = applied.movements
    }
    const fgIn = addMovement(movements, inventory, {
      date,
      reference: order.orderNo,
      productId: order.productId,
      warehouseId: order.warehouseId,
      type: 'production_in',
      stockIn: input.actualQty,
      stockOut: 0,
      notes: 'Finished goods',
    })
    inventory = fgIn.inventory
    movements = fgIn.movements
    const yieldLoss = round2(Math.max(0, order.plannedQty - input.actualQty))
    const batchNo = input.batchNo || order.batchNo
    const batches = [
      {
        id: uid('bch'),
        productId: order.productId,
        warehouseId: order.warehouseId,
        batchNo,
        qty: input.actualQty,
        expiry: input.expiryDate,
        productionDate: date,
        productionOrderId: order.id,
      },
      ...state.batches,
    ]
    const wastage = yieldLoss > 0 && !order.wastage.some((row) => row.kind === 'yield_variance')
      ? [...order.wastage, { id: uid('wst'), kind: 'yield_variance' as const, productId: order.productId, qty: yieldLoss, unit: order.unit, reason: 'Yield variance', notes: '' }]
      : order.wastage
    setData({
      inventory,
      stockMovements: movements,
      batches,
      productionOrders: state.productionOrders.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'completed' as const,
              posted: true,
              consumptionConfirmed: true,
              actualQty: input.actualQty,
              actualEnd: date,
              batchNo,
              expiryDate: input.expiryDate,
              wastage,
              costEstimate: consumptionCost(state, item.consumptions),
            }
          : item,
      ),
    })
    notify('production', 'Production completed', `${order.orderNo} posted ${input.actualQty} ${order.unit} (${batchNo}).`, '/manufacturing/history')
    for (const line of order.consumptions) {
      const qty = inventory.find((row) => row.productId === line.productId && row.warehouseId === order.warehouseId)?.qty ?? 0
      maybeStockAlerts(line.productId, order.warehouseId, qty)
    }
    emit()
    if (identityApiUrl()) {
      if (!beginManufacturingPost()) return true
      queueManufacturingWrite('productionOrders.complete', {
        id,
        actualQty: input.actualQty,
        batchNo,
        expiryDate: input.expiryDate,
      })
    } else {
      toast('Production completed', `${order.orderNo} · ${batchNo}`)
    }
    return true
  },

  createPurchaseRequest(orderId: string) {
    const order = state.productionOrders.find((item) => item.id === orderId)
    if (!order) return
    const rows = materialAvailability(
      state,
      order.warehouseId,
      autoConsumptions(state.boms.find((item) => item.id === order.bomId), order.consumptions),
    ).filter((row) => row.shortage > 0)
    if (!rows.length) {
      toast('No shortages', 'All materials are available.', 'info')
      return
    }
    const names = rows
      .map((row) => `${productById(row.productId)?.name ?? 'Material'} ${row.shortage} ${row.unit}`)
      .join(', ')
    notify('production', 'Purchase request (preview)', `PRQ created for ${order.orderNo}: ${names}`, '/purchases/new')
    toast('Purchase request created', 'Preview only — not sent to Purchases yet.', 'info')
    if (identityApiUrl()) queueManufacturingWrite('productionOrders.createPurchaseRequest', { id: orderId })
  },

  acceptSession(id: string) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status === 'cancelled' || session.status !== 'planned') {
      toast('Only a planned session can be accepted', undefined, 'warning')
      return
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Accept, start, and complete only run for the current system date.', 'warning')
      return
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return
    }
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id ? { ...item, status: 'accepted' as const, acceptedBy: user.name, acceptedAt: nowIso() } : item,
      ),
    })
    queueSessionWrite('sessions.accept', { id })
    toast('Production accepted', session.reference)
  },

  startSession(id: string, input: { recipePhoto: string; recipePhotoName: string }) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status === 'cancelled') {
      toast('Accept production before starting', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Accept, start, and complete only run for the current system date.', 'warning')
      return false
    }
    if (session.status === 'planned') {
      toast('Accept production first', undefined, 'warning')
      return false
    }
    if (session.status === 'in_progress') {
      toast('Production already started', undefined, 'warning')
      return false
    }
    if (session.status !== 'accepted') {
      toast('Accept production before starting', undefined, 'warning')
      return false
    }
    if (!canStartAcceptedSession(user, session)) {
      toast('Permission denied', 'Only the staff member who accepted this session can start production.', 'danger')
      return false
    }
    if (!canStartProductionWithPhoto(input.recipePhoto, input.recipePhotoName)) {
      toast('Upload recipe photo', 'Photograph the process-room recipe sheet. It is evidence only — BOM stays the source of requirements.', 'warning')
      return false
    }
    const plan = buildSessionPlan(state, session)
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'in_progress' as const,
              startedBy: user.name,
              startedAt: nowIso(),
              recipePhoto: input.recipePhoto,
              recipePhotoName: input.recipePhotoName,
              uploadedBy: user.name,
              uploadedAt: nowIso(),
              picking: plan.picking,
              materialAllocations: item.materialAllocations ?? [],
              materialAudits: item.materialAudits ?? [],
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.start', {
      id,
      recipePhoto: input.recipePhoto,
      recipePhotoName: input.recipePhotoName,
    })
    toast('Production started', 'Picking list is ready.')
    return true
  },

  updatePlannedSession(id: string, input: { productionDate: string; notes?: string; items: Array<{ productId: string; targetQty: number }> }) {
    const session = state.productionSessions.find((item) => item.id === id)
    if (!session) return false
    if (!hasPermission(state, 'manufacturing.plan.edit')) {
      toast('Permission denied', 'You cannot edit a production plan.', 'danger')
      return false
    }
    if (session.status !== 'planned') {
      toast('Normal edit is not allowed after the plan is accepted', 'Use Amend Plan for accepted or in-progress sessions.', 'warning')
      return false
    }
    if (!input.items.length) {
      toast('Add products to the daily plan', undefined, 'warning')
      return false
    }
    if (input.items.some((row) => !Number.isFinite(row.targetQty) || row.targetQty <= 0)) {
      toast('Target must be greater than zero', undefined, 'warning')
      return false
    }
    const nextItems = input.items.map((row) => {
      const existing = session.items.find((item) => item.productId === row.productId)
      const bom = state.boms.find((item) => item.productId === row.productId && item.status === 'active')
      if (existing) {
        return {
          ...existing,
          bomId: bom?.id ?? existing.bomId,
          originalTargetQty: row.targetQty,
          targetQty: row.targetQty,
        }
      }
      return {
        id: uid('psi'),
        sessionId: id,
        productId: row.productId,
        bomId: bom?.id ?? '',
        originalTargetQty: row.targetQty,
        targetQty: row.targetQty,
        actualQty: 0,
        shortProductionQty: 0,
        shortProductionReason: '',
        productionBalanceQty: 0,
        balanceLocation: 'Main Warehouse',
        balanceContainer: '',
        wasteQty: 0,
        wasteReason: '',
        notes: '',
        displayQty: 0,
        cartonQty: 0,
      }
    })
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              productionDate: input.productionDate,
              notes: input.notes ?? item.notes,
              items: nextItems,
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.update', {
      id,
      productionDate: input.productionDate,
      notes: input.notes ?? session.notes,
      items: input.items,
    })
    toast('Production plan updated', session.reference)
    return true
  },

  cancelPlannedSession(id: string) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session) return false
    if (!hasPermission(state, 'manufacturing.plan.edit')) {
      toast('Permission denied', 'You cannot cancel a production plan.', 'danger')
      return false
    }
    if (session.status !== 'planned') {
      toast('Only planned sessions can be cancelled', 'Accepted or started sessions cannot be deleted.', 'warning')
      return false
    }
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'cancelled' as const,
              cancelledBy: user.name,
              cancelledAt: nowIso(),
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.cancelPlanned', { id })
    toast('Production plan cancelled', session.reference, 'warning')
    return true
  },

  amendSessionPlan(id: string, items: Array<{ productId: string; targetQty: number }>, reason: string) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session) return false
    if (!hasPermission(state, 'manufacturing.plan.amend')) {
      toast('Permission denied', 'You cannot amend a production plan.', 'danger')
      return false
    }
    if (session.status === 'planned') {
      toast('Use Edit for planned sessions', 'Amend Plan is only for accepted or in-progress sessions.', 'warning')
      return false
    }
    if (!canAmendPlanStatus(session.status)) {
      toast('This plan cannot be amended', 'Completed and cancelled sessions are view only.', 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Target changes are only for today\'s operational session.', 'warning')
      return false
    }
    if (!reason.trim()) {
      toast('Enter a reason', 'Every amendment must be explained.', 'warning')
      return false
    }
    const changes: Array<{ productId: string; originalTarget: number; newTarget: number }> = []
    for (const item of session.items) {
      const next = items.find((row) => row.productId === item.productId)
      if (!next) continue
      const newTarget = Number(next.targetQty)
      if (!Number.isFinite(newTarget) || newTarget <= 0) {
        toast('Target must be greater than zero', undefined, 'warning')
        return false
      }
      if (newTarget < (item.actualQty || 0)) {
        toast('New target cannot be lower than actual production completed.', undefined, 'warning')
        return false
      }
      if (newTarget !== item.targetQty) {
        changes.push({ productId: item.productId, originalTarget: item.targetQty, newTarget })
      }
    }
    if (!changes.length) {
      toast('No target changes', 'New targets match the current plan.', 'info')
      return false
    }
    const updatedItems = session.items.map((item) => {
      const change = changes.find((row) => row.productId === item.productId)
      return change ? { ...item, targetQty: change.newTarget } : item
    })
    const nextSession = { ...session, items: updatedItems }
    const plan = buildSessionPlan(state, nextSession)
    const merged = mergePicking(session.picking, plan.picking)
    const changedAt = nowIso()
    const logs = changes.map((change) => ({
      id: uid('tcl'),
      sessionId: id,
      productId: change.productId,
      originalTarget: change.originalTarget,
      newTarget: change.newTarget,
      reason: reason.trim(),
      changedBy: user.name,
      changedAt,
    }))
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              items: updatedItems,
              picking: merged.picking,
              targetChanges: [...(item.targetChanges ?? []), ...logs],
              materialAllocations: item.materialAllocations,
              materialAudits: item.materialAudits,
              excessReturns: [
                ...item.excessReturns,
                ...merged.excess.map((row) => ({
                  id: uid('ex'),
                  productId: row.productId,
                  qty: row.qty,
                  unit: row.unit,
                  status: 'to_return' as const,
                  notes: `Amendment ${row.productId}`,
                })),
              ],
            }
          : item,
      ),
    })
    const summary = changes
      .map((change) => `${productById(change.productId)?.name ?? change.productId}: ${change.originalTarget} → ${change.newTarget}`)
      .join(', ')
    queueSessionWrite('sessions.amend', { id, items, reason: reason.trim() })
    toast('Production plan amended', summary)
    return true
  },

  changeSessionTarget(id: string, productId: string, newTarget: number, reason: string) {
    return this.amendSessionPlan(id, [{ productId, targetQty: newTarget }], reason)
  },

  togglePickingLine(id: string, lineId: string, picked?: boolean) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Picking is only for in-progress sessions', undefined, 'info')
      return
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Picking is only for today\'s operational session.', 'warning')
      return
    }
    const line = session.picking.find((item) => item.id === lineId)
    if (!line) return
    const nextPicked = picked ?? !line.picked
    let materialAllocations = session.materialAllocations
    let materialAudits = session.materialAudits
    if (
      Array.isArray(session.materialAllocations) &&
      isRawStorePickingLine(line) &&
      nextPicked &&
      !line.picked
    ) {
      const alreadyPicked = session.materialAllocations.some(
        (row) => row.productId === line.productId && row.source === 'picking',
      )
      if (!alreadyPicked) {
        const allocation = pickingAllocationFromLine(id, line)
        materialAllocations = [...session.materialAllocations, allocation]
        materialAudits = [
          ...(session.materialAudits ?? []),
          makeMaterialAudit({
            sessionId: id,
            productId: line.productId,
            action: 'PICKING_ALLOCATED',
            source: 'picking',
            purchaseQty: allocation.purchaseQty,
            purchaseUnit: allocation.purchaseUnit,
            baseQty: allocation.baseQty,
            baseUnit: allocation.baseUnit,
            createdBy: user.name,
            createdAt: allocation.createdAt,
          }),
        ]
      }
    }
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              picking: item.picking.map((row) => (row.id === lineId ? { ...row, picked: nextPicked } : row)),
              materialAllocations,
              materialAudits,
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.togglePicking', { id, lineId, picked: nextPicked })
  },

  addSessionMaterial(
    id: string,
    input: {
      productId: string
      mode: 'purchase' | 'loose'
      purchaseQty?: number
      looseQty?: number
      containerType?: string
      notes?: string
    },
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Add material only during production', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Material can only be added to today\'s operational session.', 'warning')
      return false
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return false
    }
    if (!Array.isArray(session.materialAllocations)) {
      toast('This session has no material allocation ledger', 'Legacy sessions keep stored picking quantities.', 'warning')
      return false
    }
    const product = productById(input.productId)
    if (!product) {
      toast('Select a material', undefined, 'warning')
      return false
    }
    const at = nowIso()
    let allocation: ProductionMaterialAllocation
    if (input.mode === 'loose') {
      const looseQty = round2(Number(input.looseQty))
      if (!Number.isFinite(looseQty) || looseQty <= 0) {
        toast('Enter a loose quantity', undefined, 'warning')
        return false
      }
      allocation = {
        id: uid('pma'),
        sessionId: id,
        productId: input.productId,
        source: 'loose',
        baseQty: looseQty,
        baseUnit: product.unit,
        containerType: (input.containerType || 'TONG').trim() || 'TONG',
        notes: input.notes?.trim() || undefined,
        createdBy: user.name,
        createdAt: at,
      }
    } else {
      const purchaseQty = round2(Number(input.purchaseQty))
      if (!Number.isFinite(purchaseQty) || purchaseQty <= 0) {
        toast('Enter a purchase quantity', undefined, 'warning')
        return false
      }
      const purchaseUnit = product.purchaseUnit || product.unit
      const baseQty = round2(qtyToBaseUnit(purchaseQty, purchaseUnit, product) ?? purchaseQty)
      allocation = {
        id: uid('pma'),
        sessionId: id,
        productId: input.productId,
        source: 'additional',
        purchaseQty,
        purchaseUnit,
        baseQty,
        baseUnit: product.unit,
        notes: input.notes?.trim() || undefined,
        createdBy: user.name,
        createdAt: at,
      }
    }
    const source = allocation.source as ProductionMaterialAllocationSource
    const audit = makeMaterialAudit({
      sessionId: id,
      productId: input.productId,
      action: source === 'loose' ? 'LOOSE_MATERIAL_ALLOCATED' : 'MATERIAL_ADDED',
      source,
      purchaseQty: allocation.purchaseQty,
      purchaseUnit: allocation.purchaseUnit,
      baseQty: allocation.baseQty,
      baseUnit: allocation.baseUnit,
      containerType: allocation.containerType,
      notes: allocation.notes,
      createdBy: user.name,
      createdAt: at,
    })
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              materialAllocations: [...(item.materialAllocations ?? []), allocation],
              materialAudits: [...(item.materialAudits ?? []), audit],
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.addMaterial', {
      id,
      productId: input.productId,
      mode: input.mode,
      purchaseQty: input.purchaseQty,
      looseQty: input.looseQty,
      containerType: input.containerType,
      notes: input.notes,
    })
    toast(
      source === 'loose' ? 'Loose material added' : 'Material added',
      `${product.name} · ${allocation.purchaseQty != null && allocation.purchaseUnit ? `${allocation.purchaseQty} ${allocation.purchaseUnit} · ` : ''}${allocation.baseQty} ${allocation.baseUnit}`,
    )
    return true
  },

  saveProductionResult(
    id: string,
    results: Array<{
      productId: string
      actualQty: number
      productionBalanceQty: number
      balanceLocation: string
      balanceContainer: string
      wasteQty: number
      shortProductionReason: string
      notes: string
      carryForward?: boolean
    }>,
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Start production first', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Complete Production only runs for the current system date.', 'warning')
      return false
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return false
    }
    if (session.posted) {
      toast('Already posted', undefined, 'info')
      return false
    }
    for (const item of session.items) {
      const result = results.find((row) => row.productId === item.productId)
      if (!result || result.actualQty < 0) {
        toast('Enter actual quantity for every product', undefined, 'warning')
        return false
      }
      if (result.productionBalanceQty > 0 && (!result.balanceLocation || !result.balanceContainer)) {
        toast('Storage and box required', 'Production balance must have a location and container.', 'warning')
        return false
      }
      if (result.productionBalanceQty > 0 && !isActiveBalanceStorageBox(state, session.warehouseId, result.balanceContainer)) {
        toast('Select a valid Storage Box', 'Production balance must use an active Warehouse Map storage box.', 'warning')
        return false
      }
      if (result.actualQty < item.targetQty && !result.carryForward && !result.shortProductionReason) {
        toast('Select a reason', `${productById(item.productId)?.name} is below target. Choose Carry Forward or Short Production.`, 'warning')
        return false
      }
    }
    const savedAt = nowIso()
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              resultSavedBy: user.name,
              resultSavedAt: savedAt,
              items: item.items.map((row) => {
                const result = results.find((entry) => entry.productId === row.productId)!
                const carryForward = Boolean(result.carryForward) && result.actualQty < row.targetQty
                return {
                  ...row,
                  actualQty: result.actualQty,
                  productionBalanceQty: result.productionBalanceQty,
                  balanceLocation: result.balanceLocation,
                  balanceContainer: result.balanceContainer,
                  wasteQty: result.wasteQty,
                  shortProductionQty: carryForward ? 0 : Math.max(0, row.targetQty - result.actualQty),
                  shortProductionReason: carryForward ? '' : result.shortProductionReason,
                  notes: result.notes,
                  carryForward,
                  carriedForwardAt: undefined,
                  carriedForwardBy: undefined,
                }
              }),
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.saveResult', { id, results })
    toast('Production result saved', session.reference)
    return true
  },

  saveFinishedGoodsDistribution(
    id: string,
    results: Array<{ productId: string; displayQty: number; cartonQty: number }>,
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Start production first', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Complete Production only runs for the current system date.', 'warning')
      return false
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return false
    }
    if (session.posted) {
      toast('Already posted', undefined, 'info')
      return false
    }
    if (!session.resultSavedAt) {
      toast('Save Production Result first', 'Step 2 is available after Step 1 is saved.', 'warning')
      return false
    }
    for (const item of session.items) {
      const result = results.find((row) => row.productId === item.productId)
      const displayQty = round2(result?.displayQty || 0)
      const cartonQty = round2(result?.cartonQty || 0)
      if (displayQty < 0 || cartonQty < 0) {
        toast('Distribution cannot be negative', undefined, 'warning')
        return false
      }
      if (round2(displayQty + cartonQty) !== round2(item.actualQty)) {
        toast(
          'Distribution must equal actual',
          `${productById(item.productId)?.name}: Display ${formatQty(displayQty)} + Carton ${formatQty(cartonQty)} must equal ${formatQty(item.actualQty)} PACK.`,
          'warning',
        )
        return false
      }
    }
    const savedAt = nowIso()
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              distributionSavedBy: user.name,
              distributionSavedAt: savedAt,
              items: item.items.map((row) => {
                const result = results.find((entry) => entry.productId === row.productId)!
                return {
                  ...row,
                  displayQty: round2(result.displayQty || 0),
                  cartonQty: round2(result.cartonQty || 0),
                }
              }),
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.saveDistribution', { id, results })
    toast('Finished goods distribution saved', session.reference)
    return true
  },

  saveMaterialClosingDraft(
    id: string,
    closing: {
      acknowledged: boolean
      inputs: Array<{ productId: string; fullUnits: number; looseQty: number }>
    },
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Start production first', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Complete Production only runs for the current system date.', 'warning')
      return false
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return false
    }
    if (session.posted) {
      toast('Already posted', undefined, 'info')
      return false
    }
    if (!session.distributionSavedAt) {
      toast('Save Finished Goods Distribution first', 'Step 3 is available after Step 2 is saved.', 'warning')
      return false
    }
    if (!closing.acknowledged) {
      toast('Acknowledge the physical check', 'Tick the material balance acknowledgement before saving.', 'warning')
      return false
    }
    const closingBuilt = buildSessionMaterialClosing(state, session, closing.inputs ?? [])
    if (!closingBuilt.ok) {
      toast('Finish Material Closing Check', closingBuilt.reason, 'warning')
      return false
    }
    const savedAt = nowIso()
    const significant = closingBuilt.lines.filter((row) => isSignificantVariance(row))
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'in_progress' as const,
              posted: false,
              materialClosing: {
                checkedAt: savedAt,
                checkedBy: user.name,
                acknowledged: true,
                significantVariance: significant.length > 0,
                lines: closingBuilt.lines,
              },
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.saveMaterialClosing', {
      id,
      acknowledged: true,
      inputs: closing.inputs ?? [],
    })
    toast('Material closing saved', session.reference)
    return true
  },

  completeSession(
    id: string,
    results: Array<{
      productId: string
      actualQty: number
      productionBalanceQty: number
      balanceLocation: string
      balanceContainer: string
      wasteQty: number
      shortProductionReason: string
      notes: string
      displayQty: number
      cartonQty: number
      carryForward?: boolean
    }>,
    closing?: {
      acknowledged: boolean
      inputs: Array<{ productId: string; fullUnits: number; looseQty: number }>
    },
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'in_progress') {
      toast('Start production first', undefined, 'warning')
      return false
    }
    if (!isSessionOperationalToday(session)) {
      toast("Not today's production", 'Complete Production only runs for the current system date.', 'warning')
      return false
    }
    if (!canEditSession(user.role, session.status)) {
      toast('Permission denied', undefined, 'danger')
      return false
    }
    if (session.posted) {
      toast('Already posted', undefined, 'info')
      return false
    }
    if (!closing?.acknowledged) {
      toast('Acknowledge the physical check', 'Tick the material balance acknowledgement before completing.', 'warning')
      return false
    }
    const closingBuilt = buildSessionMaterialClosing(state, session, closing.inputs ?? [])
    if (!closingBuilt.ok) {
      toast('Finish Material Closing Check', closingBuilt.reason, 'warning')
      return false
    }
    for (const item of session.items) {
      const result = results.find((row) => row.productId === item.productId)
      if (!result || result.actualQty < 0) {
        toast('Enter actual quantity for every product', undefined, 'warning')
        return false
      }
      if (result.productionBalanceQty > 0 && (!result.balanceLocation || !result.balanceContainer)) {
        toast('Storage and box required', 'Production balance must have a location and container.', 'warning')
        return false
      }
      if (result.productionBalanceQty > 0 && !isActiveBalanceStorageBox(state, session.warehouseId, result.balanceContainer)) {
        toast('Select a valid Storage Box', 'Production balance must use an active Warehouse Map storage box.', 'warning')
        return false
      }
      const carryForward = Boolean(result.carryForward ?? item.carryForward) && result.actualQty < item.targetQty
      if (result.actualQty < item.targetQty && !carryForward && !result.shortProductionReason) {
        toast('Select a reason', `${productById(item.productId)?.name} is below target. Choose Carry Forward or Short Production.`, 'warning')
        return false
      }
      const displayQty = round2(result.displayQty || 0)
      const cartonQty = round2(result.cartonQty || 0)
      if (displayQty < 0 || cartonQty < 0) {
        toast('Distribution cannot be negative', undefined, 'warning')
        return false
      }
      if (round2(displayQty + cartonQty) !== round2(result.actualQty)) {
        toast(
          'Distribution must equal actual',
          `${productById(item.productId)?.name}: Display ${formatQty(displayQty)} + Carton ${formatQty(cartonQty)} must equal ${formatQty(result.actualQty)} PACK.`,
          'warning',
        )
        return false
      }
    }
    const date = nowIso()
    const items = session.items.map((item) => {
      const result = results.find((row) => row.productId === item.productId)!
      const carryForward = Boolean(result.carryForward ?? item.carryForward) && result.actualQty < item.targetQty
      return {
        ...item,
        actualQty: result.actualQty,
        productionBalanceQty: result.productionBalanceQty,
        balanceLocation: result.balanceLocation,
        balanceContainer: result.balanceContainer,
        wasteQty: result.wasteQty,
        shortProductionQty: carryForward ? 0 : Math.max(0, item.targetQty - result.actualQty),
        shortProductionReason: carryForward ? '' : result.shortProductionReason,
        notes: result.notes,
        displayQty: round2(result.displayQty || 0),
        cartonQty: round2(result.cartonQty || 0),
        carryForward,
        carriedForwardAt: carryForward ? date : undefined,
        carriedForwardBy: carryForward ? user.name : undefined,
      }
    })
    const working = { ...session, items }
    const plan = buildSessionPlan(state, working)
    let inventory = state.inventory
    let movements = state.stockMovements
    let balances = state.productionBalances
    let displayStocks = state.displayStocks ?? []
    const apply = (input: Parameters<typeof addMovement>[2]) => {
      const next = addMovement(movements, inventory, input)
      inventory = next.inventory
      movements = next.movements
    }

    for (const req of plan.products) {
      for (const alloc of req.balanceUsed) {
        balances = balances.map((row) => {
          if (row.id !== alloc.balanceId) return row
          const qty = round2(row.quantity - alloc.qty)
          return { ...row, quantity: Math.max(0, qty), status: qty <= 0.001 ? 'consumed' as const : row.status }
        })
        apply({
          date,
          reference: session.reference,
          productId: req.productId,
          warehouseId: session.warehouseId,
          type: 'production_balance_out',
          stockIn: 0,
          stockOut: alloc.qty,
          notes: `Use production balance ${alloc.container}`,
          skipInventory: true,
        })
      }
    }

    for (const raw of plan.consolidatedRaw) {
      if (sessionComponentIsManual(state.boms, session.items, raw.productId)) continue
      const closingLine = closingBuilt.lines.find((row) => row.productId === raw.productId)
      const outQty = closingLine ? closingLine.actualUsedQty : raw.qty
      if (outQty <= 0) continue
      apply({
        date,
        reference: session.reference,
        productId: raw.productId,
        warehouseId: session.warehouseId,
        type: 'production_out',
        stockIn: 0,
        stockOut: outQty,
        notes: closingLine
          ? `Material closing actual used ${outQty}`
          : 'Consolidated material consumption',
      })
    }

    for (const item of items) {
      if (item.actualQty > 0) {
        apply({
          date,
          reference: session.reference,
          productId: item.productId,
          warehouseId: session.warehouseId,
          type: 'production_in',
          stockIn: item.actualQty,
          stockOut: 0,
          notes: 'Finished goods packs',
        })
      }
      if (item.displayQty > 0) {
        displayStocks = applyDisplayDelta(displayStocks, item.productId, session.warehouseId, item.displayQty, date, uid('ds'))
      }
      if (item.productionBalanceQty > 0) {
        balances = [
          {
            id: uid('pb'),
            productId: item.productId,
            quantity: item.productionBalanceQty,
            unit: 'g',
            location: item.balanceLocation,
            container: item.balanceContainer,
            warehouseId: session.warehouseId,
            productionDate: date,
            productionReference: session.reference,
            status: 'available' as const,
          },
          ...balances,
        ]
        apply({
          date,
          reference: session.reference,
          productId: item.productId,
          warehouseId: session.warehouseId,
          type: 'production_balance_in',
          stockIn: item.productionBalanceQty,
          stockOut: 0,
          notes: `Production balance ${item.balanceContainer}`,
          skipInventory: true,
        })
      }
      if (item.wasteQty > 0) {
        apply({
          date,
          reference: session.reference,
          productId: 'p-pouch',
          warehouseId: session.warehouseId,
          type: 'production_wastage',
          stockIn: 0,
          stockOut: 0,
          notes: `Packaging waste ${item.wasteQty}g · ${productById(item.productId)?.name}`,
          skipInventory: true,
        })
      }
    }

    const significant = closingBuilt.lines.filter((row) => isSignificantVariance(row))
    const previousClosing = session.materialClosing
    const materialClosing = {
      checkedAt: previousClosing?.checkedBy ? previousClosing.checkedAt : date,
      checkedBy: previousClosing?.checkedBy || user.name,
      acknowledged: true,
      significantVariance: significant.length > 0,
      lines: closingBuilt.lines,
    }
    const closingAudits = closingBuilt.lines.map((row) =>
      makeMaterialAudit({
        sessionId: id,
        productId: row.productId,
        action: 'MATERIAL_CLOSING_RECORDED',
        baseQty: row.actualUsedQty,
        baseUnit: productById(row.productId)?.unit,
        notes: `Remaining ${row.remainingQty} · allocated ${row.availableQty}`,
        createdBy: user.name,
        createdAt: date,
      }),
    )
    const completedAudit = makeMaterialAudit({
      sessionId: id,
      productId: session.items[0]?.productId ?? '',
      action: 'PRODUCTION_COMPLETED',
      notes: session.reference,
      createdBy: user.name,
      createdAt: date,
    })
    setData({
      inventory,
      stockMovements: movements,
      productionBalances: balances,
      displayStocks,
      productionSessions: state.productionSessions.map((item) =>
        item.id === id
          ? {
              ...item,
              items,
              status: 'completed' as const,
              posted: true,
              completedBy: user.name,
              completedAt: date,
              picking: plan.picking.map((line) => {
                const previous = session.picking.find((row) => row.id === line.id)
                return { ...line, picked: previous?.picked ?? true }
              }),
              materialClosing,
              materialAllocations: item.materialAllocations ?? session.materialAllocations,
              materialAudits: [...(item.materialAudits ?? session.materialAudits ?? []), ...closingAudits, completedAudit],
            }
          : item,
      ),
    })
    notify('production', 'Production completed', `${session.reference} posted.`, '/manufacturing/history')
    if (significant.length) {
      const names = significant
        .map((row) => {
          const name = productById(row.productId)?.name ?? 'Material'
          return `${name} ${row.variancePercent > 0 ? '+' : ''}${row.variancePercent}%`
        })
        .join(', ')
      try {
        notify('production', 'Significant material variance', `${session.reference}: ${names}`, `/manufacturing/history/${session.id}`)
      } catch {
        /* notification must not block completion */
      }
    }
    emit()
    queueSessionWrite('sessions.complete', { id, results, closing })
    toast('Production completed', session.reference)
    return true
  },

  continueCarryForward(originSessionId: string, originItemId: string) {
    const user = currentUser(state)
    if (!canRunProduction(user.role)) {
      toast('Permission denied', 'You cannot continue production.', 'danger')
      return null
    }
    const originSession = state.productionSessions.find((item) => item.id === originSessionId)
    const origin = originSession?.items.find((item) => item.id === originItemId)
    if (!originSession || !origin) {
      toast('Carry Forward not found', undefined, 'warning')
      return null
    }
    if (!originSession.posted || originSession.status !== 'completed' || !origin.carryForward) {
      toast('Carry Forward is not ready', 'Finish and complete the original production first.', 'warning')
      return null
    }
    const remaining = remainingTargetQty(origin)
    if (remaining <= 0) {
      toast('Nothing remaining to continue', undefined, 'info')
      return null
    }
    if (isCarryForwardResumed(state.productionSessions, origin.id)) {
      toast('Already continued', 'This flavour is already on a later production session.', 'warning')
      return null
    }
    const today = systemProductionDate()
    const operational = todaySessions(state.productionSessions, today).find(
      (item) => item.status !== 'completed' && item.status !== 'cancelled',
    )
    const bom = state.boms.find((item) => item.productId === origin.productId && item.status === 'active')
    const makeLine = (sessionId: string) => ({
      id: uid('psi'),
      sessionId,
      productId: origin.productId,
      bomId: bom?.id ?? origin.bomId,
      originalTargetQty: remaining,
      targetQty: remaining,
      actualQty: 0,
      shortProductionQty: 0,
      shortProductionReason: '',
      productionBalanceQty: 0,
      balanceLocation: 'Main Warehouse',
      balanceContainer: '',
      wasteQty: 0,
      wasteReason: '',
      notes: '',
      displayQty: 0,
      cartonQty: 0,
      carryForward: false,
      carriedFromSessionId: originSession.id,
      carriedFromItemId: origin.id,
    })
    if (!operational) {
      const created = this.createDailySession({
        productionDate: today,
        items: [{ productId: origin.productId, targetQty: remaining }],
        notes: `Continued from ${originSession.reference}`,
      }, { localOnly: true })
      if (!created) return null
      setData({
        productionSessions: state.productionSessions.map((item) =>
          item.id === created.id
            ? {
                ...item,
                items: item.items.map((row) =>
                  row.productId === origin.productId
                    ? {
                        ...row,
                        originalTargetQty: remaining,
                        targetQty: remaining,
                        actualQty: 0,
                        productionBalanceQty: 0,
                        shortProductionQty: 0,
                        shortProductionReason: '',
                        carryForward: false,
                        carriedFromSessionId: originSession.id,
                        carriedFromItemId: origin.id,
                      }
                    : row,
                ),
              }
            : item,
        ),
      })
      queueSessionWrite('sessions.continueCarryForward', {
        originSessionId,
        originItemId,
        clientId: created.id,
      })
      toast('Continued on today\'s production', productById(origin.productId)?.name)
      return state.productionSessions.find((item) => item.id === created.id) ?? created
    }
    if (operational.items.some((item) => item.productId === origin.productId)) {
      toast('Already on today\'s production', productById(origin.productId)?.name, 'warning')
      return null
    }
    const nextItem = makeLine(operational.id)
    const nextItems = [...operational.items, nextItem]
    const nextSession = { ...operational, items: nextItems }
    const merged = operational.status === 'in_progress' ? mergePicking(operational.picking, buildSessionPlan(state, nextSession).picking) : { picking: operational.picking, excess: [] }
    setData({
      productionSessions: state.productionSessions.map((item) =>
        item.id === operational.id
          ? {
              ...item,
              items: nextItems,
              picking: merged.picking,
              excessReturns: [
                ...item.excessReturns,
                ...merged.excess.map((row) => ({
                  id: uid('ex'),
                  productId: row.productId,
                  qty: row.qty,
                  unit: row.unit,
                  status: 'to_return' as const,
                  notes: `Carry forward ${row.productId}`,
                })),
              ],
            }
          : item,
      ),
    })
    queueSessionWrite('sessions.continueCarryForward', { originSessionId, originItemId })
    toast('Continued on today\'s production', productById(origin.productId)?.name)
    return state.productionSessions.find((item) => item.id === operational.id) ?? nextSession
  },

  editCompletedSession(
    id: string,
    productId: string,
    field: 'actualQty' | 'productionBalanceQty' | 'wasteQty',
    newValue: number,
    reason: string,
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'completed') {
      toast('Only completed sessions use this edit', undefined, 'warning')
      return false
    }
    if (!hasPermission(state, 'manufacturing.completed.edit')) {
      toast('Permission denied', 'You cannot edit completed production.', 'danger')
      return false
    }
    if (!reason.trim()) {
      toast('Reason is required', undefined, 'warning')
      return false
    }
    const item = session.items.find((row) => row.productId === productId)
    if (!item) return false
    const original = item[field]
    if (original === newValue) return false
    const date = nowIso()
    let inventory = state.inventory
    let movements = state.stockMovements
    let balances = state.productionBalances
    const apply = (input: Parameters<typeof addMovement>[2]) => {
      const next = addMovement(movements, inventory, input)
      inventory = next.inventory
      movements = next.movements
    }
    const diff = round2(newValue - original)
    if (field === 'actualQty' && diff !== 0) {
      apply({
        date,
        reference: `${session.reference} adj`,
        productId,
        warehouseId: session.warehouseId,
        type: 'adjustment',
        stockIn: diff > 0 ? diff : 0,
        stockOut: diff < 0 ? -diff : 0,
        notes: `Completed production edit · ${reason.trim()}`,
      })
    }
    if (field === 'productionBalanceQty') {
      const existing = balances.find((row) => row.productionReference === session.reference && row.productId === productId && row.status === 'available')
      if (existing) {
        const qty = round2(existing.quantity + diff)
        balances = balances.map((row) => (row.id === existing.id ? { ...row, quantity: Math.max(0, qty), status: qty <= 0 ? 'consumed' as const : 'available' as const } : row))
      } else if (newValue > 0) {
        balances = [
          {
            id: uid('pb'),
            productId,
            quantity: newValue,
            unit: 'g',
            location: item.balanceLocation || 'Main Warehouse',
            container: item.balanceContainer || 'Box 1',
            warehouseId: session.warehouseId,
            productionDate: date,
            productionReference: session.reference,
            status: 'available' as const,
          },
          ...balances,
        ]
      }
      apply({
        date,
        reference: `${session.reference} adj`,
        productId,
        warehouseId: session.warehouseId,
        type: diff >= 0 ? 'production_balance_in' : 'production_balance_out',
        stockIn: diff > 0 ? diff : 0,
        stockOut: diff < 0 ? -diff : 0,
        notes: `Balance edit · ${reason.trim()}`,
        skipInventory: true,
      })
    }
    if (field === 'wasteQty' && diff !== 0) {
      apply({
        date,
        reference: `${session.reference} adj`,
        productId: 'p-pouch',
        warehouseId: session.warehouseId,
        type: 'production_wastage',
        stockIn: 0,
        stockOut: 0,
        notes: `Waste edit ${original}g → ${newValue}g · ${productById(productId)?.name} · ${reason.trim()}`,
        skipInventory: true,
      })
    }
    const log = {
      id: uid('cel'),
      sessionId: id,
      productId,
      field,
      originalValue: String(original),
      newValue: String(newValue),
      reason: reason.trim(),
      editedBy: user.name,
      editedAt: date,
    }
    setData({
      inventory,
      stockMovements: movements,
      productionBalances: balances,
      productionSessions: state.productionSessions.map((row) =>
        row.id === id
          ? {
              ...row,
              items: row.items.map((line) => {
                if (line.productId !== productId) return line
                const next = { ...line, [field]: newValue }
                if (field === 'actualQty') next.shortProductionQty = Math.max(0, line.targetQty - newValue)
                return next
              }),
              completedEdits: [...row.completedEdits, log],
            }
          : row,
      ),
    })
    queueSessionWrite('sessions.editCompleted', { id, productId, field, newValue, reason: reason.trim() })
    toast('Completed production updated', 'Audit log recorded.')
    return true
  },

  editCompletedMaterialClosing(
    id: string,
    productId: string,
    input: { fullUnits: number; looseQty: number },
    reason: string,
  ) {
    const session = state.productionSessions.find((item) => item.id === id)
    const user = currentUser(state)
    if (!session || session.status !== 'completed') {
      toast('Only completed sessions use this edit', undefined, 'warning')
      return false
    }
    if (!hasPermission(state, 'manufacturing.completed.edit')) {
      toast('Permission denied', 'You cannot edit completed production.', 'danger')
      return false
    }
    if (!reason.trim()) {
      toast('Reason is required', undefined, 'warning')
      return false
    }
    const closing = session.materialClosing
    const original = closing?.lines.find((row) => row.productId === productId)
    if (!closing || !original) {
      toast('No material closing to edit', undefined, 'warning')
      return false
    }
    const product = productById(productId)
    if (!product) {
      toast('Material is missing from Product Master.', undefined, 'warning')
      return false
    }
    const rebuilt = closingLineFromInput(product, original.plannedQty, original.availableQty, input)
    if (!rebuilt.ok) {
      toast('Cannot update material closing', rebuilt.reason, 'warning')
      return false
    }
    if (rebuilt.line.remainingQty === original.remainingQty && rebuilt.line.actualUsedQty === original.actualUsedQty) {
      return false
    }
    const date = nowIso()
    const diff = round2(rebuilt.line.actualUsedQty - original.actualUsedQty)
    let inventory = state.inventory
    let movements = state.stockMovements
    if (diff !== 0) {
      const next = addMovement(movements, inventory, {
        date,
        reference: `${session.reference} adj`,
        productId,
        warehouseId: session.warehouseId,
        type: 'adjustment',
        stockIn: diff < 0 ? -diff : 0,
        stockOut: diff > 0 ? diff : 0,
        notes: `Material closing edit · ${reason.trim()}`,
      })
      inventory = next.inventory
      movements = next.movements
    }
    const lines = closing.lines.map((row) => (row.productId === productId ? rebuilt.line : row))
    const materialClosing = {
      ...closing,
      lines,
      significantVariance: lines.some((row) => isSignificantVariance(row)),
    }
    const log = {
      id: uid('cel'),
      sessionId: id,
      productId,
      field: 'remainingQty',
      originalValue: String(original.remainingQty),
      newValue: String(rebuilt.line.remainingQty),
      reason: reason.trim(),
      editedBy: user.name,
      editedAt: date,
    }
    const audit = makeMaterialAudit({
      sessionId: id,
      productId,
      action: 'MATERIAL_CLOSING_UPDATED',
      baseQty: rebuilt.line.actualUsedQty,
      baseUnit: product.unit,
      notes: `Remaining ${original.remainingQty} → ${rebuilt.line.remainingQty} · actual ${original.actualUsedQty} → ${rebuilt.line.actualUsedQty}`,
      reason: reason.trim(),
      createdBy: user.name,
      createdAt: date,
    })
    setData({
      inventory,
      stockMovements: movements,
      productionSessions: state.productionSessions.map((row) =>
        row.id === id
          ? {
              ...row,
              materialClosing,
              completedEdits: [...row.completedEdits, log],
              materialAudits: [...(row.materialAudits ?? []), audit],
            }
          : row,
      ),
    })
    queueSessionWrite('sessions.editCompletedClosing', {
      id,
      productId,
      fullUnits: input.fullUnits,
      looseQty: input.looseQty,
      reason: reason.trim(),
    })
    toast('Material closing updated', 'Inventory reconciled and audit recorded.')
    return true
  },

  createDailySession(
    input: { productionDate: string; items: Array<{ productId: string; targetQty: number }>; notes?: string },
    options?: { localOnly?: boolean },
  ) {
    if (!input.items.length) {
      toast('Add products to the daily plan', undefined, 'warning')
      return null
    }
    const user = currentUser(state)
    const stamp = input.productionDate.replaceAll('-', '')
    const seq = String(state.productionSessions.filter((item) => calendarDatesEqual(item.productionDate, input.productionDate)).length + 1).padStart(3, '0')
    const id = uid('ps')
    const session = {
      id,
      productionDate: input.productionDate,
      reference: `PROD-${stamp}-${seq}`,
      status: 'planned' as const,
      warehouseId: state.settings.defaultWarehouseId,
      createdBy: user.name,
      createdAt: nowIso(),
      acceptedBy: '',
      acceptedAt: '',
      startedBy: '',
      startedAt: '',
      completedBy: '',
      completedAt: '',
      recipePhoto: '',
      recipePhotoName: '',
      uploadedBy: '',
      uploadedAt: '',
      notes: input.notes ?? '',
      items: input.items.map((row) => {
        const bom = state.boms.find((item) => item.productId === row.productId && item.status === 'active')
        return {
          id: uid('psi'),
          sessionId: id,
          productId: row.productId,
          bomId: bom?.id ?? '',
          originalTargetQty: row.targetQty,
          targetQty: row.targetQty,
          actualQty: 0,
          shortProductionQty: 0,
          shortProductionReason: '',
          productionBalanceQty: 0,
          balanceLocation: 'Main Warehouse',
          balanceContainer: '',
          wasteQty: 0,
          wasteReason: '',
          notes: '',
          displayQty: 0,
          cartonQty: 0,
        }
      }),
      picking: [],
      excessReturns: [],
      targetChanges: [],
      completedEdits: [],
      posted: false,
      materialAllocations: [],
      materialAudits: [],
    }
    setData({ productionSessions: [session, ...state.productionSessions] })
    if (!options?.localOnly) {
      queueSessionWrite('sessions.create', {
        clientId: session.id,
        productionDate: input.productionDate,
        warehouseId: session.warehouseId,
        items: input.items,
        notes: input.notes ?? '',
      })
    }
    toast('Daily production created', session.reference)
    return session
  },

  unplacedPacks(productId: string, warehouseId = 'wh-main') {
    return unplacedPacks(state, productId, warehouseId)
  },

  placeStock(input: { slotId: string; productId: string; qty: number; batchRef?: string; productionSessionRef?: string; reason?: string }) {
    if (!hasPermission(state, 'warehouse_map.putaway')) {
      toast('Permission denied', 'You cannot place finished goods.', 'danger')
      return false
    }
    const qty = round2(input.qty)
    if (qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const slot = state.storageSlots.find((row) => row.id === input.slotId && row.active)
    const location = slot ? state.storageLocations.find((row) => row.id === slot.locationId && row.active) : undefined
    if (!slot || !location || location.type === 'BALANCE_AREA') {
      toast('Choose a storage position', undefined, 'warning')
      return false
    }
    if (location.type === 'DISPLAY') {
      toast('Display is loose stock', 'Place cartons on CTN Rack or Pallet Stock, then top up Display from carton stock.', 'warning')
      return false
    }
    const existing = state.slotOccupancies.find((row) => row.slotId === slot.id)
    if (existing) {
      toast('Slot occupied', 'Choose an empty position.', 'warning')
      return false
    }
    const available = unplacedPacks(state, input.productId, location.warehouseId)
    if (qty > available) {
      toast('Not enough unplaced stock', `${available} pack(s) left to place.`, 'warning')
      return false
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.place', {
        slotId: input.slotId,
        productId: input.productId,
        qty,
        batchRef: input.batchRef ?? '',
        productionSessionRef: input.productionSessionRef ?? '',
        reason: input.reason ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const actor = currentUser(state)
    const occupancy = {
      id: uid('occ'),
      slotId: slot.id,
      productId: input.productId,
      quantityPacks: qty,
      batchRef: input.batchRef ?? '',
      productionSessionRef: input.productionSessionRef ?? '',
      placedBy: actor.name,
      placedAt: nowIso(),
      updatedAt: nowIso(),
    }
    const log = {
      id: uid('pl'),
      action: 'PLACED' as const,
      productId: input.productId,
      quantity: qty,
      fromSlotId: '',
      toSlotId: slot.id,
      batchRef: occupancy.batchRef,
      referenceId: occupancy.productionSessionRef,
      performedBy: actor.name,
      performedAt: nowIso(),
      reason: input.reason ?? '',
    }
    setData({
      slotOccupancies: [...state.slotOccupancies, occupancy],
      placementLogs: [log, ...state.placementLogs],
    })
    toast('Stock placed', `${qty} pack(s) placed.`)
    return true
  },

  moveStock(input: { fromSlotId: string; toSlotId: string; qty: number; action?: 'MOVED' | 'TOPPED_UP'; reason?: string }) {
    if (!hasPermission(state, 'warehouse_map.move')) {
      toast('Permission denied', 'You cannot move warehouse stock.', 'danger')
      return false
    }
    const qty = round2(input.qty)
    if (qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    if (input.fromSlotId === input.toSlotId) {
      toast('Choose a different position', undefined, 'warning')
      return false
    }
    const source = state.slotOccupancies.find((row) => row.slotId === input.fromSlotId)
    const fromSlot = state.storageSlots.find((row) => row.id === input.fromSlotId && row.active)
    const toSlot = state.storageSlots.find((row) => row.id === input.toSlotId && row.active)
    const toLocation = toSlot ? state.storageLocations.find((row) => row.id === toSlot.locationId && row.active) : undefined
    if (!source || !fromSlot || !toSlot || !toLocation || toLocation.type === 'BALANCE_AREA' || toLocation.type === 'DISPLAY') {
      toast('Choose valid positions', toLocation?.type === 'DISPLAY' ? 'Use Top up Display instead of a map slot.' : undefined, 'warning')
      return false
    }
    if (qty > source.quantityPacks) {
      toast('Not enough in that position', `${source.quantityPacks} pack(s) available.`, 'warning')
      return false
    }
    const destination = state.slotOccupancies.find((row) => row.slotId === toSlot.id)
    if (destination && destination.productId !== source.productId) {
      toast('Slot has another product', 'One SKU per position.', 'warning')
      return false
    }
    const sourceRef = source.productionSessionRef || source.batchRef
    const destRef = destination ? destination.productionSessionRef || destination.batchRef : ''
    if (destination && sourceRef && destRef && sourceRef !== destRef) {
      toast('Keep cartons separate', 'Different production dates cannot share a slot.', 'warning')
      return false
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.move', {
        fromSlotId: input.fromSlotId,
        toSlotId: input.toSlotId,
        qty,
        action: input.action ?? 'MOVED',
        reason: input.reason ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const actor = currentUser(state)
    const remaining = round2(source.quantityPacks - qty)
    let occupancies = state.slotOccupancies
    if (remaining <= 0) occupancies = occupancies.filter((row) => row.id !== source.id)
    else occupancies = occupancies.map((row) => (row.id === source.id ? { ...row, quantityPacks: remaining, updatedAt: nowIso() } : row))
    if (destination) {
      occupancies = occupancies.map((row) =>
        row.id === destination.id ? { ...row, quantityPacks: round2(row.quantityPacks + qty), updatedAt: nowIso() } : row,
      )
    } else {
      occupancies = [
        ...occupancies,
        {
          id: uid('occ'),
          slotId: toSlot.id,
          productId: source.productId,
          quantityPacks: qty,
          batchRef: source.batchRef,
          productionSessionRef: source.productionSessionRef,
          placedBy: actor.name,
          placedAt: nowIso(),
          updatedAt: nowIso(),
        },
      ]
    }
    const log = {
      id: uid('pl'),
      action: (input.action ?? 'MOVED') as 'MOVED' | 'TOPPED_UP',
      productId: source.productId,
      quantity: qty,
      fromSlotId: fromSlot.id,
      toSlotId: toSlot.id,
      batchRef: source.batchRef,
      referenceId: source.productionSessionRef,
      performedBy: actor.name,
      performedAt: nowIso(),
      reason: input.reason ?? '',
    }
    setData({ slotOccupancies: occupancies, placementLogs: [log, ...state.placementLogs] })
    toast('Stock moved', `${qty} pack(s) moved.`)
    return true
  },

  topUpDisplay(input: { fromSlotId: string; qty: number; reason?: string }) {
    if (!hasPermission(state, 'warehouse_map.move')) {
      toast('Permission denied', 'You cannot move warehouse stock.', 'danger')
      return false
    }
    const qty = round2(input.qty)
    if (qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const source = state.slotOccupancies.find((row) => row.slotId === input.fromSlotId)
    const fromSlot = state.storageSlots.find((row) => row.id === input.fromSlotId && row.active)
    const fromLocation = fromSlot ? state.storageLocations.find((row) => row.id === fromSlot.locationId && row.active) : undefined
    if (!source || !fromSlot || !fromLocation || fromLocation.type === 'BALANCE_AREA' || fromLocation.type === 'DISPLAY') {
      toast('Choose carton stock', 'Top up Display from CTN Rack or Pallet Stock.', 'warning')
      return false
    }
    if (qty > source.quantityPacks) {
      toast('Not enough in that position', `${source.quantityPacks} pack(s) available.`, 'warning')
      return false
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.topUp', {
        fromSlotId: input.fromSlotId,
        qty,
        reason: input.reason ?? '',
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const actor = currentUser(state)
    const remaining = round2(source.quantityPacks - qty)
    const occupancies =
      remaining <= 0
        ? state.slotOccupancies.filter((row) => row.id !== source.id)
        : state.slotOccupancies.map((row) => (row.id === source.id ? { ...row, quantityPacks: remaining, updatedAt: nowIso() } : row))
    const displayStocks = applyDisplayDelta(state.displayStocks ?? [], source.productId, fromLocation.warehouseId, qty, nowIso(), uid('ds'))
    const log = {
      id: uid('pl'),
      action: 'TOPPED_UP' as const,
      productId: source.productId,
      quantity: qty,
      fromSlotId: fromSlot.id,
      toSlotId: DISPLAY_STOCK_DESTINATION,
      batchRef: source.batchRef,
      referenceId: source.productionSessionRef,
      performedBy: actor.name,
      performedAt: nowIso(),
      reason: input.reason ?? 'Top up display stock',
    }
    setData({ slotOccupancies: occupancies, displayStocks, placementLogs: [log, ...state.placementLogs] })
    toast('Display topped up', `${qty} pack(s) moved to Display. Inventory total unchanged.`)
    return true
  },

  emptySlot(slotId: string, reason = '') {
    if (!hasPermission(state, 'warehouse_map.move')) {
      toast('Permission denied', 'You cannot empty a position.', 'danger')
      return false
    }
    const source = state.slotOccupancies.find((row) => row.slotId === slotId)
    if (!source) return false
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.empty', {
        slotId,
        reason,
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const actor = currentUser(state)
    const log = {
      id: uid('pl'),
      action: 'EMPTIED' as const,
      productId: source.productId,
      quantity: source.quantityPacks,
      fromSlotId: slotId,
      toSlotId: '',
      batchRef: source.batchRef,
      referenceId: source.productionSessionRef,
      performedBy: actor.name,
      performedAt: nowIso(),
      reason,
    }
    setData({
      slotOccupancies: state.slotOccupancies.filter((row) => row.id !== source.id),
      placementLogs: [log, ...state.placementLogs],
    })
    toast('Position emptied', 'Packs returned to Ready to Place.')
    return true
  },

  ensurePalletEmptySlot(locationId: string) {
    const location = state.storageLocations.find((row) => row.id === locationId && row.active)
    if (!location || (location.type !== 'PALLET' && location.type !== 'FLOOR')) return null
    const empty = state.storageSlots
      .filter((row) => row.locationId === locationId && row.active)
      .sort((a, b) => a.slotNo - b.slotNo)
      .find((row) => !state.slotOccupancies.some((item) => item.slotId === row.id))
    if (empty) return empty
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return null
      queueWarehouseWrite('warehouse.ensurePalletSlot', {
        locationId,
        idempotencyKey: crypto.randomUUID(),
      })
      return null
    }
    const slot = nextGenericSlot(locationId, state.storageSlots)
    setData({ storageSlots: [...state.storageSlots, slot] })
    return slot
  },

  createTemporaryLocation(input: { name: string; type: Extract<StorageLocationType, 'PALLET' | 'FLOOR'>; warehouseId?: string; slotCount?: number }) {
    if (!hasPermission(state, 'warehouse_map.location.manage')) {
      toast('Permission denied', 'You cannot add storage locations.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Location name is required', undefined, 'warning')
      return null
    }
    const warehouseId = input.warehouseId || state.settings.defaultWarehouseId || 'wh-main'
    if (isAgentWarehouseId(state.warehouses, warehouseId)) {
      toast('Agent warehouses cannot have storage locations', undefined, 'warning')
      return null
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return null
      queueWarehouseWrite('warehouse.createTemporary', {
        name,
        type: input.type,
        warehouseId,
        slotCount: input.slotCount,
        idempotencyKey: crypto.randomUUID(),
      })
      return { id: 'pending', name, type: input.type, warehouseId, active: true, createdAt: nowIso(), updatedAt: nowIso() }
    }
    const id = uid('loc')
    const location = {
      id,
      name,
      type: input.type,
      warehouseId,
      active: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    const slots = generateGenericSlots(id, Math.max(1, input.slotCount ?? 3))
    setData({
      storageLocations: [...state.storageLocations, location],
      storageSlots: [...state.storageSlots, ...slots],
    })
    toast('Temporary location added', name)
    return location
  },

  createRackLocation(input: { name: string; warehouseId?: string; levels?: number; frontCount?: number; backCount?: number }) {
    if (!hasPermission(state, 'warehouse_map.layout.edit')) {
      toast('Permission denied', 'You cannot edit warehouse layout.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Rack name is required', undefined, 'warning')
      return null
    }
    const warehouseId = input.warehouseId || state.settings.defaultWarehouseId || 'wh-main'
    if (isAgentWarehouseId(state.warehouses, warehouseId)) {
      toast('Agent warehouses cannot have storage locations', undefined, 'warning')
      return null
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return null
      queueWarehouseWrite('warehouse.createRack', {
        name,
        warehouseId,
        levels: input.levels,
        frontCount: input.frontCount,
        backCount: input.backCount,
        idempotencyKey: crypto.randomUUID(),
      })
      return { id: 'pending', name, type: 'RACK', warehouseId, active: true, createdAt: nowIso(), updatedAt: nowIso() }
    }
    const id = uid('loc')
    const location = {
      id,
      name,
      type: 'RACK' as const,
      warehouseId,
      active: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    const slots = generateRackSlots(id, Math.max(1, input.levels ?? 4), Math.max(1, input.frontCount ?? 4), Math.max(0, input.backCount ?? 4))
    setData({
      storageLocations: [...state.storageLocations, location],
      storageSlots: [...state.storageSlots, ...slots],
    })
    toast('Rack added', name)
    return location
  },

  renameStorageLocation(id: string, name: string) {
    if (!hasPermission(state, 'warehouse_map.location.manage')) {
      toast('Permission denied', 'You cannot rename locations.', 'danger')
      return false
    }
    const next = name.trim()
    if (!next) return false
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.rename', {
        id,
        name: next,
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    setData({
      storageLocations: state.storageLocations.map((row) => (row.id === id ? { ...row, name: next, updatedAt: nowIso() } : row)),
    })
    toast('Location renamed', next)
    return true
  },

  deactivateStorageLocation(id: string) {
    if (!hasPermission(state, 'warehouse_map.location.manage')) {
      toast('Permission denied', 'You cannot deactivate locations.', 'danger')
      return false
    }
    const location = state.storageLocations.find((row) => row.id === id)
    if (!location) return false
    const slotIds = state.storageSlots.filter((row) => row.locationId === id).map((row) => row.id)
    if (state.slotOccupancies.some((row) => slotIds.includes(row.slotId))) {
      toast('Location still has stock', 'Empty it before deactivating.', 'warning')
      return false
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.deactivate', {
        id,
        name: location.name,
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    setData({
      storageLocations: state.storageLocations.map((row) => (row.id === id ? { ...row, active: false, updatedAt: nowIso() } : row)),
      storageSlots: state.storageSlots.map((row) => (row.locationId === id ? { ...row, active: false } : row)),
    })
    toast('Location deactivated', location.name)
    return true
  },

  useProductionBalance(input: { balanceId: string; qty: number; reason: BalanceUsageReason; notes?: string }) {
    if (!hasPermission(state, 'warehouse_map.balance.use')) {
      toast('Permission denied', 'You cannot use production balance.', 'danger')
      return false
    }
    const qty = round2(input.qty)
    if (qty <= 0) {
      toast('Enter a quantity', undefined, 'warning')
      return false
    }
    const balance = state.productionBalances.find((row) => row.id === input.balanceId)
    if (!balance || balance.status !== 'available' || balance.quantity <= 0) {
      toast('No available balance', undefined, 'warning')
      return false
    }
    if (qty > balance.quantity) {
      toast('Quantity exceeds available balance.', `${formatQty(balance.quantity)}${balance.unit} available.`, 'warning')
      return false
    }
    if (identityApiUrl()) {
      if (!beginWarehousePost()) return false
      queueWarehouseWrite('warehouse.useBalance', {
        balanceId: input.balanceId,
        qty,
        reason: input.reason,
        notes: input.notes ?? '',
        unit: balance.unit,
        idempotencyKey: crypto.randomUUID(),
      })
      return true
    }
    const remaining = round2(balance.quantity - qty)
    const actor = currentUser(state)
    const log = {
      id: uid('bu'),
      balanceId: balance.id,
      productId: balance.productId,
      quantity: qty,
      unit: balance.unit,
      productionDate: balance.productionDate,
      productionReference: balance.productionReference,
      container: balance.container,
      location: balance.location,
      reason: input.reason,
      notes: input.notes?.trim() ?? '',
      performedBy: actor.name,
      performedAt: nowIso(),
    }
    setData({
      productionBalances: state.productionBalances.map((row) =>
        row.id === balance.id
          ? { ...row, quantity: remaining, status: remaining > 0 ? 'available' : 'consumed' }
          : row,
      ),
      balanceUsageLogs: [log, ...(state.balanceUsageLogs ?? [])],
    })
    toast('Balance used', `${qty}${balance.unit} recorded. Inventory packs unchanged.`)
    return true
  },

  syncStaffTaskOccurrences() {
    return syncStaffTaskOccurrencesInternal()
  },

  createStaffTaskCategory(name: string) {
    if (!hasPermission(state, 'task.category.manage')) {
      toast('Permission denied', 'You cannot manage task categories.', 'danger')
      return null
    }
    const nextName = name.trim()
    if (!nextName) {
      toast('Category name is required', undefined, 'warning')
      return null
    }
    const needle = nextName.toLowerCase()
    if ((state.staffTaskCategories ?? []).some((row) => row.name.trim().toLowerCase() === needle)) {
      toast('Category already exists', nextName, 'warning')
      return null
    }
    const stamp = nowIso()
    const category = { id: uid('tcat'), name: nextName, status: 'active' as const, createdAt: stamp, updatedAt: stamp }
    setData({
      staffTaskCategories: [...(state.staffTaskCategories ?? []), category],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'task_category_created',
          documentType: 'staff_task_category',
          documentId: category.id,
          documentNo: category.name,
          field: 'name',
          newValue: category.name,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueTaskWrite('tasks.createCategory', { clientId: category.id, name: category.name })
    } else {
      toast('Category added', category.name)
    }
    return category
  },

  updateStaffTaskCategory(id: string, name: string) {
    if (!hasPermission(state, 'task.category.manage')) {
      toast('Permission denied', 'You cannot manage task categories.', 'danger')
      return false
    }
    const category = (state.staffTaskCategories ?? []).find((row) => row.id === id)
    if (!category) return false
    const nextName = name.trim()
    if (!nextName) {
      toast('Category name is required', undefined, 'warning')
      return false
    }
    const needle = nextName.toLowerCase()
    if ((state.staffTaskCategories ?? []).some((row) => row.id !== id && row.name.trim().toLowerCase() === needle)) {
      toast('Category already exists', nextName, 'warning')
      return false
    }
    setData({
      staffTaskCategories: (state.staffTaskCategories ?? []).map((row) =>
        row.id === id ? { ...row, name: nextName, updatedAt: nowIso() } : row,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'task_category_edited',
          documentType: 'staff_task_category',
          documentId: id,
          documentNo: nextName,
          field: 'name',
          oldValue: category.name,
          newValue: nextName,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueTaskWrite('tasks.updateCategory', { id, name: nextName })
    } else {
      toast('Category updated', nextName)
    }
    return true
  },

  deactivateStaffTaskCategory(id: string) {
    if (!hasPermission(state, 'task.category.manage')) {
      toast('Permission denied', 'You cannot manage task categories.', 'danger')
      return false
    }
    const category = (state.staffTaskCategories ?? []).find((row) => row.id === id)
    if (!category) return false
    if (category.status === 'inactive') return true
    setData({
      staffTaskCategories: (state.staffTaskCategories ?? []).map((row) =>
        row.id === id ? { ...row, status: 'inactive', updatedAt: nowIso() } : row,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'task_category_deactivated',
          documentType: 'staff_task_category',
          documentId: id,
          documentNo: category.name,
          field: 'status',
          oldValue: category.status,
          newValue: 'inactive',
        }),
      ),
    })
    if (identityApiUrl()) {
      queueTaskWrite('tasks.deactivateCategory', { id })
    } else {
      toast('Category deactivated', category.name)
    }
    return true
  },

  createStaffTask(input: StaffTaskInput) {
    if (!hasPermission(state, 'task.create')) {
      toast('Permission denied', 'You cannot create tasks.', 'danger')
      return null
    }
    const fields = normalizedStaffTaskFields(input)
    if (!fields) return null
    const stamp = nowIso()
    const actor = currentUser(state)
    const task: StaffTask = {
      id: uid('tsk'),
      ...fields,
      active: true,
      createdBy: actor.id,
      createdAt: stamp,
      updatedAt: stamp,
    }
    const audits = [
      makeDocAudit({
        action: 'task_created',
        documentType: 'staff_task',
        documentId: task.id,
        documentNo: task.title,
        field: 'title',
        newValue: task.title,
      }),
      makeDocAudit({
        action: 'task_assigned',
        documentType: 'staff_task',
        documentId: task.id,
        documentNo: task.title,
        field: 'assignedTo',
        newValue: state.users.find((user) => user.id === task.assignedTo)?.name ?? task.assignedTo,
      }),
    ]
    setData({
      staffTasks: [...(state.staffTasks ?? []), task],
      documentAuditLogs: [...audits, ...(state.documentAuditLogs ?? [])],
    })
    syncStaffTaskOccurrencesInternal()
    if (task.assignedTo !== actor.id) {
      notify('info', 'New task assigned to you.', task.title, '/tasks')
      persist(state)
    }
    if (identityApiUrl()) {
      queueTaskWrite('tasks.create', { clientId: task.id, ...staffTaskWritePayload(task) })
    } else {
      toast('Task created', task.title)
    }
    return task
  },

  updateStaffTask(id: string, input: StaffTaskInput) {
    if (!hasPermission(state, 'task.edit')) {
      toast('Permission denied', 'You cannot edit tasks.', 'danger')
      return false
    }
    const existing = (state.staffTasks ?? []).find((row) => row.id === id)
    if (!existing) return false
    const nextAssignedTo = hasPermission(state, 'task.assign') ? input.assignedTo : existing.assignedTo
    const fields = normalizedStaffTaskFields({ ...input, assignedTo: nextAssignedTo }, existing)
    if (!fields) return false
    const stamp = nowIso()
    const next: StaffTask = { ...existing, ...fields, updatedAt: stamp }
    const audits: DocumentAuditLog[] = []
    if (existing.assignedTo !== next.assignedTo) {
      audits.push(
        makeDocAudit({
          action: 'task_reassigned',
          documentType: 'staff_task',
          documentId: id,
          documentNo: next.title,
          field: 'assignedTo',
          oldValue: state.users.find((user) => user.id === existing.assignedTo)?.name ?? existing.assignedTo,
          newValue: state.users.find((user) => user.id === next.assignedTo)?.name ?? next.assignedTo,
        }),
      )
    }
    if (scheduleSummary(existing) !== scheduleSummary(next)) {
      audits.push(
        makeDocAudit({
          action: 'task_schedule_changed',
          documentType: 'staff_task',
          documentId: id,
          documentNo: next.title,
          field: 'schedule',
          oldValue: scheduleSummary(existing),
          newValue: scheduleSummary(next),
        }),
      )
    }
    setData({
      staffTasks: (state.staffTasks ?? []).map((row) => (row.id === id ? next : row)),
      documentAuditLogs: audits.length ? [...audits, ...(state.documentAuditLogs ?? [])] : state.documentAuditLogs,
    })
    syncStaffTaskOccurrencesInternal()
    if (existing.assignedTo !== next.assignedTo && next.assignedTo !== currentUser(state).id) {
      notify('info', 'New task assigned to you.', next.title, '/tasks')
      persist(state)
    }
    if (identityApiUrl()) {
      queueTaskWrite('tasks.update', { id, ...staffTaskWritePayload(next) })
    } else {
      toast('Task updated', next.title)
    }
    return true
  },

  deactivateStaffTask(id: string) {
    if (!hasPermission(state, 'task.edit')) {
      toast('Permission denied', 'You cannot deactivate tasks.', 'danger')
      return false
    }
    const existing = (state.staffTasks ?? []).find((row) => row.id === id)
    if (!existing) return false
    if (!existing.active) return true
    setData({
      staffTasks: (state.staffTasks ?? []).map((row) => (row.id === id ? { ...row, active: false, updatedAt: nowIso() } : row)),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'task_deactivated',
          documentType: 'staff_task',
          documentId: id,
          documentNo: existing.title,
          field: 'active',
          oldValue: 'true',
          newValue: 'false',
        }),
      ),
    })
    if (identityApiUrl()) {
      queueTaskWrite('tasks.deactivate', { id })
    } else {
      toast('Task deactivated', existing.title)
    }
    return true
  },

  startStaffTaskOccurrence(occurrenceId: string) {
    syncStaffTaskOccurrencesInternal()
    const occurrence = (state.staffTaskOccurrences ?? []).find((row) => row.id === occurrenceId)
    const task = (state.staffTasks ?? []).find((row) => row.id === occurrence?.taskId)
    if (!occurrence || !task) return false
    if (!canWorkOnStaffTask(task)) {
      toast('Permission denied', 'You cannot start this task.', 'danger')
      return false
    }
    if (occurrence.status === 'completed') {
      toast('Task already completed', undefined, 'warning')
      return false
    }
    if (occurrence.status === 'in_progress') return true
    setData({
      staffTaskOccurrences: (state.staffTaskOccurrences ?? []).map((row) =>
        row.id === occurrenceId ? { ...row, status: 'in_progress', startedAt: nowIso() } : row,
      ),
    })
    if (identityApiUrl()) {
      queueTaskWrite('tasks.start', { id: occurrenceId })
    } else {
      toast('Task started', task.title)
    }
    return true
  },

  attachStaffTaskPhoto(occurrenceId: string, photoUrl: string, fileName?: string) {
    syncStaffTaskOccurrencesInternal()
    const occurrence = (state.staffTaskOccurrences ?? []).find((row) => row.id === occurrenceId)
    const task = (state.staffTasks ?? []).find((row) => row.id === occurrence?.taskId)
    if (!occurrence || !task) return false
    if (!canWorkOnStaffTask(task)) {
      toast('Permission denied', 'You cannot update this task.', 'danger')
      return false
    }
    if (occurrence.status === 'completed') {
      toast('Task already completed', 'Completion history cannot be changed.', 'warning')
      return false
    }
    if (task.photoRequirement === 'none') {
      toast('This task does not use a photo', undefined, 'warning')
      return false
    }
    const parsed = parseTaskCompletionPhoto(photoUrl, fileName)
    if (!parsed.ok) {
      toast('Use a JPG, PNG, or WebP image up to 5 MB.', undefined, 'warning')
      return false
    }
    setData({
      staffTaskOccurrences: (state.staffTaskOccurrences ?? []).map((row) =>
        row.id === occurrenceId
          ? { ...row, completionPhotoUrl: parsed.url, completionPhotoName: parsed.name }
          : row,
      ),
    })
    if (lastPersistFailed) {
      setData({
        staffTaskOccurrences: (state.staffTaskOccurrences ?? []).map((row) =>
          row.id === occurrenceId
            ? { ...row, completionPhotoUrl: occurrence.completionPhotoUrl, completionPhotoName: occurrence.completionPhotoName }
            : row,
        ),
      })
      toast('Photo could not be saved', 'Storage is full or unavailable. The photo was not kept.', 'danger')
      return false
    }
    if (identityApiUrl()) {
      queueTaskWrite('tasks.attachPhoto', { id: occurrenceId, photoUrl: parsed.url, photoName: parsed.name })
    } else {
      toast('Photo uploaded', parsed.name)
    }
    return true
  },

  completeStaffTaskOccurrence(occurrenceId: string, input?: { note?: string; photoUrl?: string; photoName?: string }) {
    syncStaffTaskOccurrencesInternal()
    const occurrence = (state.staffTaskOccurrences ?? []).find((row) => row.id === occurrenceId)
    const task = (state.staffTasks ?? []).find((row) => row.id === occurrence?.taskId)
    if (!occurrence || !task) return false
    if (!canWorkOnStaffTask(task)) {
      toast('Permission denied', 'You cannot complete this task.', 'danger')
      return false
    }
    if (occurrence.status === 'completed') {
      toast('Task already completed', undefined, 'warning')
      return false
    }
    let photoUrl = occurrence.completionPhotoUrl
    let photoName = occurrence.completionPhotoName
    if (input?.photoUrl) {
      const parsed = parseTaskCompletionPhoto(input.photoUrl, input.photoName)
      if (!parsed.ok) {
        toast('Use a JPG, PNG, or WebP image up to 5 MB.', undefined, 'warning')
        return false
      }
      photoUrl = parsed.url
      photoName = parsed.name
    }
    if (task.photoRequirement === 'required' && !photoUrl) {
      toast('Please upload a photo before completing this task.', undefined, 'warning')
      return false
    }
    const actor = currentUser(state)
    const stamp = nowIso()
    setData({
      staffTaskOccurrences: (state.staffTaskOccurrences ?? []).map((row) =>
        row.id === occurrenceId
          ? {
              ...row,
              status: 'completed',
              startedAt: row.startedAt || stamp,
              completedBy: actor.id,
              completedAt: stamp,
              completionNote: (input?.note ?? row.completionNote ?? '').trim(),
              completionPhotoUrl: photoUrl,
              completionPhotoName: photoName,
            }
          : row,
      ),
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'task_completed',
          documentType: 'staff_task',
          documentId: task.id,
          documentNo: task.title,
          field: 'status',
          oldValue: occurrence.status,
          newValue: 'completed',
        }),
      ),
    })
    if (lastPersistFailed) {
      setData({
        staffTaskOccurrences: (state.staffTaskOccurrences ?? []).map((row) => (row.id === occurrenceId ? occurrence : row)),
      })
      toast('Could not save completion', 'Storage is full or unavailable.', 'danger')
      return false
    }
    if (identityApiUrl()) {
      const payload: Record<string, unknown> = { id: occurrenceId, note: input?.note }
      if (input?.photoUrl?.startsWith('data:')) {
        payload.photoUrl = input.photoUrl
        payload.photoName = input.photoName
      }
      queueTaskWrite('tasks.complete', payload, crypto.randomUUID())
    } else {
      toast('Task completed', task.title)
    }
    return true
  },
  createSalesImportAccount(platform: SalesImportPlatform, name: string) {
    if (salesImportCreateDenied()) return null
    const trimmed = name.trim()
    if (!trimmed) {
      toast('Account name is required', undefined, 'warning')
      return null
    }
    if (platform !== 'shopee' && platform !== 'tiktok') {
      toast('Choose a platform', undefined, 'warning')
      return null
    }
    const existing = (state.salesImportAccounts ?? []).find(
      (account) => account.active && account.platform === platform && account.name.trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (existing) return existing
    const account: SalesImportAccount = { id: uid('sia'), platform, name: trimmed, active: true, createdAt: nowIso() }
    setData({ salesImportAccounts: [account, ...(state.salesImportAccounts ?? [])] })
    if (identityApiUrl()) {
      queueSalesImportWrite('salesImport.createAccount', { clientId: account.id, platform, name: trimmed })
    }
    return account
  },

  createSalesImportBatch(platform: SalesImportPlatform, accountId: string) {
    if (salesImportCreateDenied()) return null
    const account = salesImportAccount(accountId)
    if (!account || account.platform !== platform) {
      toast('Choose an account for this platform', undefined, 'warning')
      return null
    }
    const batch = {
      id: uid('sib'),
      platform,
      accountId,
      status: 'draft' as const,
      createdBy: currentUser(state).name,
      createdAt: nowIso(),
    }
    setData({
      salesImportBatches: [batch, ...(state.salesImportBatches ?? [])],
      documentAuditLogs: pushDocAudit(
        makeDocAudit({
          action: 'sales_import_created',
          documentType: 'sales_import',
          documentId: batch.id,
          documentNo: `${platform}:${account.name}`,
          newValue: account.name,
        }),
      ),
    })
    if (identityApiUrl()) {
      queueSalesImportWrite('salesImport.createBatch', { clientId: batch.id, platform, accountId })
    } else {
      toast('Import batch created', `${platform} · ${account.name}`)
    }
    return batch
  },

  ingestSalesImportPicking(batchId: string, input: { fileName: string; fileHash: string; items: TextItem[] }) {
    if (salesImportCreateDenied()) return { ok: false as const, error: 'Permission denied' }
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
    if (!batch) return { ok: false as const, error: 'Import batch was not found.' }
    if (batch.status === 'confirmed') return { ok: false as const, error: 'This batch is already confirmed.' }
    const fileHash = input.fileHash.trim()
    if (!fileHash) return { ok: false as const, error: 'The file could not be read.' }
    if ((state.salesImportFiles ?? []).some((file) => file.batchId === batchId && file.fileHash === fileHash)) {
      toast('File not added', 'This file is already in the batch.', 'warning')
      return { ok: false as const, error: 'This file is already in the batch.' }
    }
    let parsed: ReturnType<typeof parsePickingList>
    try {
      parsed = parsePickingList(input.items ?? [])
    } catch {
      parsed = {
        layout: 'unknown',
        identityReliable: false,
        lines: [],
        customerMessages: [],
        warnings: [],
        error: 'Could not read this PDF.',
      }
    }
    const file = {
      id: uid('sif'),
      batchId,
      role: 'picking' as const,
      fileName: input.fileName.trim() || 'picking-list.pdf',
      fileHash,
      detectedLayout: parsed.layout,
      parsedAt: parsed.error ? undefined : nowIso(),
      parseError: parsed.error,
      detectedUsername: parsed.detectedUsername,
      identityReliable: parsed.identityReliable,
      warnings: parsed.warnings,
      customerMessages: parsed.customerMessages,
      parsedLines: parsed.error ? [] : parsed.lines,
    }
    setData({ salesImportFiles: [...(state.salesImportFiles ?? []), file] })
    replaceOpenSalesImportOrders(batchId)
    if (identityApiUrl()) {
      queueSalesImportWrite('salesImport.ingestPicking', {
        batchId,
        clientId: file.id,
        fileName: file.fileName,
        fileHash,
        items: input.items ?? [],
      })
    } else {
      toast(parsed.error ? 'Parse error' : 'Picking list processed', parsed.error ?? input.fileName, parsed.error ? 'danger' : 'success')
    }
    return { ok: true as const, fileId: file.id, error: parsed.error }
  },

  ingestSalesImportAwb(batchId: string, input: { fileName: string; fileHash: string; items: TextItem[] }) {
    if (salesImportCreateDenied()) return { ok: false as const, error: 'Permission denied' }
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
    const account = batch ? salesImportAccount(batch.accountId) : undefined
    if (!batch || !account) return { ok: false as const, error: 'Import batch was not found.' }
    const fileHash = input.fileHash.trim()
    if (!fileHash) return { ok: false as const, error: 'The file could not be read.' }
    if ((state.salesImportFiles ?? []).some((file) => file.batchId === batchId && file.fileHash === fileHash)) {
      toast('File not added', 'This file is already in the batch.', 'warning')
      return { ok: false as const, error: 'This file is already in the batch.' }
    }
    let parsed: ReturnType<typeof parseAwb>
    try {
      parsed = parseAwb(input.items ?? [])
    } catch {
      parsed = { layout: 'unknown', identityReliable: false, shipments: [], error: 'Could not read this PDF.' }
    }
    const fileId = uid('sif')
    const file = {
      id: fileId,
      batchId,
      role: 'awb' as const,
      fileName: input.fileName.trim() || 'awb.pdf',
      fileHash,
      detectedLayout: parsed.layout,
      parsedAt: parsed.error ? undefined : nowIso(),
      parseError: parsed.error,
      detectedUsername: parsed.detectedUsername,
      identityReliable: parsed.identityReliable,
      warnings: [] as string[],
    }
    const mismatch = Boolean(parsed.identityReliable && parsed.detectedUsername && parsed.detectedUsername.trim().toLowerCase() !== account.name.trim().toLowerCase())
    const queueAwb = () => {
      if (identityApiUrl()) {
        queueSalesImportWrite('salesImport.ingestAwb', {
          batchId,
          clientId: fileId,
          fileName: file.fileName,
          fileHash,
          items: input.items ?? [],
        })
      }
    }
    setData({ salesImportFiles: [...(state.salesImportFiles ?? []), file] })
    if (parsed.error || mismatch) {
      replaceOpenSalesImportOrders(batchId)
      queueAwb()
      if (!identityApiUrl()) {
        toast(mismatch ? 'Account mismatch' : 'Parse error', mismatch ? `${parsed.detectedUsername} does not match ${account.name}.` : parsed.error, 'danger')
      }
      return { ok: true as const, fileId, error: mismatch ? 'Account mismatch' : parsed.error }
    }
    const existing = state.salesImportShipments ?? []
    const next = [...existing]
    let created = 0
    for (const shipment of parsed.shipments) {
      const owned = next.filter((item) => item.platform === batch.platform && item.accountId === batch.accountId)
      if (shipment.trackingNumber && owned.some((item) => item.trackingNumber === shipment.trackingNumber)) continue
      if (!shipment.trackingNumber && owned.some((item) => item.externalOrderId === shipment.externalOrderId && !item.trackingNumber)) continue
      const siblings = owned.filter((item) => item.externalOrderId === shipment.externalOrderId)
      if (siblings.some((item) => item.trackingNumber !== shipment.trackingNumber)) {
        for (const sibling of siblings) {
          const index = next.findIndex((item) => item.id === sibling.id)
          if (index >= 0) next[index] = { ...next[index], linkStatus: 'review', updatedAt: nowIso() }
        }
      }
      next.unshift({
        id: uid('shp'),
        platform: batch.platform,
        accountId: batch.accountId,
        batchId,
        externalOrderId: shipment.externalOrderId,
        trackingNumber: shipment.trackingNumber,
        courierText: shipment.courierText,
        recipientName: shipment.recipientName,
        recipientAddress: shipment.recipientAddress,
        serviceText: shipment.serviceText,
        sourceFileId: fileId,
        linkStatus: 'pending',
        packingLines: shipment.lines,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })
      created += 1
    }
    setData({ salesImportShipments: next })
    replaceOpenSalesImportOrders(batchId)
    const linked = (state.salesImportShipments ?? []).filter((item) => item.sourceFileId === fileId)
    const audits = [
      makeDocAudit({
        action: 'sales_import_awb_imported',
        documentType: 'sales_import',
        documentId: batch.id,
        documentNo: `${batch.platform}:${account.name}`,
        newValue: input.fileName,
      }),
    ]
    if (linked.some((item) => item.linkStatus === 'matched')) {
      audits.push(makeDocAudit({
        action: 'sales_import_shipment_linked',
        documentType: 'sales_import',
        documentId: batch.id,
        documentNo: `${batch.platform}:${account.name}`,
        newValue: String(linked.filter((item) => item.linkStatus === 'matched').length),
      }))
    }
    if (linked.some((item) => item.linkStatus === 'review')) {
      audits.push(makeDocAudit({
        action: 'sales_import_shipment_review',
        documentType: 'sales_import',
        documentId: batch.id,
        documentNo: `${batch.platform}:${account.name}`,
        newValue: String(linked.filter((item) => item.linkStatus !== 'matched').length),
      }))
    }
    setData({ documentAuditLogs: [...audits].reverse().reduce((logs, entry) => [entry, ...logs], state.documentAuditLogs ?? []) })
    queueAwb()
    if (!identityApiUrl()) toast('AWB processed', `${created} shipment${created === 1 ? '' : 's'} from ${input.fileName}`)
    return { ok: true as const, fileId, created }
  },

  acknowledgeSalesImportAccount(batchId: string) {
    if (salesImportCreateDenied()) return false
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
    const account = batch ? salesImportAccount(batch.accountId) : undefined
    if (!batch || !account) return false
    const files = (state.salesImportFiles ?? []).filter((file) => file.batchId === batchId)
    const issues = assessSalesImport({
      account,
      batch,
      files,
      orders: state.salesImportOrders ?? [],
      lines: state.salesImportLines ?? [],
      products: state.products,
      takenOrderIds: takenSalesImportOrders(batch.platform, batch.accountId, batchId),
      allowNegativeStock: state.settings.allowNegativeStock,
      availableQty: (productId) => getQty(productId, SALES_IMPORT_WAREHOUSE_ID),
    })
    if (issues.mismatch) {
      toast('Account mismatch', 'Acknowledgement cannot override a different username.', 'danger')
      return false
    }
    setData({
      salesImportBatches: (state.salesImportBatches ?? []).map((item) =>
        item.id === batchId
          ? { ...item, accountAcknowledged: true, accountAcknowledgedBy: currentUser(state).name, accountAcknowledgedAt: nowIso() }
          : item,
      ),
    })
    if (identityApiUrl()) queueSalesImportWrite('salesImport.acknowledge', { batchId })
    else toast('Account acknowledged', `${batch.platform} · ${account.name}`)
    return true
  },

  setSalesImportSpotCheck(batchId: string, key: string, checked: boolean) {
    if (salesImportCreateDenied()) return false
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
    const sampleKey = key.trim()
    if (!batch || !sampleKey || batch.status === 'confirmed') return false
    const current = new Set(batch.spotCheckedKeys ?? [])
    if (checked) current.add(sampleKey)
    else current.delete(sampleKey)
    setData({
      salesImportBatches: (state.salesImportBatches ?? []).map((item) =>
        item.id === batchId ? { ...item, spotCheckedKeys: [...current] } : item,
      ),
    })
    if (identityApiUrl()) queueSalesImportWrite('salesImport.spotCheck', { batchId, key: sampleKey, checked })
    return true
  },

  saveSalesImportMapping(input: { batchId: string; keyType: 'sku' | 'text'; key: string; productId: string }) {
    if (salesImportCreateDenied()) return false
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === input.batchId)
    const product = state.products.find((item) => item.id === input.productId && item.status === 'active')
    if (!batch || !product || !input.key.trim()) {
      toast('Choose a CSP product', undefined, 'warning')
      return false
    }
    const key = input.key.trim()
    const mappings = state.salesImportMappings ?? []
    const existing = mappings.find((row) => row.platform === batch.platform && row.accountId === batch.accountId && row.keyType === input.keyType && row.key === key)
    const nextMappings: SalesImportMapping[] = existing
      ? mappings.map((row) => (row.id === existing.id ? { ...row, productId: product.id, active: true } : row))
      : [{ id: uid('sim'), platform: batch.platform, accountId: batch.accountId, keyType: input.keyType, key, productId: product.id, createdAt: nowIso() }, ...mappings]
    const openOrderIds = new Set(
      (state.salesImportOrders ?? [])
        .filter((order) => {
          if (order.status === 'confirmed') return false
          const owner = (state.salesImportBatches ?? []).find((item) => item.id === order.batchId)
          return owner?.platform === batch.platform && owner.accountId === batch.accountId
        })
        .map((order) => order.id),
    )
    const lines = (state.salesImportLines ?? []).map((line) => {
      if (!openOrderIds.has(line.orderId) || line.mappedProductSnapshot) return line
      const identity = mappingIdentity(line)
      if (identity.keyType !== input.keyType || identity.key !== key) return line
      return { ...line, mappedProductId: product.id }
    })
    setData({ salesImportMappings: nextMappings, salesImportLines: lines })
    const touched = new Set(
      (state.salesImportOrders ?? []).filter((order) => openOrderIds.has(order.id)).map((order) => order.batchId),
    )
    for (const id of touched) replaceOpenSalesImportOrders(id)
    if (identityApiUrl()) {
      queueSalesImportWrite('salesImport.saveMapping', {
        batchId: input.batchId,
        clientId: existing?.id ?? nextMappings[0]?.id,
        keyType: input.keyType,
        key,
        productId: product.id,
      })
    } else {
      toast('Mapping saved', product.name)
    }
    return true
  },

  updateSalesImportMapping(input: { id: string; productId: string }) {
    if (salesImportCreateDenied()) return false
    const mappings = state.salesImportMappings ?? []
    const current = mappings.find((row) => row.id === input.id)
    const product = state.products.find((item) => item.id === input.productId && item.status === 'active')
    if (!current || !product) {
      toast('Choose a CSP product', undefined, 'warning')
      return false
    }
    const duplicate = mappings.some(
      (row) =>
        row.id !== current.id &&
        row.platform === current.platform &&
        row.accountId === current.accountId &&
        row.keyType === current.keyType &&
        row.key === current.key,
    )
    if (duplicate) {
      toast('Mapping already exists', 'This platform, account, and SKU already has a mapping.', 'warning')
      return false
    }
    setData({
      salesImportMappings: mappings.map((row) => (row.id === current.id ? { ...row, productId: product.id } : row)),
    })
    if (identityApiUrl()) queueSalesImportWrite('salesImport.updateMapping', { id: current.id, productId: product.id })
    else toast('Mapping updated.')
    return true
  },

  setSalesImportMappingActive(input: { id: string; active: boolean }) {
    if (salesImportCreateDenied()) return false
    const mappings = state.salesImportMappings ?? []
    const current = mappings.find((row) => row.id === input.id)
    if (!current) return false
    if (input.active) {
      const duplicate = mappings.some(
        (row) =>
          row.id !== current.id &&
          mappingIsActive(row) &&
          row.platform === current.platform &&
          row.accountId === current.accountId &&
          row.keyType === current.keyType &&
          row.key === current.key,
      )
      if (duplicate) {
        toast('Mapping already exists', 'An active mapping already uses this platform, account, and SKU.', 'warning')
        return false
      }
    }
    setData({
      salesImportMappings: mappings.map((row) => (row.id === current.id ? { ...row, active: input.active } : row)),
    })
    if (identityApiUrl()) queueSalesImportWrite('salesImport.setMappingActive', { id: current.id, active: input.active })
    else toast(input.active ? 'Mapping activated.' : 'Mapping deactivated.')
    return true
  },

  confirmSalesImport(batchId: string) {
    if (salesImportCreateDenied()) return { ok: false as const, posted: 0, error: 'Permission denied' }
    if (salesImportConfirmInFlight) return { ok: false as const, posted: 0, error: 'Confirm is already running.' }
    const batch = (state.salesImportBatches ?? []).find((item) => item.id === batchId)
    const account = batch ? salesImportAccount(batch.accountId) : undefined
    if (!batch || !account) return { ok: false as const, posted: 0, error: 'Import batch was not found.' }
    if (!state.warehouses.some((warehouse) => warehouse.id === SALES_IMPORT_WAREHOUSE_ID)) {
      return { ok: false as const, posted: 0, error: 'Main Warehouse was not found.' }
    }
    salesImportConfirmInFlight = true
    try {
      const files = (state.salesImportFiles ?? []).filter((file) => file.batchId === batchId)
      const orders = () => (state.salesImportOrders ?? []).filter((order) => order.batchId === batchId)
      const assessment = () =>
        assessSalesImport({
          account,
          batch: (state.salesImportBatches ?? []).find((item) => item.id === batchId) ?? batch,
          files,
          orders: state.salesImportOrders ?? [],
          lines: state.salesImportLines ?? [],
          products: state.products,
          takenOrderIds: takenSalesImportOrders(batch.platform, batch.accountId, batchId),
          allowNegativeStock: state.settings.allowNegativeStock,
          availableQty: (productId) => getQty(productId, SALES_IMPORT_WAREHOUSE_ID),
        })
      const before = assessment()
      if (before.mismatch || before.needsAcknowledgement || before.shortages.length) {
        toast(before.mismatch ? 'Account mismatch' : before.needsAcknowledgement ? 'Acknowledgement required' : 'Insufficient stock', before.blockers[0], 'danger')
        return { ok: false as const, posted: 0, error: before.blockers[0] ?? 'Confirm is blocked.' }
      }
      const ready = orders().filter((order) => liveOrderStatus(order, state.salesImportLines ?? [], takenSalesImportOrders(batch.platform, batch.accountId, batchId)) === 'new')
      if (!ready.length) {
        const already = orders().filter((order) => order.status === 'confirmed').length
        if (already) return { ok: true as const, posted: 0, already }
        toast('Nothing to confirm', 'Resolve unmapped products or unallocated quantities first.', 'warning')
        return { ok: false as const, posted: 0, error: 'Nothing to confirm.' }
      }
      for (const order of ready) {
        const lines = (state.salesImportLines ?? []).filter((line) => line.orderId === order.id && !line.unallocated)
        for (const line of lines) {
          const product = line.mappedProductId ? productById(line.mappedProductId) : undefined
          if (!product || !productIsSellable(product)) {
            toast('Sale blocked', `${externalLabel(line)} is not sellable.`, 'danger')
            return { ok: false as const, posted: 0, error: 'A product in the confirm set is not sellable.' }
          }
          const inactive = inactiveSalesComponent(product, state.products)
          if (inactive) {
            toast('Sale blocked', `${inactive} is inactive.`, 'danger')
            return { ok: false as const, posted: 0, error: `${inactive} is inactive.` }
          }
        }
      }
      const posted: string[] = []
      salesQueuePaused = true
      try {
      for (const order of ready) {
        const current = (state.salesImportOrders ?? []).find((item) => item.id === order.id)
        if (!current || current.status === 'confirmed') continue
        const reference = saleReference(batch.platform, account.name, current.externalOrderId)
        const linked = state.sales.find((sale) => sale.status !== 'voided' && sale.reference === reference)
        const lines = (state.salesImportLines ?? []).filter((line) => line.orderId === current.id && !line.unallocated && line.mappedProductId)
        if (!lines.length) continue
        const sale = linked ?? db.createSale({
          customerId: state.settings.defaultCustomerId || 'c-walkin',
          warehouseId: SALES_IMPORT_WAREHOUSE_ID,
          items: lines.map((line) => ({
            productId: line.mappedProductId!,
            qty: line.quantity,
            price: productById(line.mappedProductId!)?.sellingPrice ?? 0,
            description: externalLabel(line),
          })),
          paidAmount: 0,
          reference,
          notes: [current.customerMessage, `Sales import ${batch.platform} ${account.name}`].filter(Boolean).join(' — '),
        })
        if (!sale) break
        const snapshots = new Map(
          lines.map((line) => {
            const product = productById(line.mappedProductId!)
            return [line.id, {
              productId: product?.id ?? line.mappedProductId!,
              productName: product?.name ?? '',
              sku: product?.sku ?? '',
              unit: product?.unit ?? '',
              mappingKey: mappingKeyLabel(mappingIdentity(line)),
            }] as const
          }),
        )
        setData({
          salesImportOrders: (state.salesImportOrders ?? []).map((item) =>
            item.id === current.id ? { ...item, status: 'confirmed' as const, saleId: sale.id } : item,
          ),
          salesImportLines: (state.salesImportLines ?? []).map((line) =>
            snapshots.has(line.id) ? { ...line, mappedProductSnapshot: snapshots.get(line.id) } : line,
          ),
        })
        if (!linked) posted.push(sale.invoiceNo)
      }
      } finally {
        salesQueuePaused = false
      }
      const filesNow = (state.salesImportFiles ?? []).filter((file) => file.batchId === batchId)
      const refreshed = (state.salesImportOrders ?? [])
        .filter((order) => order.batchId === batchId)
        .map((order) => {
          if (order.status === 'confirmed' && order.saleId) return order
          return { ...order, status: liveOrderStatus(order, state.salesImportLines ?? [], takenSalesImportOrders(batch.platform, batch.accountId, batchId)) }
        })
      setData({
        salesImportOrders: (state.salesImportOrders ?? []).map((order) => refreshed.find((item) => item.id === order.id) ?? order),
        salesImportBatches: (state.salesImportBatches ?? []).map((item) =>
          item.id === batchId ? { ...item, status: deriveBatchStatus(refreshed, filesNow.length) } : item,
        ),
        documentAuditLogs: posted.length
          ? pushDocAudit(
              makeDocAudit({
                action: 'sales_import_confirmed',
                documentType: 'sales_import',
                documentId: batch.id,
                documentNo: `${batch.platform}:${account.name}`,
                newValue: posted.join(', '),
              }),
            )
          : state.documentAuditLogs,
      })
      if (identityApiUrl()) {
        queueSalesImportWrite('salesImport.confirm', { batchId }, crypto.randomUUID())
      } else if (posted.length) {
        toast('Sales import confirmed', `${posted.length} sale${posted.length === 1 ? '' : 's'} posted`)
      }
      return { ok: true as const, posted: posted.length }
    } finally {
      salesImportConfirmInFlight = false
    }
  },

  createManufacturer(input: {
    name: string
    registrationNo?: string
    address?: string
    contact?: string
    notes?: string
    active?: boolean
  }): Manufacturer | null {
    if (!hasPermission(state, 'halal.manage')) {
      toast('Permission denied', 'You cannot manage Halal Compliance.', 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Manufacturer name is required', undefined, 'danger')
      return null
    }
    if (findManufacturerByName(state.manufacturers ?? [], name)) {
      toast('Manufacturer already exists', 'Use the existing manufacturer with this name.', 'danger')
      return null
    }
    const actor = currentUser(state).name
    const now = nowIso()
    const manufacturer: Manufacturer = {
      id: uid('mfr'),
      name,
      registrationNo: input.registrationNo?.trim() || undefined,
      address: input.address?.trim() || undefined,
      contact: input.contact?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      active: input.active !== false,
      createdAt: now,
      createdBy: actor,
      updatedAt: now,
      updatedBy: actor,
    }
    setData({
      manufacturers: [manufacturer, ...(state.manufacturers ?? [])],
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'manufacturer_created',
        documentType: 'manufacturer',
        documentId: manufacturer.id,
        documentNo: manufacturer.name,
        newValue: manufacturer.active ? 'active' : 'inactive',
      })),
    })
    if (identityApiUrl()) {
      queueHalalWrite('halal.saveManufacturer', {
        clientId: manufacturer.id,
        name: manufacturer.name,
        registrationNo: manufacturer.registrationNo,
        address: manufacturer.address,
        contact: manufacturer.contact,
        notes: manufacturer.notes,
        active: manufacturer.active,
      })
    } else {
      toast('Manufacturer saved', manufacturer.name)
    }
    return manufacturer
  },

  updateManufacturer(id: string, input: {
    name: string
    registrationNo?: string
    address?: string
    contact?: string
    notes?: string
    active?: boolean
  }): Manufacturer | null {
    if (!hasPermission(state, 'halal.manage')) {
      toast('Permission denied', 'You cannot manage Halal Compliance.', 'danger')
      return null
    }
    const current = (state.manufacturers ?? []).find((item) => item.id === id)
    if (!current) {
      toast('Manufacturer not found', undefined, 'danger')
      return null
    }
    const name = input.name.trim()
    if (!name) {
      toast('Manufacturer name is required', undefined, 'danger')
      return null
    }
    if (findManufacturerByName(state.manufacturers ?? [], name, id)) {
      toast('Manufacturer already exists', 'Use the existing manufacturer with this name.', 'danger')
      return null
    }
    const actor = currentUser(state).name
    const next: Manufacturer = {
      ...current,
      name,
      registrationNo: input.registrationNo?.trim() || undefined,
      address: input.address?.trim() || undefined,
      contact: input.contact?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      active: input.active !== false,
      updatedAt: nowIso(),
      updatedBy: actor,
    }
    setData({
      manufacturers: (state.manufacturers ?? []).map((item) => (item.id === id ? next : item)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'manufacturer_updated',
        documentType: 'manufacturer',
        documentId: next.id,
        documentNo: next.name,
        oldValue: current.name,
        newValue: next.name,
      })),
    })
    if (identityApiUrl()) {
      queueHalalWrite('halal.saveManufacturer', {
        id: next.id,
        name: next.name,
        registrationNo: next.registrationNo,
        address: next.address,
        contact: next.contact,
        notes: next.notes,
        active: next.active,
      })
    } else {
      toast('Manufacturer updated', next.name)
    }
    return next
  },

  async saveHalalCompliance(input: {
    complianceId?: string
    productId: string
    manufacturerId: string
    certificateNo: string
    issuingAuthority: string
    issueDate?: string
    expiryDate: string
    verificationStatus: HalalVerificationStatus
    notes?: string
    document?: { fileName: string; mimeType: string; blob: Blob } | null
  }): Promise<RawMaterialHalalCompliance | null> {
    if (!hasPermission(state, 'halal.manage')) {
      toast('Permission denied', 'You cannot manage Halal Compliance.', 'danger')
      return null
    }
    const product = state.products.find((item) => item.id === input.productId)
    if (!product || product.status !== 'active') {
      toast('Select a product', 'Choose an active product.', 'danger')
      return null
    }
    const manufacturer = (state.manufacturers ?? []).find((item) => item.id === input.manufacturerId)
    if (!manufacturer) {
      toast('Select a manufacturer', undefined, 'danger')
      return null
    }
    const existingCompliance = input.complianceId
      ? (state.halalCompliances ?? []).find((item) => item.id === input.complianceId)
      : undefined
    if (input.complianceId && !existingCompliance) {
      toast('Compliance record not found', undefined, 'danger')
      return null
    }
    if (!manufacturer.active && manufacturer.id !== existingCompliance?.manufacturerId) {
      toast('Manufacturer is inactive', 'Choose an active manufacturer.', 'danger')
      return null
    }
    const suppliedCertificateNo = input.certificateNo.trim()
    const certificateNo = suppliedCertificateNo || uid('hcertno')
    const issuingAuthority = input.issuingAuthority.trim() || 'JAKIM'
    if (!isDateKey(input.expiryDate)) {
      toast('Expiry date is invalid', undefined, 'danger')
      return null
    }
    const issueDate = input.issueDate?.trim() || undefined
    if (issueDate && !isDateKey(issueDate)) {
      toast('Issue date is invalid', undefined, 'danger')
      return null
    }
    if (issueDate && input.expiryDate < issueDate) {
      toast('Expiry cannot be earlier than the issue date', undefined, 'danger')
      return null
    }
    if (input.document) {
      const documentError = validateHalalDocument({
        name: input.document.fileName,
        type: input.document.mimeType,
        size: input.document.blob.size,
      })
      if (documentError) {
        toast('Certificate document', documentError, 'danger')
        return null
      }
    }

    const currentCertificate = existingCompliance
      ? (state.halalCertificates ?? []).find((item) => item.id === existingCompliance.certificateId)
      : undefined
    const renewing = Boolean(existingCompliance && input.document)
    const period = { certificateNo, issuingAuthority, issueDate, expiryDate: input.expiryDate }
    const matched = renewing
      ? undefined
      : currentCertificate && certificatePeriodMatches(currentCertificate, period)
        ? currentCertificate
        : findCertificateByPeriod(state.halalCertificates ?? [], period)
    if (!input.document && !matched?.documentFileId && !currentCertificate?.documentFileId) {
      toast('Certificate is required', 'Upload the halal certificate.', 'danger')
      return null
    }

    const actor = currentUser(state).name
    const now = nowIso()
    let certificates = [...(state.halalCertificates ?? [])]
    let audits = state.documentAuditLogs ?? []
    const pushAudit = (log: Parameters<typeof makeDocAudit>[0]) => {
      audits = [makeDocAudit(log), ...audits]
    }

    let documentFileId = matched?.documentFileId ?? (input.document ? undefined : currentCertificate?.documentFileId)
    let documentName = matched?.documentName ?? (input.document ? undefined : currentCertificate?.documentName)
    let documentMime = matched?.documentMime ?? (input.document ? undefined : currentCertificate?.documentMime)
    let documentDataUrl = ''
    if (input.document) {
      documentFileId = uid('hdoc')
      documentName = input.document.fileName
      documentMime = input.document.mimeType === 'image/jpg' ? 'image/jpeg' : input.document.mimeType
      if (identityApiUrl()) {
        try {
          documentDataUrl = await blobToDataUrl(input.document.blob)
        } catch {
          toast('Certificate document', 'The file could not be read.', 'danger')
          return null
        }
      } else {
        await putAttachmentBlob({
          fileId: documentFileId,
          kind: HALAL_CERTIFICATE_KIND,
          fileName: documentName,
          mimeType: documentMime,
          blob: input.document.blob,
        })
      }
    }

    const verificationStatus = input.verificationStatus === 'verified' ? 'verified' : 'pending'
    const verifiedAt = verificationStatus === 'verified'
      ? (matched?.verificationStatus === 'verified' ? matched.verifiedAt : now)
      : undefined
    const verifiedBy = verificationStatus === 'verified'
      ? (matched?.verificationStatus === 'verified' ? matched.verifiedBy : actor)
      : undefined

    let certificate: HalalCertificate
    if (matched) {
      certificate = {
        ...matched,
        certificateNo,
        issuingAuthority,
        issueDate,
        expiryDate: input.expiryDate,
        verificationStatus,
        verifiedAt,
        verifiedBy,
        documentFileId,
        documentName,
        documentMime,
        notes: input.notes?.trim() || undefined,
        updatedAt: now,
        updatedBy: actor,
      }
      certificates = certificates.map((item) => (item.id === certificate.id ? certificate : item))
      pushAudit({
        action: 'halal_certificate_updated',
        documentType: 'halal_certificate',
        documentId: certificate.id,
        documentNo: certificate.certificateNo,
        field: matched.verificationStatus === certificate.verificationStatus ? '' : 'verificationStatus',
        oldValue: matched.verificationStatus,
        newValue: certificate.verificationStatus,
      })
    } else {
      certificate = {
        id: uid('hcert'),
        certificateNo,
        issuingAuthority,
        issueDate,
        expiryDate: input.expiryDate,
        verificationStatus,
        verifiedAt,
        verifiedBy,
        documentFileId,
        documentName,
        documentMime,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        createdBy: actor,
        updatedAt: now,
        updatedBy: actor,
      }
      certificates = [certificate, ...certificates]
      pushAudit({
        action: 'halal_certificate_created',
        documentType: 'halal_certificate',
        documentId: certificate.id,
        documentNo: certificate.certificateNo,
        newValue: certificate.verificationStatus,
      })
    }

    const duplicate = (state.halalCompliances ?? []).some((item) =>
      item.id !== existingCompliance?.id
      && item.productId === product!.id
      && item.manufacturerId === manufacturer.id
      && item.certificateId === certificate.id,
    )
    if (duplicate) {
      toast('Already registered', 'This raw material already uses this manufacturer and certificate.', 'danger')
      return null
    }

    let compliance: RawMaterialHalalCompliance
    if (existingCompliance) {
      const previous = existingCompliance.certificateId === certificate.id
        ? existingCompliance.previousCertificateIds
        : [...existingCompliance.previousCertificateIds, existingCompliance.certificateId]
      compliance = {
        ...existingCompliance,
        manufacturerId: manufacturer.id,
        certificateId: certificate.id,
        previousCertificateIds: previous,
        notes: input.notes?.trim() || undefined,
        updatedAt: now,
        updatedBy: actor,
      }
      pushAudit({
        action: 'halal_compliance_updated',
        documentType: 'halal_compliance',
        documentId: compliance.id,
        documentNo: product!.name,
        oldValue: existingCompliance.certificateId,
        newValue: certificate.certificateNo,
      })
    } else {
      compliance = {
        id: uid('hcomp'),
        productId: product!.id,
        manufacturerId: manufacturer.id,
        certificateId: certificate.id,
        previousCertificateIds: [],
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        createdBy: actor,
        updatedAt: now,
        updatedBy: actor,
      }
      pushAudit({
        action: 'halal_compliance_created',
        documentType: 'halal_compliance',
        documentId: compliance.id,
        documentNo: product!.name,
        newValue: certificate.certificateNo,
      })
    }

    setData({
      halalCertificates: certificates,
      halalCompliances: existingCompliance
        ? (state.halalCompliances ?? []).map((item) => (item.id === compliance.id ? compliance : item))
        : [compliance, ...(state.halalCompliances ?? [])],
      documentAuditLogs: audits,
    })
    if (identityApiUrl()) {
      queueHalalWrite('halal.saveCompliance', {
        complianceId: existingCompliance?.id,
        clientId: compliance.id,
        certificateClientId: certificate.id,
        productId: product!.id,
        manufacturerId: manufacturer.id,
        certificateNo,
        issuingAuthority,
        issueDate,
        expiryDate: input.expiryDate,
        verificationStatus,
        notes: input.notes,
        documentDataUrl: documentDataUrl || undefined,
        documentName: input.document?.fileName,
        documentMime: documentMime,
      })
    } else {
      toast(existingCompliance ? 'Halal compliance updated' : 'Halal compliance saved', product!.name)
    }
    return compliance
  },

  createVehicle(input: { code: string; vehicleType: string; plateNumber: string }) {
    if (!hasPermission(state, 'settings.edit')) {
      toast('Permission denied', 'You cannot maintain vehicles.', 'danger')
      return null
    }
    const code = input.code.trim()
    const vehicleType = input.vehicleType.trim()
    const plateNumber = input.plateNumber.trim()
    if (!code || !vehicleType || !plateNumber) {
      toast('Vehicle details required', 'Code, vehicle type, and plate number are required.', 'warning')
      return null
    }
    if ((state.vehicles ?? []).some((row) => row.code.trim().toLowerCase() === code.toLowerCase())) {
      toast('Vehicle code already exists', code, 'warning')
      return null
    }
    const now = nowIso()
    const vehicle = { id: uid('veh'), code, vehicleType, plateNumber, active: true, createdAt: now, updatedAt: now }
    setData({
      vehicles: [vehicle, ...(state.vehicles ?? [])],
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'vehicle_created',
        documentType: 'vehicle',
        documentId: vehicle.id,
        documentNo: vehicle.code,
        newValue: `${vehicle.vehicleType} ${vehicle.plateNumber}`,
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('vehicles.create', { clientId: vehicle.id, code, vehicleType, plateNumber })
    } else {
      toast('Vehicle saved', vehicle.code)
    }
    return vehicle
  },

  updateVehicle(id: string, input: { code: string; vehicleType: string; plateNumber: string }) {
    if (!hasPermission(state, 'settings.edit')) {
      toast('Permission denied', 'You cannot maintain vehicles.', 'danger')
      return null
    }
    const current = (state.vehicles ?? []).find((row) => row.id === id)
    if (!current) return null
    const code = input.code.trim()
    const vehicleType = input.vehicleType.trim()
    const plateNumber = input.plateNumber.trim()
    if (!code || !vehicleType || !plateNumber) {
      toast('Vehicle details required', 'Code, vehicle type, and plate number are required.', 'warning')
      return null
    }
    if ((state.vehicles ?? []).some((row) => row.id !== id && row.code.trim().toLowerCase() === code.toLowerCase())) {
      toast('Vehicle code already exists', code, 'warning')
      return null
    }
    const vehicle = { ...current, code, vehicleType, plateNumber, updatedAt: nowIso() }
    setData({
      vehicles: (state.vehicles ?? []).map((row) => (row.id === id ? vehicle : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'vehicle_updated',
        documentType: 'vehicle',
        documentId: vehicle.id,
        documentNo: vehicle.code,
        oldValue: `${current.vehicleType} ${current.plateNumber}`,
        newValue: `${vehicle.vehicleType} ${vehicle.plateNumber}`,
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('vehicles.update', { id, code, vehicleType, plateNumber })
    } else {
      toast('Vehicle updated', vehicle.code)
    }
    return vehicle
  },

  setVehicleActive(id: string, active: boolean) {
    if (!hasPermission(state, 'settings.edit')) {
      toast('Permission denied', 'You cannot maintain vehicles.', 'danger')
      return false
    }
    const current = (state.vehicles ?? []).find((row) => row.id === id)
    if (!current || current.active === active) return Boolean(current)
    const vehicle = { ...current, active, updatedAt: nowIso() }
    setData({
      vehicles: (state.vehicles ?? []).map((row) => (row.id === id ? vehicle : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'vehicle_status_changed',
        documentType: 'vehicle',
        documentId: vehicle.id,
        documentNo: vehicle.code,
        oldValue: current.active ? 'active' : 'inactive',
        newValue: active ? 'active' : 'inactive',
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('vehicles.setActive', { id, active })
    } else {
      toast(active ? 'Vehicle activated' : 'Vehicle deactivated', vehicle.code)
    }
    return true
  },

  createDispatch(input?: { dispatchDate?: string; vehicleId?: string }) {
    if (!hasPermission(state, 'sales.delivery.create')) {
      toast('Permission denied', 'You cannot create a dispatch.', 'danger')
      return null
    }
    const dispatchDate = input?.dispatchDate ?? systemDateKey()
    if (!isDispatchDate(dispatchDate)) {
      toast('Choose a dispatch date', undefined, 'warning')
      return null
    }
    const vehicle = input?.vehicleId ? (state.vehicles ?? []).find((row) => row.id === input.vehicleId) : undefined
    if (input?.vehicleId && (!vehicle || !vehicle.active)) {
      toast('Choose an active vehicle', undefined, 'warning')
      return null
    }
    const dispatch = {
      id: uid('dsp'),
      dispatchDate,
      vehicleId: vehicle?.id ?? '',
      vehicleCode: '',
      vehicleType: '',
      plateNumber: '',
      condition: '' as const,
      status: 'draft' as const,
      lines: [],
      createdBy: currentUser(state).name,
      createdAt: nowIso(),
    }
    setData({
      dispatches: [dispatch, ...(state.dispatches ?? [])],
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'dispatch_created',
        documentType: 'dispatch',
        documentId: dispatch.id,
        documentNo: dispatch.dispatchDate,
        newValue: vehicle?.code ?? '',
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.create', {
        clientId: dispatch.id,
        dispatchDate,
        ...(vehicle ? { vehicleId: vehicle.id } : {}),
      })
    }
    return dispatch
  },

  updateDispatch(id: string, input: { dispatchDate?: string; vehicleId?: string; lines?: Array<{ shipmentId: string; courierKey: DispatchCourierKey; parcelQty: number }> }) {
    if (!hasPermission(state, 'sales.delivery.create') && !hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot edit a dispatch.', 'danger')
      return false
    }
    const current = (state.dispatches ?? []).find((row) => row.id === id)
    if (!current || current.status !== 'draft') {
      toast('Confirmed dispatch is locked', 'Void it and create a new dispatch.', 'warning')
      return false
    }
    const dispatchDate = input.dispatchDate ?? current.dispatchDate
    if (!isDispatchDate(dispatchDate)) {
      toast('Choose a dispatch date', undefined, 'warning')
      return false
    }
    const vehicleId = input.vehicleId ?? current.vehicleId
    if (vehicleId) {
      const vehicle = (state.vehicles ?? []).find((row) => row.id === vehicleId)
      if (!vehicle || !vehicle.active) {
        toast('Choose an active vehicle', undefined, 'warning')
        return false
      }
    }
    let lines = current.lines
    if (input.lines) {
      const prepared = input.lines.map((line) => ({
        shipmentId: line.shipmentId,
        courierKey: line.courierKey,
        parcelQty: line.parcelQty,
      }))
      const error = validateDispatchLines({
        lines: prepared,
        shipments: state.salesImportShipments ?? [],
        dispatches: state.dispatches ?? [],
        dispatchId: id,
      })
      if (error) {
        toast('Dispatch not saved', error, 'warning')
        return false
      }
      lines = snapshotDispatchLines(prepared, state.salesImportShipments ?? [])
    }
    const selected = new Set(lines.map((line) => line.shipmentId))
    setData({
      dispatches: (state.dispatches ?? []).map((row) => {
        if (row.id === id) return { ...current, dispatchDate, vehicleId, lines }
        if (row.status === 'draft') return { ...row, lines: row.lines.filter((line) => !selected.has(line.shipmentId)) }
        return row
      }),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.update', {
        id,
        dispatchDate,
        vehicleId,
        ...(input.lines
          ? { lines: lines.map((line) => ({ shipmentId: line.shipmentId, courierKey: line.courierKey, parcelQty: line.parcelQty })) }
          : {}),
      })
    }
    return true
  },

  confirmDispatch(id: string) {
    if (!hasPermission(state, 'sales.delivery.create')) {
      toast('Permission denied', 'You cannot confirm a dispatch.', 'danger')
      return false
    }
    const current = (state.dispatches ?? []).find((row) => row.id === id)
    if (!current || current.status !== 'draft') {
      toast('Confirmed dispatch is locked', undefined, 'warning')
      return false
    }
    if (!isDispatchDate(current.dispatchDate)) {
      toast('Choose a dispatch date', undefined, 'warning')
      return false
    }
    const vehicle = (state.vehicles ?? []).find((row) => row.id === current.vehicleId)
    if (!vehicle || !vehicle.active) {
      toast('Choose an active vehicle', undefined, 'warning')
      return false
    }
    const error = validateDispatchLines({
      lines: current.lines,
      shipments: state.salesImportShipments ?? [],
      dispatches: state.dispatches ?? [],
      dispatchId: id,
    })
    if (error) {
      toast('Dispatch not confirmed', error, 'warning')
      return false
    }
    const confirmed = {
      ...current,
      vehicleCode: vehicle.code,
      vehicleType: vehicle.vehicleType,
      plateNumber: vehicle.plateNumber,
      condition: 'BAIK' as const,
      status: 'confirmed' as const,
      lines: snapshotDispatchLines(current.lines, state.salesImportShipments ?? []),
      confirmedBy: currentUser(state).name,
      confirmedAt: nowIso(),
    }
    setData({
      dispatches: (state.dispatches ?? []).map((row) => (row.id === id ? confirmed : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'dispatch_confirmed',
        documentType: 'dispatch',
        documentId: confirmed.id,
        documentNo: `${confirmed.dispatchDate} ${confirmed.vehicleCode}`,
        newValue: confirmed.plateNumber,
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.confirm', { id }, crypto.randomUUID())
    } else {
      toast('Dispatch confirmed', `${confirmed.vehicleCode} · ${confirmed.dispatchDate}`)
    }
    return true
  },

  voidDispatch(id: string) {
    if (!hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot void a dispatch.', 'danger')
      return false
    }
    const current = (state.dispatches ?? []).find((row) => row.id === id)
    if (!current || current.status !== 'confirmed') {
      toast('Only a confirmed dispatch can be voided', undefined, 'warning')
      return false
    }
    const voided = { ...current, status: 'void' as const, voidedBy: currentUser(state).name, voidedAt: nowIso() }
    setData({
      dispatches: (state.dispatches ?? []).map((row) => (row.id === id ? voided : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'dispatch_voided',
        documentType: 'dispatch',
        documentId: voided.id,
        documentNo: `${voided.dispatchDate} ${voided.vehicleCode}`,
        oldValue: 'confirmed',
        newValue: 'void',
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.void', { id }, crypto.randomUUID())
    } else {
      toast('Dispatch voided', voided.vehicleCode)
    }
    return true
  },

  createInspectionGroup(dispatchIds: string[]) {
    if (!hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot group dispatch records.', 'danger')
      return null
    }
    const issue = validateInspectionGroup(state.dispatches ?? [], dispatchIds)
    if (issue) {
      toast(issue, undefined, 'warning')
      return null
    }
    const rows = dispatchIds.map((id) => (state.dispatches ?? []).find((row) => row.id === id)!)
    const now = nowIso()
    const actor = currentUser(state).name
    const sequence = (state.inspectionGroups ?? []).reduce((max, group) => {
      const value = Number(group.groupNo.replace(/\D/g, ''))
      return Number.isFinite(value) ? Math.max(max, value) : max
    }, 0) + 1
    const group = {
      id: uid('ig'),
      groupNo: `IG-${String(sequence).padStart(4, '0')}`,
      dispatchDate: rows[0].dispatchDate,
      status: 'confirmed' as const,
      dispatchIds: rows.map((row) => row.id),
      createdAt: now,
      createdBy: actor,
      confirmedAt: now,
      confirmedBy: actor,
    }
    const linked = new Set(group.dispatchIds)
    setData({
      inspectionGroups: [group, ...(state.inspectionGroups ?? [])],
      dispatches: (state.dispatches ?? []).map((row) => (linked.has(row.id) ? { ...row, inspectionGroupId: group.id } : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'inspection_group_created',
        documentType: 'inspection_group',
        documentId: group.id,
        documentNo: group.groupNo,
        field: 'dispatchIds',
        newValue: group.dispatchIds.join(','),
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.createInspectionGroup', { clientId: group.id, dispatchIds: group.dispatchIds }, crypto.randomUUID())
    } else {
      toast('Inspection group confirmed', group.groupNo)
    }
    return group
  },

  releaseInspectionGroup(id: string) {
    if (!hasPermission(state, 'sales.delivery.edit')) {
      toast('Permission denied', 'You cannot release an inspection group.', 'danger')
      return false
    }
    const current = (state.inspectionGroups ?? []).find((group) => group.id === id)
    if (!current || current.status !== 'confirmed') {
      toast('Only a confirmed inspection group can be released', undefined, 'warning')
      return false
    }
    const released = { ...current, status: 'released' as const }
    setData({
      inspectionGroups: (state.inspectionGroups ?? []).map((group) => (group.id === id ? released : group)),
      dispatches: (state.dispatches ?? []).map((row) => (row.inspectionGroupId === id ? { ...row, inspectionGroupId: undefined } : row)),
      documentAuditLogs: pushDocAudit(makeDocAudit({
        action: 'inspection_group_released',
        documentType: 'inspection_group',
        documentId: released.id,
        documentNo: released.groupNo,
        oldValue: 'confirmed',
        newValue: 'released',
      })),
    })
    if (identityApiUrl()) {
      queueDispatchWrite('dispatch.release', { id }, crypto.randomUUID())
    } else {
      toast('Inspection group released', released.groupNo)
    }
    return true
  },

  async purgeExpiredSalesReturnEvidence(now = nowIso()) {
    const result = await purgeSalesReturnEvidenceFiles(state.salesReturns ?? [], now)
    if (result.changed) setData({ salesReturns: result.returns })
    return result
  },
}

function startAllModuleHydrations() {
  const sessionUserId = getSessionSnapshot().user?.id || ''
  if (identityApiUrl()) {
    if (!sessionUserId || hydrationsForUser === sessionUserId) return
    hydrationsForUser = sessionUserId
    isolateLocalWorkspace(sessionUserId)
  } else if (hydrationsForUser) {
    return
  } else {
    hydrationsForUser = '*'
  }
  const gen = workspaceGeneration()

startIdentityHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      users: slice.users,
      roles: slice.roles,
      departments: slice.departments,
      settings: slice.settings,
      userAuditLogs: slice.userAuditLogs,
    })
  },
  actorId: () => currentUser(state).id,
  settings: () => state.settings,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSettled(ok) {
    if (ok) markWorkspaceReady(sessionUserId, gen)
    else markWorkspaceFailed(sessionUserId, gen)
    if (identityApiUrl()) scheduleBackgroundModuleHydrations(gen)
  },
})
  if (!identityApiUrl()) startBackgroundModuleHydrations(gen)
}

function scheduleBackgroundModuleHydrations(gen: number) {
  const start = () => {
    try {
      startBackgroundModuleHydrations(gen)
    } catch {
      // Background hydration must not block Dashboard first paint.
    }
  }
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(start, 0)
      })
    })
    return
  }
  setTimeout(start, 0)
}

function startBackgroundModuleHydrations(gen: number) {
// Products can start after masters (productSync skips a second masters.get
// when mastersHydrated). It does not wait on parties hydration.
startMasterHydration({
  apply(slice) {
    applyHydratedSlice(gen, { warehouses: slice.warehouses, categories: slice.categories })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload) {
    if (action === 'categories.create') toast('Category added', String(payload.name ?? ''))
    if (action === 'categories.rename') toast('Category renamed')
  },
})

startProductHydration({
  apply(slice) {
    const products = bomCostsReady()
      ? slice.products.map((product) => {
          const current = state.products.find((row) => row.id === product.id)
          if (!current) return product
          return { ...product, costPrice: current.costPrice, costSource: current.costSource }
        })
      : slice.products
    applyHydratedSlice(gen, { products })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload, products) {
    if (action === 'products.create') {
      const saved = products.find((product) => product.id === payload.id)
      const name = saved?.name || String(payload.name ?? '')
      const sku = saved?.sku || String(payload.sku ?? '')
      toast('Product added', payload.skuGenerated ? `${name} · SKU ${sku}` : `${name} is now in the catalogue.`)
    }
    if (action === 'products.update') toast('Product updated')
    if (action === 'products.setStatus') toast(payload.status === 'inactive' ? 'Product deactivated' : 'Product activated')
    if (action === 'products.saveAgentPrices') {
      const count = Array.isArray(payload.rows) ? payload.rows.length : 0
      toast('Prices saved', `${count} product(s) updated.`)
    }
    if (action === 'products.create') refreshInventory()
  },
})

startIdentityFullHydration()

startInventoryHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      inventory: slice.inventory,
      stockMovements: slice.stockMovements,
      ...(slice.stockOrders ? { stockOrders: slice.stockOrders } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload, data) {
    if (action === 'inventory.adjust') {
      toast('Stock adjusted', `${productById(String(payload.productId ?? ''))?.name ?? 'Product'} updated.`)
    }
    if (action === 'inventory.transfer') toast('Transfer complete', `${payload.qty ?? ''} moved.`)
    if (action === 'inventory.usage') {
      const product = productById(String(payload.productId ?? ''))
      toast('Stock usage recorded', `${product?.name ?? 'Product'} −${formatQty(Number(payload.qty ?? 0))} ${product?.unit ?? ''}`.trim())
    }
    if (action === 'inventory.count') {
      const changes = Number(data.changes ?? 0)
      toast('Stock count complete', changes ? `${changes} SKUs adjusted.` : 'No differences found.', changes ? 'success' : 'info')
    }
    if (action === 'inventory.markOrdered') toast('Marked as ordered', String(payload.productId ?? ''))
    if (action === 'inventory.cancelOrder') toast('Order cancelled', String(payload.reason ?? ''))
  },
  onSettled() {
    inventoryPostInFlight = false
  },
})

startPartyHydration({
  apply(slice) {
    applyHydratedSlice(gen, slice)
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload) {
    if (action === 'customers.create') toast('Customer added', String(payload.name ?? ''))
    if (action === 'suppliers.create') toast('Supplier added', String(payload.name ?? ''))
    if (action === 'agents.create') toast('Agent added', String(payload.name ?? ''))
    if (action === 'agents.update') toast('Agent updated', String(payload.name ?? ''))
    if (action === 'agents.setStatus') {
      toast(payload.status === 'inactive' ? 'Agent deactivated' : 'Agent activated', String(payload.name ?? ''))
    }
    if (action === 'customers.saveWholesalePrice') {
      const label = `${payload.customerName ?? 'Customer'} · ${payload.productName ?? 'Product'}`
      toast(payload.active === false ? 'Custom price removed' : 'Custom price saved', label)
    }
    if (action === 'customers.deactivateWholesalePrice') {
      toast('Custom price removed', `${payload.customerName ?? 'Customer'} · ${payload.productName ?? 'Product'}`)
    }
  },
})

startReceivingHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      receivings: slice.receivings,
      stockOrders: slice.stockOrders,
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
      ...(slice.purchases ? { purchases: slice.purchases } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'receivings.create') {
      const doc = data.receiving as Receiving | undefined
      toast('Receiving completed', doc ? `${doc.receivingNo} — stock increased.` : 'Stock increased.')
    }
    if (action === 'receivings.linkPurchase') {
      const doc = data.receiving as Receiving | undefined
      toast('Receiving linked', doc?.purchaseNo ? `${doc.receivingNo} → ${doc.purchaseNo}` : 'Purchase linked.')
    }
  },
  onSettled() {
    receivingPostInFlight = false
  },
})

startWarehouseHydration({
  apply(slice) {
    applyHydratedSlice(gen, slice)
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload) {
    const qty = payload.qty ?? ''
    if (action === 'warehouse.place') toast('Stock placed', `${qty} pack(s) placed.`)
    if (action === 'warehouse.move') toast('Stock moved', `${qty} pack(s) moved.`)
    if (action === 'warehouse.topUp') toast('Display topped up', `${qty} pack(s) moved to Display. Inventory total unchanged.`)
    if (action === 'warehouse.empty') toast('Position emptied', 'Packs returned to Ready to Place.')
    if (action === 'warehouse.createTemporary') toast('Temporary location added', String(payload.name ?? ''))
    if (action === 'warehouse.createRack') toast('Rack added', String(payload.name ?? ''))
    if (action === 'warehouse.rename') toast('Location renamed', String(payload.name ?? ''))
    if (action === 'warehouse.deactivate') toast('Location deactivated', String(payload.name ?? ''))
    if (action === 'warehouse.useBalance') toast('Balance used', `${qty}${payload.unit ?? ''} recorded. Inventory packs unchanged.`)
  },
  onSettled() {
    warehousePostInFlight = false
  },
})

startOpeningBalanceHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      openingBalances: slice.openingBalances,
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
      ...(slice.displayStocks ? { displayStocks: slice.displayStocks } : {}),
      ...(slice.productionBalances ? { productionBalances: slice.productionBalances } : {}),
      ...(slice.storageSlots ? { storageSlots: slice.storageSlots } : {}),
      ...(slice.slotOccupancies ? { slotOccupancies: slice.slotOccupancies } : {}),
      ...(slice.placementLogs ? { placementLogs: slice.placementLogs } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'openingBalances.save') toast('Opening balance saved', String((data.openingBalance as OpeningBalance | undefined)?.documentNo ?? ''))
    if (action === 'openingBalances.update') toast('Opening balance updated', String((data.openingBalance as OpeningBalance | undefined)?.documentNo ?? ''))
    if (action === 'openingBalances.confirm') {
      const doc = data.openingBalance as OpeningBalance | undefined
      toast('Opening balance confirmed', doc?.documentNo ?? '')
    }
  },
  onSettled() {
    openingBalanceInFlight = false
  },
})

startHalalHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      manufacturers: slice.manufacturers,
      halalCertificates: slice.halalCertificates,
      halalCompliances: slice.halalCompliances,
      ...(slice.documentAuditLogs ? { documentAuditLogs: slice.documentAuditLogs } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    const manufacturer = data.manufacturer as Manufacturer | undefined
    if (action === 'halal.saveManufacturer') {
      toast(_payload.id ? 'Manufacturer updated' : 'Manufacturer saved', manufacturer?.name ?? '')
    }
    if (action === 'halal.saveCompliance') {
      toast('Halal compliance saved')
    }
  },
  onSettled() {},
})

startTaskHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      staffTaskCategories: slice.staffTaskCategories,
      staffTasks: slice.staffTasks,
      staffTaskOccurrences: slice.staffTaskOccurrences,
      ...(slice.documentAuditLogs ? { documentAuditLogs: slice.documentAuditLogs } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    const category = data.category as { name?: string } | undefined
    const task = data.task as StaffTask | undefined
    const occurrence = data.occurrence as { taskId?: string } | undefined
    const occurrenceTask = (data.staffTasks as StaffTask[] | undefined)?.find((row) => row.id === occurrence?.taskId)
    if (action === 'tasks.createCategory') toast('Category added', category?.name ?? '')
    if (action === 'tasks.updateCategory') toast('Category updated', category?.name ?? '')
    if (action === 'tasks.deactivateCategory') toast('Category deactivated', category?.name ?? '')
    if (action === 'tasks.create') toast('Task created', task?.title ?? '')
    if (action === 'tasks.update') toast('Task updated', task?.title ?? '')
    if (action === 'tasks.deactivate') toast('Task deactivated', task?.title ?? '')
    if (action === 'tasks.start') toast('Task started', occurrenceTask?.title ?? '')
    if (action === 'tasks.attachPhoto') toast('Photo uploaded')
    if (action === 'tasks.complete') toast('Task completed', occurrenceTask?.title ?? '')
  },
  onSettled() {},
})

startExpenseHydration({
  apply(slice) {
    applyHydratedSlice(gen, { expenses: slice.expenses })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    const expense = data.expense as Expense | undefined
    if (action === 'expenses.create') toast('Expense added', expense?.description ?? '')
  },
  onSettled() {},
})

startDispatchHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      vehicles: slice.vehicles,
      dispatches: slice.dispatches,
      inspectionGroups: slice.inspectionGroups,
      ...(slice.documentAuditLogs ? { documentAuditLogs: slice.documentAuditLogs } : {}),
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    const vehicle = data.vehicle as Vehicle | undefined
    const dispatch = data.dispatch as DispatchRecord | undefined
    const group = data.group as InspectionGroup | undefined
    if (action === 'vehicles.create') toast('Vehicle saved', vehicle?.code ?? '')
    if (action === 'vehicles.update') toast('Vehicle updated', vehicle?.code ?? '')
    if (action === 'vehicles.setActive') {
      toast(vehicle?.active === false ? 'Vehicle deactivated' : 'Vehicle activated', vehicle?.code ?? '')
    }
    if (action === 'dispatch.confirm') {
      toast('Dispatch confirmed', dispatch ? `${dispatch.vehicleCode} · ${dispatch.dispatchDate}` : '')
    }
    if (action === 'dispatch.void') toast('Dispatch voided', dispatch?.vehicleCode ?? '')
    if (action === 'dispatch.createInspectionGroup') toast('Inspection group confirmed', group?.groupNo ?? '')
    if (action === 'dispatch.release') toast('Inspection group released', group?.groupNo ?? '')
  },
  onSettled() {},
})

startSalesImportHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      salesImportAccounts: slice.salesImportAccounts,
      salesImportBatches: slice.salesImportBatches,
      salesImportFiles: slice.salesImportFiles,
      salesImportOrders: slice.salesImportOrders,
      salesImportLines: slice.salesImportLines,
      salesImportMappings: slice.salesImportMappings,
      salesImportShipments: slice.salesImportShipments,
      ...(slice.sales ? { sales: slice.sales } : {}),
      ...(slice.documentAuditLogs ? { documentAuditLogs: slice.documentAuditLogs } : {}),
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    const batch = data.batch as ImportBatch | undefined
    const account = data.account as SalesImportAccount | undefined
    const file = data.file as ImportFile | undefined
    if (action === 'salesImport.createAccount') toast('Import account saved', account?.name ?? '')
    if (action === 'salesImport.createBatch') toast('Import batch created', batch ? `${batch.platform}` : '')
    if (action === 'salesImport.ingestPicking') {
      const error = file?.parseError
      toast(error ? 'Parse error' : 'Picking list processed', error ?? file?.fileName ?? '', error ? 'danger' : 'success')
    }
    if (action === 'salesImport.ingestAwb') {
      toast(file?.parseError ? 'Parse error' : 'AWB processed', file?.parseError ?? file?.fileName ?? '', file?.parseError ? 'danger' : 'success')
    }
    if (action === 'salesImport.acknowledge') toast('Account acknowledged', batch ? `${batch.platform}` : '')
    if (action === 'salesImport.saveMapping') toast('Mapping saved')
    if (action === 'salesImport.updateMapping') toast('Mapping updated.')
    if (action === 'salesImport.setMappingActive') {
      const mapping = data.mapping as SalesImportMapping | undefined
      toast(mapping?.active === false ? 'Mapping deactivated.' : 'Mapping activated.')
    }
    if (action === 'salesImport.confirm') {
      const posted = Number(data.posted || 0)
      if (posted) toast('Sales import confirmed', `${posted} sale${posted === 1 ? '' : 's'} posted`)
    }
  },
  onSettled() {},
})

startSalesReturnHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      salesReturns: hydrateSalesReturns(slice.salesReturns),
      returnSources: slice.returnSources,
      returnReasons: slice.returnReasons,
      ...(slice.sales ? { sales: slice.sales } : {}),
      ...(slice.documentAuditLogs ? { documentAuditLogs: slice.documentAuditLogs } : {}),
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
      ...(slice.productionBalances ? { productionBalances: slice.productionBalances } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'salesReturns.save') toast('Return saved', String((data.salesReturn as SalesReturn | undefined)?.returnNo ?? ''))
    if (action === 'salesReturns.update') toast('Return updated', String((data.salesReturn as SalesReturn | undefined)?.returnNo ?? ''))
    if (action === 'salesReturns.confirm') toast('Return confirmed', String((data.salesReturn as SalesReturn | undefined)?.returnNo ?? ''))
    if (action === 'salesReturns.cancel') toast('Return cancelled', String((data.salesReturn as SalesReturn | undefined)?.returnNo ?? ''))
    if (action === 'returnSources.upsert') toast('Return Source saved', String((data.returnSource as { name?: string } | undefined)?.name ?? ''))
    if (action === 'returnSources.setActive') {
      const source = data.returnSource as { name?: string; active?: boolean } | undefined
      toast(source?.active ? 'Return Source activated' : 'Return Source deactivated', source?.name ?? '')
    }
    if (action === 'returnReasons.upsert') toast('Return Reason saved', String((data.returnReason as { name?: string } | undefined)?.name ?? ''))
    if (action === 'returnReasons.setActive') {
      const reason = data.returnReason as { name?: string; active?: boolean } | undefined
      toast(reason?.active ? 'Return Reason activated' : 'Return Reason deactivated', reason?.name ?? '')
    }
  },
  onSettled() {
    salesReturnInFlight = false
  },
})

startSalesHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      sales: slice.sales,
      quotations: slice.quotations,
      deliveryOrders: slice.deliveryOrders,
      documentAuditLogs: slice.documentAuditLogs,
      payments: slice.payments,
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'sales.create' || action === 'sales.createWholesale') {
      const doc = data.sale as Sale | undefined
      toast('Sale completed', doc ? `${doc.invoiceNo} · ${doc.status === 'paid' ? 'Paid' : 'Recorded'}` : '')
    }
    if (action === 'sales.void') {
      toast('Sale voided', String((data.sale as Sale | undefined)?.invoiceNo ?? ''), 'warning')
    }
    if (action === 'sales.recordPayment') {
      const payment = data.payment as Payment | undefined
      const doc = data.sale as Sale | undefined
      toast('Payment recorded', payment && doc ? `${payment.paymentNo} · ${doc.invoiceNo}` : '')
    }
    if (action === 'quotations.create') toast('Quotation created', String((data.quotation as Quotation | undefined)?.quotationNo ?? ''))
    if (action === 'quotations.update') toast('Quotation updated', String((data.quotation as Quotation | undefined)?.quotationNo ?? ''))
    if (action === 'quotations.setStatus') {
      const quotation = data.quotation as Quotation | undefined
      toast('Quotation updated', quotation ? `${quotation.quotationNo} · ${quotation.status}` : '')
    }
    if (action === 'quotations.convert') toast('Converted to invoice', String((data.sale as Sale | undefined)?.invoiceNo ?? ''))
    if (action === 'deliveries.create') toast('Delivery order created', String((data.deliveryOrder as DeliveryOrder | undefined)?.doNo ?? ''))
    if (action === 'deliveries.update') toast('Delivery order updated', String((data.deliveryOrder as DeliveryOrder | undefined)?.doNo ?? ''))
    if (action === 'deliveries.setStatus') {
      const order = data.deliveryOrder as DeliveryOrder | undefined
      toast('Delivery order updated', order ? `${order.doNo} · ${order.status}` : '')
    }
  },
  onSettled() {
    salesPostInFlight = false
  },
})

startPurchaseHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      purchases: slice.purchases,
      purchaseReturns: slice.purchaseReturns,
      payments: slice.payments,
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'purchases.create') {
      const doc = data.purchase as Purchase | undefined
      toast(
        doc?.receivingId ? 'Purchase saved — stock already received' : _payload.receive ? 'Purchase received' : 'Draft saved',
        doc?.purchaseNo ?? '',
      )
    }
    if (action === 'purchases.receive') {
      const doc = data.purchase as Purchase | undefined
      toast(doc?.receivingId ? 'Purchase marked received — stock already in' : 'Purchase received', doc?.purchaseNo ?? '')
    }
    if (action === 'purchases.recordPayment') {
      toast('Supplier payment recorded', String((data.payment as Payment | undefined)?.paymentNo ?? ''))
    }
    if (action === 'purchaseReturns.create') {
      toast('Purchase return processed', String((data.purchaseReturn as PurchaseReturn | undefined)?.returnNo ?? ''))
    }
  },
  onSettled() {
    purchasePostInFlight = false
  },
})

startManufacturingHydration({
  apply(slice) {
    applyHydratedSlice(gen, {
      packingAssemblies: slice.packingAssemblies,
      productionOrders: slice.productionOrders,
      batches: slice.batches,
      ...(slice.inventory ? { inventory: slice.inventory } : {}),
      ...(slice.stockMovements ? { stockMovements: slice.stockMovements } : {}),
      ...(slice.productionSessions ? { productionSessions: slice.productionSessions } : {}),
      ...(slice.displayStocks ? { displayStocks: slice.displayStocks } : {}),
      ...(slice.productionBalances ? { productionBalances: slice.productionBalances } : {}),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, _payload, data) {
    if (action === 'packing.create') toast('Packing saved', String((data.packing as PackingAssembly | undefined)?.packingNo ?? ''))
    if (action === 'packing.update' || action === 'packing.refresh') {
      toast('Packing updated', String((data.packing as PackingAssembly | undefined)?.packingNo ?? ''))
    }
    if (action === 'packing.cancel') toast('Packing cancelled', String((data.packing as PackingAssembly | undefined)?.packingNo ?? ''), 'warning')
    if (action === 'packing.confirm') {
      const packing = data.packing as PackingAssembly | undefined
      toast('Packing confirmed', packing ? `${packing.packingNo} · ${formatQty(packing.actualQty)} ${packing.unit}` : '')
    }
    if (action === 'productionOrders.create') toast('Production order created', String((data.productionOrder as ProductionOrder | undefined)?.orderNo ?? ''))
    if (action === 'productionOrders.update') toast('Production order updated')
    if (action === 'productionOrders.start') toast('Production started', String((data.productionOrder as ProductionOrder | undefined)?.orderNo ?? ''))
    if (action === 'productionOrders.pause') toast('Production paused', String((data.productionOrder as ProductionOrder | undefined)?.orderNo ?? ''), 'info')
    if (action === 'productionOrders.resume') toast('Production resumed', String((data.productionOrder as ProductionOrder | undefined)?.orderNo ?? ''))
    if (action === 'productionOrders.cancel') toast('Production cancelled', String((data.productionOrder as ProductionOrder | undefined)?.orderNo ?? ''), 'warning')
    if (action === 'productionOrders.complete') {
      const order = data.productionOrder as ProductionOrder | undefined
      toast('Production completed', order ? `${order.orderNo} · ${order.batchNo}` : '')
    }
  },
  onSettled() {
    manufacturingPostInFlight = false
    packingConfirmInFlight = false
  },
})

startBomHydration({
  apply(slice) {
    if (identityApiUrl() && gen !== workspaceGeneration()) return
    markBomCostsReady()
    const costs = new Map(slice.productCosts.map((row) => [row.id, row]))
    applyHydratedSlice(gen, {
      boms: hydrateBoms(slice.boms),
      products: state.products.map((product) => {
        const cost = costs.get(product.id)
        if (!cost) return product
        const costSource = cost.costSource === 'bom' ? 'bom' as const : 'manual' as const
        if (product.costPrice === cost.costPrice && product.costSource === costSource) return product
        return { ...product, costPrice: cost.costPrice, costSource }
      }),
    })
  },
  actorId: () => currentUser(state).id,
  onError(message) {
    toast('Could not save to the server', message, 'danger')
  },
  onLoadError(message) {
    toast('Could not load from the server', message, 'danger')
  },
  onSaved(action, payload) {
    if (action === 'boms.create') toast('BOM created', String(payload.name || ''))
    if (action === 'boms.update') toast('BOM updated')
    if (action === 'boms.setStatus') toast(payload.status === 'inactive' ? 'BOM deactivated' : 'BOM activated')
  },
  onSettled() {
    bomPostInFlight = false
  },
})
}

setAuthenticatedUserListener((userId) => {
  if (userId) db.applyAuthenticatedUser(userId)
  else db.clearAuthenticatedUser()
})

subscribeSession(() => {
  const status = getSessionSnapshot().status
  if (status === 'authenticated') startAllModuleHydrations()
  if (status === 'unauthenticated' || status === 'expired' || status === 'invalid') {
    clearLocalBusinessWorkspace()
  }
})

if (!identityApiUrl()) startAllModuleHydrations()
else if (getSessionSnapshot().status === 'authenticated') startAllModuleHydrations()

void db.purgeExpiredSalesReturnEvidence()

export type MockApi = typeof db
