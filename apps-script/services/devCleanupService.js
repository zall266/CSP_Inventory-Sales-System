// DEV-only editor cleanup. Not an HTTP action. Does not touch Drive, Auth
// sheets, Settings, AuditLogs (except one append), Idempotency, or schema.

var DEV_CLEANUP_SPREADSHEET_ID = '1TPmkASdzlGssGyAisklf4QkLcxWYbHHhUSxntgLha94';
var DEV_CLEANUP_OWNER_ID = 'u-aina';
var DEV_CLEANUP_OWNER_EMAIL = 'muhammadfaizal.razak@gmail.com';

var DEV_CLEANUP_MANIFEST = {
  users: ['u-admin', 'u-hafiz', 'u-siti', 'u-kumar', 'u-mei', 'usr_5ywh3v705', 'usr_90gj77kpu', 'usr_t9c2mt11y'],
  roles: ['role_p99ilisvg', 'role_sia1uga69', 'role_jkxjycn86'],
  customers: ['c-abc', 'c-abc-ent', 'c-fajar', 'c-maju', 'c-xyz', 'cus_uc56zmqk8'],
  suppliers: ['s-a', 's-b', 's-pack', 's-ing', 'sup_38eymadw0'],
  agents: ['agt_izvkkcrfs'],
  warehouses: ['wh-agent-uat4'],
  wholesalePrices: ['cwp_68cfxj218', 'cwp-abc-mt'],
  categories: ['cat_o5gastp7x', 'cat_7iu2ignyl', 'cat_6cc8eg1a4'],
  products: [
    'p-cp', 'p-mt', 'p-st', 'p-wf', 'p-pw', 'p-cs', 'p-vs', 'p-pc', 'p-cl', 'p-ib', 'p-ab', 'p-bd',
    'p-ml', 'p-cf', 'p-cm', 'p-tp', 'p-pb', 'p-sw', 'p-pp', 'p-hn', 'p-cocoa', 'p-milkpw', 'p-sugar',
    'p-matcha-raw', 'p-flour', 'p-other', 'p-pouch', 'p-pack-mt', 'p-pack-cl', 'p-pack-st', 'p-pack-mlt',
    'p-pack-ch', 'prd_v61eibokt', 'prd_v1yyit3c3', 'prd_fumfgbngk', 'prd_qw1tueoty', 'prd_ftn98khlc',
    'co08a', 'co08b', 'co08rcv', 'co08ord', 'co08use', 'co08auto', 'co08man', 'co08fg', 'co08raw',
    'co08pofg', 'co08cira', 'co08cirb', 'co08snap', 'co08snapout'
  ],
  boms: [
    'bom-cp', 'bom-mt', 'bom-wf', 'bom-pw', 'bom-pack-mt', 'bom-pack-cl', 'bom-pack-st', 'bom-pack-mlt',
    'bom-pack-ch', 'bom_ea9ba46b5d', 'bom_4ae8390425', 'bom_d698bc987d', 'bom_d823293078', 'bom_ef5c717ad8',
    'bom_ca0d5a42ac', 'bom_83dec6218b', 'bom_9f4fb5166b'
  ],
  salesImportAccounts: ['sia_00b558c6a6', 'sia_15f943a5a4'],
  salesImportAccountNames: { 'sia_00b558c6a6': 'should-fail', 'sia_15f943a5a4': 'cashier-should-fail' },
  purchases: [
    'pur_co08_shop', 'pur_co08_mismatch', 'pur_co08_link2', 'pur_co08_link', 'pur_co08_pay',
    'pur_co08_draft', 'pur_iu7dhvrfb', 'pur_uqsej6tmq', 'pur_yrncdn03y', 'pur_l96xu1mzw',
    'pur_g21r7sk0i', 'pur_ywnnty6v3', 'pur_g0mmo5yk0', 'pur_q1tahfsxv', 'pur_hxqhep4qs'
  ],
  purchaseReturns: [
    'pret_eac85f6812', 'pret_b571d1570f', 'pret_71b62ce69a', 'pret_c89f2fb70f', 'pret_a907455e84',
    'pret_e5f0262113', 'pret_0d95f04a13'
  ],
  payments: ['pay_28409f5c94', 'pay_881e43705f'],
  receivings: ['rcv_5r1pu0mr9', 'rcv_n6aryogtn', 'rcv_co08_r1', 'rcv_co08_mismatch', 'rcv_co08_r3'],
  stockOrders: ['sord_7178f25c90', 'sord_2fb699536e'],
  openingBalances: ['ob_1fef297086'],
  stockMovements: [
    'mv_b995b5a826fc44ca', 'mv_fcaa920974af444c', 'mv_fb3a1d933d43472e', 'mv_fb0fad00eeb04467',
    'mv_25a779abe6184519', 'mv_a1188dd8c2dc4829', 'mv_3756bda132eb4c28', 'mv_5840489b360943d7',
    'mv_9a48cff1f6f546aa', 'mv_4e2298da8f1b4c07', 'mv_24ad3d4c358e4073', 'mv_a2915411a27949d2',
    'mv_4237ffb1946e448f', 'mv_fc4256a5201c4a50', 'mv_99cf264e737b4099', 'mv_23bb40d3c1bc48ca',
    'mv_ff2b36571cc040ed', 'mv_74b6648bf9d0486c', 'mv_f83d8e02f0674e17', 'mv_1685a2386bd64f7c',
    'mv_040ae18099d94dad', 'mv_73143a0b1a234260', 'mv_6bbb3c65805a4f25', 'mv_82af11c23ebc49dc',
    'mv_0ac960856a1447af', 'mv_e48bfc47ebe441ee', 'mv_b366519a58ae45a1', 'mv_f6cb76971d66455f',
    'mv_eeb4daafe7cd4e64', 'mv_3716140e35674d43', 'mv_rcv_5r1pu0mr9.1', 'mv_rcv_n6aryogtn.1',
    'mv_2f4b9b764d844e36', 'mv_7d58452062164a6a', 'mv_9d1522f2d5c34a3d', 'mv_f5bd85b0e8354f72',
    'mv_dc248d364bdc42d6', 'mv_a9b05952c8c84690', 'mv_rcv_co08_r1.1', 'mv_rcv_co08_mismatch.1',
    'mv_rcv_co08_r3.1', 'mv_7918ec2fabe14287', 'mv_866f9a7e0fb449e9', 'mv_12fc138042244bc7',
    'mv_cee4521e7c354b34', 'mv_pak_co08.1', 'mv_pak_co08.2', 'mv_925db713074d4dfb', 'mv_po_co08.1',
    'mv_po_co08.2', 'mv_847ded9015e5494e', 'mv_pak_co08_snap.1', 'mv_pak_co08_snap.2'
  ],
  productionOrders: ['po_co08'],
  productionSessions: ['ps_9arvpp9js', 'ps_p2lblrm1i'],
  packingAssemblies: ['pak_co08_snap', 'pak_co08_short', 'pak_co08'],
  batches: ['bch_1d344beb14'],
  slotOccupancies: ['occ_27fcc0b5272c', 'occ_5d893e0eeae7', 'occ_9dec64e9cf0b'],
  displayStocks: ['ds-p-pack-st', 'ds-p-pack-mt', 'ds-p-pack-ch'],
  productionBalances: ['pb-mt-1', 'pb-st-1', 'pb-cl-1'],
  placementLogs: [
    'pl-occ-loc-rack-1-l3-front-1', 'pl-occ-loc-rack-1-l3-front-2', 'pl-occ-loc-rack-1-l3-back-1',
    'pl-occ-loc-rack-1-l4-back-3', 'pl-occ-loc-display-l0-none-1', 'pl-occ-loc-display-l0-none-2',
    'pl-occ-loc-display-l0-none-3', 'pl_5628d8081ef1', 'pl_1894cdd24e55', 'pl_1998f98c5ab2',
    'pl_5873b433f4ad', 'pl_eea189108d38'
  ]
};

function createDevCleanupService(deps) {
  var sheets = deps.sheetRepository;
  var audit = deps.audit || createAuditService(sheets);
  var identity = createIdentityRepository(sheets);
  var masters = createMasterRepository(sheets);
  var products = createProductRepository(sheets);
  var parties = createPartyRepository(sheets);
  var inventory = createInventoryRepository(sheets);
  var warehouse = createWarehouseRepository(sheets);
  var boms = createBomRepository(sheets);
  var opening = createOpeningBalanceRepository(sheets);
  var purchases = createPurchaseRepository(sheets);
  var receiving = createReceivingRepository(sheets);
  var manufacturing = createManufacturingRepository(sheets);
  var salesImport = createSalesImportRepository(sheets);

  function text(value) {
    return value === undefined || value === null ? '' : String(value).trim();
  }

  function idSet(ids) {
    var out = {};
    (ids || []).forEach(function (id) { out[text(id)] = true; });
    return out;
  }

  function keep(rows, key, remove) {
    return (rows || []).filter(function (row) { return !remove[text(row[key])]; });
  }

  function removedCount(before, after) {
    return (before || []).length - (after || []).length;
  }

  function sheetIds(rows) {
    return (rows || []).map(function (row) { return text(row.id); }).filter(Boolean);
  }

  function requireDevCleanupTarget() {
    var config = getConfig();
    if (config.environment !== 'DEV') {
      throw appError('FORBIDDEN', 'Demo data cleanup is allowed on DEV only.');
    }
    if (config.spreadsheetId !== DEV_CLEANUP_SPREADSHEET_ID) {
      throw appError('FORBIDDEN', 'Demo data cleanup is limited to the existing DEV spreadsheet.');
    }
  }

  function requireOwner(snapshot) {
    var owner = null;
    (snapshot.users || []).forEach(function (user) {
      if (text(user.id) === DEV_CLEANUP_OWNER_ID) owner = user;
    });
    if (!owner) throw appError('CONFLICT', 'The Owner account is not available.');
    if (text(owner.email).toLowerCase() !== DEV_CLEANUP_OWNER_EMAIL) {
      throw appError('CONFLICT', 'The Owner email does not match the verified DEV Owner mailbox.');
    }
    if (text(owner.status).toLowerCase() !== 'active') {
      throw appError('CONFLICT', 'The Owner account is not active.');
    }
    return owner;
  }

  function cleanupDevDemoData() {
    requireDevCleanupTarget();
    return withScriptLock(function () {
      var spreadsheet = sheets.openSpreadsheet();
      identity.ensure(spreadsheet);
      var users = identity.readUsers(spreadsheet);
      if (!users.length) throw appError('CONFLICT', 'Identity is not initialized.');
      var owner = requireOwner({ users: users });
      var roles = identity.readRoles(spreadsheet);
      var matrix = identity.readMatrix(spreadsheet);

      var remove = {
        users: idSet(DEV_CLEANUP_MANIFEST.users),
        roles: idSet(DEV_CLEANUP_MANIFEST.roles),
        customers: idSet(DEV_CLEANUP_MANIFEST.customers),
        suppliers: idSet(DEV_CLEANUP_MANIFEST.suppliers),
        agents: idSet(DEV_CLEANUP_MANIFEST.agents),
        warehouses: idSet(DEV_CLEANUP_MANIFEST.warehouses),
        wholesalePrices: idSet(DEV_CLEANUP_MANIFEST.wholesalePrices),
        categories: idSet(DEV_CLEANUP_MANIFEST.categories),
        products: idSet(DEV_CLEANUP_MANIFEST.products),
        boms: idSet(DEV_CLEANUP_MANIFEST.boms),
        salesImportAccounts: idSet(DEV_CLEANUP_MANIFEST.salesImportAccounts),
        purchases: idSet(DEV_CLEANUP_MANIFEST.purchases),
        purchaseReturns: idSet(DEV_CLEANUP_MANIFEST.purchaseReturns),
        payments: idSet(DEV_CLEANUP_MANIFEST.payments),
        receivings: idSet(DEV_CLEANUP_MANIFEST.receivings),
        stockOrders: idSet(DEV_CLEANUP_MANIFEST.stockOrders),
        openingBalances: idSet(DEV_CLEANUP_MANIFEST.openingBalances),
        stockMovements: idSet(DEV_CLEANUP_MANIFEST.stockMovements),
        productionOrders: idSet(DEV_CLEANUP_MANIFEST.productionOrders),
        productionSessions: idSet(DEV_CLEANUP_MANIFEST.productionSessions),
        packingAssemblies: idSet(DEV_CLEANUP_MANIFEST.packingAssemblies),
        batches: idSet(DEV_CLEANUP_MANIFEST.batches),
        slotOccupancies: idSet(DEV_CLEANUP_MANIFEST.slotOccupancies),
        displayStocks: idSet(DEV_CLEANUP_MANIFEST.displayStocks),
        productionBalances: idSet(DEV_CLEANUP_MANIFEST.productionBalances),
        placementLogs: idSet(DEV_CLEANUP_MANIFEST.placementLogs)
      };

      var previous = {
        packings: manufacturing.readPackings(spreadsheet),
        sessions: manufacturing.readSessions(spreadsheet),
        orders: manufacturing.readOrders(spreadsheet),
        batches: manufacturing.readBatches(spreadsheet),
        receivings: receiving.readReceivings(spreadsheet),
        stockOrders: receiving.readStockOrders(spreadsheet),
        purchases: purchases.readPurchases(spreadsheet),
        purchaseReturns: purchases.readPurchaseReturns(spreadsheet),
        payments: purchases.readPayments(spreadsheet),
        opening: opening.readDocuments(spreadsheet),
        movements: inventory.readMovements(spreadsheet),
        occupancies: warehouse.readOccupancies(spreadsheet),
        display: warehouse.readDisplay(spreadsheet),
        productionBalances: warehouse.readProductionBalances(spreadsheet),
        placementLogs: warehouse.readLogs(spreadsheet),
        importAccounts: salesImport.readAccounts(spreadsheet),
        wholesalePrices: parties.readWholesalePrices(spreadsheet),
        agents: parties.readAgents(spreadsheet),
        customers: parties.readCustomers(spreadsheet),
        suppliers: parties.readSuppliers(spreadsheet),
        warehouses: masters.readWarehouses(spreadsheet),
        categories: masters.readCategories(spreadsheet),
        boms: boms.readBoms(spreadsheet),
        productRows: products.readProducts(spreadsheet),
        components: products.readComponents(spreadsheet),
        balances: products.readBalances(spreadsheet),
        users: users.slice(),
        roles: roles.slice(),
        matrix: JSON.parse(JSON.stringify(matrix || {}))
      };
      if (remove.users[DEV_CLEANUP_OWNER_ID] || remove.customers['c-walkin'] || remove.warehouses['wh-main']) {
        throw appError('INTERNAL_ERROR', 'Cleanup refused to load a manifest that targets protected records.');
      }

      var skipped = [];
      var nextImport = [];
      previous.importAccounts.forEach(function (row) {
        var id = text(row.id);
        if (!remove.salesImportAccounts[id]) {
          nextImport.push(row);
          return;
        }
        var expected = DEV_CLEANUP_MANIFEST.salesImportAccountNames[id];
        if (expected && text(row.name) !== expected) {
          skipped.push({ sheet: 'SalesImportAccounts', id: id, reason: 'name does not match test account' });
          nextImport.push(row);
          return;
        }
      });

      var nextPackings = keep(previous.packings, 'id', remove.packingAssemblies);
      var nextSessions = keep(previous.sessions, 'id', remove.productionSessions);
      var nextOrders = keep(previous.orders, 'id', remove.productionOrders);
      var nextBatches = keep(previous.batches, 'id', remove.batches);
      var nextReceivings = keep(previous.receivings, 'id', remove.receivings);
      var nextStockOrders = keep(previous.stockOrders, 'id', remove.stockOrders);
      var nextPurchases = keep(previous.purchases, 'id', remove.purchases);
      var nextReturns = keep(previous.purchaseReturns, 'id', remove.purchaseReturns);
      var nextPayments = keep(previous.payments, 'id', remove.payments);
      var nextOpening = keep(previous.opening, 'id', remove.openingBalances);
      var nextMovements = keep(previous.movements, 'id', remove.stockMovements);
      var nextOcc = keep(previous.occupancies, 'id', remove.slotOccupancies);
      var nextDisplay = keep(previous.display, 'id', remove.displayStocks);
      var nextPb = keep(previous.productionBalances, 'id', remove.productionBalances);
      var nextLogs = keep(previous.placementLogs, 'id', remove.placementLogs);
      var nextPrices = keep(previous.wholesalePrices, 'id', remove.wholesalePrices);
      var nextAgents = keep(previous.agents, 'id', remove.agents);
      var nextCustomers = keep(previous.customers, 'id', remove.customers);
      var nextSuppliers = keep(previous.suppliers, 'id', remove.suppliers);
      var nextWarehouses = keep(previous.warehouses, 'id', remove.warehouses);
      var nextCategories = keep(previous.categories, 'id', remove.categories);
      var nextBoms = keep(previous.boms, 'id', remove.boms);
      var nextProducts = (previous.productRows || []).filter(function (row) {
        var id = text(row.id);
        if (id.indexOf('p-uo-') === 0) {
          if (remove.products[id]) skipped.push({ sheet: 'Products', id: id, reason: 'Usahaone products stay untouched' });
          return true;
        }
        return !remove.products[id];
      });
      var nextComponents = (previous.components || []).filter(function (row) {
        return !remove.products[text(row.productId)] && !remove.products[text(row.componentProductId)];
      });
      var nextBalances = (previous.balances || []).filter(function (row) {
        return !remove.products[text(row.productId)];
      });
      var nextUsers = keep(previous.users, 'id', remove.users);
      var nextRoles = keep(previous.roles, 'id', remove.roles);
      var nextMatrix = {};
      Object.keys(previous.matrix).forEach(function (roleId) {
        if (!remove.roles[roleId]) nextMatrix[roleId] = previous.matrix[roleId];
      });

      var deleted = {
        packingAssemblies: removedCount(previous.packings, nextPackings),
        productionSessions: removedCount(previous.sessions, nextSessions),
        productionOrders: removedCount(previous.orders, nextOrders),
        batches: removedCount(previous.batches, nextBatches),
        receivings: removedCount(previous.receivings, nextReceivings),
        stockOrders: removedCount(previous.stockOrders, nextStockOrders),
        purchases: removedCount(previous.purchases, nextPurchases),
        purchaseReturns: removedCount(previous.purchaseReturns, nextReturns),
        payments: removedCount(previous.payments, nextPayments),
        openingBalances: removedCount(previous.opening, nextOpening),
        stockMovements: removedCount(previous.movements, nextMovements),
        slotOccupancies: removedCount(previous.occupancies, nextOcc),
        displayStocks: removedCount(previous.display, nextDisplay),
        productionBalances: removedCount(previous.productionBalances, nextPb),
        placementLogs: removedCount(previous.placementLogs, nextLogs),
        salesImportAccounts: previous.importAccounts.length - nextImport.length,
        wholesalePrices: removedCount(previous.wholesalePrices, nextPrices),
        agents: removedCount(previous.agents, nextAgents),
        customers: removedCount(previous.customers, nextCustomers),
        suppliers: removedCount(previous.suppliers, nextSuppliers),
        warehouses: removedCount(previous.warehouses, nextWarehouses),
        categories: removedCount(previous.categories, nextCategories),
        boms: removedCount(previous.boms, nextBoms),
        products: removedCount(previous.productRows, nextProducts),
        salesComponents: removedCount(previous.components, nextComponents),
        inventoryBalances: removedCount(previous.balances, nextBalances),
        users: removedCount(previous.users, nextUsers),
        roles: removedCount(previous.roles, nextRoles)
      };

      var totalDeleted = 0;
      Object.keys(deleted).forEach(function (key) { totalDeleted += deleted[key]; });

      var usahaone = sheetIds(nextProducts.filter(function (row) {
        return text(row.id).indexOf('p-uo-') === 0;
      }));
      var preservedProducts = sheetIds(nextProducts);

      if (!nextUsers.some(function (user) { return text(user.id) === DEV_CLEANUP_OWNER_ID; })) {
        throw appError('INTERNAL_ERROR', 'Cleanup refused to write a Users sheet without the Owner.');
      }
      if (!nextCustomers.some(function (row) { return text(row.id) === 'c-walkin'; })) {
        skipped.push({ sheet: 'Customers', id: 'c-walkin', reason: 'Walk-in customer missing before write' });
      }
      if (!nextWarehouses.some(function (row) { return text(row.id) === 'wh-main'; })) {
        throw appError('INTERNAL_ERROR', 'Cleanup refused to write Warehouses without Main Warehouse.');
      }

      if (totalDeleted === 0) {
        return {
          ok: true,
          alreadyClean: true,
          email: owner.email,
          ownerId: owner.id,
          deleted: deleted,
          skipped: skipped,
          usahaoneProductIds: usahaone,
          preservedProductIds: preservedProducts
        };
      }

      try {
        manufacturing.writePackings(spreadsheet, nextPackings);
        manufacturing.writeSessions(spreadsheet, nextSessions);
        manufacturing.writeOrders(spreadsheet, nextOrders);
        manufacturing.writeBatches(spreadsheet, nextBatches);
        receiving.writeReceivings(spreadsheet, nextReceivings);
        receiving.writeStockOrders(spreadsheet, nextStockOrders);
        purchases.writePurchases(spreadsheet, nextPurchases);
        purchases.writePurchaseReturns(spreadsheet, nextReturns);
        purchases.writePayments(spreadsheet, nextPayments);
        opening.writeDocuments(spreadsheet, nextOpening);
        inventory.writeMovements(spreadsheet, nextMovements);
        warehouse.writeOccupancies(spreadsheet, nextOcc);
        warehouse.writeDisplay(spreadsheet, nextDisplay);
        warehouse.writeProductionBalances(spreadsheet, nextPb);
        warehouse.writeLogs(spreadsheet, nextLogs);
        salesImport.writeAccounts(spreadsheet, nextImport);
        parties.writeWholesalePrices(spreadsheet, nextPrices);
        parties.writeAgents(spreadsheet, nextAgents);
        parties.writeCustomers(spreadsheet, nextCustomers);
        parties.writeSuppliers(spreadsheet, nextSuppliers);
        masters.writeWarehouses(spreadsheet, nextWarehouses);
        masters.writeCategories(spreadsheet, nextCategories);
        boms.writeBoms(spreadsheet, nextBoms);
        products.writeComponents(spreadsheet, nextComponents);
        products.writeBalances(spreadsheet, nextBalances);
        products.writeProducts(spreadsheet, nextProducts);
        identity.writeUsers(spreadsheet, nextUsers);
        identity.writeRoles(spreadsheet, nextRoles);
        identity.writeMatrix(spreadsheet, nextMatrix);
        sheets.ensureSheet(spreadsheet, 'AuditLogs', typeof AUDIT_HEADERS !== 'undefined' ? AUDIT_HEADERS : [
          'auditId', 'timestamp', 'userId', 'action', 'entityType', 'entityId', 'reference', 'before', 'after', 'requestId'
        ]);
        audit.append({
          userId: owner.id,
          action: 'system.cleanupDevDemoData',
          entityType: 'system',
          entityId: 'dev-demo-cleanup',
          reference: owner.email,
          before: String(totalDeleted),
          after: 'allowlist',
          requestId: 'system.cleanupDevDemoData'
        });
      } catch (error) {
        try {
          manufacturing.writePackings(spreadsheet, previous.packings);
          manufacturing.writeSessions(spreadsheet, previous.sessions);
          manufacturing.writeOrders(spreadsheet, previous.orders);
          manufacturing.writeBatches(spreadsheet, previous.batches);
          receiving.writeReceivings(spreadsheet, previous.receivings);
          receiving.writeStockOrders(spreadsheet, previous.stockOrders);
          purchases.writePurchases(spreadsheet, previous.purchases);
          purchases.writePurchaseReturns(spreadsheet, previous.purchaseReturns);
          purchases.writePayments(spreadsheet, previous.payments);
          opening.writeDocuments(spreadsheet, previous.opening);
          inventory.writeMovements(spreadsheet, previous.movements);
          warehouse.writeOccupancies(spreadsheet, previous.occupancies);
          warehouse.writeDisplay(spreadsheet, previous.display);
          warehouse.writeProductionBalances(spreadsheet, previous.productionBalances);
          warehouse.writeLogs(spreadsheet, previous.placementLogs);
          salesImport.writeAccounts(spreadsheet, previous.importAccounts);
          parties.writeWholesalePrices(spreadsheet, previous.wholesalePrices);
          parties.writeAgents(spreadsheet, previous.agents);
          parties.writeCustomers(spreadsheet, previous.customers);
          parties.writeSuppliers(spreadsheet, previous.suppliers);
          masters.writeWarehouses(spreadsheet, previous.warehouses);
          masters.writeCategories(spreadsheet, previous.categories);
          boms.writeBoms(spreadsheet, previous.boms);
          products.writeComponents(spreadsheet, previous.components);
          products.writeBalances(spreadsheet, previous.balances);
          products.writeProducts(spreadsheet, previous.productRows);
          identity.writeUsers(spreadsheet, previous.users);
          identity.writeRoles(spreadsheet, previous.roles);
          identity.writeMatrix(spreadsheet, previous.matrix);
        } catch (rollbackError) {
          throw appError(
            'INTERNAL_ERROR',
            'Demo data cleanup failed and rollback did not finish. Restore the DEV workbook from the Google Drive copy before retrying.'
          );
        }
        throw error;
      }

      return {
        ok: true,
        alreadyClean: false,
        email: owner.email,
        ownerId: owner.id,
        deleted: deleted,
        skipped: skipped,
        usahaoneProductIds: usahaone,
        preservedProductIds: preservedProducts
      };
    });
  }

  return {
    cleanupDevDemoData: cleanupDevDemoData,
    manifest: DEV_CLEANUP_MANIFEST
  };
}
