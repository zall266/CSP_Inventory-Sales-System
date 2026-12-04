function defaultBackend() {
  var sheets = createSheetRepository();
  var drive = createDriveStorage();
  var authStore = createAuthStore({ sheetRepository: sheets });
  var mail = createAuthMail({});
  return {
    sheets: sheets,
    drive: drive,
    system: createSystemService({ sheetRepository: sheets, driveStorage: drive }),
    idempotency: createIdempotencyService(sheets),
    foundation: createFoundationService(sheets),
    authStore: authStore,
    auth: createAuthService({
      sheetRepository: sheets,
      driveStorage: drive,
      authStore: authStore,
      sendMail: mail.send
    }),
    identity: createIdentityService({
      sheetRepository: sheets,
      driveStorage: drive,
      authStore: authStore,
      sendMail: mail.send
    }),
    masters: createMasterService({ sheetRepository: sheets }),
    products: createProductService({ sheetRepository: sheets, driveStorage: drive }),
    parties: createPartyService({ sheetRepository: sheets }),
    inventory: createInventoryService({ sheetRepository: sheets }),
    warehouse: createWarehouseService({ sheetRepository: sheets }),
    boms: createBomService({ sheetRepository: sheets }),
    openingBalances: createOpeningBalanceService({ sheetRepository: sheets }),
    purchases: createPurchaseService({ sheetRepository: sheets }),
    receivings: createReceivingService({ sheetRepository: sheets, driveStorage: drive }),
    manufacturing: createManufacturingService({ sheetRepository: sheets, driveStorage: drive }),
    sales: createSalesService({ sheetRepository: sheets }),
    salesReturns: createSalesReturnService({ sheetRepository: sheets }),
    salesImport: createSalesImportService({ sheetRepository: sheets }),
    dispatch: createDispatchService({ sheetRepository: sheets }),
    ops: createOpsService({ sheetRepository: sheets, driveStorage: drive }),
    reporting: createReportingService({ sheetRepository: sheets }),
    cleanup: createDevCleanupService({ sheetRepository: sheets })
  };
}

function jsonOutput(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function handleRequest(request, backend) {
  var started = Date.now();
  var resolved = backend || defaultBackend();
  var action = request && request.action ? String(request.action) : '';
  var requestId = request && request.requestId ? String(request.requestId) : '';
  try {
    var router = createRouter(resolved);
    var key = request && request.idempotencyKey ? String(request.idempotencyKey).trim() : '';
    // Never persist auth.login responses: they contain the raw session token.
    var authAction = action.indexOf('auth.') === 0;
    var response = key && !authAction
      ? resolved.idempotency.execute(key, request, function () { return router.dispatch(request); })
      : router.dispatch(request);
    logRequest({
      requestId: requestId,
      action: action,
      status: response && response.ok ? 'ok' : 'error',
      errorCode: response && response.error ? response.error.code : '',
      durationMs: Date.now() - started
    });
    return response;
  } catch (error) {
    var safe = toSafeError(error);
    logRequest({
      requestId: requestId,
      action: action,
      status: 'error',
      errorCode: safe.code,
      durationMs: Date.now() - started
    });
    return errorEnvelope(safe.code, safe.message, { requestId: requestId });
  }
}

function doGet() {
  try {
    return jsonOutput(handleRequest({
      v: 1,
      requestId: createId(),
      action: 'system.health',
      payload: {}
    }));
  } catch (error) {
    var safe = toSafeError(error);
    return jsonOutput(errorEnvelope(safe.code, safe.message, {}));
  }
}

function doPost(event) {
  if (!event || !event.postData || !event.postData.contents) {
    return jsonOutput(errorEnvelope('INVALID_REQUEST', 'Request envelope is invalid.', {}));
  }
  try {
    return jsonOutput(handleRequest(JSON.parse(event.postData.contents)));
  } catch (error) {
    return jsonOutput(errorEnvelope('INVALID_REQUEST', 'Request envelope is invalid.', {}));
  }
}

function initializeFoundation() {
  return createFoundationService(createSheetRepository()).initialize();
}

// AUTH-3: run from the Apps Script editor only. Not reachable from doGet/doPost.
// Copy the returned secret from the execution result. Do not log it.
function bootstrapFirstOwner(name, email) {
  var input = name && typeof name === 'object' && !Array.isArray(name)
    ? name
    : { name: name, email: email };
  return defaultBackend().identity.bootstrapFirstOwner(input);
}

// AUTH-3 editor helper: Apps Script Run does not pass function arguments.
// Set OWNER_BOOTSTRAP_NAME and OWNER_BOOTSTRAP_EMAIL in Script Properties,
// then run this with no arguments. Do not hardcode identity in source.
// Copy the returned secret from the execution result. Do not log it.
function bootstrapConfiguredOwner() {
  if (typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) {
    throw appError('INTERNAL_ERROR', 'Script Properties are not available.');
  }
  var props = PropertiesService.getScriptProperties();
  var name = props.getProperty('OWNER_BOOTSTRAP_NAME');
  var email = props.getProperty('OWNER_BOOTSTRAP_EMAIL');
  name = name == null ? '' : String(name).trim();
  email = email == null ? '' : String(email).trim();
  if (!name || !email) {
    throw appError(
      'VALIDATION_ERROR',
      'OWNER_BOOTSTRAP_NAME and OWNER_BOOTSTRAP_EMAIL Script Properties are required.'
    );
  }
  var result = bootstrapFirstOwner(name, email);
  if (result && result.ok) {
    props.deleteProperty('OWNER_BOOTSTRAP_NAME');
    props.deleteProperty('OWNER_BOOTSTRAP_EMAIL');
  }
  return result;
}

// DEV recovery: replace the seeded demo Owner (aina@coolslurppy.my) with the
// real Owner identity. Finds that user by email so both u-owner and u-aina
// rows match. Editor only. Not reachable from doGet/doPost. Copy the
// returned secret from the execution result. Do not log it. Do not run on PROD.
function replaceDevDemoOwner() {
  return defaultBackend().identity.replaceDevDemoOwner();
}

// AUTH-3 recovery: Owner already exists but the bootstrap secret was not
// returned. Do not re-run bootstrapFirstOwner. Copy the new secret from the
// execution result. Do not log it.
function reissueOwnerCredential() {
  return defaultBackend().identity.reissueOwnerCredential();
}

// DEV recovery: mint a new Owner password and email it to the verified
// Owner mailbox. Editor only. Not reachable from doGet/doPost. On success
// the execution result does not include the plaintext. Do not log it.
// Do not run on PROD.
function reissueOwnerCredentialAndEmail() {
  return defaultBackend().identity.reissueOwnerCredentialAndEmail();
}

// DEV-only editor cleanup of the approved demo/UAT allowlist. Not reachable
// from doGet/doPost. Does not touch Drive, Auth sheets, Settings, or schema.
// Run only after a Google Drive copy of the DEV workbook is confirmed and
// the Owner has approved the deletion manifest. Do not run on Production.
function cleanupDevDemoData() {
  return defaultBackend().cleanup.cleanupDevDemoData();
}
