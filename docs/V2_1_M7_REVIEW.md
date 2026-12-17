# V2.1 release review • December 17, 2026

This local candidate uses the GitHub main baseline d550a1767f30e2d485785f78f9226b51d779253b. The release diff was assembled in a separate index to exclude inherited branch history. No push, tag, live migration or service replacement has occurred.

## What to expect

- The [manager](../src/lib/execution/supervisor.ts) coordinates three queues. Background work can overlap. The existing Codex worker shares one inference slot. Only one resume is tailored at a time. [M1](V2_1_M1_REVIEW.md) and [M2](V2_1_M2_REVIEW.md) describe the account gate, checkpoint ownership and bounded conflict resolution.
- At 10% remaining or less on an applicable account window, new subscription calls wait for confirmed capacity. A reset estimate alone never releases the hold. A single checker requests account metadata every 15 minutes while held. Missing status blocks inference. Manual pauses and cancellations survive recovery.
- [Discovery](V2_1_M3_REVIEW.md) offers manual selection of complete descriptions after analysis failure. Optional automatic selection compares evidence coverage inclusively, treating unavailable scores as zero for admission only. A new eligible result enters the queue once. The app never submits applications.
- [Model controls](V2_1_M4_REVIEW.md) use the connected catalog and supported efforts. The settings apply to new work. Provider-reported values remain distinct from requests. [Queue status](V2_1_M5_REVIEW.md) identifies holds, recoveries and failures. Expanded performance reporting remains deferred to V2.2.
- Existing writing guides and legacy modes remain intact. [M6](V2_1_M6_REVIEW.md) covers guide parity, verification budgets, one-slot clarification and reuse, automatic recovery and restart behavior.

## Upgrade and recovery checks

Read [upgrade and rollback instructions](RELEASE.md) before switching versions. Six migrations ran against an isolated PostgreSQL 18 database populated at the prior schema with fictional data. The upgrade retained a valid score, marked historical decisions, restored captured labels on failed analysis, removed stale coverage, and preserved the queued selection, frozen JD and source URL. No migration can recover original URLs overwritten before V2.1.

Independent review found a failed packet save could overwrite the original prompt feedback. Bookkeeper now preserves the pending receipt, checks its digest and can replay it without spending another call. Archive restore upgrades missing pre-2.1 fields after checksum validation and retains the destination subscription hold. Tests covered both a legacy submission and an attempted replacement of a local reserve hold.

## Check results

- The [final suite](../private/m7-final.log) passed 2,202 tests in 279 files. An earlier test worker exited with SIGSEGV in jobs/retention.db.test.ts. The isolated retention and archive rerun passed 18 tests, then the full run passed with two workers. The cause of the first crash remains unknown.
- Of 30 skipped tests, 26 contact external services. The other 4 passed in the separate M6 compiler run. M6 also passed 12 worker tests. The final release check used simulated account and AI responses. No live subscription exhaustion or host reboot was attempted.
- TypeScript, ESLint, diff whitespace checks, offline Prisma generation and a [clean Next.js production build](../private/m7-clean.log) passed. Browser checks used a separate database and fake providers.
- [Chromium results](../private/m7-replay.log) show 5 passes including login, manual selection, pause persistence and the [two manager scenarios](../e2e/workflow-manager.spec.ts). Exactly 67% met a 67% threshold. A quote mismatch produced unavailable coverage and entered the paused queue once at 0%. The earlier rehearsal confirmed exclusion at 67%. Both final scenarios preserved the pause. The test server logged a destination stream closing early during navigation without an assertion failure. All temporary M7 containers were removed.
- The [local diff](../private/v21-release.diff) and [file list](../private/v21-files.txt) compare the candidate against public main. Local reports and logs under private remain outside the candidate. The staged paths were reviewed for unrelated artifacts, credential patterns and personal identifiers.
