# CSP Apps Script foundation

Phase 1 backend for the CSP Inventory & Sales System. Backend Bible V1.1 is the roadmap. This folder does not replace it.

The React app remains the prototype. Modules other than identity still store their data in `localStorage`. Module 1 calls this backend only when `VITE_CSP_API_URL` is set.

## Shape

React will later call HTTPS `doGet` / `doPost`. Those functions enter `app/main.js`, then the router, then a service. Sheets are opened only by repositories. Drive is opened only by `storage/driveStorage.js`.

```text
doPost
  -> router
  -> system service
  -> sheet repository
  -> Google Sheet

system service
  -> drive storage
  -> private Drive folder id
```

`auth/boundary.js` plus `auth/actionPermissions.js` are the AUTH-2 server-side gate. Public actions are only `system.health`, `system.ping`, and `auth.login`. Every other dispatched action requires a valid session, an active Users-sheet principal, and an explicit ACTION_AUTHORIZATION classification. Unmapped and unknown actions fail closed. First Owner creation is the editor-only `bootstrapConfiguredOwner()` / `bootstrapFirstOwner(name, email)` path (AUTH-3). It is not a public API. See `auth/README.md`.

## DEV resources

Use the existing Apps Script project, spreadsheet, and Drive root that passed `testCspGoogleAccess`. Do not create a second project, workbook, or root. Do not rename `01_Data`, `99_System`, or `Sheet1`.

Set these Script Properties on that existing project. Keep the values out of React and out of sheet cells.

| Property | DEV value |
| --- | --- |
| ENVIRONMENT | DEV |
| SPREADSHEET_ID | `1TPmkASdzlGssGyAisklf4QkLcxWYbHHhUSxntgLha94` |
| DRIVE_ROOT_ID | `14vIYpPSNQafvMnWgSEd1EGounerNjK3S` |
| TIMEZONE | `Asia/Kuala_Lumpur` |

`14vIYpPSNQafvMnWgSEd1EGounerNjK3S` is the verified Drive root. A similar-looking id that ends in the Apps Script id is not the folder.

Auth V1 also requires operator-provisioned `AUTH_CREDENTIAL_PEPPER`: 64 hexadecimal characters from 32 CSPRNG bytes generated **outside** Apps Script. It is not a `getConfig` key. The backend never generates, logs, or auto-repairs it, and pepper rotation does not reset KDF counters. See `auth/README.md`. Do not put the value in this README, in git, in sheet cells, or in Cursor chat.

## Foundation sheets

`initializeFoundation()` creates only:

- `AuditLogs` — append only
- `Idempotency` — one stored response per key
- `Counters` — locked integer allocation for later document numbers

`Sheet1` stays in place. Phase 4 folders such as `ProductImages` are not created. `system.health` only reads.

## API

`doGet` returns `system.health`.

`doPost` accepts:

```json
{ "v": 1, "requestId": "...", "action": "system.ping", "payload": {}, "sessionToken": "" }
```

AUTH-1 adds `auth.login`, `auth.logout`, and `auth.session`. Put the opaque session token on the envelope as `sessionToken`, never in logs or Sheets. `auth.login` payload is `{ "email", "password" }`. Failures return the same generic `UNAUTHORIZED` message. Do not send `idempotencyKey` on `auth.*` actions; the backend ignores it so the raw token is not stored.

Optional `idempotencyKey` replays a stored success. A different action with the same key returns `DUPLICATE_REQUEST`. Module 13 adds `sales.list`, `sales.get`, `sales.create`, `sales.createWholesale`, `sales.void`, `sales.recordPayment`, `quotations.*`, `deliveries.*`, and `documents.recordPrint`. Create, wholesale, void, customer payment, and quotation convert require an idempotency key and post through the inventory ledger. Agent sales remain out of this module. Module 14 adds `salesReturns.list`, `salesReturns.get`, `salesReturns.save`, `salesReturns.update`, `salesReturns.confirm`, `salesReturns.cancel`, `returnSources.*`, and `returnReasons.*`. Confirm requires an idempotency key and posts good stock in, skip-inventory repack grams into production balance, and skip-inventory waste. Agent sales and agent warehouses are rejected. Module 15 adds `salesImport.list`, `salesImport.get`, `salesImport.createAccount`, `salesImport.createBatch`, `salesImport.ingestPicking`, `salesImport.ingestAwb`, `salesImport.acknowledge`, `salesImport.spotCheck`, mapping CRUD, and `salesImport.confirm`. The browser sends `fileName`, `fileHash`, and PDF text items. The backend re-parses those items. Confirm requires an idempotency key and posts through the same `sales.create` path onto `wh-main`. Duplicate `{PLATFORM}:{account}:{externalOrderId}` references do not double-post. Missing AWB and spot-check keys do not block confirm. Module 16 adds `dispatch.list`, `dispatch.get`, `vehicles.create`, `vehicles.update`, `vehicles.setActive`, `dispatch.create`, `dispatch.update`, `dispatch.confirm`, `dispatch.void`, `dispatch.createInspectionGroup`, and `dispatch.release`. Vehicle writes use `settings.edit`. Dispatch create/confirm use `sales.delivery.create`; update uses create or edit; void and inspection groups use `sales.delivery.edit`. Confirm, void, inspection-group create, and release require an idempotency key. Confirm snapshots the vehicle and lines and does not post inventory. Dispatch has no document series. Inspection groups use `IG-` with 4 digits. Module 17 adds `halal.list`, `halal.saveManufacturer`, `halal.saveCompliance`, `tasks.list`, task category CRUD, task create/update/deactivate, `tasks.start`, `tasks.attachPhoto`, `tasks.complete`, `expenses.list`, and `expenses.create`. Halal certificates upload to Drive folder `HalalCertificates`; task photos upload to `TaskPhotos`. Complete requires an idempotency key. `expenses.create` requires `expenses.manage` even though the current frontend does not check that key. Ops writes do not post inventory. Module 18 adds `dashboard.get`, `reports.sales`, `reports.purchases`, `reports.inventory`, `reports.profit`, `reports.manufacturing`, `pjkm.511`, `pjkm.911`, `pjkm.1011`, `bmr.list`, and `bmr.get`. These are locked reads. They do not post inventory. Date presets are `7d` / `30d` / `90d` / `custom`. The client sends `today` so the prototype calendar date `2026-09-10` matches. PJKM uses `receiving.view`. BMR uses `manufacturing.history.view`. Print stays in the browser.

Module 1 adds `identity.get`, `identity.bootstrap`, `settings.get`, `settings.update`, `users.list`, `users.create`, `users.update`, `roles.create`, `roles.update`, `roles.setStatus`, `roles.savePermissions`, and `roles.updateMatrix`. Module 8 adds `openingBalances.list`, `openingBalances.get`, `openingBalances.save`, `openingBalances.update`, and `openingBalances.confirm`. Confirm requires an idempotency key and posts opening stock once through the inventory ledger. Module 9 adds `purchases.list`, `purchases.get`, `purchases.create`, `purchases.receive`, `purchases.recordPayment`, and `purchaseReturns.create`. Receive, create-with-receive, supplier payment, and purchase return require an idempotency key and post through the inventory ledger. These actions use the existing router, sheet repository, audit log, and Drive root. `actorUserId` is the prototype user switcher already stored in the UI. It is not a login session. `users.switch` and `settings.resetDemo` stay in the browser.

Success and failure use `ok`, `data`, `error`, and `meta`. Clients do not receive stack traces, property values, or Drive URLs.

## Deployment

This repository is the source. Project head is updated when the Deploy DEV GitHub Action runs.

`.github/workflows/deploy-dev.yml` checks out this repo, confirms script id `1mkRzptY0mzHnzOFB8TA6AGIZyv6q2gJq-QdKPBWtV91oq5okHWVpY4Jj`, runs `npx --yes @google/clasp@3.4.1 push --force` from `apps-script/`, creates an Apps Script version whose description contains the Git commit SHA, and creates or redeploys the one DEV web app. `--force` is required because a non-interactive runner would otherwise skip the whole push when `appsscript.json` is part of the change. The job does not run `clasp create` and does not open a new Apps Script project. Production deployment is not part of this workflow.

Phase 1 foundation was push-only. Its README said not to deploy a web app in Phase 1. One controlled DEV web-app deployment on this existing project is now allowed for UI and Sheet/Drive UAT. `clasp push` updates project head and does not publish `/exec`. The Git commit SHA is not the Apps Script version number. The stable `/exec` is the deployment id in the GitHub Environment `dev` variable `CSP_DEV_WEBAPP_DEPLOYMENT_ID`. That variable is not a secret. The first run creates it. Later runs redeploy that same id. If a deployment already exists and the variable is empty, the job fails closed.

The job uses GitHub Environment `dev` and secret `CSP_DEV_CLASP_CREDENTIALS`. That secret is the clasp authorized-user JSON. It is written to `~/.clasprc.json` for the job and deleted afterward. Do not commit it, print it, or paste it into Cursor. Publishing requires the existing clasp credential to include `script.projects`, `script.deployments`, and `script.webapp.deploy`. Those scopes are not added to the Apps Script runtime manifest.

The Action does not set Script Properties and does not run `initializeFoundation`.

`apps-script/.claspignore` keeps Node tests, markdown, and credential files out of the push. Apps Script source and `appsscript.json` stay included.

After a successful Action run, set the four Script Properties if they are not set, then run `initializeFoundation` once from the Apps Script editor. Leave `TEMPORARY_CspAccessTest` in the Apps Script project until `system.health` reports `foundationReady: true`. Delete that temporary file after that check. After the first web-app deployment, store the printed deployment id in `CSP_DEV_WEBAPP_DEPLOYMENT_ID` before the next run.

First Owner (AUTH-3): after pepper is installed and foundation is ready, set Script Properties `OWNER_BOOTSTRAP_NAME` and `OWNER_BOOTSTRAP_EMAIL`, then run `bootstrapConfiguredOwner()` from the editor. The editor Run control does not pass arguments to `bootstrapFirstOwner(name, email)`. Copy the returned secret from the execution result. If identity is already initialized with the seeded demo Owner, run `replaceDevDemoOwner()` on DEV instead of clearing Users. That recovery finds `aina@coolslurppy.my` by email and keeps the existing Owner id. If a run stores a credential but does not return a secret, do not re-run bootstrap; run `reissueOwnerCredential()` instead. If the editor result does not show that secret, run `reissueOwnerCredentialAndEmail()` on DEV to email a new password to the verified Owner mailbox. If it says identity rollback did not finish, clear the identity sheets first, then run bootstrap again. There is no public registration URL.

DEV demo/UAT cleanup: after a Google Drive copy of workbook `1TPmkASdzlGssGyAisklf4QkLcxWYbHHhUSxntgLha94` is confirmed and the Owner has approved the deletion manifest, run `cleanupDevDemoData()` from the Apps Script editor. It is not a web-app action. It does not touch Google Drive, Auth sheets, Settings, or schema. Do not run it on Production. Do not deploy this function without separate Owner authorization. Browser `resetDemo()` is not a database cleanup method.

The web app executes as the deploying account. DEV access is anonymous so the existing Vite adapter can call `/exec`. The script still opens the private spreadsheet and Drive root. Shared-link access to those files is not the security model.

## Tests

`npm run test:backend` exercises the foundation, Modules 1–18, and opening balance confirm rules with in-memory Sheet and Drive doubles. It does not touch Google.

Phase 2 is temporary CSP UAT access. It depends on this source being present in the existing Apps Script project, the four Script Properties being set, and `initializeFoundation` having been run.
