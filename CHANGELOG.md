0.1 Initial reception foundation with brand assets, local demo authentication, PostgreSQL migrations, dashboards and atomic arrival tracking.
0.2 Added settings.manage, persistent branding and clinic preferences, revision conflict checks and audit events.
0.3 Registration, duplicate review, required field configuration, role-aware profiles and visit history.
0.4 Added calendar, scheduling, audited status changes, appointment conflicts and working hours.
0.5 Administrative catalog, photo uploads, doctor schedules, leave ranges, price history and booking price preservation.

## 0.6
Added bilingual consent review, version control, A4 PDF generation, visit archive and encrypted attachments. Migration 006 and local-only fixtures included.

## 0.7
Added visit invoicing, payment methods, deposits, collection and refund entries, receipts and balances. Migration 007 preserves prior visits and adds no historical invoices.

## 0.8
Added reports, genuine XLSX export with scoped columns, current status filters, end-date balances and an export log. Migration 008 adds permission definitions and indexes.

## 0.9
Added employee registration, account activation, role editing and assignment, forced sign-out, restricted workspace selection and access history. Migration 009 preserves existing accounts and grants.

## 0.10
Added opt-in encrypted local backups, automatic isolated verification, administrative monitoring, offline recovery and a synthetic pre-upgrade test. Migration 010 adds access controls and run history.

## 0.11
Serialized PostgreSQL migration startup, moved schema creation to migration mode, extracted the check-in transaction and added isolated concurrent PostgreSQL tests with a cold recovery comparison.
0.12 Enforce signed fresh MFA claims, rotate sessions, add bilingual login guidance and exercise HTTPS authentication on disposable PostgreSQL.
0.13 Added end-to-end reception and billing checks, cross-tab logout, portable build assets and an Arabic trial guide.
Added temporary Codespaces trial mode with in-memory records and a dedicated origin test.
Added a separate short-lived synthetic guest manager trial.
Prepared a separate free Render blueprint for synthetic review. Production remains disabled.

## 18 Dec · Codespaces
Separate synthetic session on 4176 with an external verifier, bilingual sign-in errors, and cookie parsing with optional whitespace. Existing 4173 remains supported.

- Added opt-in private trial startup on VS Code folder open with a launch lock, readiness check and synthetic-only guards.
