// Module 1 identity writes. AUTH-2 requires a session on every identity
// action except the public allowlist (auth.login, auth.register,
// auth.forgotPassword, auth.resetPassword, system.health, system.ping).
// Every identity snapshot response is filtered: users.view, roles.view, and
// settings.view each unlock only their slice. Bank details stay behind
// settings.view. Mutation responses use the same filter as identity.get.
// The router overwrites payload.actorUserId from the session and checks
// ACTION_AUTHORIZATION before this service runs.
// AUTH-3 first Owner creation is bootstrapFirstOwner(), an editor-only method.
// It is not an HTTP action and is not in IDENTITY_ACTIONS.

var IDENTITY_ACTIONS = {
  'identity.get': true,
  'identity.bootstrap': true,
  'settings.get': true,
  'settings.update': true,
  'users.list': true,
  'users.create': true,
  'users.update': true,
  'users.approve': true,
  'users.reject': true,
  'roles.create': true,
  'roles.update': true,
  'roles.setStatus': true,
  'roles.savePermissions': true,
  'roles.updateMatrix': true
};

var LEGACY_ROLES = { owner: true, admin: true, manager: true, staff: true, cashier: true, warehouse: true };
var SETTINGS_STRING_FIELDS = [
  'businessName', 'legalName', 'phone', 'email', 'address', 'website', 'registrationNo', 'bankName',
  'bankAccount', 'paymentTerms', 'documentTerms', 'currency', 'defaultWarehouseId', 'defaultCustomerId'
];
var SETTINGS_BOOLEAN_FIELDS = ['allowNegativeStock', 'batchTracking', 'expiryTracking', 'allowDiscount', 'allowReturns'];

function createIdentityService(deps) {
  var sheets = deps.sheetRepository;
  var repository = createIdentityRepository(sheets, deps.driveStorage);
  if (deps && typeof deps.wrapIdentityRepository === 'function') {
    repository = deps.wrapIdentityRepository(repository);
  }
  var audit = deps.audit || createAuditService(sheets);
  var authStore = deps.authStore;
  var mail = createAuthMail({ sendMail: deps && deps.sendMail });

  function canHandle(action) {
    return Boolean(IDENTITY_ACTIONS[action]);
  }

  function text(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function locked(fn) {
    return withScriptLock(function () {
      return fn(sheets.openSpreadsheet());
    });
  }

  function load(spreadsheet) {
    return repository.load(spreadsheet);
  }

  function requireReady(snapshot) {
    if (snapshot.empty || !snapshot.settings) throw appError('CONFLICT', 'Identity is not initialized.');
    return snapshot;
  }

  function findUser(snapshot, id) {
    for (var i = 0; i < snapshot.users.length; i += 1) {
      if (snapshot.users[i].id === id) return snapshot.users[i];
    }
    return null;
  }

  function findRole(snapshot, id) {
    var needle = text(id);
    if (!needle || !snapshot || !snapshot.roles) return null;
    for (var i = 0; i < snapshot.roles.length; i += 1) {
      if (snapshot.roles[i].id === needle) return snapshot.roles[i];
    }
    return null;
  }

  function isPaintPhase(payload) {
    return Boolean(payload && payload.phase === 'paint');
  }

  function restrictPaintSnapshot(snapshot, actorUserId) {
    var actor = requireActor(snapshot, actorUserId, 'You cannot view identity.');
    var role = findRole(snapshot, actor.roleId);
    var matrix = {};
    if (actor.roleId && snapshot.settings && snapshot.settings.roleMatrix && snapshot.settings.roleMatrix[actor.roleId]) {
      matrix[actor.roleId] = snapshot.settings.roleMatrix[actor.roleId];
    }
    var settings = snapshot.settings ? JSON.parse(JSON.stringify(snapshot.settings)) : {
      logoUrl: '',
      bankName: '',
      bankAccount: '',
      costingMethod: 'average',
      enabledPaymentMethods: [],
      roleMatrix: {}
    };
    settings.logoUrl = '';
    settings.bankName = '';
    settings.bankAccount = '';
    settings.roleMatrix = matrix;
    return {
      empty: false,
      users: [actor],
      roles: role ? [role] : [],
      departments: [],
      settings: settings,
      userAuditLogs: []
    };
  }

  function findDepartment(snapshot, id) {
    for (var i = 0; i < snapshot.departments.length; i += 1) {
      if (snapshot.departments[i].id === id) return snapshot.departments[i];
    }
    return null;
  }

  function requireActor(snapshot, actorUserId, message) {
    var id = text(actorUserId).trim();
    if (!id) throw appError('FORBIDDEN', message);
    var user = findUser(snapshot, id);
    if (!user || user.status !== 'active') throw appError('FORBIDDEN', message);
    return user;
  }

  function knownUser(snapshot, actorUserId, message) {
    var id = text(actorUserId).trim();
    if (!id) throw appError('FORBIDDEN', message);
    var user = findUser(snapshot, id);
    if (!user) throw appError('FORBIDDEN', message);
    return user;
  }

  function clientId(value) {
    var id = text(value).trim();
    if (!id) return createId();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw appError('VALIDATION_ERROR', 'Id is not valid.');
    return id;
  }

  function uniqueRoleName(snapshot, name, excludeId) {
    var needle = name.trim().toLowerCase();
    return !snapshot.roles.some(function (role) {
      return role.id !== excludeId && role.name.trim().toLowerCase() === needle;
    });
  }

  function systemAudit(spreadsheet, entry) {
    sheets.ensureSheet(spreadsheet, 'AuditLogs', AUDIT_HEADERS);
    audit.append(entry);
  }

  function userLog(actor, action, userId, userName, field, oldValue, newValue) {
    return {
      id: createId(),
      action: action,
      userId: userId,
      userName: userName,
      field: field,
      oldValue: oldValue || '',
      newValue: newValue || '',
      changedBy: actor.name,
      changedAt: nowIso()
    };
  }

  function applySettingsPatch(current, patch) {
    var next = {
      businessName: current.businessName,
      legalName: current.legalName,
      logoUrl: current.logoUrl,
      phone: current.phone,
      email: current.email,
      address: current.address,
      website: current.website,
      registrationNo: current.registrationNo,
      bankName: current.bankName,
      bankAccount: current.bankAccount,
      paymentTerms: current.paymentTerms,
      documentTerms: current.documentTerms,
      currency: current.currency,
      defaultWarehouseId: current.defaultWarehouseId,
      allowNegativeStock: current.allowNegativeStock,
      costingMethod: current.costingMethod,
      batchTracking: current.batchTracking,
      expiryTracking: current.expiryTracking,
      defaultCustomerId: current.defaultCustomerId,
      allowDiscount: current.allowDiscount,
      allowReturns: current.allowReturns,
      enabledPaymentMethods: (current.enabledPaymentMethods || []).slice(),
      roleMatrix: current.roleMatrix || {}
    };
    SETTINGS_STRING_FIELDS.forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) return;
      if (typeof patch[key] !== 'string') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
      next[key] = patch[key];
    });
    if (Object.prototype.hasOwnProperty.call(patch, 'logoUrl')) {
      if (typeof patch.logoUrl !== 'string') throw appError('VALIDATION_ERROR', 'That file could not be read as an image.');
      next.logoUrl = patch.logoUrl;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'costingMethod')) {
      if (patch.costingMethod !== 'average' && patch.costingMethod !== 'fifo') {
        throw appError('VALIDATION_ERROR', 'Costing method is not valid.');
      }
      next.costingMethod = patch.costingMethod;
    }
    SETTINGS_BOOLEAN_FIELDS.forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) return;
      if (typeof patch[key] !== 'boolean') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
      next[key] = patch[key];
    });
    if (Object.prototype.hasOwnProperty.call(patch, 'enabledPaymentMethods')) {
      next.enabledPaymentMethods = cleanPaymentMethods(patch.enabledPaymentMethods);
    }
    return next;
  }

  function cleanPaymentMethods(value) {
    if (!Array.isArray(value)) throw appError('VALIDATION_ERROR', 'Enabled payment methods are not valid.');
    return value.map(function (method) {
      var name = text(method);
      if (!PAYMENT_METHODS[name]) throw appError('VALIDATION_ERROR', 'Enabled payment methods are not valid.');
      return name;
    });
  }

  function cleanFullSettings(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
    }
    var patch = {};
    SETTINGS_STRING_FIELDS.forEach(function (key) {
      patch[key] = typeof settings[key] === 'string' ? settings[key] : '';
    });
    patch.logoUrl = typeof settings.logoUrl === 'string' ? settings.logoUrl : '';
    if (settings.costingMethod !== 'average' && settings.costingMethod !== 'fifo') {
      throw appError('VALIDATION_ERROR', 'Costing method is not valid.');
    }
    patch.costingMethod = settings.costingMethod;
    SETTINGS_BOOLEAN_FIELDS.forEach(function (key) {
      if (typeof settings[key] !== 'boolean') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
      patch[key] = settings[key];
    });
    patch.enabledPaymentMethods = cleanPaymentMethods(settings.enabledPaymentMethods);
    var blank = applySettingsPatch({
      businessName: '', legalName: '', logoUrl: '', phone: '', email: '', address: '', website: '',
      registrationNo: '', bankName: '', bankAccount: '', paymentTerms: '', documentTerms: '', currency: '',
      defaultWarehouseId: '', allowNegativeStock: false, costingMethod: 'average', batchTracking: false,
      expiryTracking: false, defaultCustomerId: '', allowDiscount: false, allowReturns: false,
      enabledPaymentMethods: [], roleMatrix: {}
    }, patch);
    blank.roleMatrix = settings.roleMatrix && typeof settings.roleMatrix === 'object' ? settings.roleMatrix : {};
    return blank;
  }

  function normalizeRole(role) {
    var legacy = text(role.legacyRole);
    if (!LEGACY_ROLES[legacy]) throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
    var status = role.status === 'inactive' ? 'inactive' : 'active';
    if (role.status && role.status !== 'active' && role.status !== 'inactive') {
      throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
    }
    return {
      id: clientId(role.id),
      name: text(role.name).trim(),
      description: text(role.description).trim(),
      status: status,
      protected: Boolean(role.protected || legacy === 'owner'),
      legacyRole: legacy,
      createdAt: text(role.createdAt) || nowIso(),
      updatedAt: text(role.updatedAt) || nowIso()
    };
  }

  function bootstrap(spreadsheet, payload, requestId) {
    var current = load(spreadsheet);
    if (!current.empty) throw appError('CONFLICT', 'Identity is already initialized.');
    if (!Array.isArray(payload.users) || !payload.users.length || !Array.isArray(payload.roles) || !payload.roles.length || !Array.isArray(payload.departments) || !payload.departments.length) {
      throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
    }
    var departments = payload.departments.map(function (item) {
      if (!item || !text(item.name).trim()) throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
      var status = item.status === 'inactive' ? 'inactive' : 'active';
      return { id: clientId(item.id), name: text(item.name).trim(), status: status };
    });
    var roles = payload.roles.map(normalizeRole);
    var settings = cleanFullSettings(payload.settings);
    var matrix = {};
    roles.forEach(function (role) {
      if (!role.name) throw appError('VALIDATION_ERROR', 'Role name is required');
      matrix[role.id] = normalizePermissions(settings.roleMatrix[role.id]);
    });
    settings.roleMatrix = matrix;
    var users = payload.users.map(function (item) {
      var role = null;
      roles.forEach(function (candidate) { if (candidate.id === item.roleId) role = candidate; });
      var department = null;
      departments.forEach(function (candidate) { if (candidate.id === item.departmentId) department = candidate; });
      if (!role || !department) throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
      var name = text(item.name).trim();
      var email = text(item.email).trim().toLowerCase();
      if (!name || !email) throw appError('VALIDATION_ERROR', 'Name and email are required');
      var status = item.status === 'inactive' ? 'inactive' : 'active';
      return {
        id: clientId(item.id),
        name: name,
        email: email,
        roleId: role.id,
        role: role.legacyRole,
        departmentId: department.id,
        status: status,
        lastLogin: text(item.lastLogin) || 'Never',
        createdAt: text(item.createdAt) || nowIso(),
        updatedAt: text(item.updatedAt) || nowIso()
      };
    });
    var seenEmail = {};
    var seenUser = {};
    users.forEach(function (user) {
      if (seenEmail[user.email] || seenUser[user.id]) throw appError('VALIDATION_ERROR', 'Email already in use');
      seenEmail[user.email] = true;
      seenUser[user.id] = true;
    });
    var owner = users.some(function (user) {
      if (user.status !== 'active') return false;
      var role = null;
      roles.forEach(function (candidate) { if (candidate.id === user.roleId) role = candidate; });
      return isOwnerUser({ roles: roles, users: users }, Object.assign({}, user, { role: role.legacyRole }));
    });
    if (!owner) throw appError('VALIDATION_ERROR', 'Identity bootstrap is incomplete.');
    var logs = Array.isArray(payload.userAuditLogs) ? payload.userAuditLogs.map(function (item) {
      return {
        id: clientId(item.id),
        action: text(item.action),
        userId: text(item.userId),
        userName: text(item.userName),
        field: text(item.field),
        oldValue: text(item.oldValue),
        newValue: text(item.newValue),
        changedBy: text(item.changedBy),
        changedAt: text(item.changedAt) || nowIso()
      };
    }) : [];
    repository.writeDepartments(spreadsheet, departments);
    repository.writeRoles(spreadsheet, roles);
    repository.writeUsers(spreadsheet, users);
    repository.writeSettings(spreadsheet, settings);
    repository.writeAudits(spreadsheet, logs);
    systemAudit(spreadsheet, {
      userId: '',
      action: 'identity.bootstrap',
      entityType: 'settings',
      entityId: 'settings',
      reference: '',
      before: '',
      after: String(users.length) + ' users',
      requestId: requestId
    });
    return load(spreadsheet);
  }

  function createUser(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot add users.');
    if (!canCreateUser(snapshot, actor)) throw appError('FORBIDDEN', 'You cannot add users.');
    var name = text(payload.name).trim();
    var email = text(payload.email).trim().toLowerCase();
    if (!name || !email) throw appError('VALIDATION_ERROR', 'Name and email are required');
    var role = roleById(snapshot, payload.roleId);
    if (!role || !canAssignRole(snapshot, actor, role)) throw appError('FORBIDDEN', 'You cannot assign that role.');
    var department = findDepartment(snapshot, payload.departmentId);
    if (!department || department.status !== 'active') throw appError('VALIDATION_ERROR', 'Department is required');
    if (snapshot.users.some(function (item) { return item.email === email; })) {
      throw appError('VALIDATION_ERROR', 'Email already in use');
    }
    var status = payload.status ? text(payload.status) : 'active';
    if (status !== 'active' && status !== 'inactive') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    var id = clientId(payload.id);
    if (findUser(snapshot, id)) throw appError('CONFLICT', 'User already exists.');
    var stamp = nowIso();
    var user = {
      id: id,
      name: name,
      email: email,
      roleId: role.id,
      role: role.legacyRole,
      departmentId: department.id,
      status: status,
      lastLogin: 'Never',
      createdAt: stamp,
      updatedAt: stamp
    };
    var log = userLog(actor, 'user_created', user.id, user.name, 'user', '', user.name + ' · ' + role.name + ' · ' + department.name + ' · ' + user.status);
    repository.writeUsers(spreadsheet, [user].concat(snapshot.users));
    repository.writeAudits(spreadsheet, [log].concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'users.create', entityType: 'user', entityId: user.id,
      reference: user.email, before: '', after: user.name, requestId: requestId
    });
    return load(spreadsheet);
  }

  function updateUser(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var target = findUser(snapshot, text(payload.id));
    if (!target) throw appError('NOT_FOUND', 'User was not found.');
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot edit users.');
    var patch = payload.patch || {};
    if (!canEditUserRecord(snapshot, actor) && patch.status === undefined) {
      throw appError('FORBIDDEN', 'You cannot edit users.');
    }
    var nextName = patch.name !== undefined ? text(patch.name).trim() : target.name;
    var nextEmail = text(patch.email !== undefined ? patch.email : target.email).trim().toLowerCase();
    var nextRoleId = patch.roleId !== undefined ? text(patch.roleId) : target.roleId;
    var nextDepartmentId = patch.departmentId !== undefined ? text(patch.departmentId) : target.departmentId;
    var nextStatus = patch.status !== undefined ? text(patch.status) : target.status;
    if (!nextName || !nextEmail) throw appError('VALIDATION_ERROR', 'Name and email are required');
    if (target.status === 'pending' || target.status === 'rejected') {
      throw appError('VALIDATION_ERROR', 'Pending registrations must be approved or rejected.');
    }
    if (nextStatus !== 'active' && nextStatus !== 'inactive' && nextStatus !== 'suspended') {
      throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    }
    if (nextStatus === 'pending' || nextStatus === 'rejected') {
      throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    }
    if (snapshot.users.some(function (item) { return item.id !== target.id && item.email === nextEmail; })) {
      throw appError('VALIDATION_ERROR', 'Email already in use');
    }
    var nextRole = roleById(snapshot, nextRoleId);
    if (nextRoleId !== target.roleId && !canChangeUserRole(snapshot, actor, target, nextRole)) {
      throw appError('FORBIDDEN', 'You cannot change that user\'s role.');
    }
    if (nextRoleId === target.roleId && !nextRole) throw appError('VALIDATION_ERROR', 'Role not found');
    var nextDepartment = findDepartment(snapshot, nextDepartmentId);
    if (!nextDepartment || (nextDepartment.status !== 'active' && nextDepartmentId !== target.departmentId)) {
      throw appError('VALIDATION_ERROR', 'Department is required');
    }
    if (nextStatus !== target.status && (nextStatus === 'inactive' || nextStatus === 'suspended') && !canDeactivateUser(snapshot, actor, target)) {
      throw appError('FORBIDDEN', 'You cannot deactivate this user.');
    }
    if (nextStatus === 'inactive' && isOwnerUser(snapshot, target) && !isOwnerUser(snapshot, actor)) {
      throw appError('FORBIDDEN', 'Admin cannot deactivate Owner.');
    }
    if (!canEditUserRecord(snapshot, actor) && nextStatus === target.status) {
      throw appError('FORBIDDEN', 'You cannot edit users.');
    }
    var logs = [];
    if (nextRoleId !== target.roleId) {
      var oldRole = roleById(snapshot, target.roleId);
      logs.push(userLog(actor, 'role_changed', target.id, nextName, 'role', oldRole ? oldRole.name : target.roleId, nextRole.name));
    }
    if (nextDepartmentId !== target.departmentId) {
      var oldDepartment = findDepartment(snapshot, target.departmentId);
      logs.push(userLog(actor, 'department_changed', target.id, nextName, 'department', oldDepartment ? oldDepartment.name : target.departmentId, nextDepartment.name));
    }
    if (nextStatus !== target.status) {
      logs.push(userLog(actor, nextStatus === 'inactive' ? 'user_deactivated' : 'user_reactivated', target.id, nextName, 'status', target.status, nextStatus));
    }
    if (nextName !== target.name) logs.push(userLog(actor, 'user_updated', target.id, nextName, 'name', target.name, nextName));
    if (nextEmail !== target.email) logs.push(userLog(actor, 'user_updated', target.id, nextName, 'email', target.email, nextEmail));
    if (!logs.length) return snapshot;
    var stamp = nowIso();
    var users = snapshot.users.map(function (item) {
      if (item.id !== target.id) return item;
      return {
        id: item.id,
        name: nextName,
        email: nextEmail,
        roleId: nextRole.id,
        role: nextRole.legacyRole,
        departmentId: nextDepartment.id,
        status: nextStatus,
        lastLogin: item.lastLogin,
        createdAt: item.createdAt,
        updatedAt: stamp
      };
    });
    repository.writeUsers(spreadsheet, users);
    repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'users.update', entityType: 'user', entityId: target.id,
      reference: nextEmail, before: target.name, after: nextName, requestId: requestId
    });
    if (target.status === 'active' && nextStatus !== 'active' && authStore && typeof authStore.revokeUserSessions === 'function') {
      authStore.revokeUserSessions(target.id, nextStatus === 'suspended' ? 'suspended' : 'deactivated');
    }
    return load(spreadsheet);
  }

  function requireOwnerActor(snapshot, actorUserId, message) {
    var actor = requireActor(snapshot, actorUserId, message);
    if (!isOwnerUser(snapshot, actor)) throw appError('FORBIDDEN', message);
    return actor;
  }

  function approveUser(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireOwnerActor(snapshot, payload.actorUserId, 'Only the Owner can approve registrations.');
    var target = findUser(snapshot, text(payload.id));
    if (!target) throw appError('NOT_FOUND', 'User was not found.');
    if (text(target.status) !== 'pending') throw appError('VALIDATION_ERROR', 'That registration is not pending.');
    var role = roleById(snapshot, payload.roleId);
    if (!role || role.status !== 'active') throw appError('VALIDATION_ERROR', 'Role not found');
    if (isOwnerRole(role)) throw appError('FORBIDDEN', 'You cannot assign that role.');
    var department = findDepartment(snapshot, payload.departmentId);
    if (!department || department.status !== 'active') throw appError('VALIDATION_ERROR', 'Department is required');
    if (!authStore || typeof authStore.issueCredential !== 'function') {
      throw appError('INTERNAL_ERROR', 'The request could not be completed.');
    }
    var issued;
    try {
      issued = authStore.issueCredential({
        userId: target.id,
        username: target.email,
        createdBy: actor.id,
        requestId: requestId
      });
    } catch (error) {
      if (error && error.expose && (error.code === 'CONFLICT' || error.code === 'INTERNAL_ERROR' || error.code === 'VALIDATION_ERROR')) {
        throw error;
      }
      throw appError('INTERNAL_ERROR', 'The request could not be completed.');
    }
    try {
      mail.send({
        to: target.email,
        subject: 'Your ' + text(snapshot.settings && snapshot.settings.businessName || 'StockFlow') + ' sign-in password',
        body: authPasswordEmailBody(target.name, issued.plaintext, snapshot.settings && snapshot.settings.businessName)
      });
    } catch (error) {
      if (typeof authStore.revokeActiveCredentialsForUser === 'function') {
        authStore.revokeActiveCredentialsForUser(target.id, 'email_failed');
      }
      throw appError('INTERNAL_ERROR', 'The request could not be completed.');
    }
    issued.plaintext = '';
    var stamp = nowIso();
    var users = snapshot.users.map(function (item) {
      if (item.id !== target.id) return item;
      return {
        id: item.id,
        name: item.name,
        email: item.email,
        roleId: role.id,
        role: role.legacyRole,
        departmentId: department.id,
        status: 'active',
        lastLogin: item.lastLogin,
        createdAt: item.createdAt,
        updatedAt: stamp
      };
    });
    var logs = [
      userLog(actor, 'user_approved', target.id, target.name, 'status', 'pending', 'active'),
      userLog(actor, 'role_changed', target.id, target.name, 'role', '', role.name),
      userLog(actor, 'department_changed', target.id, target.name, 'department', '', department.name)
    ];
    repository.writeUsers(spreadsheet, users);
    repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'users.approve', entityType: 'user', entityId: target.id,
      reference: target.email, before: 'pending', after: role.name + ' · ' + department.name, requestId: requestId
    });
    return load(spreadsheet);
  }

  function rejectUser(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireOwnerActor(snapshot, payload.actorUserId, 'Only the Owner can reject registrations.');
    var target = findUser(snapshot, text(payload.id));
    if (!target) throw appError('NOT_FOUND', 'User was not found.');
    if (text(target.status) !== 'pending') throw appError('VALIDATION_ERROR', 'That registration is not pending.');
    var stamp = nowIso();
    var users = snapshot.users.map(function (item) {
      if (item.id !== target.id) return item;
      return Object.assign({}, item, { status: 'rejected', updatedAt: stamp });
    });
    var log = userLog(actor, 'user_rejected', target.id, target.name, 'status', 'pending', 'rejected');
    repository.writeUsers(spreadsheet, users);
    repository.writeAudits(spreadsheet, [log].concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'users.reject', entityType: 'user', entityId: target.id,
      reference: target.email, before: 'pending', after: 'rejected', requestId: requestId
    });
    if (authStore && typeof authStore.revokeUserSessions === 'function') {
      authStore.revokeUserSessions(target.id, 'rejected');
    }
    if (authStore && typeof authStore.revokeActiveCredentialsForUser === 'function') {
      authStore.revokeActiveCredentialsForUser(target.id, 'rejected');
    }
    return load(spreadsheet);
  }

  function createRole(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot create roles.');
    if (!canCreateRole(snapshot, actor)) throw appError('FORBIDDEN', 'You cannot create roles.');
    var name = text(payload.name).trim();
    if (!name) throw appError('VALIDATION_ERROR', 'Role name is required');
    if (!uniqueRoleName(snapshot, name)) throw appError('VALIDATION_ERROR', 'Role name already exists');
    var status = payload.status ? text(payload.status) : 'active';
    if (status !== 'active' && status !== 'inactive') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    var id = clientId(payload.id);
    if (roleById(snapshot, id)) throw appError('CONFLICT', 'Role already exists.');
    var stamp = nowIso();
    var role = {
      id: id,
      name: name,
      description: text(payload.description).trim(),
      status: status,
      protected: false,
      legacyRole: 'staff',
      createdAt: stamp,
      updatedAt: stamp
    };
    var matrix = Object.assign({}, snapshot.settings.roleMatrix);
    matrix[role.id] = emptyPermissions();
    var log = userLog(actor, 'role_created', role.id, role.name, 'role', '', role.name + ' · ' + role.status);
    repository.writeRoles(spreadsheet, snapshot.roles.concat([role]));
    repository.writeMatrix(spreadsheet, matrix);
    repository.writeAudits(spreadsheet, [log].concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'roles.create', entityType: 'role', entityId: role.id,
      reference: role.name, before: '', after: role.name, requestId: requestId
    });
    return load(spreadsheet);
  }

  function updateRole(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var role = roleById(snapshot, text(payload.id));
    if (!role) throw appError('NOT_FOUND', 'Role was not found.');
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot edit roles.');
    if (!canEditRoleRecord(snapshot, actor)) throw appError('FORBIDDEN', 'You cannot edit roles.');
    var patch = payload.patch || {};
    if (isOwnerRole(role) && patch.name !== undefined && text(patch.name).trim() !== role.name) {
      throw appError('FORBIDDEN', 'The Owner role cannot be renamed.');
    }
    if (patch.name !== undefined && !canRenameRole(snapshot, actor, role) && text(patch.name).trim() !== role.name) {
      throw appError('FORBIDDEN', 'You cannot rename this role.');
    }
    var nextName = text(patch.name !== undefined ? patch.name : role.name).trim();
    var nextDescription = patch.description !== undefined ? text(patch.description).trim() : role.description;
    if (!nextName) throw appError('VALIDATION_ERROR', 'Role name is required');
    if (!uniqueRoleName(snapshot, nextName, role.id)) throw appError('VALIDATION_ERROR', 'Role name already exists');
    var logs = [];
    if (nextName !== role.name) logs.push(userLog(actor, 'role_renamed', role.id, nextName, 'name', role.name, nextName));
    if (nextDescription !== role.description) logs.push(userLog(actor, 'role_updated', role.id, nextName, 'description', role.description, nextDescription));
    if (!logs.length) return snapshot;
    var stamp = nowIso();
    repository.writeRoles(spreadsheet, snapshot.roles.map(function (item) {
      if (item.id !== role.id) return item;
      return Object.assign({}, item, { name: nextName, description: nextDescription, updatedAt: stamp });
    }));
    repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'roles.update', entityType: 'role', entityId: role.id,
      reference: nextName, before: role.name, after: nextName, requestId: requestId
    });
    return load(spreadsheet);
  }

  function setRoleStatus(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var role = roleById(snapshot, text(payload.id));
    if (!role) throw appError('NOT_FOUND', 'Role was not found.');
    var status = text(payload.status);
    if (status !== 'active' && status !== 'inactive') throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    var actor = requireActor(snapshot, payload.actorUserId, status === 'inactive' ? 'You cannot deactivate this role.' : 'You cannot reactivate this role.');
    if (!canDeactivateRole(snapshot, actor, role) && status === 'inactive') {
      throw appError('FORBIDDEN', 'You cannot deactivate this role.');
    }
    if (!canEditRoleRecord(snapshot, actor) && status === 'active') {
      throw appError('FORBIDDEN', 'You cannot reactivate this role.');
    }
    if (isOwnerRole(role) && status === 'inactive') throw appError('FORBIDDEN', 'The Owner role cannot be deactivated.');
    if (role.status === status) return snapshot;
    var stamp = nowIso();
    var log = userLog(actor, status === 'inactive' ? 'role_deactivated' : 'role_reactivated', role.id, role.name, 'status', role.status, status);
    repository.writeRoles(spreadsheet, snapshot.roles.map(function (item) {
      return item.id === role.id ? Object.assign({}, item, { status: status, updatedAt: stamp }) : item;
    }));
    repository.writeAudits(spreadsheet, [log].concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'roles.setStatus', entityType: 'role', entityId: role.id,
      reference: role.name, before: role.status, after: status, requestId: requestId
    });
    return load(spreadsheet);
  }

  function permissionLogs(actor, role, previous, next) {
    var logs = [];
    PERMISSION_KEYS.forEach(function (key) {
      if (previous[key] === next[key]) return;
      logs.push(userLog(actor, 'role_permissions_changed', role.id, role.name, key, previous[key] ? 'ON' : 'OFF', next[key] ? 'ON' : 'OFF'));
    });
    return logs;
  }

  function savePermissions(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot manage role permissions.');
    if (!canManagePermissions(snapshot, actor)) throw appError('FORBIDDEN', 'You cannot manage role permissions.');
    var role = roleById(snapshot, text(payload.roleId));
    if (!role) throw appError('NOT_FOUND', 'Role was not found.');
    if (isOwnerRole(role)) throw appError('FORBIDDEN', 'Owner always has full access. Permissions cannot be reduced.');
    var previous = normalizePermissions(snapshot.settings.roleMatrix[role.id] || defaultPermissionsForLegacy(role.legacyRole));
    var next = normalizePermissions(payload.permissions);
    var logs = permissionLogs(actor, role, previous, next);
    if (!logs.length) return snapshot;
    var matrix = Object.assign({}, snapshot.settings.roleMatrix);
    matrix[role.id] = next;
    repository.writeMatrix(spreadsheet, matrix);
    repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'roles.savePermissions', entityType: 'role', entityId: role.id,
      reference: role.name, before: '', after: role.name, requestId: requestId
    });
    return load(spreadsheet);
  }

  function updateMatrix(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = requireActor(snapshot, payload.actorUserId, 'You cannot manage role permissions.');
    if (!canManagePermissions(snapshot, actor)) throw appError('FORBIDDEN', 'You cannot manage role permissions.');
    var incoming = payload.matrix || {};
    var nextMatrix = Object.assign({}, snapshot.settings.roleMatrix);
    var logs = [];
    snapshot.roles.forEach(function (role) {
      if (isOwnerRole(role)) {
        nextMatrix[role.id] = normalizePermissions(snapshot.settings.roleMatrix[role.id] || defaultPermissionsForLegacy('owner'));
        return;
      }
      var previous = normalizePermissions(snapshot.settings.roleMatrix[role.id]);
      var next = normalizePermissions(incoming[role.id]);
      nextMatrix[role.id] = next;
      logs = logs.concat(permissionLogs(actor, role, previous, next));
    });
    repository.writeMatrix(spreadsheet, nextMatrix);
    if (logs.length) repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
    if (logs.length) {
      systemAudit(spreadsheet, {
        userId: actor.id, action: 'roles.updateMatrix', entityType: 'settings', entityId: 'settings',
        reference: '', before: '', after: String(logs.length), requestId: requestId
      });
    }
    return load(spreadsheet);
  }

  function actorMay(snapshot, actor, key) {
    return hasPermission(snapshot, key, actor);
  }

  function presentSettings(snapshot, actor) {
    var source = snapshot.settings;
    if (!source) return null;
    var settings = JSON.parse(JSON.stringify(source));
    var seeSettings = isOwnerUser(snapshot, actor) || actorMay(snapshot, actor, 'settings.view');
    var seeRoleAdmin = isOwnerUser(snapshot, actor)
      || actorMay(snapshot, actor, 'roles.view')
      || actorMay(snapshot, actor, 'roles.permissions.manage');
    if (!seeSettings) {
      settings.bankName = '';
      settings.bankAccount = '';
    }
    if (!seeRoleAdmin) {
      var own = {};
      if (actor.roleId && settings.roleMatrix && settings.roleMatrix[actor.roleId]) {
        own[actor.roleId] = settings.roleMatrix[actor.roleId];
      }
      settings.roleMatrix = own;
    }
    return settings;
  }

  function presentIdentity(snapshot, actor) {
    var seeUsers = isOwnerUser(snapshot, actor) || actorMay(snapshot, actor, 'users.view');
    var seeRoles = isOwnerUser(snapshot, actor) || actorMay(snapshot, actor, 'roles.view');
    var users = seeUsers
      ? snapshot.users.slice()
      : snapshot.users.filter(function (user) { return user.id === actor.id; });
    var roles = seeRoles || seeUsers
      ? snapshot.roles.slice()
      : snapshot.roles.filter(function (role) { return role.id === actor.roleId; });
    var departments = seeUsers
      ? snapshot.departments.slice()
      : snapshot.departments.filter(function (dept) { return dept.id === actor.departmentId; });
    var logs = (seeUsers || seeRoles) ? (snapshot.userAuditLogs || []).slice() : [];
    return {
      empty: snapshot.empty,
      users: users,
      roles: roles,
      departments: departments,
      settings: presentSettings(snapshot, actor),
      userAuditLogs: logs
    };
  }

  function identityIsInitialized(snapshot) {
    if (!snapshot) return false;
    if (snapshot.empty === false) return true;
    if (snapshot.users && snapshot.users.length) return true;
    if (snapshot.roles && snapshot.roles.length) return true;
    if (snapshot.settings) return true;
    return false;
  }

  function presentDispatchSnapshot(snapshot, actorUserId) {
    if (!identityIsInitialized(snapshot)) return clientIdentitySnapshot(snapshot);
    var actor = requireActor(snapshot, actorUserId, 'You cannot view identity.');
    return presentIdentity(snapshot, actor);
  }

  function clientIdentitySnapshot(snapshot) {
    if (!snapshot) return snapshot;
    return {
      empty: snapshot.empty,
      users: snapshot.users,
      roles: snapshot.roles,
      departments: snapshot.departments,
      settings: snapshot.settings,
      userAuditLogs: snapshot.userAuditLogs
    };
  }

  function isFullIdentitySnapshot(snapshot) {
    return Boolean(snapshot && snapshot.identityScope === 'identity' && snapshot.settings);
  }

  function updateSettings(spreadsheet, payload, requestId) {
    var snapshot = requireReady(load(spreadsheet));
    var actor = knownUser(snapshot, payload.actorUserId, 'You cannot edit settings.');
    var patch = payload.patch;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw appError('VALIDATION_ERROR', 'Settings value is not valid.');
    }
    var next = applySettingsPatch(snapshot.settings, patch);
    repository.writeSettings(spreadsheet, next, {
      keepLogo: !Object.prototype.hasOwnProperty.call(patch, 'logoUrl')
    });
    systemAudit(spreadsheet, {
      userId: actor.id, action: 'settings.update', entityType: 'settings', entityId: 'settings',
      reference: next.businessName, before: snapshot.settings.businessName, after: next.businessName, requestId: requestId
    });
    return load(spreadsheet);
  }

  function dispatch(request) {
    var action = request.action;
    var payload = request.payload;
    var requestId = request.requestId ? String(request.requestId) : '';
    return locked(function (spreadsheet) {
      if (action === 'identity.get') {
        var identitySnapshot;
        if (isPaintPhase(payload)) {
          // AuthGate first paint: session user + role + own matrix. No Drive logo.
          identitySnapshot = repository.loadPaint(spreadsheet);
          if (identityIsInitialized(identitySnapshot)) {
            identitySnapshot = restrictPaintSnapshot(identitySnapshot, payload.actorUserId);
          }
        } else if (isFullIdentitySnapshot(request.principal && request.principal.snapshot)) {
          identitySnapshot = request.principal.snapshot;
        } else {
          // Session-only principals are Users-only. The full response still
          // needs settings, departments, audits, and the company logo.
          identitySnapshot = load(spreadsheet);
        }
        return okEnvelope(presentDispatchSnapshot(identitySnapshot, payload.actorUserId));
      }
      if (action === 'settings.get') {
        var settingsSnapshot = requireReady(load(spreadsheet));
        var settingsActor = requireActor(settingsSnapshot, payload.actorUserId, 'You cannot view settings.');
        return okEnvelope({ settings: presentSettings(settingsSnapshot, settingsActor) });
      }
      if (action === 'users.list') {
        var listSnapshot = load(spreadsheet);
        if (listSnapshot.empty) return okEnvelope({ users: [] });
        var listActor = requireActor(listSnapshot, payload.actorUserId, 'You cannot view users.');
        return okEnvelope({ users: presentIdentity(listSnapshot, listActor).users });
      }
      var result;
      if (action === 'identity.bootstrap') result = bootstrap(spreadsheet, payload, requestId);
      else if (action === 'users.create') result = createUser(spreadsheet, payload, requestId);
      else if (action === 'users.update') result = updateUser(spreadsheet, payload, requestId);
      else if (action === 'users.approve') result = approveUser(spreadsheet, payload, requestId);
      else if (action === 'users.reject') result = rejectUser(spreadsheet, payload, requestId);
      else if (action === 'roles.create') result = createRole(spreadsheet, payload, requestId);
      else if (action === 'roles.update') result = updateRole(spreadsheet, payload, requestId);
      else if (action === 'roles.setStatus') result = setRoleStatus(spreadsheet, payload, requestId);
      else if (action === 'roles.savePermissions') result = savePermissions(spreadsheet, payload, requestId);
      else if (action === 'roles.updateMatrix') result = updateMatrix(spreadsheet, payload, requestId);
      else if (action === 'settings.update') result = updateSettings(spreadsheet, payload, requestId);
      else return errorEnvelope('UNKNOWN_ACTION', 'The action is not available.', { requestId: requestId });
      return okEnvelope(presentDispatchSnapshot(result, payload.actorUserId));
    });
  }

  function ownerEmail(value) {
    var email = text(value).trim().toLowerCase();
    if (!email) throw appError('VALIDATION_ERROR', 'Name and email are required');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw appError('VALIDATION_ERROR', 'Email is not valid.');
    }
    return email;
  }

  function ownerName(value) {
    var name = text(value).trim();
    if (!name) throw appError('VALIDATION_ERROR', 'Name and email are required');
    return name;
  }

  function firstOwnerSettings() {
    return {
      businessName: '',
      legalName: '',
      logoUrl: '',
      phone: '',
      email: '',
      address: '',
      website: '',
      registrationNo: '',
      bankName: '',
      bankAccount: '',
      paymentTerms: '',
      documentTerms: '',
      currency: 'MYR',
      defaultWarehouseId: '',
      allowNegativeStock: false,
      costingMethod: 'average',
      batchTracking: false,
      expiryTracking: false,
      defaultCustomerId: '',
      allowDiscount: false,
      allowReturns: false,
      enabledPaymentMethods: ['cash'],
      roleMatrix: { 'role-owner': fullPermissions() }
    };
  }

  function activeCredentialFor(userId) {
    var rows = authStore.readCredentials();
    var i;
    for (i = 0; i < rows.length; i += 1) {
      if (rows[i].userId === userId && rows[i].status === 'active') return rows[i];
    }
    return null;
  }

  function authStoreHasUsableState() {
    var credentials = authStore.readCredentials();
    var i;
    for (i = 0; i < credentials.length; i += 1) {
      if (credentials[i].status === 'active') return true;
    }
    var sessions = authStore.readSessions();
    for (i = 0; i < sessions.length; i += 1) {
      if (!sessions[i].revokedAt) return true;
    }
    return false;
  }

  function ownerSetupIncompleteError() {
    return appError(
      'INTERNAL_ERROR',
      'First Owner setup did not finish after the credential was stored. Do not re-run bootstrapFirstOwner. Re-issue the Owner credential from the editor.'
    );
  }

  function identityRollbackFailedError() {
    return appError(
      'INTERNAL_ERROR',
      'First Owner setup failed and identity rollback did not finish. Do not re-run bootstrapFirstOwner or reissueOwnerCredential. Clear Users, Roles, Departments, Settings, RolePermissions, and UserAuditLogs, then run bootstrapFirstOwner again.'
    );
  }

  function requireUninitialized(spreadsheet) {
    repository.ensure(spreadsheet);
    var snapshot = load(spreadsheet);
    if (identityIsInitialized(snapshot)) throw appError('CONFLICT', 'Identity is already initialized.');
    if (snapshot.departments && snapshot.departments.length) {
      throw appError('CONFLICT', 'Identity is already initialized.');
    }
    if (snapshot.userAuditLogs && snapshot.userAuditLogs.length) {
      throw appError('CONFLICT', 'Identity is already initialized.');
    }
    if (!authStore) throw appError('INTERNAL_ERROR', 'Backend configuration is incomplete.');
    authStore.ensureSheets();
    if (authStoreHasUsableState()) throw appError('CONFLICT', 'Identity is already initialized.');
    return snapshot;
  }

  function rollbackFirstOwner(spreadsheet) {
    repository.writeUsers(spreadsheet, []);
    repository.writeRoles(spreadsheet, []);
    repository.writeDepartments(spreadsheet, []);
    repository.writeAudits(spreadsheet, []);
    repository.writeMatrix(spreadsheet, {});
    var settingsSheet = sheets.getSheet(spreadsheet, 'Settings');
    if (settingsSheet) sheets.replaceObjects(settingsSheet, []);
  }

  function restoreUncommittedIdentity(spreadsheet, userId) {
    if (activeCredentialFor(userId)) throw ownerSetupIncompleteError();
    try {
      rollbackFirstOwner(spreadsheet);
    } catch (rollbackError) {
      throw identityRollbackFailedError();
    }
  }

  // AUTH-3: operator-only first Owner. Not an HTTP action. Holds the script
  // lock, rechecks empty identity, hardcodes the Owner role, and issues an
  // AUTH-1 credential. Client role / permissions / isOwner / actorUserId are
  // ignored. The generated secret is returned to the editor caller only.
  // Identity writes and credential issuance share one try. Commit point is an
  // active u-owner credential: earlier failures roll identity back; later
  // failures keep identity+credential and require reissueOwnerCredential().
  // If rollback itself throws, the error says rollback did not finish.
  // KDF counters are never reset or reused.
  function bootstrapFirstOwner(input) {
    var payload = input && typeof input === 'object' ? input : {};
    var name = ownerName(payload.name);
    var email = ownerEmail(payload.email);
    return locked(function (spreadsheet) {
      requireUninitialized(spreadsheet);
      authReadPepper();
      var stamp = nowIso();
      var department = { id: 'dept-management', name: 'Management', status: 'active' };
      var role = {
        id: 'role-owner',
        name: 'Owner',
        description: 'Full system access. Protected account.',
        status: 'active',
        protected: true,
        legacyRole: 'owner',
        createdAt: stamp,
        updatedAt: stamp
      };
      var user = {
        id: 'u-owner',
        name: name,
        email: email,
        roleId: role.id,
        role: role.legacyRole,
        departmentId: department.id,
        status: 'active',
        lastLogin: 'Never',
        createdAt: stamp,
        updatedAt: stamp
      };
      var settings = firstOwnerSettings();
      var log = userLog(user, 'user_created', user.id, user.name, 'user', '', user.name + ' · ' + role.name);
      var issued;
      try {
        repository.writeDepartments(spreadsheet, [department]);
        repository.writeRoles(spreadsheet, [role]);
        repository.writeUsers(spreadsheet, [user]);
        repository.writeSettings(spreadsheet, settings);
        repository.writeAudits(spreadsheet, [log]);
        issued = authStore.issueCredential({
          userId: user.id,
          username: email,
          createdBy: user.id,
          requestId: 'identity.bootstrapFirstOwner'
        });
        systemAudit(spreadsheet, {
          userId: user.id,
          action: 'identity.bootstrapFirstOwner',
          entityType: 'user',
          entityId: user.id,
          reference: email,
          before: '',
          after: user.name,
          requestId: 'identity.bootstrapFirstOwner'
        });
      } catch (error) {
        if (activeCredentialFor(user.id)) throw ownerSetupIncompleteError();
        restoreUncommittedIdentity(spreadsheet, user.id);
        throw error;
      }
      return {
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, roleId: user.roleId, status: user.status },
        secret: issued.plaintext,
        source: issued.source,
        entropyBits: issued.entropyBits
      };
    });
  }

  // One-time DEV recovery: replace the seeded demo Owner (aina@coolslurppy.my)
  // with the real Owner identity. Editor only. Not an HTTP action. Finds the
  // active demo user by email so both AUTH-3 `u-owner` and frontend-seed
  // `u-aina` rows match, then keeps that id, roles, departments, permissions,
  // and unrelated users. Issues a fresh AUTH-1 credential and revokes demo
  // Owner sessions. Repeat runs refuse after the demo email is gone.
  var DEV_DEMO_OWNER_EMAIL = 'aina@coolslurppy.my';
  var DEV_REAL_OWNER_NAME = 'Faizal Razak';
  var DEV_REAL_OWNER_EMAIL = 'muhammadfaizal.razak@gmail.com';

  function requireDevEnvironment(message) {
    if (typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) {
      throw appError('INTERNAL_ERROR', 'Script Properties are not available.');
    }
    var environment = PropertiesService.getScriptProperties().getProperty('ENVIRONMENT');
    if (String(environment || '') !== 'DEV') {
      throw appError('FORBIDDEN', message || 'Demo Owner replacement is allowed on DEV only.');
    }
  }

  function restoreOwnerRows(spreadsheet, users, audits) {
    repository.writeUsers(spreadsheet, users);
    repository.writeAudits(spreadsheet, audits);
  }

  function recoveryLooksLikeOwner(snapshot, user) {
    if (!user) return false;
    if (isOwnerUser(snapshot, user)) return true;
    if (text(user.role).trim().toLowerCase() === 'owner') return true;
    if (text(user.roleId).trim() === 'role-owner') return true;
    var role = roleById(snapshot, text(user.roleId).trim());
    if (!role) return false;
    return isOwnerRole(role) || text(role.name).trim().toLowerCase() === 'owner' || text(role.legacyRole).trim().toLowerCase() === 'owner';
  }

  function findActiveUserByEmail(snapshot, email) {
    var found = null;
    var i;
    var user;
    for (i = 0; i < snapshot.users.length; i += 1) {
      user = snapshot.users[i];
      if (text(user.email).trim().toLowerCase() !== email) continue;
      if (text(user.status).trim().toLowerCase() !== 'active') continue;
      if (found) throw appError('CONFLICT', 'The Owner account is not available.');
      found = user;
    }
    return found;
  }

  function findActiveOwnerAccount(snapshot) {
    var byId = null;
    var byRole = null;
    var byTarget = null;
    var i;
    var user;
    var targetEmail = ownerEmail(DEV_REAL_OWNER_EMAIL);
    for (i = 0; i < snapshot.users.length; i += 1) {
      user = snapshot.users[i];
      if (text(user.status).trim().toLowerCase() !== 'active') continue;
      if (text(user.id).trim() === 'u-owner') byId = user;
      if (text(user.email).trim().toLowerCase() === targetEmail) byTarget = user;
      if (!byRole && recoveryLooksLikeOwner(snapshot, user)) byRole = user;
    }
    if (byId && recoveryLooksLikeOwner(snapshot, byId)) return byId;
    if (byTarget) return byTarget;
    return byRole || byId;
  }

  function replaceDevDemoOwner() {
    if (!authStore) throw appError('INTERNAL_ERROR', 'Backend configuration is incomplete.');
    requireDevEnvironment();
    authReadPepper();
    var demoEmail = ownerEmail(DEV_DEMO_OWNER_EMAIL);
    var targetName = ownerName(DEV_REAL_OWNER_NAME);
    var targetEmail = ownerEmail(DEV_REAL_OWNER_EMAIL);
    return locked(function (spreadsheet) {
      repository.ensure(spreadsheet);
      var snapshot = load(spreadsheet);
      if (!identityIsInitialized(snapshot)) {
        throw appError('CONFLICT', 'Identity is not initialized.');
      }
      var owner = findActiveUserByEmail(snapshot, demoEmail);
      if (!owner) {
        var currentOwner = findActiveOwnerAccount(snapshot);
        var currentOwnerEmail = currentOwner ? text(currentOwner.email).trim().toLowerCase() : '';
        if (currentOwnerEmail === targetEmail) {
          throw appError('CONFLICT', 'The demo Owner has already been replaced.');
        }
        if (currentOwner) {
          throw appError('CONFLICT', 'The active Owner is not the DEV demo account.');
        }
        throw appError('CONFLICT', 'The Owner account is not available.');
      }
      var currentEmail = text(owner.email).trim().toLowerCase();
      if (currentEmail === targetEmail) {
        throw appError('CONFLICT', 'The demo Owner has already been replaced.');
      }
      if (currentEmail !== demoEmail) {
        throw appError('CONFLICT', 'The active Owner is not the DEV demo account.');
      }
      var i;
      for (i = 0; i < snapshot.users.length; i += 1) {
        if (snapshot.users[i].id !== owner.id && text(snapshot.users[i].email).trim().toLowerCase() === targetEmail) {
          throw appError('CONFLICT', 'The target Owner email already exists.');
        }
      }
      var previousUsers = snapshot.users.slice();
      var previousAudits = snapshot.userAuditLogs.slice();
      var stamp = nowIso();
      var nextOwner = {
        id: owner.id,
        name: targetName,
        email: targetEmail,
        roleId: owner.roleId,
        role: owner.role,
        departmentId: owner.departmentId,
        status: owner.status,
        lastLogin: owner.lastLogin,
        createdAt: owner.createdAt,
        updatedAt: stamp
      };
      var users = snapshot.users.map(function (item) {
        return item.id === owner.id ? nextOwner : item;
      });
      var logs = [
        userLog(nextOwner, 'user_updated', owner.id, targetName, 'name', owner.name, targetName),
        userLog(nextOwner, 'user_updated', owner.id, targetName, 'email', owner.email, targetEmail)
      ];
      var issued;
      try {
        repository.writeUsers(spreadsheet, users);
        repository.writeAudits(spreadsheet, logs.concat(snapshot.userAuditLogs));
        issued = authStore.issueCredential({
          userId: owner.id,
          username: targetEmail,
          createdBy: owner.id,
          requestId: 'identity.replaceDevDemoOwner'
        });
        systemAudit(spreadsheet, {
          userId: owner.id,
          action: 'identity.replaceDevDemoOwner',
          entityType: 'user',
          entityId: owner.id,
          reference: targetEmail,
          before: owner.email,
          after: targetEmail,
          requestId: 'identity.replaceDevDemoOwner'
        });
      } catch (error) {
        var active = activeCredentialFor(owner.id);
        if (active && active.username === targetEmail) {
          throw appError(
            'INTERNAL_ERROR',
            'Demo Owner replacement stored a credential but did not finish. Do not re-run replaceDevDemoOwner. Re-issue the Owner credential from the editor.'
          );
        }
        try {
          restoreOwnerRows(spreadsheet, previousUsers, previousAudits);
        } catch (rollbackError) {
          throw appError(
            'INTERNAL_ERROR',
            'Demo Owner replacement failed and identity rollback did not finish. Do not re-run replaceDevDemoOwner. Restore the Users row for u-owner, then retry.'
          );
        }
        throw error;
      }
      return {
        ok: true,
        user: {
          id: nextOwner.id,
          name: nextOwner.name,
          email: nextOwner.email,
          roleId: nextOwner.roleId,
          status: nextOwner.status
        },
        secret: issued.plaintext,
        source: issued.source,
        entropyBits: issued.entropyBits
      };
    });
  }

  // AUTH-3 recovery: Owner identity and credential already exist, but the
  // bootstrap secret was not returned. Editor only. Replaces the u-owner
  // credential through AUTH-1 issueCredential. Does not reset KDF counters.
  function reissueOwnerCredential() {
    if (!authStore) throw appError('INTERNAL_ERROR', 'Backend configuration is incomplete.');
    return locked(function (spreadsheet) {
      repository.ensure(spreadsheet);
      var snapshot = load(spreadsheet);
      if (!identityIsInitialized(snapshot)) {
        throw appError('CONFLICT', 'Identity is not initialized.');
      }
      var user = findActiveOwnerAccount(snapshot);
      if (!user) {
        throw appError('CONFLICT', 'The Owner account is not available.');
      }
      var issued = authStore.issueCredential({
        userId: user.id,
        username: user.email,
        createdBy: user.id,
        requestId: 'identity.reissueOwnerCredential'
      });
      systemAudit(spreadsheet, {
        userId: user.id,
        action: 'identity.reissueOwnerCredential',
        entityType: 'user',
        entityId: user.id,
        reference: user.email,
        before: '',
        after: user.name,
        requestId: 'identity.reissueOwnerCredential'
      });
      return {
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, roleId: user.roleId, status: user.status },
        secret: issued.plaintext,
        source: issued.source,
        entropyBits: issued.entropyBits
      };
    });
  }

  function captureCredentialVerifier(record) {
    if (!record || !record.secretHash) return null;
    return {
      algorithm: record.algorithm,
      secretHash: record.secretHash,
      rotatedAt: record.rotatedAt,
      updatedAt: record.updatedAt,
      createdBy: record.createdBy
    };
  }

  function findOwnerForCredentialEmail(snapshot) {
    var targetEmail = ownerEmail(DEV_REAL_OWNER_EMAIL);
    var activeOwner = null;
    var inactiveOwner = null;
    var emailUser = null;
    var i;
    var user;
    var status;
    for (i = 0; i < snapshot.users.length; i += 1) {
      user = snapshot.users[i];
      status = text(user.status).trim().toLowerCase();
      if (text(user.email).trim().toLowerCase() === targetEmail) {
        if (emailUser && emailUser.id !== user.id) {
          throw appError('CONFLICT', 'The Owner account is not available.');
        }
        emailUser = user;
      }
      if (!recoveryLooksLikeOwner(snapshot, user)) continue;
      if (status === 'active') {
        if (!activeOwner || text(user.id).trim() === 'u-owner') activeOwner = user;
      } else if (!inactiveOwner) {
        inactiveOwner = user;
      }
    }
    if (emailUser && recoveryLooksLikeOwner(snapshot, emailUser) && text(emailUser.status).trim().toLowerCase() === 'active') {
      return emailUser;
    }
    if (activeOwner) return activeOwner;
    if (emailUser) return emailUser;
    return inactiveOwner;
  }

  function requireVerifiedOwnerForEmail(snapshot) {
    var targetEmail = ownerEmail(DEV_REAL_OWNER_EMAIL);
    var user = findOwnerForCredentialEmail(snapshot);
    if (!user) throw appError('CONFLICT', 'The Owner account is not available.');
    if (text(user.status).trim().toLowerCase() !== 'active') {
      throw appError('CONFLICT', 'The Owner account is not active.');
    }
    if (!recoveryLooksLikeOwner(snapshot, user)) {
      throw appError('FORBIDDEN', 'Only the Owner account can use this recovery.');
    }
    if (text(user.email).trim().toLowerCase() !== targetEmail) {
      throw appError('CONFLICT', 'The Owner email does not match the verified DEV Owner mailbox.');
    }
    return user;
  }

  // DEV recovery: mint a new AUTH-1 Owner password and email it to the
  // verified Owner mailbox. Editor only. Not an HTTP action. Does not change
  // the Owner id, role, department, or permissions. Does not return the
  // plaintext when mail succeeds. Email failure restores the previous
  // verifier when possible.
  function reissueOwnerCredentialAndEmail() {
    if (!authStore) throw appError('INTERNAL_ERROR', 'Backend configuration is incomplete.');
    requireDevEnvironment('Owner credential email is allowed on DEV only.');
    authReadPepper();
    var targetEmail = ownerEmail(DEV_REAL_OWNER_EMAIL);
    return locked(function (spreadsheet) {
      repository.ensure(spreadsheet);
      var snapshot = load(spreadsheet);
      if (!identityIsInitialized(snapshot)) {
        throw appError('CONFLICT', 'Identity is not initialized.');
      }
      var user = requireVerifiedOwnerForEmail(snapshot);
      var previous = captureCredentialVerifier(activeCredentialFor(user.id));
      var issued = authStore.issueCredential({
        userId: user.id,
        username: targetEmail,
        createdBy: user.id,
        requestId: 'identity.reissueOwnerCredentialAndEmail'
      });
      try {
        var sent = mail.send({
          to: targetEmail,
          subject: 'Your ' + text(snapshot.settings && snapshot.settings.businessName || 'StockFlow') + ' sign-in password',
          body: authPasswordEmailBody(user.name, issued.plaintext, snapshot.settings && snapshot.settings.businessName)
        });
        if (!sent || sent.ok !== true) {
          throw appError('INTERNAL_ERROR', 'The request could not be completed.');
        }
      } catch (error) {
        var restored = false;
        if (previous && typeof authStore.restoreCredentialVerifier === 'function') {
          try {
            authStore.restoreCredentialVerifier({
              userId: user.id,
              previous: previous,
              requestId: 'identity.reissueOwnerCredentialAndEmail'
            });
            restored = true;
          } catch (ignored) {
            restored = false;
          }
        }
        if (issued) issued.plaintext = '';
        if (restored) {
          throw appError(
            'INTERNAL_ERROR',
            'The credential email could not be sent. The previous Owner password is still active. Retry reissueOwnerCredentialAndEmail after mail is working.'
          );
        }
        throw appError(
          'INTERNAL_ERROR',
          'Owner credential email failed after a new password was stored. The previous password could not be restored. Do not re-run replaceDevDemoOwner. Run reissueOwnerCredential in the editor and copy the secret from the result, or retry reissueOwnerCredentialAndEmail after mail is working.'
        );
      }
      issued.plaintext = '';
      systemAudit(spreadsheet, {
        userId: user.id,
        action: 'identity.reissueOwnerCredentialAndEmail',
        entityType: 'user',
        entityId: user.id,
        reference: targetEmail,
        before: '',
        after: 'email_sent',
        requestId: 'identity.reissueOwnerCredentialAndEmail'
      });
      return {
        ok: true,
        email: targetEmail,
        message: 'Credential email sent.',
        user: {
          id: user.id,
          roleId: user.roleId,
          departmentId: user.departmentId,
          status: user.status
        }
      };
    });
  }

  return {
    canHandle: canHandle,
    dispatch: dispatch,
    bootstrapFirstOwner: bootstrapFirstOwner,
    replaceDevDemoOwner: replaceDevDemoOwner,
    reissueOwnerCredential: reissueOwnerCredential,
    reissueOwnerCredentialAndEmail: reissueOwnerCredentialAndEmail
  };
}
