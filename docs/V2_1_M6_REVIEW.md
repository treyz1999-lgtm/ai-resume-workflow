# V2.1 M6 regression review

M6 adds tests and review evidence. The [six-file local diff](../private/m6-review.diff) compares the selected test files with origin/main at d550a17 and includes earlier V2.1 test additions. The normal Git index was left untouched.

## Recovery evidence

The [restart test](../scripts/v21-restart.test.ts) uses two separate Node processes and a real PostgreSQL container restart. At 10% remaining in a limiting window the manager held new work. After restart no check ran early. At the simulated 15-minute boundary three simultaneous polls caused exactly one usage read. With 11% remaining the manual pause still held. After manual resume, Discovery could claim a scan while exactly one of Tailoring and Bookkeeper claimed their shared lane. The other could claim after release.

The test recovered the original JD and URL without fetching again, finalized an invalid analysis as a plain-text fallback, and kept one active selection. Cancellation, prior submission, score and saved PDF fixture bytes survived. The first rehearsal reused a posting identity and correctly triggered deduplication. The passing drill uses distinct fictional postings.

To reproduce, start an empty PostgreSQL 18 Alpine container with network disabled, no published ports and a database named v21_restart_test. Use a disposable Node 24 container sharing only its network namespace and mounting the tools workspace read-only. Set DATABASE_URL and TEST_DATABASE_URL to postgresql://postgres@127.0.0.1:5432/v21_restart_test with isolated local authentication. Run Prisma migrate deploy. Run the following command with M6_PHASE=seed, restart PostgreSQL, wait for readiness and run it again in a fresh container with M6_PHASE=resume. Dispose of the test container and its test volume afterwards.

```
node_modules/.bin/vitest run --config vitest.restart.config.mts --configLoader runner --no-cache
```

## Independent review follow-up

- [Packet clarification](../src/lib/evidence-packets/storage.db.test.ts) competes with Discovery for one execution slot, uses Bookkeeper model settings, validates the cited response and reuses the saved answer on the next export.
- [Admission](../src/lib/discovery/admission.db.test.ts) checks the zero threshold with worker credentials disabled and a fetch spy that rejects network calls. The [Discovery screen](../src/app/(app)/discovery/discovery-screen.test.tsx) distinguishes measured 0% from unavailable coverage.
- [Tailoring recovery](../src/lib/tailoring/runner.db.test.ts) routes a lost connection after a reserved supervisory action to human review without repeating that action.
- The restart drill checks simultaneous wake-up. [Manager tests](../src/lib/execution/management.test.ts) cover the reserve boundaries, missing and conflicting usage readings, lane isolation and registration of a fourth test workflow.

## Verification

- [Final regression run](../private/m6-final.log) passed 2,200 tests across 279 files in 222.09 seconds with 30 skipped. Nonfatal diagnostics included a PostgreSQL concurrent query deprecation warning and jsdom navigation limitations.
- Targeted final checks passed 68 database and 23 DOM tests. These overlap the main suite. The separate worker suite passed 12 tests.
- The isolated compiler run passed 5 tests, including the 4 optional render tests skipped in the main suite. The 26 live provider and job-board tests were left off.
- TypeScript no-emit, scoped ESLint, diff whitespace checks and an offline standalone Next.js production build passed. All 14 checked guide, prompt and parity files matched origin/main. Legacy and packet modes ran in the regression suite.

## Limits

The database restart was real. Quota readings, time, AI responses and postings were simulated. This does not establish behavior during a live provider reset or a full host reboot. An interruption before an answer is saved may require repeating that unfinished call. No live queue, user database, running application or remote branch was updated. All M6 restart fixtures were removed. M7 is a separate release review and publishing requires explicit authorization.
