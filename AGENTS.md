# AI Resume Workflow contributor instructions

## V2.1 review

M1 through M6 are approved. Follow docs/V2_1_PLAN.md for the local M7 release review. Publishing requires separate authorization. Preserve the writing guides and the distinction between queue admission and submitting a job application.

## V2 planning context

V2 packet-backed tailoring is implemented on `codex/v2-prepared-evidence-packets`. M4 and the V2 release are approved. See the [packet tailoring guide](docs/V2_M4_REVIEW.md), and [M5 release evidence](docs/V2_M5_REVIEW.md). V2 is the app release and V6 remains a tailoring mode. Preserve inherited uncommitted V6 work and follow the milestone approval and ownership rules below.

## Scope and milestone gates

Implement the approved [V1 plan](docs/V1_PLAN.md). Current milestone: **V1 approved**. M0 was approved on October 28, 2026; M1 was approved November 2, 2026; M2 was approved and pushed November 3, 2026. M3 was approved and pushed at 4a80735. M4 was approved and pushed at 17ba146. M5 was approved and pushed at 8865604. M6 was approved and pushed at bdafd2b. M7 and the V1 push/tag were approved by the user on November 23, 2026. Fork release tag: workflow-v1.0.0. Do not claim a planned feature works before implementing and verifying it.

Every milestone ends with a review pause. Present the working feature, local diff, actual check results, useful screenshots/artifacts, and limitations. **Do not push, create the GitHub fork, or start the next milestone until the user approves.** The first milestone approval authorizes fork creation; subsequent approval authorizes its push and continuation. Local commits for integration/review are permitted. Only the coordinator performs pushes.

Use isolated worktrees and the [agent ownership contract](docs/AGENT_OWNERSHIP.md). Establish shared interfaces before concurrent implementation. The coordinator owns schema migrations and integration. Obtain independent review from an agent that did not author the reviewed change.

## Data and provenance

- Preserve the upstream Git history, AGPL license, and attribution in [UPSTREAM.md](docs/UPSTREAM.md).
- Preserve the MIT license/attribution when importing reusable LaTeX assets in M2.
- Keep personal KBs, resumes, credentials, email, application records, runtime files, and backups outside Git. Use fictional test/demo data.
- Do not modify existing external V5 templates, skills, or historical application materials.
- The KB is assembled from the application's Profile, Work History, and Projects. Uploaded resumes are references, not automatic validated-fact updates.
- Freeze complete KB/JD snapshots for tailoring; retain historical source and submission versions.

## Execution and verification

- Local-only, single-user Docker installation; do not deploy or add hosted accounts/billing.
- Discovery and tailoring are separate. Discovery queues eligible new results automatically only when the user enables a minimum score. Only one application is tailored at a time.
- Preserve V5 evidence, exact-five selection, source protection, and document verification. Provider choice does not waive output checks.
- Never silently substitute API billing for subscription-authenticated Codex or silently drop evidence to fit model context.
- Compilation uses a current working copy and disables shell escape. Do not mark unverified artifacts ready.
- No automatic application submission or external assistant connector in V1.
- Keep credentials out of logs, screenshots, test fixtures, exports, and commits.

Run the upstream lint/type checks and applicable unit, database, and browser tests. Record actual results, including baseline failures and unavailable checks. Do not fabricate success or weaken checks simply to obtain a passing result. Review code and rendered behavior as appropriate; preserve useful upstream tests.
