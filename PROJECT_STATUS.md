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
