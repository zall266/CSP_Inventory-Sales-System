# Auth V1 credential store (DEV)

Phase 1 HMAC-SHA256 lookup-secret store plus AUTH-1 login/session HTTP actions, AUTH-2 authorization, and AUTH-3 editor-only first Owner bootstrap for the DEV Apps Script + Sheets stack. This is not a login UI, public registration flow, or production deployment.

Do not merge, clasp-push, or change PROD from this document. Do not put a real pepper in git, logs, sheet cells, or chat.

## AUTH-1 login and sessions

Envelope field `sessionToken` (not `payload`). Actions:

| Action | Token required | Behaviour |
| --- | --- | --- |
| `auth.login` | no | Email + generated secret. Generic `UNAUTHORIZED` on failure. Returns `{ token, sessionId, expiresAt, idleExpiresAt, user: { id, name, email, roleId } }`. |
| `auth.logout` | yes | Revokes **this** session only. |
| `auth.session` | yes | Returns the authenticated user. No token, hashes, or pepper. |

`issueCredential`, `rotateCredential`, `readCredentials`, and sheet hashes are **not** HTTP actions.

AUTH-2 requires a session on every non-public action, including reads, exports, images, and Drive files. Missing, invalid, expired, idle, or revoked tokens fail closed except on the public allowlist: `auth.login`, `auth.register`, `auth.forgotPassword`, `auth.resetPassword`, `system.health`, and `system.ping`. `auth.logout` and `auth.session` require a valid session. `auth.bootstrapOwner` is not public. AUTH-5 registration starts pending and cannot obtain a session until Owner approval emails a generated lookup secret.

When a session is valid, the router overwrites `payload.actorUserId` from the session. Client role, department, and permissions are never read for authentication.

`auth.*` responses are never written to Idempotency (the login body contains the raw token). Request logs record only requestId, action, status, errorCode, durationMs.

Session lifetime: 12 hours absolute, 2 hours idle, sliding idle never extends absolute. Store SHA-256(token) only.

Client storage: AUTH-1 does not write `sessionToken` to `localStorage`. AUTH-4 will hold it in `sessionStorage` only.

Owner bootstrap secret must never enter frontend code, browser storage, logs, or ordinary API responses. There is no public Owner registration in AUTH-1.

## Secret generation

Two paths. Only the first is a CSPRNG.

1. **Web Crypto** `crypto.getRandomValues()`, when present. 32-byte outputs have 256 bits of CSPRNG entropy. Google Issue 235538670 (Won't Fix) states this API is not available in Apps Script.
2. **NIST SP 800-108 HMAC-SHA256 KDF in counter mode**, keyed by `AUTH_CREDENTIAL_PEPPER`. Deterministic and pepper-keyed. **Not** a CSPRNG. **Not** an SP 800-90A HMAC_DRBG. `AUTH_NIST_800_90A_RBG = false`. This implementation is not NIST-validated or certified.

PRF input is `[i]_32 || Label || 0x00 || Context || [L]_32`. `i` and `L` are 32-bit big-endian. `L` is the total derived length in bits. Context is the 64-bit big-endian KDF invocation counter. Key derivation uses label `csp.auth.kdf.key.v1`. Output derivation uses label `csp.auth.lookup-secret.v1`. Credential hashes are `HMAC-SHA256(pepper, secret)` and do not use those labels.

HMAC_DRBG Update / Instantiate / Generate exist only for known-answer tests. Production generation never calls them.

`Math.random()`, `Utilities.getUuid()`, and timestamps are not used for secrets.

## Pepper provisioning

`AUTH_CREDENTIAL_PEPPER` is a Script Property. The backend **never** generates it, never replaces a missing value, and never logs it.

A 64-character hexadecimal string has **256 bits of length**. Length is not entropy. Entropy exists only if the bytes were produced by a trusted CSPRNG.

### Generate (outside Apps Script)

On a trusted machine, generate 32 random bytes and encode as lowercase hex. Examples (run locally, not in this repo's Apps Script project):

```bash
openssl rand -hex 32
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

Do not use `Math.random()`, `Utilities.getUuid()`, wall-clock timestamps, or a typed passphrase.

The result must be exactly 64 hexadecimal characters (`[0-9a-fA-F]{64}`). Shorter values, longer values, odd-length hex, whitespace (including padded 64-hex), and non-hex are rejected. The backend does not trim or otherwise normalize invalid input.

### Install on DEV

1. Open the existing DEV Apps Script project.
2. Project Settings → Script Properties.
3. Add `AUTH_CREDENTIAL_PEPPER` with the 64-hex value.
4. Do not add it to `getConfig`, `.env`, React, sheet cells, clasp credentials, or this repository.
5. Do not print it in logs, test output, or Cursor.

`ENVIRONMENT`, `SPREADSHEET_ID`, `DRIVE_ROOT_ID`, and `TIMEZONE` remain the `getConfig` keys. Pepper is fail-closed at first credential or session mint if missing.

Protect the value the same way as other Script Properties: limit script editors. Anyone who can edit the script can read Script Properties.

## Length-based security bound

`securityBoundBits` / `entropyBits` on the KDF path equal:

`min(pepper length in bits, 256-bit HMAC-SHA256 PRF, 256-bit output)`

That is a **theoretical bound from configured length**, assuming the pepper was CSPRNG-provisioned as above. Apps Script cannot measure actual entropy. All-zero 64-hex, a repeated pattern, or a passphrase encoded as hex would still have 256 bits of length and almost no entropy. The operator procedure is the guarantee, not the length check.

`AUTH_MIN_ENTROPY_BITS` stays **128**. It is the minimum accepted bound, not proof that a given pepper has 128 bits of entropy.

On the Web Crypto path, `entropyBits` is 256 and `entropyMeasured` is true because `getRandomValues` is a CSPRNG.

## Counters and high-water

Under the script lock, persistence order is:

1. Write `AUTH_KDF_COUNTER` and `AUTH_KDF_INITIALIZED`.
2. Append AuthEvents `kdf_advance` (reason = canonical decimal counter).
3. Persist credential or session rows.
4. Append `credential_issued` / `credential_rotated`.

Script Properties and Sheets are **not** one transaction.

- Canonical counters only (`/^[1-9][0-9]*$/` that round-trip through `Number`). Reject `01`, `1e2`, floats, hex, whitespace, negatives.
- `AUTH_KDF_INITIALIZED` must be empty/missing or the exact string `1`. Any other non-empty value (`0`, `true`, `invalid`, padded `1`) fails closed.
- Empty/missing `INITIALIZED` is first boot only when the counter property is genuinely absent (not an empty string), and there is no sheet high-water, credential, or session. An existing `AUTH_KDF_COUNTER` key, including `''`, fails closed.
- Missing counter after initialization fails closed.
- Property counter below sheet high-water fails closed.
- Malformed `kdf_advance` reasons fail closed.
- Fail closed at `Number.MAX_SAFE_INTEGER` (cannot increment).
- Partial failure after step 1 or 2 **skips** the used counter. It does not reuse it. Holes are acceptable.
- First boot is allowed only when there is no previous KDF state and no keyed outputs.

`LockService.getScriptLock().tryLock(ms)` is not reentrant in the same Apps Script execution. Nested minting reuses `scriptLockDepth` instead of calling `tryLock` again. The lock is released in `finally` after success or throw.

## Full-wipe limitation

A wipe of **both** Script Properties **and** the AuthCredentials / AuthSessions / AuthEvents sheets, while keeping the same pepper, looks like first boot and can repeat KDF counter 1. Rotate the pepper after disaster recovery. Script editors who can perform that wipe already hold the pepper.

## Pepper rotation (disaster recovery)

1. Generate a new 32-byte CSPRNG pepper (64 hex) outside Apps Script.
2. Replace `AUTH_CREDENTIAL_PEPPER` in DEV Script Properties.
3. **Do not** reset `AUTH_KDF_COUNTER` or `AUTH_KDF_INITIALIZED`. This code will not reset them automatically.
4. Existing credential hashes become unverifiable (HMAC key changed). Re-issue every staff credential.
5. Session token hashes are SHA-256 of the opaque token and are not peppered. Revoke sessions after rotation.
6. Old plaintext secrets must be treated as compromised if the old pepper leaked.

## AUTH-2 authorization gate

The router classifies every dispatched action in `auth/actionPermissions.js`. Unlisted actions are rejected. Public access is never inferred from an action-name prefix.

| Classification | Meaning |
| --- | --- |
| public | `system.health`, `system.ping`, `auth.login`, `auth.register`, `auth.forgotPassword`, `auth.resetPassword` |
| authenticated | Valid session, active user. Used where the existing service only required a known actor (product/category/customer/supplier writes, master reads). |
| permission | At least one existing catalog key from `permissionCatalog.js` |
| owner | Bootstrap/seed only: `identity.bootstrap`, `masters.bootstrap`, `products.bootstrap`, `parties.bootstrap`, `warehouse.bootstrap`, `boms.bootstrap` |
| disabled | None in AUTH-2 |

The session is the only identity source. The router overwrites `payload.actorUserId` and ignores client `role`, `roleId` (as actor role), `departmentId`, `permissions`, and `isOwner`. Target `roleId` on `users.create` is still a field of the new user and is authorized with `users.create` plus `canAssignRole`.

`identity.get` is session-only. The response is filtered from the existing permission keys; AUTH-2 does not grant extra catalog permissions so that staff can hydrate:

| Permission | Users | Roles catalog | `roleMatrix` | Bank name/account | Other settings | User audit logs |
| --- | --- | --- | --- | --- | --- | --- |
| none of the three | self only | own role | own role only | omitted | operational fields | omitted |
| `users.view` | all users | all roles (names; needed to label users) | own role only | omitted | operational fields | included |
| `roles.view` | self only | all roles | full matrix | omitted | operational fields | included |
| `settings.view` | self only | own role | own role only | included | full settings | omitted |
| Owner / Admin | full snapshot | full | full | included | full | included |

The same filter is applied to every identity snapshot response (`identity.get`, `identity.bootstrap`, `users.create` / `update`, `roles.create` / `update` / `setStatus` / `savePermissions` / `updateMatrix`, and `settings.update`), including no-change returns. Router authorization is not enough: a caller with `settings.edit` and no `settings.view` must not receive bank details or other users in the mutation response. A missing, blank, inactive, or unknown `actorUserId` on an initialized snapshot is `FORBIDDEN`; it never returns the raw snapshot. An empty uninitialized snapshot (no users, roles, or settings) may still be returned without an actor.

`settings.get` still requires `settings.view` and redacts `roleMatrix` unless the caller also has `roles.view` or `roles.permissions.manage`. `users.list` still requires `users.view` and returns only the user rows the caller may see.

## Session-only writes (existing business design)

These actions stay **session-only** because the existing services only required a known active actor. AUTH-2 did not add catalog keys or change the role matrix. Any **active** authenticated user (Owner, Admin, Supervisor, Staff, Cashier, Warehouse) may:

- create, update, and set status on products (`products.create` / `update` / `setStatus`)
- create and rename categories (`categories.create` / `categories.rename`)
- create customers and suppliers (`customers.create` / `suppliers.create`)
- list/get those records, plus `masters.get`, warehouse/category reads, `parties.get`, and `agents.list` / `agents.get` (agent get still hides unlinked agents in the service)

Image mutation, agent prices, and agent writes still use their existing permission keys. Cashier still cannot administer users, roles, or settings.

Inactive, pending, rejected, or missing users cannot keep using a previously issued session.

Initialization: anonymous HTTP bootstrap is rejected. `identity.bootstrap` remains Owner-only so tests and a signed-in Owner can seed empty DEV sheets. It cannot run twice on already-initialized data. First Owner creation is AUTH-3 and is **not** an HTTP action.

## AUTH-3 first Owner bootstrap

There is no public Owner registration and no `auth.bootstrapOwner` API. The chicken-and-egg of “HTTP requires a session, a session requires an Owner” is solved by an Apps Script **editor** function:

```javascript
bootstrapFirstOwner('Aina Rahman', 'aina@coolslurppy.my')
```

### Why this design

Anyone who can run a function in the Apps Script editor can already read `AUTH_CREDENTIAL_PEPPER` from Script Properties. That is the existing trust boundary. A public HTTP setup secret or unauthenticated registration route would be a weaker boundary.

### Operator procedure (DEV)

1. Confirm Script Properties include `ENVIRONMENT`, `SPREADSHEET_ID`, `DRIVE_ROOT_ID`, `TIMEZONE`, and `AUTH_CREDENTIAL_PEPPER` (see pepper provisioning above).
2. Run `initializeFoundation` once from the editor if AuditLogs / Idempotency / Counters do not exist.
3. Open the existing DEV Apps Script project as an editor. The editor **Run** control does not pass function arguments, so do not run `bootstrapFirstOwner(name, email)` from the dropdown.
4. Set temporary Script Properties `OWNER_BOOTSTRAP_NAME` and `OWNER_BOOTSTRAP_EMAIL`. Do not put those values in git. Run `bootstrapConfiguredOwner()`. That wrapper reads the properties and calls `bootstrapFirstOwner`. On success it deletes only those two properties. On failure it leaves them in place. Do not change `AUTH_CREDENTIAL_PEPPER`.
5. Copy the returned `secret` from the execution **result**. Do not `Logger.log` it. Do not paste it into Sheets, git, chat, or frontend code.
6. If the run fails with a message to re-issue the Owner credential, run `reissueOwnerCredential()` instead of bootstrap. Copy that new secret from the result.
7. Sign in later through AUTH-1 `auth.login` with that email and secret. AUTH-4 will hold the session token in `sessionStorage`.

### DEV demo Owner replacement

If identity is already initialized with the seeded demo Owner `aina@coolslurppy.my`, `bootstrapConfiguredOwner()` / `bootstrapFirstOwner` will return `Identity is already initialized.` Do **not** clear Users. On DEV only, run editor function `replaceDevDemoOwner()`. It finds the active demo user by that email (AUTH-3 `u-owner` or frontend-seed `u-aina`), keeps that id, updates name/email, issues a new AUTH-1 credential, and revokes demo Owner sessions. Copy the returned `secret` from the execution result. A second run refuses. Do not run this on PROD. Do not change `AUTH_CREDENTIAL_PEPPER`. If it says to re-issue, run `reissueOwnerCredential()`. If the editor result does not show the secret, run `reissueOwnerCredentialAndEmail()` on DEV instead; that emails a new AUTH-1 password to `muhammadfaizal.razak@gmail.com` and does not return the plaintext on success.

### DEV Owner credential email

On DEV only, editor function `reissueOwnerCredentialAndEmail()` finds the active Owner (`u-aina` or `u-owner`), requires that mailbox to be exactly `muhammadfaizal.razak@gmail.com`, issues a new AUTH-1 credential, revokes Owner sessions, and emails the password with `MailApp` / `createAuthMail`. Success returns `{ ok: true, email, message: "Credential email sent." }` with no secret. It does not change Owner id, role, department, or permissions. It does not change `AUTH_CREDENTIAL_PEPPER`. HTTP cannot call it.

Failure handling:

- Mail send throws or does not confirm: restore the previous credential verifier when one exists. The previous password stays valid. Retry this function after mail works.
- Mail fails and restore is impossible (no previous verifier, or restore throws): a new hash is stored and unknown. Do **not** run `replaceDevDemoOwner`. Run `reissueOwnerCredential()` and copy the secret from the editor result, or fix mail and retry `reissueOwnerCredentialAndEmail()`.
- Concurrent runs share `LockService.getScriptLock()`. A caller that cannot get the lock gets `CONFLICT` and sends no mail.
- Non-DEV, inactive Owner, non-Owner, or a different Owner email: refuse before issuance.

Do not `Logger.log` the password. Do not paste it into Sheets, git, chat, or frontend code. Sign in on the DEV site with that email and the emailed password.

### What it creates

Under the script lock, after rechecking that identity is still uninitialized:

- Department `dept-management`
- Protected Owner role `role-owner` (`legacyRole: owner`)
- Active user `u-owner` with that role
- Minimal settings (no bank details) and a full Owner permission row
- AUTH-1 credential (`hmac-sha256` secret hash). The plaintext secret is returned once to the editor caller.

Client-supplied `role`, `roleId`, `permissions`, `isOwner`, and `actorUserId` are ignored.

### Fail-closed rules

- Any existing user, role, department, settings row, user audit log, **active** credential, or **live** session → `CONFLICT`.
- Revoked leftover credentials/sessions from a previous failed attempt do not count as initialized and do not block retry.
- A second call after success → `CONFLICT`.
- Concurrent calls share `LockService.getScriptLock()`. A caller that cannot get the lock gets `CONFLICT` and writes nothing.
- Invalid name/email → `VALIDATION_ERROR` and no rows.
- Missing/invalid pepper → `INTERNAL_ERROR` before identity writes.

HTTP `doPost` / `doGet` cannot run this. `auth.bootstrapOwner`, `identity.bootstrapFirstOwner`, and `identity.reissueOwnerCredential` are unknown actions.

### Partial failure and recovery

AUTH-1 `issueCredential` is ordered, not atomic:

1. KDF counter / `AUTH_KDF_INITIALIZED` (Script Properties)
2. AuthEvents `kdf_advance`
3. AuthCredentials write
4. Session revocation (`AuthSessions` rewrite)
5. AuthEvents `credential_issued`

AUTH-3 then appends AuditLogs `identity.bootstrapFirstOwner`.

Commit point: an **active** `u-owner` credential row. Bootstrap never claims rollback after that row exists.

| Failure point | Identity | Owner credential | Retry |
| --- | --- | --- | --- |
| Name/email validation, missing pepper | unchanged (empty) | none | Fix input / pepper, run `bootstrapFirstOwner` again |
| Department, role, user, settings, or user-audit write (including persist-then-throw) | rolled back to empty | none | Run `bootstrapFirstOwner` again. No KDF counter is consumed |
| KDF generation / counter persist, or `kdf_advance` append | rolled back to empty | none | Run `bootstrapFirstOwner` again. The used KDF counter is skipped, never reused |
| AuthCredentials write throws **before** the new row is stored | rolled back to empty | none | Run `bootstrapFirstOwner` again. Counter hole is acceptable |
| AuthCredentials write completed, then session revocation, `credential_issued`, or identity audit fails | **kept** (Owner exists) | **kept** (active `hmac-sha256` row) | Do **not** re-run `bootstrapFirstOwner` (`CONFLICT`). Run `reissueOwnerCredential()` |
| Identity rollback itself throws | leftover partial identity | none | Do **not** re-run bootstrap or reissue. Clear Users, Roles, Departments, Settings, RolePermissions, and UserAuditLogs, then run `bootstrapFirstOwner` |

The identity writes and credential issuance share one `try`. Before an active `u-owner` credential exists, any failure calls `rollbackFirstOwner()`. After that credential exists, identity is never rolled back.

If rollback throws, the error says rollback did **not** finish. Bootstrap does not claim the store is empty.

Rollback never deletes unrelated credentials or sessions. It only clears the identity rows this attempt wrote (Users, Roles, Departments, Settings, RolePermissions, UserAuditLogs). AuthEvents and KDF counters are append/advance-only.

When bootstrap reports failure **and** rolls identity back, there is no active `u-owner` credential. When bootstrap reports failure **after** the credential was stored, identity and that credential stay together; the generated secret is not returned. That is not an orphan: recover with `reissueOwnerCredential()`.

`reissueOwnerCredential()` is editor-only. It calls AUTH-1 `issueCredential` for the existing `u-owner` row, returns a new secret once, revokes the previous hash and `u-owner` sessions, and does not reset KDF counters. It refuses to run when identity is empty or `u-owner` is missing/inactive/not Owner.

### Verify completion

`auth.login` with the Owner email and returned secret succeeds. `Users` contains one active Owner. `AuthCredentials` contains one **active** `hmac-sha256` row whose `secretHash` is not the plaintext secret.

### Recovery

- Lost secret after a **successful** bootstrap: run `reissueOwnerCredential()`. Do not re-run `bootstrapFirstOwner`.
- Failed bootstrap that rolled identity back: run `bootstrapFirstOwner` again.
- Failed bootstrap whose error says to re-issue: run `reissueOwnerCredential()`.
- Failed bootstrap whose error says identity rollback did not finish: do not reissue. Clear Users, Roles, Departments, Settings, RolePermissions, and UserAuditLogs from the editor, then run `bootstrapFirstOwner` again.
- Full wipe of identity sheets, auth sheets, **and** Script Property counters with the same pepper: AUTH-1 disaster recovery — rotate the pepper.

## Login abuse protection

`AuthLoginAttempts` stores SHA-256 of the normalized email, a failed-count window (15 minutes), and a cooldown (1–15 minutes, doubling after the 5th failure). Rows are pruned to 200 / 24 hours. Messages stay generic (`Email or password is incorrect.`). Plaintext email and password are not stored. Apps Script does not provide a trustworthy client IP, so throttling is per email hash only. `auth.login` holds `LockService.getScriptLock()` for the whole attempt so throttle check, credential verify, failure increment, and cooldown cannot interleave across executions. Nested auth-store writes reuse that lock (`scriptLockDepth`). A failure recorded while a cooldown is already active does not reset the counter. This is not an account lockout: a successful login after cooldown clears the row.

## AUTH-5 staff self-registration, Owner approval, and password reset

Staff register themselves. The Owner approves or rejects. The backend emails a generated AUTH-1 lookup secret. Staff do not change it on first login. They reset it themselves later.

### Public HTTP actions

| Action | Token required | Behaviour |
| --- | --- | --- |
| `auth.register` | no | Name + email (+ optional note). Always `{ received: true }` with a generic message. Creates or updates a **pending** user. Ignores client `roleId`, `status`, `actorUserId`, and permissions. Does not write Users when identity has no active Owner (protects AUTH-3 bootstrap). |
| `auth.forgotPassword` | no | Always `{ accepted: true }` with a generic message. Emails an 8-byte / 16-hex one-time code only when the account is **active** and has an active credential. |
| `auth.resetPassword` | no | Email + code. Invalid/expired/consumed codes are generic `UNAUTHORIZED`. On success, rotates the credential, revokes sessions, emails a new lookup secret, returns `{ reset: true }` with no password. |

### Owner-only HTTP actions

| Action | Behaviour |
| --- | --- |
| `users.approve` | Pending user only. Assigns an existing non-Owner role and active department from the Users/Roles/Permission Matrix. Issues an AUTH-1 credential, emails the plaintext once, then activates. Email or credential failure leaves the user pending and revokes any credential just issued. The API never returns the password. |
| `users.reject` | Pending user only. Sets `rejected` and revokes sessions/credentials. |

`users.update` cannot activate pending or rejected rows. `users.create` remains identity-only (active/inactive, no credential). Permissions stay on roles.

### Status and login

`pending`, `rejected`, `suspended`, and `inactive` cannot obtain or keep a session. `auth.login` and `resolvePrincipal` require `status === 'active'`. Duplicate active emails are rejected. Re-registering a pending email updates the name. Re-registering a rejected email reopens it as pending.

### Email

`MailApp.sendEmail` as the deploying user. Scope: `https://www.googleapis.com/auth/script.send_mail` in `appsscript.json`. Fail closed if `MailApp` is missing or `sendEmail` throws. Do not log subject or body. Do not persist plaintext passwords or reset codes in Sheets, AuthEvents, audit rows, or API responses.

The next DEV Apps Script deploy must re-authorize `script.send_mail`. This repository change does not clasp-push.

### Reset tokens

Sheet `AuthResetTokens`: hashed email, hashed `email\|code`, expiry (30 minutes), consumedAt. Previous unused tokens for the same user are consumed on a new request. Rate limit uses `AuthLoginAttempts` with a kind prefix (`register`, `reset`, `reset-confirm`).

### Residual risks

- Apps Script has no Web Crypto CSPRNG; generated secrets use the AUTH-1 pepper-keyed KDF.
- `MailApp` sends as the deploying Google account. The password or reset code appears in that account's Gmail Sent folder. Use a dedicated deployer account, not a personal Owner mailbox.
- If the new-password email fails after rotate, AUTH-5 restores the previous password verifier. The reset code is already consumed, so the staff member must request Forgot Password again, but the previous password still works. If restore itself fails, the account stays active with an undelivered secret and they must Forgot Password again.
- Timing of mail send vs skip can weakly hint whether an email is active. Response bodies stay generic.

## Residual Apps Script limits

- No Web Crypto in production GAS, so the live path is the pepper-keyed KDF.
- No atomic commit across Script Properties and Sheets.
- No live entropy source for an SP 800-90A DRBG.
- Script editors can read Script Properties.
- Execution kill after a property write can leave a skipped counter; that is fail-closed, not reuse.
