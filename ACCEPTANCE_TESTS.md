1–5 pending registration, duplicate review, returning ID and visit history tests.
6–7 check-in and count/filter smoke tests only. Test all state transitions later.
8 doctor bookings displayed. Working hours and conflict checks pending.
9–11 bilingual consent and immutable upload/version tests pending.
12–15 payments, invoice preservation and native Excel tests pending.
16 guest rejection, role-restricted audit, CSRF and logout tested. Exports pending.
17 deactivation retention pending.
18 PostgreSQL baseline reapplied with synthetic row retained. Upgrade across schema versions pending.
19 full restore pending.
20 light and dark desktop geometry checked. Full parity regression pending.
21 future modules disabled. No claim of operational completeness.
22 local demo runs independently of ChatGPT.
0.3 Demo checks 1–5 cover registration, duplicate review, stable ID and synthetic historical snapshots. Two-visit test inserts its second booking directly into an isolated test database. Booking UI is pending.
0.4 Synthetic API checks include conflicting writers, start bounds, patient collision, authorized override, appointment revisions, leave, status permissions and historical records. Browser checks cover day/week/month switching, RTL, follow-up, confirmation, same-patient rescheduling, history and cancellation. Multi-connection external PostgreSQL testing still pending.
0.5 Tested manager versus reception authorization, duplicate prevention, stale revisions, exact minor units, two-day leave and restore, conflicts, deactivation, and check-in after price changes. Browser tested doctor creation with a synthetic image, service price editing, leave and direct hours navigation.

For tests 9–11 use tests/consent.py with the same isolated test server setup as tests/ui.py. It checks both sample previews, approvals, activation, patient preview, issuance and exact PNG fixture retrieval. Inspect the synthetic PDF on A4. Node tests cover historical bytes, invalid linkage, access and overwrite rejection. Physical printing and signed clinical document acceptance remain pending.

0.7 tests 12, 13 and 16 run in test.mjs. Check integer fils, duplicate attempts, overpayment and excess refunds, inactive methods, historical invoice preservation, restricted access and accountant separation. Run tests/billing.py against a fresh disposable server on port 4199 as for consent. The browser checks English and Arabic, transaction amounts, invoice and receipt print content via a print hook and restricted accountant controls. Physical output remains untested.

0.8 checks 14–16 partially. Run tests/reports.py with a fresh isolated demo on port 4199 and exported CHROMIUM and DEMO_PASSWORD. It issues an invoice, posts deposits, payment and refund, tests net cash, saves a comprehensive workbook and a card-only selection with the employee excluded, then checks Arabic filters and accountant restrictions. Open in desktop Excel and verify no repair prompt, print layout, subtotals after filtering, fonts and date formats before sign-off.

0.9 tests 16 and 17 cover denied writes, session invalidation on role changes, explicit sign-out, deactivation, protection from concurrent saves, immutable identity and audit history, limited delegation and preservation of issuer and cashier IDs. Run tests/staff.py on a fresh synthetic server with PORT=4199, CHROMIUM and DEMO_PASSWORD exported as for the other browser checks. Confirm updates terminate access in a second browser context. Test OIDC login, token assurance, revocation races and account recovery separately in isolated staging.

Tests 18–19 cover local schema migration and recovery using tests/upgrade.mjs and tests/recovery.sh. Verify wrong-key, altered archive and existing destination rejection. Check the recovered signed-upload fixture, PDF, session purge, invoice and net payments after reopening on disk. External PostgreSQL, physical disaster recovery, remote notifications and point-in-time restoration remain open.

Run npm run test:postgres for concurrent service transactions, role separation, migration startup races, financial reconciliation, rollback and a clean shutdown restore. Results and limitations are recorded in POSTGRES_TESTS.md.

### 0.12 · Authentication and permission boundaries
npm run test:auth checks signed synthetic OIDC login through TLS and a restricted reception dashboard. Reject wrong state, nonce, audience, signature, expired token, stale login, insufficient assurance, missing OTP, unassigned subject and disabled account. Check callback replay, cookie attributes, old sessions after rotation, unauthorized financial access, origin and CSRF checks, logout and server expiry by aging session timestamps. External provider and physical device testing remain open.

### 0.13 · Reception through settlement
Run `CHROMIUM=/path/to/chromium npm run test:journey` with Python Playwright and free loopback port 4293. This starts a fresh in-memory demo and extends one synthetic doctor's shift to midnight. Run before 23:30 Dubai time to allow a 30-minute visit. Tests cover repeat registration, appointment confirmation, arrival, restricted role controls, manager procedure tracking, invoice and exact settlement after reload, shared-tab logout and employee deactivation on polling. The 16 layout cases compare shell dimensions and tablet drawer access in Chromium, across four viewport sizes, both locales and both themes. No real device or payment gateway was used.
