# V2.1 reliability and model management — M0 audit

Scope approved December 16, 2026. The baseline is main d550a17. This document records implementation requirements and findings, not shipped features.

## Existing behavior

- worker/codex.ts already reads model/list and account/rateLimits/read. The connection view retains model IDs, labels and default status, but omits supported effort options. The first 100 results are requested. An unavailable limits response is possible. The model list alone cannot establish why a particular model is absent.
- src/lib/tailoring/queue.ts freezes Discovery provider and model. The runner checkpoints a plan, focused answers, draft content and rendered revisions. A quota error currently reaches the generic failure path. Only expired running leases are automatically reclaimed. Automatic corrections already track three fit and two editorial attempts per frozen input.
- src/lib/discovery/scheduler.ts persists a scan checkpoint and per-item IDs. A failed analysis currently leaves an error and can fail a scan. Both discovery/posting-card.tsx and discovery/service.ts require coverage. Tailoring currently freezes JD, role and company without the source URL.
- src/lib/evidence-packets/preparation.ts stores draft and validation progress. Call receipts count toward a finite validation budget. A quota interruption must preserve both the draft and remaining work. Bookkeeper clarification inside tailoring also uses the shared account.

## Workflow Manager

Introduce a shared, low-usage manager agent for Discovery, Tailoring and Bookkeeper. The agent coordinates through typed backend functions. Routine events invoke these functions directly without a model turn. The manager can reason about exceptional conflicts when the available rules cannot determine a safe next step.

### Conflict resolution

1. Resolve known conditions through backend rules first. Queue thresholds, competing lease claims, quota holds, ordinary retries and manual controls require no model call.
2. If agents issue incompatible instructions and no rule resolves them, save the conflict and affected checkpoint. Give the manager only the relevant findings, evidence references, current state and allowed actions. For example, when a reviewer requests attribution that the Bookkeeper cannot substantiate, the manager can route a narrower question, ask the planner to rephrase using supported facts or flag the issue for human review.
3. The manager selects a backend function and supplies a brief rationale. Before execution, the backend rechecks state, permissions, quotas and retry budgets. Reject stale or duplicate actions. The manager cannot override a manual pause, approve unsupported content, bypass verification, switch billing or submit applications.
4. Bound reasoning attempts per conflict and log the decision and outcome. If no safe action exists, stop the affected work for review. During a quota hold, persist unresolved conflicts until usage recovers. Keep monitoring and unrelated eligible backend work running without inference.

M1 defines the function contracts and escalation criteria. M2 persists conflict state across restarts. M5 exposes unresolved conflicts and decisions. M6 tests an unfamiliar conflict, unavailable inference, stale actions and repeated disagreements alongside the zero-call routine path.

- **Manager responsibilities.** Coordinate account limits, worker availability, dispatch order, concurrency limits, pauses, cancellation, retry timing, recovery and shared status. Keep durable decisions in the database. Elect one quota checker per account to avoid duplicate polling.
- **Workflow responsibilities.** Each workflow retains its own queue, model settings, checkpoint format, validation rules and outputs. Discovery interprets postings, Tailoring owns resume preparation and Bookkeeper maintains evidence and answers clarification requests. The manager cannot waive verification or rewrite content.
- **Extension point.** Register each workflow through a common interface that exposes ready work, required resources, dependencies, checkpoint references and outcomes. Future workflows can reuse coordination policies without modifying existing agents. New shared management duties belong here when they apply across workflows.
- **Worker topology.** Start with one execution slot for the existing worker. Evaluate dedicated workers independently for authentication safety, isolation, resource usage and reliable simultaneous execution. Keep the account-wide quota gate in either configuration. Increase concurrency only after tests pass. Preserve one active tailoring run at a time.
- **Dependencies.** When Tailoring needs a Bookkeeper answer, checkpoint the pending question and release the execution slot before waiting. Allow the dependent work to proceed, then resume the same run with its validated answer or recorded unavailable outcome. Prevent circular waits and starvation.

## Backend and AI responsibilities

Use backend logic whenever stored data and explicit rules determine the answer. Reserve model calls for interpreting unstructured material or making a judgment that the app cannot derive reliably. Running a task in a background worker does not itself require AI.

| Area | Backend responsibilities | AI responsibilities |
| --- | --- | --- |
| Discovery | Fetch and store postings, extract structured fields where available, deduplicate, apply filters and compute weighted coverage from requirement assessments | Interpret free text, identify requirements and assess how directly candidate evidence supports them |
| Auto-queue | Read the saved result and user settings, compare the threshold, record the decision and enqueue once | None |
| Workflow Manager | Poll account metadata, coordinate capacity, dispatch, checkpoints, pauses, recovery, retry limits and model preferences | Resolve unusual agent conflicts through approved backend functions when rules alone are insufficient |
| Bookkeeper | Detect changed records, bind references, validate structure, publish packets and retrieve eligible cached answers | Interpret new evidence, evaluate semantic support and resolve uncached questions |
| Tailoring | Freeze inputs, enforce eligibility and protected sections, render, verify links and page fit, and calculate rubric totals | Select accomplishments, write and revise prose, judge meaning, attribution and editorial quality |

M1 should document the deterministic inputs and outputs of each management action. M3 must implement auto-queue as a backend decision on a finalized result. M6 must verify that admission works with model execution disabled and makes zero AI calls, including at the zero threshold. The later execution of a queued tailoring job has its own quota and model checks.

## Opt-in auto-queue from Discovery

The Workflow Manager owns the handoff. Discovery can continue fetching and scoring postings while Tailoring processes earlier selections, subject to shared execution capacity. Adding a queue entry requires no model call and remains possible with one worker. This V2.1 opt-in supersedes the earlier manual-only selection rule when enabled. Keep manual selection and one active tailoring run at a time. Never submit an application automatically.

- **Settings.** Default Auto-queue to off. Require a user-selected integer minimum from 0 to 100 before enabling. Explain that the threshold uses Discovery's preliminary evidence coverage score (coverage.score) against the KB. Keyword coverage and the later tailored resume grade are separate.
- **Decision.** Once Discovery finishes analysis or finalizes a plain-text fallback, apply eligibility filters and compare the current coverage score with the minimum. For queue admission only, treat an unavailable score as 0. A minimum of 0 includes all eligible complete postings, including unscored fallbacks. Any positive minimum excludes unscored roles. A minimum of 80 admits 80 and 81 and excludes 79. Keep missing coverage null in storage and display Coverage unavailable. Explain automatic selection of an unscored role as inclusion under the zero threshold. Never use stale scores or queue incomplete, dismissed or still-pending analyses. Keep manual selection available for complete fallbacks.
- **User control.** Proposed defaults apply prospectively to new Discovery results. Enabling or lowering the threshold does not backfill old results. Changing or disabling it leaves existing selections alone. Respect manual removals and cancellations across rescans. Show why each automatic entry was queued, including its score and threshold, and allow removal before execution.
- **Consistency.** Recheck settings, eligibility and current analysis under the selection lock. Commit the decision durably with the result or replay it idempotently after interruption. Append once in queue order. Prevent duplicates across manual selection, repeated sightings and simultaneous retries, including already submitted postings. Queue admission must never override a manual pause or quota hold.
- **Delivery.** M1 defines the manager handoff. M3 implements settings and automatic selection alongside the plain-text fallback. M5 surfaces selection reasons. M6 tests boundary scores, inclusion of finalized unscored roles at 0 and exclusion at 1, distinct display of measured zero and unavailable coverage, default-off behavior, rescan suppression, concurrent manual selection, restart recovery and paused queues.

## Release sequence and acceptance

The Workflow Manager spans the existing milestones. M1 establishes its interface, single-slot dispatch, shared quota gate and dedicated-worker feasibility assessment. M2 integrates durable claims, dependency handoffs and recovery. M4 routes workflow-specific model settings. M5 exposes manager decisions and wait reasons. M6 tests simultaneous wake-up, lease expiry, cancellation during a hold, failure isolation and a Tailoring-to-Bookkeeper round trip with only one available slot. Verify that a new test workflow can register without changes to the three existing workflows.

1. **M1 shared quota checks.** Check the relevant subscription limits before each AI call, including retries and Bookkeeper review. At 10% remaining or less on any applicable window, stop new work. Let in-flight work reach a safe checkpoint. Treat an explicit quota error as a stop even if the preceding reading looked healthy. Recheck account metadata every 15 minutes without generating model output. Persist the hold, limiting window, reset estimate and next check. Resume only on confirmed headroom across applicable windows. Distinguish missing status from zero or unlimited capacity. No API billing substitution.
2. **M2 recovery.** Resume interrupted work before later items, preserve selection order, draft revisions, evidence snapshots, prior successful calls, and correction budgets. Release leases while waiting. Persist across process and Docker restarts. Prevent duplicate claims. Respect cancellation, manual pauses and disabled schedules. Test interrupted scans, planner, editor, reviewer, clarification and packet validation. Verify no repeated completed stages or quota-driven use of correction attempts.
3. **M3 plain-text fallback.** After bounded analysis repair fails, allow a complete saved JD with its original URL, source and available metadata to reach tailoring. Preserve the posting as captured. Display Coverage unavailable and never infer zero fit. Keep analysis retry available. During a quota hold allow manual selection without launching AI. Allow manual text entry when a fetch fails. Block incomplete, dismissed or duplicate selections. Test both server and UI, including a successful subsequent analysis and missing company or title.
4. **M4 model controls.** Inspect live account model availability, connection refresh, pagination and installed worker version. Offer manual refresh and separate Discovery, Tailoring and Bookkeeper model and supported effort settings. Freeze selected settings per run. Warn on unavailable selections without silent substitution. Record actual provider-reported model and effort where exposed and distinguish unknown values from requested ones.
5. **M5 status and failure handling.** Show queued, running, manually paused, quota wait with remaining usage/reset/next check, reconnect, resuming, fallback-ready, failed and completed states. Separate quota, authentication, cancellation, context overflow, malformed analysis and transient disconnects. Bound transport retries. Preserve factual, document and review safeguards.
6. **M6 regression and M7 release review.** Exercise fake limits at 11%, 10%, 0%, conflicting windows, unavailable readings and restored capacity, restart recovery, manual overrides and fallback. Verify unchanged writing prompts, legacy modes and submission history. Obtain milestone review before advancing and separate authorization before publishing.

## Deferred

V2.2 owns expanded performance and cost reporting, active versus waiting time, model and agent token breakdowns, retry analytics and optimization. No tailoring guide changes in V2.1. Account for model differences, manual revisions and Q&A maturity in future quality comparisons. Reusable verified answers can reduce repeated questions, but improvement is not guaranteed.

## Independent M0 review additions

- Test simultaneous wake-up across all three workflows. The current worker rejects overlapping execution. Grant at most one active claim per available slot and enforce the shared account limit. Do not charge a correction for waiting.
- On failed reanalysis, suppress obsolete coverage and derived metadata. Preserve independently captured posting fields, original text and provenance. Verify the fallback preview after a previous successful analysis.
- Freeze URL and source with the selected description. Submission currently reads the mutable posting in tailoring/submission.ts. Test that later discovery refreshes cannot replace the original link or source in a submitted record.
