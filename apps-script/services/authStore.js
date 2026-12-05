function createAuthStore(dependencies) {
  var sheets = dependencies.sheetRepository;
  var repo = createAuthRepository(sheets);
  if (dependencies && typeof dependencies.wrapAuthRepository === 'function') {
    repo = dependencies.wrapAuthRepository(repo);
  }
  var clock = dependencies.now || function () { return new Date(); };
  var skipLock = Boolean(dependencies && dependencies.skipLock);

  function guarded(fn) {
    if (skipLock) return fn();
    return withScriptLock(fn);
  }

  function stamp() {
    return nowIso(clock());
  }

  function isoPlus(ms) {
    return nowIso(new Date(clock().getTime() + ms));
  }

  function open() {
    return sheets.openSpreadsheet();
  }

  function findCredential(records, userId) {
    for (var i = 0; i < records.length; i += 1) {
      if (records[i].userId === userId && records[i].status === 'active') return records[i];
    }
    return null;
  }

  function findCredentialByUsername(records, username) {
    var needle = String(username || '').trim().toLowerCase();
    for (var i = 0; i < records.length; i += 1) {
      if (records[i].username === needle && records[i].status === 'active') return records[i];
    }
    return null;
  }

  function kdfHighWater(spreadsheet) {
    var events = repo.readEvents(spreadsheet);
    var max = 0;
    var i;
    for (i = 0; i < events.length; i += 1) {
      if (events[i].eventType !== 'kdf_advance') continue;
      var n = authParseCanonicalCounter(events[i].reason, { emptyAllowed: false, zeroAllowed: false });
      if (n > max) max = n;
    }
    return max;
  }

  function existingKeyedOutputs(spreadsheet) {
    return repo.readCredentials(spreadsheet).length + repo.readSessions(spreadsheet).length;
  }

  function keyedOptions(spreadsheet) {
    return {
      minCounter: kdfHighWater(spreadsheet),
      existingOutputs: existingKeyedOutputs(spreadsheet)
    };
  }

  // Persistence is ordered, not atomic across Script Properties and Sheets:
  // 1. AUTH_KDF_COUNTER / AUTH_KDF_INITIALIZED are written inside the KDF.
  // 2. AuthEvents kdf_advance is appended next (this function).
  // 3. Credential or session rows are written last.
  // 4. credential_issued / credential_rotated audit rows are appended after persist.
  // A crash after (1) leaves the property counter ahead of the sheet. Recovery
  // uses max(property, sheet high-water)+1 and skips the used counter; it does
  // not reuse it. A crash after (2) before (3) leaves an unused hole. Missing
  // INITIALIZED after any outputs or sheet high-water still fails closed.
  // Pepper rotation does not reset AUTH_KDF_COUNTER. Changing the pepper makes
  // existing HMAC credential hashes unverifiable; re-issue credentials. Session
  // token hashes are SHA-256 of the token (not peppered); revoke sessions after
  // a pepper rotation. A full wipe of properties AND auth sheets with the same
  // pepper looks like first boot and can repeat counter 1.
  function recordKdfAdvance(spreadsheet) {
    if (!authKeyedKdfActive()) return;
    repo.appendEvent(spreadsheet, {
      id: createId(),
      timestamp: stamp(),
      actorUserId: '',
      targetUserId: '',
      eventType: 'kdf_advance',
      result: 'ok',
      reason: String(authGetLastKeyedCounter()),
      requestId: ''
    });
  }

  function issueCredential(input) {
    return guarded(function () {
      var spreadsheet = open();
      var userId = String(input && input.userId || '').trim();
      var username = String(input && input.username || '').trim().toLowerCase();
      var createdBy = String(input && input.createdBy || '').trim();
      if (!userId || !username) throw appError('VALIDATION_ERROR', 'User is not valid.');
      var secret = authGenerateSecret(keyedOptions(spreadsheet));
      recordKdfAdvance(spreadsheet);
      var hashed = authHashSecret(secret.plaintext);
      var affectedUsers = {};
      affectedUsers[userId] = true;
      var records = repo.readCredentials(spreadsheet).map(function (item) {
        if (item.userId === userId || item.username === username) {
          affectedUsers[item.userId] = true;
          return Object.assign({}, item, { status: 'revoked', updatedAt: stamp() });
        }
        return item;
      });
      var record = {
        id: createId(),
        userId: userId,
        username: username,
        algorithm: hashed.algorithm,
        secretHash: hashed.secretHash,
        status: 'active',
        createdAt: stamp(),
        updatedAt: stamp(),
        createdBy: createdBy,
        rotatedAt: ''
      };
      records.push(record);
      repo.writeCredentials(spreadsheet, records);
      var revokedIds = Object.keys(affectedUsers);
      var r;
      for (r = 0; r < revokedIds.length; r += 1) {
        revokeUserSessionsUnlocked(spreadsheet, revokedIds[r], 'credential_replaced');
      }
      repo.appendEvent(spreadsheet, {
        id: createId(),
        timestamp: stamp(),
        actorUserId: createdBy,
        targetUserId: userId,
        eventType: 'credential_issued',
        result: 'ok',
        reason: '',
        requestId: String(input && input.requestId || '')
      });
      return {
        plaintext: secret.plaintext,
        record: record,
        entropyBits: secret.entropyBits,
        securityBoundBits: secret.securityBoundBits,
        entropyMeasured: secret.entropyMeasured,
        entropyAssumption: secret.entropyAssumption,
        source: secret.source
      };
    });
  }

  function rotateCredential(input) {
    return guarded(function () {
      var spreadsheet = open();
      var userId = String(input && input.userId || '').trim();
      if (!userId) throw appError('VALIDATION_ERROR', 'User is not valid.');
      var records = repo.readCredentials(spreadsheet);
      var current = findCredential(records, userId);
      if (!current) throw appError('NOT_FOUND', 'Credential was not found.');
      var previous = {
        algorithm: current.algorithm,
        secretHash: current.secretHash,
        rotatedAt: current.rotatedAt,
        updatedAt: current.updatedAt,
        createdBy: current.createdBy
      };
      var secret = authGenerateSecret(keyedOptions(spreadsheet));
      recordKdfAdvance(spreadsheet);
      var hashed = authHashSecret(secret.plaintext);
      var now = stamp();
      var next = records.map(function (item) {
        if (item.id !== current.id) return item;
        return Object.assign({}, item, {
          algorithm: hashed.algorithm,
          secretHash: hashed.secretHash,
          status: 'active',
          updatedAt: now,
          rotatedAt: now,
          createdBy: String(input && input.createdBy || item.createdBy)
        });
      });
      repo.writeCredentials(spreadsheet, next);
      revokeUserSessionsUnlocked(spreadsheet, userId, 'credential_rotated');
      repo.appendEvent(spreadsheet, {
        id: createId(),
        timestamp: now,
        actorUserId: String(input && input.createdBy || ''),
        targetUserId: userId,
        eventType: 'credential_rotated',
        result: 'ok',
        reason: 'previous_invalidated',
        requestId: String(input && input.requestId || '')
      });
      return { plaintext: secret.plaintext, entropyBits: secret.entropyBits, previous: previous };
    });
  }

  function restoreCredentialVerifier(input) {
    return guarded(function () {
      var userId = String(input && input.userId || '').trim();
      var previous = input && input.previous ? input.previous : null;
      if (!userId || !previous || !previous.secretHash) {
        throw appError('INTERNAL_ERROR', 'The request could not be completed.');
      }
      var spreadsheet = open();
      var records = repo.readCredentials(spreadsheet);
      var current = findCredential(records, userId);
      if (!current) throw appError('NOT_FOUND', 'Credential was not found.');
      var now = stamp();
      var next = records.map(function (item) {
        if (item.id !== current.id) return item;
        return Object.assign({}, item, {
          algorithm: previous.algorithm,
          secretHash: previous.secretHash,
          updatedAt: now,
          rotatedAt: previous.rotatedAt || '',
          createdBy: previous.createdBy || item.createdBy
        });
      });
      repo.writeCredentials(spreadsheet, next);
      repo.appendEvent(spreadsheet, {
        id: createId(),
        timestamp: now,
        actorUserId: userId,
        targetUserId: userId,
        eventType: 'credential_restore',
        result: 'ok',
        reason: 'email_failed',
        requestId: String(input && input.requestId || '')
      });
      return { ok: true };
    });
  }

  function verifyCredential(username, plaintext) {
    return guarded(function () {
      authReadPepper();
      var spreadsheet = open();
      var records = repo.readCredentials(spreadsheet);
      var record = findCredentialByUsername(records, username);
      if (!record) return { ok: false, userId: '' };
      if (!authVerifySecret(plaintext, record)) return { ok: false, userId: record.userId };
      return { ok: true, userId: record.userId };
    });
  }

  function issueSession(input) {
    return guarded(function () {
      var spreadsheet = open();
      var userId = String(input && input.userId || '').trim();
      if (!userId) throw appError('VALIDATION_ERROR', 'User is not valid.');
      var token = authRandomToken(keyedOptions(spreadsheet));
      recordKdfAdvance(spreadsheet);
      var now = stamp();
      var rememberMe = Boolean(input && (input.rememberMe === true || input.rememberMe === 'true'));
      var absoluteMs = rememberMe ? AUTH_SESSION_REMEMBER_ABSOLUTE_MS : AUTH_SESSION_ABSOLUTE_MS;
      var idleMs = rememberMe ? AUTH_SESSION_REMEMBER_IDLE_MS : AUTH_SESSION_IDLE_MS;
      var record = {
        id: createId(),
        userId: userId,
        tokenHash: authHashToken(token),
        createdAt: now,
        lastSeenAt: now,
        expiresAt: isoPlus(absoluteMs),
        idleExpiresAt: isoPlus(idleMs),
        revokedAt: '',
        revokedReason: ''
      };
      var sessions = repo.readSessions(spreadsheet);
      sessions.push(record);
      repo.writeSessions(spreadsheet, sessions);
      return { token: token, record: record };
    });
  }

  function sessionExpired(item, now) {
    var absolute = Date.parse(item.expiresAt);
    var idle = Date.parse(item.idleExpiresAt);
    if (!isFinite(absolute) || !isFinite(idle)) return true;
    if (now >= absolute) return true;
    if (now >= idle) return true;
    return false;
  }

  function isRememberSession(item) {
    var created = Date.parse(item && item.createdAt);
    var absolute = Date.parse(item && item.expiresAt);
    if (!isFinite(created) || !isFinite(absolute)) return false;
    return (absolute - created) > (AUTH_SESSION_ABSOLUTE_MS * 2);
  }

  function sessionIdleWindowMs(item) {
    return isRememberSession(item) ? AUTH_SESSION_REMEMBER_IDLE_MS : AUTH_SESSION_IDLE_MS;
  }

  function sessionTouchMs(item) {
    return isRememberSession(item) ? AUTH_SESSION_TOUCH_REMEMBER_MS : AUTH_SESSION_TOUCH_STANDARD_MS;
  }

  function shouldWriteSessionTouch(item, now, nextIdleMs) {
    var lastSeen = Date.parse(item.lastSeenAt);
    var touchEvery = sessionTouchMs(item);
    if (!isFinite(lastSeen) || now - lastSeen >= touchEvery) return true;
    var currentIdle = Date.parse(item.idleExpiresAt);
    if (!isFinite(currentIdle)) return true;
    if (currentIdle - now <= touchEvery) return true;
    if (nextIdleMs - currentIdle >= touchEvery) return true;
    return false;
  }

  function validateSession(token) {
    return guarded(function () {
      var spreadsheet = open();
      var hash = authHashToken(String(token || ''));
      var sessions = repo.readSessions(spreadsheet);
      var now = clock().getTime();
      var found = null;
      var dirty = false;
      var i;
      for (i = 0; i < sessions.length; i += 1) {
        var item = sessions[i];
        if (item.revokedAt) continue;
        if (!authTimingSafeEqual(authHexToBytes(item.tokenHash), authHexToBytes(hash))) continue;
        if (sessionExpired(item, now)) return null;
        var idleMs = sessionIdleWindowMs(item);
        var nextIdleMs = now + idleMs;
        var absoluteMs = Date.parse(item.expiresAt);
        if (nextIdleMs > absoluteMs) nextIdleMs = absoluteMs;
        if (shouldWriteSessionTouch(item, now, nextIdleMs)) {
          var updated = Object.assign({}, item, {
            lastSeenAt: stamp(),
            idleExpiresAt: nowIso(new Date(nextIdleMs))
          });
          sessions[i] = updated;
          found = updated;
          dirty = true;
        } else {
          found = item;
        }
        break;
      }
      if (dirty) repo.writeSessions(spreadsheet, sessions);
      return found;
    });
  }

  function revokeUserSessionsUnlocked(spreadsheet, userId, reason) {
    var now = stamp();
    var sessions = repo.readSessions(spreadsheet).map(function (item) {
      if (item.userId !== userId || item.revokedAt) return item;
      return Object.assign({}, item, { revokedAt: now, revokedReason: String(reason || 'revoked') });
    });
    repo.writeSessions(spreadsheet, sessions);
  }

  function revokeUserSessions(userId, reason) {
    return guarded(function () {
      revokeUserSessionsUnlocked(open(), String(userId || ''), reason);
      return { ok: true };
    });
  }

  // AUTH-3 recovery helper. Revokes active rows for one userId only. Does not
  // delete rows, does not reset KDF counters, and does not touch other users.
  function revokeActiveCredentialsForUser(userId, reason) {
    return guarded(function () {
      var spreadsheet = open();
      var target = String(userId || '').trim();
      if (!target) throw appError('VALIDATION_ERROR', 'User is not valid.');
      var now = stamp();
      var changed = false;
      var next = repo.readCredentials(spreadsheet).map(function (item) {
        if (item.userId !== target || item.status !== 'active') return item;
        changed = true;
        return Object.assign({}, item, { status: 'revoked', updatedAt: now });
      });
      if (changed) {
        repo.writeCredentials(spreadsheet, next);
        repo.appendEvent(spreadsheet, {
          id: createId(),
          timestamp: now,
          actorUserId: target,
          targetUserId: target,
          eventType: 'credential_revoked',
          result: 'ok',
          reason: String(reason || 'revoked'),
          requestId: ''
        });
      }
      revokeUserSessionsUnlocked(spreadsheet, target, reason || 'credential_revoked');
      return { ok: true, revoked: changed };
    });
  }

  // Logout revokes only the presented session. Other sessions for the same
  // user stay valid. Credential replace/rotate still uses revokeUserSessions.
  function revokeCurrentSession(token, reason) {
    var raw = token === undefined || token === null ? '' : String(token);
    if (!raw) return { ok: true, revoked: false };
    return guarded(function () {
      var spreadsheet = open();
      var hash = authHashToken(raw);
      var sessions = repo.readSessions(spreadsheet);
      var now = stamp();
      var revoked = false;
      var next = sessions.map(function (item) {
        if (item.revokedAt) return item;
        if (!authTimingSafeEqual(authHexToBytes(item.tokenHash), authHexToBytes(hash))) return item;
        revoked = true;
        return Object.assign({}, item, {
          revokedAt: now,
          revokedReason: String(reason || 'logout')
        });
      });
      if (revoked) repo.writeSessions(spreadsheet, next);
      return { ok: true, revoked: revoked };
    });
  }

  var AUTH_LOGIN_WINDOW_MS = 15 * 60 * 1000;
  var AUTH_LOGIN_MAX_ATTEMPTS = 5;
  var AUTH_LOGIN_BASE_COOLDOWN_MS = 60 * 1000;
  var AUTH_LOGIN_MAX_COOLDOWN_MS = 15 * 60 * 1000;
  var AUTH_LOGIN_ATTEMPT_MAX_ROWS = 200;
  var AUTH_LOGIN_ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;

  function emailAttemptHash(email) {
    return authHashToken(String(email || '').trim().toLowerCase());
  }

  function parseMillis(value) {
    var ms = Date.parse(String(value || ''));
    return isFinite(ms) ? ms : 0;
  }

  function pruneLoginAttempts(records, nowMs) {
    var kept = records.filter(function (item) {
      var last = parseMillis(item.lastAttemptAt) || parseMillis(item.updatedAt);
      return last && (nowMs - last) <= AUTH_LOGIN_ATTEMPT_TTL_MS;
    });
    if (kept.length <= AUTH_LOGIN_ATTEMPT_MAX_ROWS) return kept;
    kept.sort(function (a, b) {
      return parseMillis(b.lastAttemptAt) - parseMillis(a.lastAttemptAt);
    });
    return kept.slice(0, AUTH_LOGIN_ATTEMPT_MAX_ROWS);
  }

  function loginCooldownMs(failedCount) {
    var extra = failedCount - AUTH_LOGIN_MAX_ATTEMPTS;
    if (extra < 0) return 0;
    var shift = extra;
    if (shift > 4) shift = 4;
    var wait = AUTH_LOGIN_BASE_COOLDOWN_MS * Math.pow(2, shift);
    if (wait > AUTH_LOGIN_MAX_COOLDOWN_MS) wait = AUTH_LOGIN_MAX_COOLDOWN_MS;
    return wait;
  }

  function findAttempt(records, emailHash) {
    var i;
    for (i = 0; i < records.length; i += 1) {
      if (records[i].emailHash === emailHash) return records[i];
    }
    return null;
  }

  function isLoginThrottled(email) {
    return guarded(function () {
      var spreadsheet = open();
      repo.ensure(spreadsheet);
      var needle = String(email || '').trim().toLowerCase();
      if (!needle) return false;
      var hash = emailAttemptHash(needle);
      var nowMs = clock().getTime();
      var records = pruneLoginAttempts(repo.readLoginAttempts(spreadsheet), nowMs);
      var row = findAttempt(records, hash);
      if (!row) return false;
      var until = parseMillis(row.cooldownUntil);
      return Boolean(until && nowMs < until);
    });
  }

  function recordLoginFailure(email) {
    return guarded(function () {
      var spreadsheet = open();
      repo.ensure(spreadsheet);
      var needle = String(email || '').trim().toLowerCase();
      if (!needle) return { throttled: false };
      var hash = emailAttemptHash(needle);
      var nowMs = clock().getTime();
      var now = stamp();
      var records = pruneLoginAttempts(repo.readLoginAttempts(spreadsheet), nowMs);
      var row = findAttempt(records, hash);
      var until = row ? parseMillis(row.cooldownUntil) : 0;
      if (until && nowMs < until) {
        return { throttled: true, failedCount: Number(row.failedCount || 0) };
      }
      var windowStart = row ? parseMillis(row.windowStartedAt) : 0;
      var count = row ? Number(row.failedCount || 0) : 0;
      if (!windowStart || (nowMs - windowStart) > AUTH_LOGIN_WINDOW_MS) {
        windowStart = nowMs;
        count = 0;
      }
      count += 1;
      var cooldown = loginCooldownMs(count);
      var next = {
        id: row && row.id ? row.id : createId(),
        emailHash: hash,
        failedCount: count,
        windowStartedAt: nowIso(new Date(windowStart)),
        cooldownUntil: cooldown ? nowIso(new Date(nowMs + cooldown)) : '',
        lastAttemptAt: now,
        updatedAt: now
      };
      var written = records.filter(function (item) { return item.emailHash !== hash; });
      written.push(next);
      repo.writeLoginAttempts(spreadsheet, pruneLoginAttempts(written, nowMs));
      return { throttled: Boolean(cooldown), failedCount: count };
    });
  }

  function clearLoginFailures(email) {
    return guarded(function () {
      var spreadsheet = open();
      repo.ensure(spreadsheet);
      var needle = String(email || '').trim().toLowerCase();
      if (!needle) return { ok: true };
      var hash = emailAttemptHash(needle);
      var nowMs = clock().getTime();
      var records = pruneLoginAttempts(repo.readLoginAttempts(spreadsheet), nowMs).filter(function (item) {
        return item.emailHash !== hash;
      });
      repo.writeLoginAttempts(spreadsheet, records);
      return { ok: true };
    });
  }

  var AUTH_RESET_TTL_MS = 30 * 60 * 1000;
  var AUTH_RESET_TOKEN_MAX_ROWS = 200;

  function kindAttemptHash(kind, email) {
    return authHashToken(String(kind || 'login') + ':' + String(email || '').trim().toLowerCase());
  }

  function isKindThrottled(kind, email) {
    return guarded(function () {
      var spreadsheet = open();
      repo.ensure(spreadsheet);
      var needle = String(email || '').trim().toLowerCase();
      if (!needle) return false;
      var hash = kindAttemptHash(kind, needle);
      var nowMs = clock().getTime();
      var records = pruneLoginAttempts(repo.readLoginAttempts(spreadsheet), nowMs);
      var row = findAttempt(records, hash);
      if (!row) return false;
      var until = parseMillis(row.cooldownUntil);
      return Boolean(until && nowMs < until);
    });
  }

  function recordKindFailure(kind, email) {
    return guarded(function () {
      var spreadsheet = open();
      repo.ensure(spreadsheet);
      var needle = String(email || '').trim().toLowerCase();
      if (!needle) return { throttled: false };
      var hash = kindAttemptHash(kind, needle);
      var nowMs = clock().getTime();
      var now = stamp();
      var records = pruneLoginAttempts(repo.readLoginAttempts(spreadsheet), nowMs);
      var row = findAttempt(records, hash);
      var until = row ? parseMillis(row.cooldownUntil) : 0;
      if (until && nowMs < until) {
        return { throttled: true, failedCount: Number(row.failedCount || 0) };
      }
      var windowStart = row ? parseMillis(row.windowStartedAt) : 0;
      var count = row ? Number(row.failedCount || 0) : 0;
      if (!windowStart || (nowMs - windowStart) > AUTH_LOGIN_WINDOW_MS) {
        windowStart = nowMs;
        count = 0;
      }
      count += 1;
      var cooldown = loginCooldownMs(count);
      var next = {
        id: row && row.id ? row.id : createId(),
        emailHash: hash,
        failedCount: count,
        windowStartedAt: nowIso(new Date(windowStart)),
        cooldownUntil: cooldown ? nowIso(new Date(nowMs + cooldown)) : '',
        lastAttemptAt: now,
        updatedAt: now
      };
      var written = records.filter(function (item) { return item.emailHash !== hash; });
      written.push(next);
      repo.writeLoginAttempts(spreadsheet, pruneLoginAttempts(written, nowMs));
      return { throttled: Boolean(cooldown), failedCount: count };
    });
  }

  function resetTokenHash(email, code) {
    return authHashToken(String(email || '').trim().toLowerCase() + '|' + String(code || '').trim().toLowerCase());
  }

  function pruneResetTokens(records, nowMs) {
    var kept = records.filter(function (item) {
      if (item.consumedAt) return false;
      var expires = parseMillis(item.expiresAt);
      return expires && expires > nowMs;
    });
    if (kept.length <= AUTH_RESET_TOKEN_MAX_ROWS) return kept;
    kept.sort(function (a, b) {
      return parseMillis(b.createdAt) - parseMillis(a.createdAt);
    });
    return kept.slice(0, AUTH_RESET_TOKEN_MAX_ROWS);
  }

  function issueResetToken(input) {
    return guarded(function () {
      var spreadsheet = open();
      var userId = String(input && input.userId || '').trim();
      var email = String(input && input.email || '').trim().toLowerCase();
      if (!userId || !email) throw appError('VALIDATION_ERROR', 'User is not valid.');
      var code = authGenerateResetCode(keyedOptions(spreadsheet));
      recordKdfAdvance(spreadsheet);
      var now = stamp();
      var nowMs = clock().getTime();
      var emailHash = emailAttemptHash(email);
      var next = pruneResetTokens(repo.readResetTokens(spreadsheet), nowMs).map(function (item) {
        if (item.userId !== userId || item.consumedAt) return item;
        return Object.assign({}, item, { consumedAt: now });
      });
      next.push({
        id: createId(),
        userId: userId,
        emailHash: emailHash,
        tokenHash: resetTokenHash(email, code.plaintext),
        createdAt: now,
        expiresAt: isoPlus(AUTH_RESET_TTL_MS),
        consumedAt: '',
        requestId: String(input && input.requestId || '')
      });
      repo.writeResetTokens(spreadsheet, next);
      repo.appendEvent(spreadsheet, {
        id: createId(),
        timestamp: now,
        actorUserId: '',
        targetUserId: userId,
        eventType: 'reset_requested',
        result: 'ok',
        reason: '',
        requestId: String(input && input.requestId || '')
      });
      return { code: code.plaintext, expiresAt: isoPlus(AUTH_RESET_TTL_MS) };
    });
  }

  function consumeResetToken(email, code) {
    return guarded(function () {
      var spreadsheet = open();
      var needle = String(email || '').trim().toLowerCase();
      var raw = String(code || '').trim().toLowerCase();
      if (!needle || !raw) return { ok: false, userId: '' };
      var hash = resetTokenHash(needle, raw);
      var nowMs = clock().getTime();
      var now = stamp();
      var records = repo.readResetTokens(spreadsheet);
      var found = null;
      var i;
      for (i = 0; i < records.length; i += 1) {
        var item = records[i];
        if (item.consumedAt) continue;
        if (!authTimingSafeEqual(authHexToBytes(item.tokenHash), authHexToBytes(hash))) continue;
        found = item;
        break;
      }
      if (!found) return { ok: false, userId: '' };
      if (parseMillis(found.expiresAt) <= nowMs) return { ok: false, userId: '' };
      var next = records.map(function (item) {
        if (item.id !== found.id) return item;
        return Object.assign({}, item, { consumedAt: now });
      });
      repo.writeResetTokens(spreadsheet, next);
      return { ok: true, userId: found.userId };
    });
  }

  function ensureSheets() {
    return guarded(function () {
      repo.ensure(open());
      return { ok: true };
    });
  }

  function readEvents() {
    return repo.readEvents(open());
  }

  function readCredentials() {
    return repo.readCredentials(open());
  }

  function readSessions() {
    return repo.readSessions(open());
  }

  return {
    ensureSheets: ensureSheets,
    issueCredential: issueCredential,
    rotateCredential: rotateCredential,
    restoreCredentialVerifier: restoreCredentialVerifier,
    verifyCredential: verifyCredential,
    issueSession: issueSession,
    validateSession: validateSession,
    revokeCurrentSession: revokeCurrentSession,
    revokeUserSessions: revokeUserSessions,
    revokeActiveCredentialsForUser: revokeActiveCredentialsForUser,
    isLoginThrottled: isLoginThrottled,
    recordLoginFailure: recordLoginFailure,
    clearLoginFailures: clearLoginFailures,
    isKindThrottled: isKindThrottled,
    recordKindFailure: recordKindFailure,
    issueResetToken: issueResetToken,
    consumeResetToken: consumeResetToken,
    readEvents: readEvents,
    readCredentials: readCredentials,
    readSessions: readSessions,
    readResetTokens: function () {
      return repo.readResetTokens(open());
    }
  };
}
