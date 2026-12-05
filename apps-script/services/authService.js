// AUTH-1: login / logout / session over the existing Auth V1 credential store.
// Public HTTP actions: auth.login, auth.register, auth.forgotPassword,
// auth.resetPassword. auth.logout and auth.session require a session.
// issueCredential, rotateCredential, readCredentials, and hashes stay internal.
// The raw session token is returned only in auth.login data.token. It is never
// written to Sheets, AuthEvents, logs, or idempotency rows.

var AUTH_ACTIONS = {
  'auth.login': true,
  'auth.logout': true,
  'auth.session': true,
  'auth.revokeUserSessions': true,
  'auth.register': true,
  'auth.forgotPassword': true,
  'auth.resetPassword': true
};

var AUTH_GENERIC_LOGIN_MESSAGE = 'Email or password is incorrect.';
var AUTH_GENERIC_SESSION_MESSAGE = 'The session is not valid.';
var AUTH_GENERIC_REGISTER_MESSAGE = 'If this email can be registered, the Owner will review it.';
var AUTH_GENERIC_FORGOT_MESSAGE = 'If an account exists for this email, reset instructions were sent.';
var AUTH_GENERIC_RESET_MESSAGE = 'The reset request is not valid.';

function createAuthService(deps) {
  var sheets = deps.sheetRepository;
  var authStore = deps.authStore;
  var identityRepo = createIdentityRepository(sheets, deps.driveStorage);
  var mail = createAuthMail({ sendMail: deps && deps.sendMail });

  function canHandle(action) {
    return Boolean(AUTH_ACTIONS[action]);
  }

  function text(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function open() {
    return sheets.openSpreadsheet();
  }

  function publicUser(user) {
    return {
      id: text(user.id || user.userId),
      name: text(user.name),
      email: text(user.email).trim().toLowerCase(),
      roleId: text(user.roleId)
    };
  }

  function findUserById(snapshot, userId) {
    var id = text(userId).trim();
    var i;
    for (i = 0; i < snapshot.users.length; i += 1) {
      if (snapshot.users[i].id === id) return snapshot.users[i];
    }
    return null;
  }

  function findUserByEmail(snapshot, email) {
    var needle = text(email).trim().toLowerCase();
    var i;
    for (i = 0; i < snapshot.users.length; i += 1) {
      if (text(snapshot.users[i].email).trim().toLowerCase() === needle) return snapshot.users[i];
    }
    return null;
  }

  function loginFailed(spreadsheet, requestId, targetUserId) {
    authStore.ensureSheets();
    identityRepo.ensure(spreadsheet);
    var repo = createAuthRepository(sheets);
    repo.appendEvent(spreadsheet, {
      id: createId(),
      timestamp: nowIso(),
      actorUserId: '',
      targetUserId: text(targetUserId),
      eventType: 'login_failed',
      result: 'error',
      reason: 'rejected',
      requestId: text(requestId)
    });
    throw appError('UNAUTHORIZED', AUTH_GENERIC_LOGIN_MESSAGE);
  }

  function recordEvent(spreadsheet, eventType, actorUserId, targetUserId, requestId) {
    var repo = createAuthRepository(sheets);
    repo.appendEvent(spreadsheet, {
      id: createId(),
      timestamp: nowIso(),
      actorUserId: text(actorUserId),
      targetUserId: text(targetUserId),
      eventType: eventType,
      result: 'ok',
      reason: '',
      requestId: text(requestId)
    });
  }

  function loadPrincipalSnapshot(spreadsheet, spec) {
    if (principalSnapshotScope(spec) === 'authorization') {
      return identityRepo.loadAuthorization(spreadsheet);
    }
    return identityRepo.loadUsers(spreadsheet);
  }

  function authorizationSnapshot(snapshot) {
    return Boolean(
      snapshot
      && (snapshot.identityScope === 'authorization' || snapshot.identityScope === 'identity')
      && snapshot.roles
    );
  }

  function resolvePrincipal(request) {
    var token = readEnvelopeSessionToken(request);
    if (!token) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    if (!authStore || typeof authStore.validateSession !== 'function') {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    var session;
    try {
      session = authStore.validateSession(token);
    } catch (error) {
      if (error && error.expose && error.code === 'CONFLICT') throw error;
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    if (!session || !session.userId) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    var action = text(request && request.action);
    var spec = getActionAuthorization(action);
    var snapshot = loadPrincipalSnapshot(open(), spec);
    var user = findUserById(snapshot, session.userId);
    if (!user || !isLoginEligibleStatus(user.status)) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    return {
      userId: user.id,
      sessionId: text(session.id),
      authenticated: true,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      user: user,
      snapshot: snapshot
    };
  }

  function login(request) {
    return withScriptLock(function () {
      var payload = request && request.payload ? request.payload : {};
      var requestId = request && request.requestId ? String(request.requestId) : '';
      var email = text(payload.email || payload.username).trim().toLowerCase();
      var password = payload.password === undefined || payload.password === null ? '' : String(payload.password);
      var spreadsheet = open();
      authStore.ensureSheets();
      var snapshot = identityRepo.loadUsers(spreadsheet);
      if (!email || !password) {
        if (email) authStore.recordLoginFailure(email);
        loginFailed(spreadsheet, requestId, '');
      }
      if (authStore.isLoginThrottled(email)) {
        loginFailed(spreadsheet, requestId, '');
      }
      var user = findUserByEmail(snapshot, email);
      if (!user || !isLoginEligibleStatus(user.status)) {
        authStore.recordLoginFailure(email);
        loginFailed(spreadsheet, requestId, user ? user.id : '');
      }
      var verified;
      try {
        verified = authStore.verifyCredential(email, password);
      } catch (error) {
        if (error && error.expose && (error.code === 'CONFLICT' || error.code === 'INTERNAL_ERROR')) throw error;
        authStore.recordLoginFailure(email);
        loginFailed(spreadsheet, requestId, user.id);
      }
      if (!verified || !verified.ok || verified.userId !== user.id) {
        authStore.recordLoginFailure(email);
        loginFailed(spreadsheet, requestId, user.id);
      }
      authStore.clearLoginFailures(email);
      var issued = authStore.issueSession({
        userId: user.id,
        rememberMe: payload.rememberMe === true || payload.rememberMe === 'true'
      });
      recordEvent(spreadsheet, 'login_ok', user.id, user.id, requestId);
      return okEnvelope({
        token: issued.token,
        sessionId: issued.record.id,
        expiresAt: issued.record.expiresAt,
        idleExpiresAt: issued.record.idleExpiresAt,
        user: publicUser(user)
      }, { requestId: requestId });
    });
  }

  function logout(request, principal) {
    var requestId = request && request.requestId ? String(request.requestId) : '';
    var token = readEnvelopeSessionToken(request);
    if (!token || !principal || !principal.authenticated) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    var result = authStore.revokeCurrentSession(token, 'logout');
    if (!result || !result.revoked) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    recordEvent(open(), 'logout_ok', principal.userId, principal.userId, requestId);
    return okEnvelope({ revoked: true }, { requestId: requestId });
  }

  function session(request, principal) {
    var requestId = request && request.requestId ? String(request.requestId) : '';
    if (!principal || !principal.authenticated) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    return okEnvelope({
      sessionId: principal.sessionId,
      user: publicUser(principal)
    }, { requestId: requestId });
  }

  function isLoginEligibleStatus(status) {
    return text(status).trim() === 'active';
  }

  function validEmail(value) {
    var email = text(value).trim().toLowerCase();
    if (!email) return '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return '';
    return email;
  }

  function snapshotHasOwner(snapshot) {
    if (!snapshot || snapshot.empty) return false;
    var i;
    for (i = 0; i < snapshot.users.length; i += 1) {
      var user = snapshot.users[i];
      if (isLoginEligibleStatus(user.status) && isOwnerUser(snapshot, user)) return true;
    }
    return false;
  }

  function brandName(snapshot) {
    if (snapshot && snapshot.settings && snapshot.settings.businessName) {
      return text(snapshot.settings.businessName);
    }
    return 'StockFlow';
  }

  function registerAccepted(requestId) {
    return okEnvelope({ received: true, message: AUTH_GENERIC_REGISTER_MESSAGE }, { requestId: requestId });
  }

  function forgotAccepted(requestId) {
    return okEnvelope({ accepted: true, message: AUTH_GENERIC_FORGOT_MESSAGE }, { requestId: requestId });
  }

  function register(request) {
    return withScriptLock(function () {
      var payload = request && request.payload ? request.payload : {};
      var requestId = request && request.requestId ? String(request.requestId) : '';
      var name = text(payload.name).trim();
      var email = validEmail(payload.email);
      var note = text(payload.note).trim();
      if (note.length > 200) note = note.slice(0, 200);
      if (!name || !email) throw appError('VALIDATION_ERROR', 'Name and email are required');
      var spreadsheet = open();
      authStore.ensureSheets();
      identityRepo.ensure(spreadsheet);
      var snapshot = identityRepo.load(spreadsheet);
      if (!snapshotHasOwner(snapshot)) return registerAccepted(requestId);
      if (authStore.isKindThrottled('register', email)) return registerAccepted(requestId);
      authStore.recordKindFailure('register', email);
      var existing = findUserByEmail(snapshot, email);
      var stamp = nowIso();
      if (existing) {
        if (text(existing.status) === 'pending') {
          var pendingUsers = snapshot.users.map(function (item) {
            if (item.id !== existing.id) return item;
            return Object.assign({}, item, { name: name, updatedAt: stamp });
          });
          identityRepo.writeUsers(spreadsheet, pendingUsers);
        } else if (text(existing.status) === 'rejected') {
          var reopened = snapshot.users.map(function (item) {
            if (item.id !== existing.id) return item;
            return {
              id: item.id,
              name: name,
              email: email,
              roleId: '',
              role: '',
              departmentId: '',
              status: 'pending',
              lastLogin: item.lastLogin || 'Never',
              createdAt: item.createdAt,
              updatedAt: stamp
            };
          });
          identityRepo.writeUsers(spreadsheet, reopened);
          identityRepo.writeAudits(spreadsheet, [{
            id: createId(),
            action: 'user_registered',
            userId: existing.id,
            userName: name,
            field: 'status',
            oldValue: 'rejected',
            newValue: note ? 'pending · ' + note : 'pending',
            changedBy: 'self-register',
            changedAt: stamp
          }].concat(snapshot.userAuditLogs || []));
        }
        return registerAccepted(requestId);
      }
      var user = {
        id: createId(),
        name: name,
        email: email,
        roleId: '',
        role: '',
        departmentId: '',
        status: 'pending',
        lastLogin: 'Never',
        createdAt: stamp,
        updatedAt: stamp
      };
      identityRepo.writeUsers(spreadsheet, [user].concat(snapshot.users));
      identityRepo.writeAudits(spreadsheet, [{
        id: createId(),
        action: 'user_registered',
        userId: user.id,
        userName: user.name,
        field: 'status',
        oldValue: '',
        newValue: note ? 'pending · ' + note : 'pending',
        changedBy: 'self-register',
        changedAt: stamp
      }].concat(snapshot.userAuditLogs || []));
      recordEvent(spreadsheet, 'register_received', '', user.id, requestId);
      return registerAccepted(requestId);
    });
  }

  function forgotPassword(request) {
    return withScriptLock(function () {
      var payload = request && request.payload ? request.payload : {};
      var requestId = request && request.requestId ? String(request.requestId) : '';
      var email = validEmail(payload.email);
      if (!email) throw appError('VALIDATION_ERROR', 'Enter a valid email.');
      var spreadsheet = open();
      authStore.ensureSheets();
      var snapshot = identityRepo.load(spreadsheet);
      if (authStore.isKindThrottled('reset', email)) return forgotAccepted(requestId);
      authStore.recordKindFailure('reset', email);
      var user = findUserByEmail(snapshot, email);
      if (!user || !isLoginEligibleStatus(user.status)) return forgotAccepted(requestId);
      var records = authStore.readCredentials();
      var hasCredential = false;
      var i;
      for (i = 0; i < records.length; i += 1) {
        if (records[i].userId === user.id && records[i].status === 'active') hasCredential = true;
      }
      if (!hasCredential) return forgotAccepted(requestId);
      var issued;
      try {
        issued = authStore.issueResetToken({ userId: user.id, email: email, requestId: requestId });
      } catch (error) {
        return forgotAccepted(requestId);
      }
      try {
        mail.send({
          to: email,
          subject: 'Your ' + brandName(snapshot) + ' password reset code',
          body: authResetCodeEmailBody(user.name, issued.code, brandName(snapshot))
        });
      } catch (error) {
        if (issued && issued.code) {
          try { authStore.consumeResetToken(email, issued.code); } catch (ignored) {}
          issued.code = '';
        }
        return forgotAccepted(requestId);
      }
      issued.code = '';
      return forgotAccepted(requestId);
    });
  }

  function resetPassword(request) {
    return withScriptLock(function () {
      var payload = request && request.payload ? request.payload : {};
      var requestId = request && request.requestId ? String(request.requestId) : '';
      var email = validEmail(payload.email);
      var code = payload.code === undefined || payload.code === null ? '' : String(payload.code).trim().toLowerCase();
      if (!email || !code) throw appError('UNAUTHORIZED', AUTH_GENERIC_RESET_MESSAGE);
      var spreadsheet = open();
      authStore.ensureSheets();
      if (authStore.isKindThrottled('reset-confirm', email)) {
        throw appError('UNAUTHORIZED', AUTH_GENERIC_RESET_MESSAGE);
      }
      var consumed = authStore.consumeResetToken(email, code);
      if (!consumed || !consumed.ok || !consumed.userId) {
        authStore.recordKindFailure('reset-confirm', email);
        throw appError('UNAUTHORIZED', AUTH_GENERIC_RESET_MESSAGE);
      }
      var snapshot = identityRepo.load(spreadsheet);
      var user = findUserById(snapshot, consumed.userId);
      if (!user || !isLoginEligibleStatus(user.status) || text(user.email).trim().toLowerCase() !== email) {
        throw appError('UNAUTHORIZED', AUTH_GENERIC_RESET_MESSAGE);
      }
      var issued;
      try {
        issued = authStore.rotateCredential({
          userId: user.id,
          createdBy: user.id,
          requestId: requestId
        });
      } catch (error) {
        if (error && error.expose && (error.code === 'CONFLICT' || error.code === 'INTERNAL_ERROR')) throw error;
        throw appError('INTERNAL_ERROR', 'The request could not be completed.');
      }
      try {
        mail.send({
          to: email,
          subject: 'Your new ' + brandName(snapshot) + ' password',
          body: authPasswordEmailBody(user.name, issued.plaintext, brandName(snapshot))
        });
      } catch (error) {
        if (issued && issued.previous && typeof authStore.restoreCredentialVerifier === 'function') {
          try {
            authStore.restoreCredentialVerifier({
              userId: user.id,
              previous: issued.previous,
              requestId: requestId
            });
          } catch (ignored) {}
        }
        if (issued) issued.plaintext = '';
        throw appError('INTERNAL_ERROR', 'The request could not be completed.');
      }
      issued.plaintext = '';
      if (issued) issued.previous = null;
      recordEvent(spreadsheet, 'password_reset', user.id, user.id, requestId);
      return okEnvelope({ reset: true }, { requestId: requestId });
    });
  }

  function revokeUserSessions(request, principal) {
    var requestId = request && request.requestId ? String(request.requestId) : '';
    var payload = request && request.payload ? request.payload : {};
    if (!principal || !principal.authenticated) {
      throw appError('UNAUTHORIZED', AUTH_GENERIC_SESSION_MESSAGE);
    }
    var snapshot = authorizationSnapshot(principal.snapshot)
      ? principal.snapshot
      : identityRepo.load(open());
    var actor = findUserById(snapshot, principal.userId);
    if (!actor || !isOwnerUser(snapshot, actor)) {
      throw appError('FORBIDDEN', 'Only the Owner can revoke user sessions.');
    }
    var targetId = text(payload.userId).trim();
    if (!targetId) throw appError('VALIDATION_ERROR', 'User is not valid.');
    var target = findUserById(snapshot, targetId);
    if (!target) throw appError('NOT_FOUND', 'User was not found.');
    authStore.revokeUserSessions(target.id, 'owner_revoked');
    recordEvent(open(), 'sessions_revoked', principal.userId, target.id, requestId);
    return okEnvelope({ revoked: true, userId: target.id }, { requestId: requestId });
  }

  function dispatch(request, principal) {
    var action = request.action;
    if (action === 'auth.login') return login(request);
    if (action === 'auth.logout') return logout(request, principal);
    if (action === 'auth.session') return session(request, principal);
    if (action === 'auth.revokeUserSessions') return revokeUserSessions(request, principal);
    if (action === 'auth.register') return register(request);
    if (action === 'auth.forgotPassword') return forgotPassword(request);
    if (action === 'auth.resetPassword') return resetPassword(request);
    return errorEnvelope('UNKNOWN_ACTION', 'The action is not available.', {
      requestId: request.requestId ? String(request.requestId) : ''
    });
  }

  return {
    canHandle: canHandle,
    dispatch: dispatch,
    resolvePrincipal: resolvePrincipal
  };
}
