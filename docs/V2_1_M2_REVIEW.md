# V2.1 M2 • Checkpoint recovery and workflow coordination

Local review on December 16, 2026. No release, production migrations, live quota exhaustion, or changes to resume-writing guidance.

## Reproduction and observed behavior

Run the following in the isolated tools container at /app with node_modules/.bin on PATH. The database fixture uses the separate _test database, applies the migrations and resets test tables. Provider responses and clock boundaries are fixtures.

| Command | Result |
| --- | --- |
| prisma generate | Client generated |
| vitest run --project node src/lib/discovery src/lib/tailoring src/lib/execution src/lib/evidence-packets | 214 passed, 4 opt-in compiler tests skipped |
| vitest run --project db src/lib/discovery src/lib/tailoring src/lib/evidence-packets src/lib/execution | 95 passed |
| vitest run --config vitest.worker.config.mts | 12 passed |
| tsc --noEmit and targeted ESLint across changed TypeScript files | Passed |

- Discovery holds the same scan, releases its lease and retains the KB snapshot, observation ID and completed items. An expired scan can be reclaimed under a new owner. Disabled schedules and pause controls still govern eligibility. A pasted posting can be captured before the subscription is available. The worker returns a rejected inventory to the scheduler for a durable checkpoint before attempting the single correction. The original verification runs again on replay. A web-search quota hold occurs before starting sibling sources.
- Tailoring prioritizes interrupted work, preserves frozen inputs and rendered revisions, and reuses successful calls by generation and canonical input digest. The runner saves composition and space review progress and resumes within the original three fit and two editorial corrections. Tests interrupt the planner, editor, reviewer and both kinds of correction. The saved plan carries completed clarifications. The journal retains unanswered dependencies, verified execution identities and intermediate results until the next durable handoff.
- Bookkeeper releases the lease on a quota interruption and keeps the draft, feedback and call receipts. Interrupted receipts retain their ordinal without spending the validation budget. A completed receipt newer than the last applied ordinal is checked against the stage and input digest before reuse. One test holds packet validation four times, then finishes with one successful build and one successful validation. Expired owners cannot publish late results.
- The manager dispatches three registered workflows through the existing database claim rules. Discovery can progress independently. Tailoring and packet preparation retain their shared claim lock. Each model turn releases the single worker slot, so inline clarification does not wait on a second preparation claim. The manager handles an explicit evidence conflict with a bounded decision between omitting the disputed claim and requesting human review. Decisions are tied to the disagreement, run, question, frozen packet and generation. The manager has no content approval, billing, or submission function. Ordinary workflow scheduling requires no model call.

## Local changes and review

Coordinator owns all implementation and migrations. Independent read-only review identified late receipt writes, repeat analysis on a held correction, reuse of a stale disagreement decision, and lost sibling fetches. The reviewer confirmed those fixes on the second pass. Follow-up cancellation race addressed by serializing packet cancellation with claims and quota release. Added a cancellation regression test.

The working tree includes inherited V2 files outside the local Git index. Review against public baseline d550a17 including untracked files. No local commit or push.

- Added nullable TailoringSelection.recovery, EvidencePreparationJob.appliedOrdinal, and WorkflowConflict in migrations 20261216000000_workflow_recovery and 20261216000100_manager_conflicts.
- Replaced the independent timers in instrumentation, discovery/scheduler, tailoring/runner and evidence-packets/preparation-runner with execution/supervisor and the shared registry. Extended worker/server, worker/rpc and worker/workflow-manager.
- Added execution/recovery, execution/conflicts, tailoring/journal and tailoring/conflict-resolution. Updated discovery analysis, source collection, store and web search, tailoring queue and workflow, packet preparation and status, and related tests.

## Remaining verification

The tests exercised process-independent database state, fresh ownership, simulated quota events, and persisted checkpoints. They did not restart a live Docker stack mid-run. A turn that loses its response before any durable receipt exists can require a new provider invocation. An interrupted manager reservation with uncertain execution goes to human review. M5 owns broader connection retry handling and visible status. M6 covers integration, restart drills and release regressions. No live files or databases have been migrated.

Next milestone after approval is M3, covering plain-text JD fallback and opt-in automatic queue admission.
