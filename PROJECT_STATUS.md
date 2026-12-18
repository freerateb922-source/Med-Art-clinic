# 17 December 2026 · Foundation in progress
1. Database baseline, permissions and synthetic fixtures committed.
2. Session and API milestone committed. Local authentication tested. Staging OIDC adapter unverified.
3. Bilingual dashboard, profile branding, live daily counts, check-in, patient directory filter, doctor bookings and audit viewer tested locally. Disabled navigation items are future modules.
Next gate is a clinic-controlled private repository and a disposable Keycloak integration test with required ACR 2 mapped exclusively to MFA. Verify rejection of weaker tokens, revocation, role and field boundaries. Then build patient registration and normalized duplicate detection with explicit review before insertion.
Outstanding: real user provisioning, scalable pagination, per-record access events, schedule and conflict management, consent, billing, XLSX, administration, operations, backups, security review and UAE launch approval. No production environment. The first board query needs both patient.view and daily.view. Roles without these grants have no workspace yet.

## 0.2 · Clinic settings
Transparent logo rendering, admin branding, clinic details, palette, bilingual dashboard text, fresh-device defaults, refresh rate and daily card ordering are saved in migration 002. Synthetic manager has settings.manage via Super Administrator. Reception has personal preferences only. Verify production account mapping separately. Seven API test entries passed including parent suite. Chromium verified PNG upload, reload, restore, and dashboard checks. Next extend settings with staff authorization and registration field rules. Scheduling, pricing, forms and finance are still pending.

## 0.3 · Registration and patient profiles
Private GitHub repository connected. Migration 003 adds registration details, mandatory field settings, patient-reported intake and document matching. Reception can create patients, review shared phones and reopen existing IDs. Patient records show overview, visits, appointments, procedures and follow-ups. Tested locally with synthetic data only. All 9 Node test entries passed. Chromium confirmed repeat registration opened the same record.
Next implement appointment creation and rescheduling with provider availability, conflict prevention and immutable status history. Pending patient features include corrections, exception resolution for identical names and birth dates, pagination, intake verification, documents, payments, consents and full activity history. No production launch. Keycloak integration testing remains outstanding.

## 0.4 · Reception calendar
Timeline is available from navigation, appointment times and patient profiles. Day grid, week and month summaries, filters, new visits, follow-up flag, rescheduling, confirmation, cancellation, check-in, manual no-show, procedure tracking, audit history, weekly shift and individual day-off controls are implemented. Only the manager demo account has override, schedule and procedure permissions. Tests used synthetic PGlite records. Review on external PostgreSQL with concurrent independent connections before real use.
Limitations include one shift per weekday per doctor, individual leave dates, a single branch, and no room allocation. Existing demo data receives 09:00–18:00 every day and all doctor/service pairs. The rules only apply to synthetic data. In staging, eligible pairs and shifts must be configured before bookings. No medical protocol or approval is implied by administrative procedure states.
Next implement doctor and service administration, vacation ranges and eligible service assignment. Remaining launch gates include identity provider, access review, storage, independent testing, recovery and authorization.

## 0.5 · Doctor and service administration
Manager can create, edit, deactivate and reactivate doctors, specialties, service categories and bilingual services. The doctor calendar shortcut opens weekly hours for that doctor. Single-branch leave ranges use existing date exceptions. Updating the clinic catalog requires its current revision. Booking price snapshots survive rescheduling unless the service changes. Manager test account has separate price and catalog grants. Local synthetic tests only.
Limitations: one primary specialty and one weekly shift per weekday per doctor. Existing open bookings must be resolved before disabling a linked service or clinician. New doctors require explicit service assignments and shifts. The legacy Doctors workspace lists today's bookings only. Administration lists all records. Price snapshots are operational defaults, not finalized invoices. No live data or production rollout.
Next: consent template drafts, approved bilingual versions, service assignments, immutable issuance, print and restricted signed-file storage. External PostgreSQL concurrency, identity and production readiness checks still pending.

## 0.6 · Consent forms
Implemented versioned bilingual text and custom text fields, service links, two separate approvals, printable previews, activation and retirement, visit-based issue, patient record access and protected scan storage. Verified 13 Node tests and a separate Chromium workflow with synthetic fixtures. No clinical content approved. Files currently reside in encrypted database fields. No malware scanning, scan correction workflow, signature validation or production deployment. Validate large print layouts, concurrency, permissions, storage isolation and recovery before launch.
Next implement invoice line snapshots, deposits, partial payments, refunds and outstanding balance tests in AED minor units with separate permissions.

## 0.7 · Billing and payments
Implemented one service invoice per existing visit, agreed price and fixed discount, exact fils, deposits after invoicing, partial and full payments, bounded refunds, derived balances, bilingual UI, print actions, method management and access tests. Manager demo has explicit additional grants. Accountants see billing without the patient directory. Local synthetic tests only.
Known limits include a single charge per visit, no pre-visit deposits, no credit notes or invoice correction flow, no tax logic, no payment gateway and no physical print verification. A refund reopens the receivable. The list loads all visits and transactions for authorized staff at a single clinic. Introduce server pagination and branch scoping before scaling. Validate parallel writes on external PostgreSQL and complete security and accounting review before production.
Next implement date-filtered reporting and permission-aware XLSX exports with reconciled financial totals.

## 0.8 · Reports and Excel
Implemented English and Arabic report controls, permission-scoped previews, individual column selection, single-clinic operational and financial exports, appointment and visit IDs, method and payment state filters, XLSX styles and export logs. Manager synthetic comprehensive test covers 17 sheets. Node suite passed 16 tests. Browser download and filtered export tested. Checked workbook structure and cached amounts independently and rendered the sample in LibreOffice. Desktop Microsoft Excel remains untested.
Limits include English workbook labels, current appointment status, year ranges up to 366 inclusive days, in-memory export up to 10,000 source candidates per query and 25,000 output rows. Historical invoices count toward the candidate cap. Introduce database aggregation and streaming before higher volumes. No production authorization.
Next implement employee and account management with granular role assignment, revocation, session invalidation and audit tests. External identity, MFA, recovery drills and compliance review are outstanding.

## 0.9 · Employee accounts and roles
Implemented optional one-to-one accounts, editable staff names and job titles, separate employment and login flags, custom roles, multiple assignments, permission preview and access history. Staff and grant changes terminate affected sessions. Front desk demo login, deactivation, conflict rejection, protected accounts and cashier transaction preservation tested on synthetic PGlite. 18 Node tests passed plus a Chromium onboarding and revocation workflow.
Limits include shared demo authentication, manual binding to an external verified OIDC subject in staging, protected root provisioning outside the UI, no identity invitations or recovery UI, no provider-wide logout, latest 100 access changes displayed and no branch scoping. Some permissions require companion grants. Empty or future roles do not provide a working operational workspace. Administrative permission changes require a clinic-approved policy before use.
Next implement backup monitoring and isolated restore tests for both the database and encrypted documents. Agree retention, recovery targets, key custody and storage location with the clinic before production. External PostgreSQL concurrency, MFA and compliance sign-off remain pending.

## 0.10 · Synthetic backup and recovery
Implemented opt-in local PGlite snapshots, authenticated encryption, automatic and manual verification, backup status and restore into new directories. Verified a synthetic 009 → 010 upgrade and a local disk restore with an issued PDF, upload fixture, invoice, three transactions and cleared sessions. No live data used. Manual and automatic runs were both observed.
Limitations include local memory use, temporary transaction pauses, no external alerts or offsite copies, no automatic key rotation or expiry, and no production PostgreSQL recovery or PITR testing. Approval of infrastructure, retention and objectives is pending.
Next run an isolated external PostgreSQL staging rehearsal with synthetic records, migration rollback, concurrent writes and restore reconciliation. Review backup operator permissions and clinical compliance independently before live use.

## 0.11 · Independent PostgreSQL
Added migration serialization and removed schema creation from normal PostgreSQL startup. Shared the live check-in transaction with the test harness. Three independent PostgreSQL 17.10 runs passed with eight employees per run, 3,000 mixed operations in total and separate race checks. Cold restore matched public table rows and sequence values. See POSTGRES_TESTS.md.
Limits include local service-layer execution with synthetic records, no external OIDC flow or HTTPS browser load testing, and no online PostgreSQL backup deployment. Production remains blocked.
Next test the complete HTTP authentication and authorization path against an isolated identity provider with synthetic logins, MFA enforcement, session expiry and denied access. Review scope and cost before any hosted staging decision.

## 0.12 · Authentication rehearsal
Passed local HTTPS browser login with password and TOTP against a disposable issuer and PostgreSQL 17.10. Nine invalid identity cases and a disabled account were rejected. Tested session rotation, expiry, logout and reception restrictions. Screenshots use synthetic staging. No real tenant, paid infrastructure, patient data or production authorization.
Next run end-to-end reception workflows across desktop and tablet sizes in both languages and themes. Verify stale tabs after logout and staff deactivation. External provider and independent security review remain outstanding.

## 0.13 · 18 December 2026
The synthetic reception-to-settlement browser journey and 20 regression tests passed. Added cross-tab logout, session change reload, portable asset copying and TRIAL_AR.md. Local demo persists synthetic records and uses shared temporary credentials. No remote deployment. Next agree on isolated staging access, hosting location and cost, then configure staff identity, encrypted storage, recovery and clinic UAT before any live-data decision.

Private Codespaces trial launcher prepared for synthetic use. Local request harness passed with simulated forwarded hostname. Actual provision, billing quota, private port check and remote browser sign-in require account access. See TRIAL_AR.md.

Trial proxy fix. Accept a translated local Origin only for private trial POSTs with same-origin Fetch Metadata and the application header. Optional node trial-bridge.mjs provides a second private port 4174 for an existing in-memory trial on 4173. Keep both private. Verify /trial-check before using the bridge. Local login, cookie, dashboard and negative origin tests passed.

Guest evaluation. Separate manager-only synthetic process with in-memory PGlite, independent session store and random password. Exits within four hours, earlier on Codespace shutdown. No real records. Run node tests/guest.mjs after building. Keep owner ports private. Only port 4175 may be shared after specific approval.

Render trial preparation. Free-only Docker blueprint, no automatic deploy, generated GUEST_PASSWORD, guest manager role and in-memory synthetic records. Tests passed using a simulated Render origin, node tests/guest.mjs --render. Actual Docker build and provider verification pending. For launch use separate approved infrastructure and a new empty database, migrate schema only, provision authorized staff and approved configuration separately. Never migrate demo records, files, credentials, sessions or logs.

## 18 Dec · Private Codespaces sign-in
Use a separate clean checkout on private port 4176 for an isolated, eight-hour synthetic trial while leaving 4173 intact. Run npm run build and node tests/private.mjs before launch. Set PORT=4176 and TRIAL_VERIFIER (random 16-byte hex salt, colon, hex scrypt of a fresh high-entropy temporary password with that salt string, N=32768 r=8 p=1 dkLen=32) for node dist/server.js --demo --test-db --private-trial. Never commit credentials. Stopping the process discards its data. Local login and board tests passed. Next verify the forwarded browser session and full journey. No production approval.

The existing private 4173 port can also run the verifier-based trial if vacant. Use node tests/private.mjs --default-port before starting. No additional port needs to be exposed.

## Private trial on workspace open
The VS Code folder-open task starts port 4173 only in a Codespace explicitly enrolled with a local verifier. It preserves an existing trial and never changes forwarding or sleep settings. Local launch and duplicate checks are in tests/autostart.sh. Next verify the automatic task after a real workspace reopen. Temporary synthetic state still resets at shutdown.
