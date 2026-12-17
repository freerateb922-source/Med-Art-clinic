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
