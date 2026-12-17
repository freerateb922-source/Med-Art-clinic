# Med Art Clinic · PostgreSQL verification
17 December 2026 · Release 0.11 · Synthetic data only

Three independent runs passed. Each started an empty PostgreSQL 17.10 server on loopback, using Node 24.24.0 and the application transaction adapter. A separate migration owner initialized the schema. The runtime principal could not create a table. Two concurrent migration starters produced one set of ten migrations.

## Concurrent requests
Eight distinct synthetic employee IDs and eight distinct PostgreSQL backend processes entered each race. The test waits for all eight connections before releasing them. Each run covered registration, doctor overlap, patient overlap across doctors, rescheduling one booking, check-in, issuing an invoice, collecting a payment and posting a refund.

Each of the eight races accepted one change. Registration returned seven duplicate warnings. The other races returned seven conflicts each. A deliberately interrupted transaction left no test audit row. Final checks found one arrival and one visit for appointment 7, one invoice, one collection and one refund. The report reconciled AED 300.00 invoiced, AED 199.99 collected, AED 0.01 refunded, AED 199.98 net and AED 100.02 due.

## Mixed workload
Each employee performed 125 operations sequentially alongside seven other workers. The 1,000 operations included 200 bookings, 200 report previews, 200 billing reads and 400 daily board reads. The 64 earlier race requests were timed separately and excluded from these percentiles.

| Run | Operations passed | Elapsed | Median | 95th percentile | Final appointments |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,000 | 1.377 s | 6.16 ms | 32.02 ms | 216 |
| 2 | 1,000 | 1.358 s | 6.48 ms | 28.92 ms | 216 |
| 3 | 1,000 | 1.889 s | 8.57 ms | 43.16 ms | 216 |

Timings cover the service transaction, pool wait and permission lookup. This is a short local test with a small dataset. Browser rendering, HTTP, identity-provider authentication, remote network latency and prolonged load were outside its scope. No production capacity estimate follows from these numbers.

## Recovery
After each run the harness stopped the server cleanly, encrypted a compressed physical copy, authenticated and decrypted it into a new directory and started the recovered cluster. SHA-256 over ordered public table records and sequence readings matched the original for all 41 tables and 21 sequences in all three runs. Empty fixture tables are included. The test key exists only during the drill. Live backup, key escrow, point-in-time recovery, infrastructure failure and an approved external deployment remain untested.

## Reproduce
Use a disposable Linux environment with PostgreSQL 17 tools, Bash, OpenSSL, tar, Node and npm. Run as a non-root user with DATABASE_URL unset and NODE_ENV outside production. Run npm ci and then npm run test:postgres. Set PG_BINDIR to the directory containing initdb, pg_ctl and postgres if pg_config is unavailable. The test creates a private temporary cluster, uses randomized credentials, and removes only its own temporary directory on exit. Do not use the test grants or fixture scripts to provision staging or production.
