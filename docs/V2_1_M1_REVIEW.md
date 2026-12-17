# V2.1 M1 review • 16 December 2026

Local coordinator implementation against public baseline d550a17. Uncommitted and unpublished. No changes to the live app, existing tailoring guides, packet contents or schema.

## Operational behavior

- Dispatch accepts an abort signal and a unit of work. The existing FIFO gate grants one local semantic slot and releases it on completion or failure. All server Codex adapters share the manager, including adapters created before server initialization.
- Admission reads subscription metadata before inference. At 11% remaining it can proceed. At 10% or below on either shared Codex window it stops. An explicit provider quota failure also stops subsequent calls. No API billing fallback. Missing, malformed and partial readings block inference with a distinct unknown status in storage.
- The manager stores numeric usage, limiting window, reason, check time and reset estimate in the existing Setting table. A transaction advisory lock serializes the checker. The worker checks local due state every 15 seconds, including after restart. A held account is eligible for another metadata request after 15 minutes. No model tokens are used to poll. Settings refreshes reuse held readings. The provider reset timestamp alone never clears a hold.
- One subscription per installation. An explicit sign-out clears obsolete window requirements while retaining an active quota deadline. After a plan change that permanently removes a window, sign out and reconnect. Dedicated workers would currently share writable authentication and execution volumes, with a process-local execution gate. Additional workers need isolated scratch storage, coordinated authentication, durable slot claims and capacity tests. Concurrency remains at one.

## Contracts for later integration

- Workflow registration exposes ready work, checkpoint, dependencies, resource, state and outcome. Candidate filtering permits backend work during quota holds. Durable workflow claims, dependency handoffs and recovery are M2.
- An unresolved agent disagreement can request one reasoning attempt. Pass checkpoint, permitted actions, findings and references. A strict response contains a rationale and one allowed action to clarify, rephrase or request review. Revalidate against current state under lock. Persisting decisions, replay protection and executing conflict actions remain pending. No live manager inference in M1.
- A finalized eligible complete posting and enabled minimum yield a deterministic queue decision. A fallback counts as zero only for the comparison. M3 owns settings, deduplication and insertion.

## Verification

Run in the isolated tools container from /app with node_modules/.bin on PATH and the isolated test database available.

| Command | Result |
| --- | --- |
| vitest run --project node src/lib/execution | 59 passed |
| vitest run --project db src/lib/execution/management.db.test.ts | 1 passed |
| vitest run --config vitest.worker.config.mts | 12 passed |
| tsc --noEmit | Passed |
| ESLint on changed TypeScript files | Passed |

The database fixture writes a reserve hold, closes the pool, creates three managers against a new pool, advances a controlled clock and verifies a single provider read. Tests use simulated provider responses. A live quota exhaustion and a full Docker restart with interrupted workflows have not been exercised.

Independent review identified connection refresh bypass, numeric error misclassification and obsolete windows after sign-out. Fixed all three and added regression coverage.

## Local changes

Five tracked files changed relative to origin/main (63 insertions, 16 deletions) in worker/codex.ts, worker/server.ts, worker/rpc.ts and the two Codex adapter test files. Added worker/workflow-manager.ts and src/lib/execution/management.ts with management.test.ts and management.db.test.ts. This report accompanies V2_1_PLAN.md. No UI change in M1.

M1 stops inference at the worker boundary. The calling workflows can still report failures or consume attempts until M2 integrates durable waiting and recovery. Keep this build out of production pending integration and release review.
