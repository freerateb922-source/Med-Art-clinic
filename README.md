# Med Art Clinic Management System • 0.13
[دليل التجربة بالعربية](TRIAL_AR.md)

Local synthetic evaluation only. Keep Zavvis as the official clinical record. Never enter real information.

Use Node.js 24 and npm on Linux, macOS or WSL. From the extracted project folder run

    npm ci
    npx playwright-core install chromium
    npm test
    npm run demo

Open http://127.0.0.1:4173 on the same computer. Enter the temporary password printed in that terminal. Choose Manager to inspect Administration or Receptionist to test the restricted view. Demo roles share a disposable password by design. Do not expose this process to a network. Stop with Ctrl+C. No ChatGPT connection needed.
The demo saves its PostgreSQL data under .data-demo, outside version control. The sample bookings belong to the Dubai date of first launch. For a fresh temporary session use node dist/server.js --demo --test-db after building. No automatic resets.
For browser checks use an isolated test process with PORT=4199, a temporary DEMO_PASSWORD and --demo --test-db. Run python tests/ui.py with Playwright installed, CHROMIUM pointing to a local executable and the same test password exported. Only capture synthetic fixtures.
See PROJECT_STATUS.md for boundaries. history.bundle in the distribution is optional. Use git clone history.bundle med-art-history to recover the local commit history.
Manager > Settings controls clinic defaults. Public PNG only, up to 2 MiB. For an existing local demo, keep .data-demo in the project working directory and back it up while stopped before upgrading. Run npm ci then npm run demo. Migration 002 applies automatically in local demo mode.
0.3 Use Patients > New patient. In Settings the manager can add mandatory registration fields. Required first and last names, mobile and birth date remain fixed. Registration searches for duplicates on submission. Use synthetic records only.

### 0.4 Calendar
Use Timeline to select the date and doctor, then + for a half-hour start or New appointment for a custom time. The booking panel suggests 15-minute starts for the selected duration. Click a booking or a list time for actions and history. Rescheduling keeps the same ID and returns the booking to Booked for reconfirmation. The center column always counts Dubai today. Non-attendance and cancellations remain visible in lists but free the grid slot. Working hours applies to the weekday of the selected date. Day off applies once. Run tests/calendar.py with the same isolated browser setup as tests/ui.py on a fresh synthetic server.

### 0.5 Administration
Sign in as the local Manager. In Administration create specialties and categories, then doctors and services. Check eligible providers explicitly. Select the calendar icon on a doctor to set hours for each weekday. Leave ranges include both dates. Adjacent days off are displayed and restored as one range. Reception has no catalog administration access. The price history uses AED and Dubai time. Use synthetic images and information only.

## 0.6 · Consent forms
Alternatively export CHROMIUM pointing to a compatible local Chromium executable before tests and startup. Use a fresh synthetic test database for the sample. Manager can add a bilingual template and assign services in Consent Forms → Templates. A sample consultation draft is included. Sign in separately as Medical Director and Consent Reviewer to preview the sample and record both approvals. Return as Manager and activate. Select MA-P-000001 and the consultation visit, complete the reference, preview, issue, download and print. Only attach synthetic fixtures when testing permanent upload. Demo identities share a temporary password. No actual clinical approvals are represented.

## 0.7 · Billing
In a synthetic local demo use Manager → Billing & Payments. Find Lara, select a visit, review agreed AED and discount, then issue once. Record a deposit, additional payments or a refund against a specific transaction. Refunds restore the amount owed. Use the printer buttons for training invoices and receipts. Do not input card details. The Accountant demo can issue, collect and print in a separate finance-only workspace. Only the Manager demo combines reception, accountant, refund and method configuration rights. Reload to reconcile changes from other users. No money moves through this software.

## 0.8 · Reports
Use Manager → Reports. Select the comprehensive workbook or an individual report. Day, month to date, year to date and inclusive Dubai date ranges are available. Changing report type clears dimension filters. For individual reports choose export columns. In Payments or Payment methods, select the collection method. Patient directory includes all registrations. New patients uses registration date and is excluded from comprehensive exports with appointment filters. Print and export on approved workstations only. Use synthetic data for evaluation.

Scheduled counts include cancellations. Attendance counts appointments with a visit. Appointment status reflects the current state. Returning visits have an earlier check-in. Procedures count starts. Booked value excludes cancelled and no-show appointments. Invoices use issue dates. Collections include deposits and use posting dates. Net collections subtract refunds. Balances include older invoices through the selected end date. Payment state uses the same cutoff. Changing time periods can legitimately yield different invoice and collection totals. Refresh before comparison because exports re-query live records.

## 0.9 · Employees and access
In the isolated demo, choose Manager → Administration → Roles & permissions. Create a role, then select Employees → Add employee. Saving without login creates a staff record only. To test sign-in, enable both employee and account, provide a unique synthetic subject like staff-test01 and assign roles. In another browser context choose Custom employee and enter that ID and the same disposable demo password. Ordinary desk access needs both daily.view and patient.view. Add further rights selectively. Finance, template review and administration have restricted workspaces. An account with no supported workspace sees a message and can sign out.

Sign out everywhere ends sessions without disabling the account. Disable login to block new sessions or deactivate the employee to block the linked account independently. Review Access history for recent changes, including affected roles and sessions. A role edit affects every member. Assignments combine permissions. The Super Administrator role and the signed-in administrator's own employee entry are protected. Never use demo accounts for real operations.

## 0.10 · Local recovery
See BACKUP_RECOVERY.md before configuring a synthetic demo. Set BACKUP_DIR outside the checkout, BACKUP_KEY and a separate CONSENT_KEY through the process environment. Use the existing consent key for any existing documents. Administrator → Backups shows status, previous checks and a manual run button when configured. Restore is intentionally offline. No backup files or keys belong in Git. This implementation is limited to PGlite.

## 0.11 · PostgreSQL concurrency
Use npm run test:postgres in an isolated local environment. See POSTGRES_TESTS.md for prerequisites, measured results, cold restore checks and limits. No external infrastructure or real data required.

### Authentication rehearsal
Run `npm run test:auth` in an isolated development environment. See DEPLOYMENT.md for prerequisites. This exercises the staging path against a disposable local issuer. Production remains disabled.

### Codespaces training shortcut
In a private Codespace with port 4173 kept private, supply the synthetic TRIAL_VERIFIER described in PROJECT_STATUS.md and run bash scripts/private-start.sh --enable once. The verifier stays under the local Git metadata directory. Never commit it. Allow the Med Art folder-open task in the trusted checkout if prompted. Open the Codespaces editor first, then use the clinic link after the task reports Ready. An existing server is left running. For the eight-hour cutoff reopen the editor or run the task by name. This does not keep GitHub awake. To disable future launches remove only the local verifier file in the corresponding med-art-<codespace name> directory under the Git directory. Synthetic data is ephemeral. Use bash tests/autostart.sh on a disposable checkout with port 4173 vacant.
