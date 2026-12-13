# V6 Stage D integration review

## Implemented

- Selectable V6 (FAANG) tailoring for SWE. V5 remains the default; switching to Data restores V5. Existing saved preferences without a mode remain valid.
- Versioned FAANG guidance extends existing V5 protections. It emphasizes readable, focused bullets, meaningful JD keywords, supported engineering depth, flexible XYZ across bullets, and useful optional metrics.
- Every FAANG run freezes the complete KB, supplemental engineering sources, guidance digest and required current matrix. Missing/stale/invalid matrices block V6 before inference. Explicit retry after rebuilding the matrix captures fresh inputs and preserves the failed generation in history. Lease recovery of an existing valid run still retains its frozen evidence. V5 behavior is unchanged.
- Grounding accepts same-project original supplemental evidence, rejects foreign-project quotes and qualified planned/unresolved evidence, and verifies matrix parent provenance. Matrix summaries remain navigation aids, not independent proof.
- Workflow reports retain elapsed attempt time and per-call duration plus reported token consumption. Missing usage remains unavailable, never zero. Cached input is part of input and reasoning is part of output; no monetary estimate is made. Queue waiting is excluded from attempt wall time.
- Failed and cancelled calls preserve usage already reported by the worker. API-provider abstractions without usage reporting explicitly retain null usage.
- Matrix generation processes each project's complete sources separately, with concurrency limited to two, then validates the combined exact full inventory before accepting a portfolio snapshot. Each model call has a two-minute bound and at most one correction. The overall budget scales with project count (33 minutes for this 15-project portfolio; minimum 13 minutes, ceiling one hour). Any project failure aborts the whole draft. The matrix indexes concise engineering stories while full sources remain available. Blank model settings explicitly select the available coding model for this extraction and record it on the matrix; resume settings remain unchanged.
- Source-validated intermediate project results are private resumable work in the existing execution-data volume, never accepted partial portfolio snapshots. Keys bind the exact complete project input, model and guidance; reads and the final combined inventory are revalidated. Atomic cache writes are best-effort and cannot bypass source checks. Completed prior live model results were recovered only after checking actual model, task completion, exact current input/guidance and source validation; private recovery provenance is retained outside Git.
- A bounded 512,000-character matrix result and JSON-whitespace heartbeat retain transport limits. Ordinary task output bounds remain 64,000 characters. Heartbeats avoid the native client's shorter header/body inactivity limits; long failures retain sanitized error envelopes even after HTTP 200 headers are sent.

## Verified checks

- Final full unit/database suite: **2,032 passed, 29 skipped**, 263 passing files and 4 skipped files; isolated fictional PostgreSQL database.
- Production Next build, type checks and lint passed.
- Updated browser acceptance: **6 passed**, including sign-in setup, persisted FAANG/SWE selection, Data reverting to V5, independent engineering-note history, valid/invalid matrix generation behavior, and a full fictional FAANG/PDF run that explicitly builds and freezes a current matrix. Three recorded model tasks, positive elapsed time, unavailable provider usage retained as null, and real verified PDF/source/report downloads were checked. This proves wiring/rendering with fake AI, not live-model quality. Navigation emitted early destination-stream closures; all assertions passed.
- Required-matrix/extraction targeted suite: **51 passed**, including missing-matrix blocking before inference and successful refreezing after a newly accepted matrix; type checks and lint passed.
- Aggregated correction feedback and resumable-results suite: **34 passed**, with type checks and lint passing. Independent pure cache/extraction review passed 12 tests and found no blocking issue. An intermediate full-suite run had a native test-worker SIGSEGV in the existing new-application DB tests; that file's 13 tests and the subsequent complete suite passed. The crash did not recur in the final run.
- Independent non-author review found provenance, cancellation accounting, qualification-heading, failed-call usage and long-response transport gaps. These were corrected and regression-tested. Final guidance-digest, browser, PDF acceptance and heartbeat changes were reviewed with no remaining actionable finding.
- An isolated import and readback verified that source history, existing context, and eligibility were preserved.
- Live matrix **version 1 is saved and current**, covering all **15 projects and 51 engineering stories**. Full source/inventory validation and immutable-parent readback passed. A live read-only V6 freeze selected this exact matrix and passed original-source inventory and parent-provenance checks without enqueueing a resume.
- Independent selective semantic review across all 15 projects/51 stories found no actionable unsupported claims; it sampled citations and surrounding originals, preserved measurement/ownership/verification boundaries, and did not rerun the underlying project evidence. Private full matrix/readback and readiness receipts remain outside Git.

## Pending acceptance

- Production app and worker have been rebuilt/restarted using existing database/auth/artifact volumes and the original backup bind directory. App/database health checks and worker health passed; existing ChatGPT subscription connection is verified.
- Matrix generation and readiness are complete. Prior timeouts, correction failures and a subscription quota interruption were resolved through bounded per-project extraction, complete correction feedback and exact-source resumable results. No missing-matrix fallback is accepted for V6 readiness.
- Generate the user's supplied real-role V6 resume, inspect the resulting document, and return it with elapsed time and reported token consumption. No comparison is performed in this chat. Saved V5 artifacts remain unchanged.
- Review approval before pushing Stage D, per AGENTS.md milestone gate.

Optional project engineering work, deferred Databricks workspace execution, larger/production workloads and measurements explicitly excluded by the user remain separate from Stage D acceptance.

## Local review checkout

Historical Stage D verification preceded the V2 production release. See the current release guide for setup and rollback.
