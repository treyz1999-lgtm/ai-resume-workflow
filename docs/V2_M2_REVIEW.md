# V2 M2 preparation workflow review

M2 is implemented on `codex/v2-prepared-evidence-packets` for milestone review.

Saved edits write a durable change signal. The queue coalesces saves, reuses unchanged entry sources, and gives the bookkeeper one fresh copy of the packet form per project or role. The app fills in frozen source references. The bookkeeper composes facts and stories, and an independent validator checks the exact draft. The app publishes only a coherent bundle for the current saved generation.

Preparation keeps call records, leases, and retry budgets. The Knowledge page displays preparation status and offers retries for eligible interrupted work. Preparation is disabled for live portfolio data pending M3. The M4 plan preserves source references as bookkeeper lookup handles and keeps them out of resume wording.

## Verification

- 51 database regression tests passed across preparation, storage, archives, import and deletion. After the final form changes, 13 focused contract and preparation tests passed.
- Independent review found no remaining blockers in the reviewed queue, worker and atomic completion code. Its cancellation and retry-budget recommendations were addressed.
- The final fictional live smoke test used the subscription-authenticated Codex adapter directly with the production packet prompt, schema and attestation code. Two calls produced a ready packet with two facts and one accomplishment. Model call time totalled 20.391 seconds. Reported usage was 44,298 input tokens, zero cached input tokens and 810 output tokens. Queue and publication behavior were verified separately in the database tests. The smoke test does not measure production setup, queue wait or tailoring cost.

The production app was not migrated as part of this review. M3 will reconcile and prepare the real portfolio. M4 will integrate packet-backed tailoring and planner clarification.
