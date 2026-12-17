# V2.1 M5 review | Queue visibility and failure recovery

Local implementation pending approval. No release, live migration or edits to writing guides.

## What changed

- Discovery, Tailoring and Bookkeeper read the manager's stored usage status. The hold panel shows remaining usage, reset estimate and next check when known. It requests sign-in when authorization expires. Viewing status does not make a model call.
- Queue labels distinguish manual pauses, scheduled windows, usage and connection waits, retries, resumption, completion and failures. Active work may finish after a manual pause. Manual posting intake remains separate from paused scheduled Discovery.
- Tailoring retains the selection reason and displays manager conflict states, the question and validated resolution across revisions. The worker payload stays internal.
- Transient disconnects receive up to 2 automatic retries per workflow item after 15 and 60 seconds. Deadlines and counts are persisted. These delays are implementation choices. Scheduling, manual pauses, quota and worker availability can delay execution further. Manual retry renews the disconnect allowance. Quota waits use the separate 15-minute check.
- An oversized posting receives an explicit diagnostic and the scan continues. Invalid previews retain the M3 plain-text path. Credential failures request reconnection. Unclassified provider errors, unsupported evidence and invalid documents do not qualify for a transport retry. The manager retains its separate limit of one conflict decision.
- Model replacement preserves the original evidence and the maximum 3 fit and 2 editorial corrections. A packet call interrupted by a disconnect does not use a validation attempt.

## Local evidence

[Selected 11-file diff](../private/m5-review.diff) compares representative files against origin/main and includes earlier local changes. It is a local review aid. See [status rules](../src/lib/execution/status.ts), [hold panel](../src/components/workflow-hold.tsx), [migration](../prisma/migrations/20261216000400_connection_recovery/migration.sql), [scan scheduler](../src/lib/discovery/scheduler.ts), [tailoring runner](../src/lib/tailoring/runner.ts) and [packet preparation](../src/lib/evidence-packets/preparation.ts).

Independent review identified four gaps. The implementation now isolates context overflow, distinguishes permanent provider failures, retains visible selection and conflict history and prevents model changes from resetting correction budgets.

Final isolated run passed 386 tests across database (127), Node (216), DOM (31) and worker (12) suites. Four optional rendering tests were skipped. TypeScript no-emit, scoped ESLint and tracked diff whitespace checks passed.

Regression examples include [retry boundaries](../src/lib/execution/status.test.ts), [scan isolation](../src/lib/discovery/scheduler.db.test.ts), [resume and correction budgets](../src/lib/tailoring/runner.db.test.ts), [packet recovery](../src/lib/evidence-packets/preparation.db.test.ts) and [queue display](../src/app/(app)/tailoring/tailoring-screen.test.tsx).

## Remaining verification

These are fixture and test-database results. The running app has not been updated. Real Docker restart exercises, broader regression and release checks are scheduled for M6 and M7. A disconnect before a result was durably saved can require repeating that unfinished call. Publication requires separate authorization.
