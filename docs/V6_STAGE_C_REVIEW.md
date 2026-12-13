# V6 Stage C — project accomplishment matrix

November 25, 2026 · **Implemented locally; ready for review**

Stage C adds an explicitly generated, source-linked draft matrix alongside the existing project KB and supplemental engineering notes. It does not enable V6 tailoring or modify V5 prompts, project selection, templates or historical resumes. No personal project content has been populated or rewritten.

## What is ready

The Knowledge page has a **Project accomplishment matrix** panel. Building is an explicit action; opening the page does not call a model. Each project is represented, including sparse projects. Expandable accomplishments can describe problems, constraints, implementation, reasoning, outcomes, optional metrics, complementary competencies, development lifecycle coverage, limitations, potential role relevance and focused evidence gaps.

Statements carry **Source statement**, **Technical interpretation**, **Unverified** or **Planned** labels and expandable same-project quotations. Source statement means the source says it; it does not mean an independent audit verified it. Blank narrative fields and projects without enough evidence are valid. There is no bullet or metric quota, JD ranking or forced project adoption claim.

Generation uses the current execution connection: configured model or subscription-authenticated Codex worker. Subscription failure never silently switches to paid API execution. A validation failure permits one correction with the complete source input. Connection failures are not retried as corrections. Failed generation keeps the accepted matrix intact.

## Evidence and history

- The input preserves full project bullets, supporting context, architecture, related skill names and both supplemental engineering fields. It excludes unrelated contact and professional-experience fields from model input.
- Both original source histories are frozen before inference. Inference does not hold database locks. Saved matrices retain their own version, source input, policy version, digest and provider/model metadata.
- Readback reconstructs the input from the referenced KB and supplemental snapshots. Stored input, digest, policy and source links must agree before display. Historical quotes always come from the saved input, even after current notes change.
- A changed project projection marks the draft out of date. Unrelated profile changes do not make it stale. Rebuilding creates another version; prior rows remain unchanged.
- Mechanical checks reject missing/duplicate projects, duplicated accomplishment identities, foreign-project or missing quotations, unsupported numbers and explicitly qualified source statements promoted without their qualification. Shortened quotations retain their surrounding statement/section qualification. Completed and planned statements can coexist in one field.
- Context is never silently clipped. Oversized/invalid matrix input produces an error while keeping the Knowledge editor usable.

These are source-linkage checks, not a semantic proof that every generated paraphrase follows from its quote. A draft still needs entailment, ownership and factual review before resume use. Planned/unverified labels and interpretations cannot become verified accomplishments just because they appear in this matrix.

## Backup compatibility

Full workflow archives now export **version 3**, including matrix rows and their frozen inputs/parents. Version-1 and version-2 archives validate their original inventory and checksum before missing newer tables are normalized to empty during restoration. New archives require their new tables. Invalid foreign keys roll back the restore; sequence restarts remain transactional. Legacy import and delete-everything include matrix cleanup and retain the established lock ordering.

New archives require the updated application. Reverting to an older binary requires a compatible database/backup; old binaries are not expected to read v3.

## Verification

- Full automated suite: **2,008 passed, 29 skipped** across 260 passing files; four files skipped. This run followed source-validation fixes and preceded the final readable source-label change.
- Final matrix interface suite: **7 passed** after that label change.
- Matrix extraction/source-validation tests include full inventory, data minimization, exact quotations, unsupported numbers, one bounded correction, cancellation, explicit size failure, planned quotation cropping and mixed completed/planned context.
- Matrix database tests cover immutable history, unchanged V5 snapshot, no model on read, stale saved-source readback, retained accepted result after failure, damaged input, unrelated rechecksummed sources, source reset during generation, oversized context and no subscription-to-API fallback.
- **13 worker HTTP tests passed**, including malformed and oversized requests, bounded correction, adapter auth/quota/transport failures and real client disconnect cancellation. Outer worker token middleware was reviewed in source; these new endpoint tests do not independently exercise that middleware.
- Archive/import/reset database regressions passed, including v1/v2 compatibility, v3 round trip, invalid parent rollback, sequence rollback and restore to another fresh fictional database.
- Lint, type check and final production build passed. **4 browser checks passed** (sign-in setup plus three acceptance flows), covering Knowledge history, separate engineering notes, explicit matrix generation, quote readback, unchanged V5 evidence, stale warnings and retention after rejected model output. Browser logs included Next.js destination-stream-close messages during navigation; assertions and persisted-data checks passed. Database tests emitted an existing pg query-concurrency deprecation warning.
- Independent review identified and then confirmed fixes for parent-source consistency, oversized page rendering and shortened-quote qualification handling. Final review reported no remaining actionable findings.

Browser generation used a deterministic fictional provider, not a live Codex/API model. This verifies wiring, validation, persistence and failure handling; it does not establish live model extraction quality or subscription availability. The preview contains fictional data only.

## Review boundary and remaining stages

This implementation lives on local branch `feature/v6-stage-c`. The running app and personal database were not migrated, restarted or changed. The original checkout's three existing tailoring edits remain untouched. No push or deployment was performed.

After Stage C approval, Stage D can add the SWE-only **V6 (FAANG)** selection and integrate the approved guidance, original KB and frozen matrix into tailoring. That work must preserve V5 behavior, rich context, same-entry evidence, flexible XYZ across bullets, meaningful optional metrics, readable language and supported JD keyword coverage. This stage has not implemented that integration, generated a V6 resume or collected project metrics.
