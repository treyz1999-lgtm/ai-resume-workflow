# V2.1 M4 review | Workflow model controls

Local implementation, pending review. No deployment, provider change, live database migration or publication.

## Account inspection

The running worker has Codex CLI 0.165.0. Its ChatGPT connection and a separate model/list call returned the same six models. The catalog fit on one page with no further cursor. Refresh cannot force an account to expose unavailable models. This inspection does not establish why other versions are absent.

| Model | Default effort | Choices |
| --- | --- | --- |
| GPT-6.1 Terra (account default) | low | low, medium, high, xhigh, max, ultra |
| GPT-6.1 Sol | low | low, medium, high, xhigh, max, ultra |
| GPT-6 Astra | low | low, medium, high, xhigh, max, ultra |
| GPT-6 Sol | medium | low, medium, high, xhigh, max, ultra |
| GPT-6 Luna | medium | low, medium, high, xhigh, max |
| GPT-5.6 Luna | medium | low, medium, high, xhigh, max |

An ephemeral thread returned gpt-6.1-sol and high as requested. No turn was started. This verifies thread configuration only.

## How to review after deployment

1. Open Discovery settings and use **Refresh models**. Choose separate models and supported efforts for Discovery, Tailoring and Bookkeeper. Save Discovery settings. The connection test selector in Settings remains separate.
2. Use Discovery for search and preliminary review. Tailoring covers planning, writing, review and associated manager decisions. Bookkeeper covers packet creation, validation, clarification and clarification review. The controls target Codex. The explicit configured API/local provider path remains separate.
3. Legacy settings continue to use the prior Discovery model for Tailoring until configured independently. Existing preparation settings and inherited clarification settings remain in effect until an explicit Bookkeeper choice is saved. Selecting account default resolves it at the first eligible worker call and stores it for the run.
4. A missing selection remains visible with a warning. The worker rejects unavailable choices. Automatic recovery preserves existing choices. After an unavailable-model failure, save a supported selection and use manual retry for the affected scan, preparation or packet. Completed steps remain checkpointed. Ordinary retries keep their previous settings.
5. Inspect WorkflowModel for requested and resolved choices and WorkflowModelTurn for thread and turn metadata. Unknown turn fields remain null even when thread settings are known. No new analytics dashboard is in M4.

## Implementation and verification

- [Workflow controls](../src/app/(app)/discovery/workflow-models.tsx), [worker catalog and storage](../worker/models.ts), [Codex adapter](../worker/codex.ts), [schema](../prisma/schema.prisma).
- [Discovery](../src/lib/discovery/scheduler.ts), [Tailoring](../src/lib/tailoring/workflow.ts), [Bookkeeper](../src/lib/evidence-packets/preparation.ts) and [manager](../src/lib/tailoring/conflict-resolution.ts) carry the selections. No writing guide changes.
- [Selected local diff](../private/m4-review.diff) contains 11 representative files against origin/main, including inherited worker changes. It is a local review aid and excludes other integration files.
- Independent review found that the HTTP proxy stripped effort options, thread and turn reporting were conflated, and manager calls lacked model pinning. Corrected these issues and added explicit recovery after model removal.
- Isolated test run covered 120 database tests, 213 Node tests, 30 DOM tests and 12 worker tests. Total 375 passed and 4 additional tests skipped. TypeScript no-emit, scoped ESLint and tracked whitespace checks passed. Database tests used the test database. Model execution tests used fixtures.
- [Pinning and reporting tests](../src/lib/execution/models.db.test.ts), [adapter tests](../src/lib/execution/codex.test.ts), [screen tests](../src/app/(app)/discovery/discovery-screen.test.tsx). Browser testing against a deployed build and a real inference run remain unverified.

M5 is the queue status and failure handling milestone. M6 covers full regression and restart exercises. Publication requires separate authorization.
