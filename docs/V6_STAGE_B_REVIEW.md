# V6 Stage B — supplemental project context

November 25, 2026 · **Implemented locally; ready for user review**

Stage A guidance was approved. Stage B adds optional project engineering notes and their storage/history/backup support. It does not enable V6 tailoring, generate an accomplishment matrix, populate personal project notes or change V5 prompts.

## Working behavior

On Knowledge base → Project library, each project has a separate **Engineering context** accordion:

- **Problems and constraints** — optional narrative about the problem, difficult cases and limitations.
- **Engineering decisions and reasoning** — optional mechanisms, reasoning, trade-offs and evidence references.

The fields have their own save action. Existing project context, architecture, identity and role settings are preserved. Notes survive reload; failed saves retain typed text. Blank notes are valid. The interface explains that the notes supplement existing information and are not automatically verified accomplishments.

Stage B saves these notes independently of V5 knowledge inputs. A database regression and the real browser flow verify that a supplemental save leaves the existing KnowledgeSnapshot ID, payload and digest unchanged.

## Storage and history

- New ProjectEngineeringContext records reference existing projects; invalid/deleted projects cannot receive new notes.
- New ProjectEngineeringSnapshot records retain immutable, versioned all-project note payloads independently from KnowledgeSnapshot.
- Identical and timestamp-only saves reuse supplemental history. Concurrent captures serialize; clearing notes records their removal.
- Deleting a project removes current supplemental notes through the foreign key. Historical snapshots remain unchanged.
- No existing personal project data is copied or rewritten. The migration is additive.

## Backup compatibility

Full-workflow archives now export version 2 with both supplemental tables. Old version-1 archives validate their original table inventory and checksum before restoration supplies empty supplemental tables. New archives require the new tables. Unknown tables, invalid references and checksum damage remain rejected.

Restore maintains transactional rollback, dependency-safe insertion/deletion and the new history sequence. A fresh second fictional database was migrated and used for a separate-target restore check. Legacy imports and delete-everything clear supplemental records/history alongside their existing reset behavior.

New archives require the updated application; old binaries are not expected to read version 2. Old archives remain readable by the updated application. Returning to an older binary requires a compatible backup/database rather than merely reverting code.

## Verification actually performed

| Check | Result |
| --- | --- |
| Fresh isolated migration | All 44 migrations, including the new Stage B migration, applied successfully. |
| Targeted storage/UI/backup/import suite | 73 tests passed. |
| Broad existing unit/database/component suite | 1,968 passed, 29 existing skips, before the final lock-order hardening. |
| Final queue/reset/supplement regression suite | 11 passed after lock-order hardening; includes the new coordinated race test. |
| Final lint and TypeScript checks | Passed. |
| Final production compilation | Passed. |
| Browser acceptance | 3 passed on the final build (login plus two browser flows). Includes existing context history, supplemental save/reload, immutable supplemental history and unchanged V5 snapshots. |
| Independent source review | Completed; no remaining actionable findings after fixes. |

The broad suite was not represented as 1,969 fresh final-tree passes. The relevant final changes were tested with the focused 11-test run, followed by final lint/type/build/browser verification.

Review found two issues that were fixed: the deleted-project message now uses the user-visible ActionError path, and delete-everything acquires locks in the established order before touching queue rows. A coordinated regression holds a recovered run row and verifies reset waits behind queue recovery, preventing the introduced deadlock.

Tests used separate fictional PostgreSQL databases and an isolated worker-image toolchain. No personal records, live model calls or real outbound integrations were required. Existing dependency deprecation messages and browser stream-cancellation logs were retained in local verification logs; they did not fail checks.

React review covered authenticated server actions, labeled controls, independent save/error states, functional state updates and server-side parallel data reads. No unnecessary client fetching, effects or libraries were introduced.

## Local review location and source scope

Review branch: `feature/v6-stage-b` in the sibling `v6-stage-b` worktree, based on `ea72945`. Product and archive changes were developed separately and integrated locally; an independent reviewer assessed the combined source.

The original `ai-resume-workflow` checkout retains its existing uncommitted tailoring edits. They were not overwritten or copied into this branch. Stage B does not edit those files. No push, live-app rebuild or migration of the user's installation has been performed.

Primary changes:

- `prisma/schema.prisma` and `20261125000000_project_engineering_context/migration.sql`.
- `src/lib/project-engineering-contracts.ts`, `project-engineering.ts` and tests.
- Project-only engineering editor plus action/page wiring under `src/app/(app)/knowledge/`.
- Archive version compatibility, legacy-reset integration and tests.
- `e2e/knowledge.spec.ts` save/readback/history acceptance.

The existing V5 renderer, templates, selection contracts, discovery logic, core KB assembly and active task prompts are unchanged by this feature.

## Review boundary

Review the two field names, helper wording and independent-save behavior. The current feature stores narrative but does not classify it into verified facts, interpretations or planned accomplishments; that belongs to the later approved matrix/eligibility integration.

After Stage B review, the next stage is the evidence-linked accomplishment/project matrix. V6 selection and planner/editor/reviewer integration follow later. Do not infer that those capabilities are delivered from the presence of these fields.
