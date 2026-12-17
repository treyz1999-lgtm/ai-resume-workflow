# V2.1 M3 review | Discovery to Tailoring

Local implementation for review. No publication or live migration.

## What to try after deployment

1. Leave Auto-queue off. Submit a complete posting whose analysis cannot be validated after repair. Open the plain description, check Coverage unavailable and select it manually. A failed fetch instead needs pasted text. An incomplete posting remains blocked.
2. Enable Auto-queue and set a minimum of 80. New results with KB evidence coverage of 80 or more qualify. Set 0 to also include complete eligible unscored fallbacks. The displayed score remains unavailable for these. Neither change backfills earlier results.
3. Check the reason in the queue. Automatic entries wait at least 30 seconds before execution so they can be removed. Pauses and quota waits still apply. A rescan cannot re-add a removed automatic entry. No application is automatically submitted.
4. Retry analysis. Confirm that later edits to the posting leave the selected description, link, source and labels intact.

## Local changes

- [Database migration](../prisma/migrations/20261216000200_discovery_handoff/migration.sql) and Prisma schema add analysis state, original labels, admission decisions and selection snapshots.
- [Scheduler](../src/lib/discovery/scheduler.ts), analysis, sources, contracts, service and store separate invalid previews from operational failures. A quota hold permits manual selection of a complete JD. Authentication and transport failures do not authorize automatic fallback.
- [Admission](../src/lib/discovery/admission.ts) applies the manager threshold and current eligibility rules under the selection lock. The result, decision, selection and scan checkpoint commit together. No model call is needed for admission.
- [Discovery](../src/app/(app)/discovery/discovery-screen.tsx), posting card, configuration and Tailoring queue expose the controls, reasons and plain text. Tailoring contracts, queue, workflow, document review, labels and submission use the selected posting. Tailoring guides are unchanged.

## Verification

Independent review identified failure classification, replay after a hold, frozen labels and URL normalization issues. These were corrected before the final run.

Isolated tools container and test database, 344 passed and 4 skipped.

- Database tests for discovery, tailoring, evidence packets and execution — 116 passed.
- Node tests for discovery, tailoring and execution — 204 passed, 4 skipped.
- Discovery and Tailoring screen DOM tests — 24 passed.
- TypeScript no-emit and scoped ESLint passed. Scoped tracked diff whitespace check passed.

[Admission tests](../src/lib/discovery/admission.db.test.ts) cover 79/80/81, unavailable at 0 and 1, real zero, 100, simultaneous decisions, manual races, paused execution and removal. [Scheduler tests](../src/lib/discovery/scheduler.db.test.ts) cover fallback and recovery. [Submission tests](../src/lib/tailoring/submission.db.test.ts) cover saved provenance.

## Limits

A scan with an analysis failure remains marked failed to support retry even when a complete role is usable. The role card distinguishes these outcomes. No live provider, production data migration or interactive browser run was performed for this milestone. Wider restart exercises remain scheduled for M6. M4 model controls require milestone approval.
