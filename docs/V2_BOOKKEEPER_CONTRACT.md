# V2 backend bookkeeper — design contract

For preparation instructions and implementation checks, see the [bookkeeper agent guide](V2_BOOKKEEPER_GUIDE.md).

Status: M0 design draft, reflecting the user's approved direction and clarification. Not an implemented service. December 4, 2026, America/Phoenix.

## Responsibility

Maintain the relationship between project/role packets, underlying KB/context/metrics, source revisions and published bundles. Perform ordinary identity/hash/status/export work deterministically. Use AI for semantic preparation/validation and focused source clarification when it is needed; do not spend model calls on bookkeeping code can perform.

Normal use remains: save portfolio information, then request a tailored resume. Packet creation, updating and export happen behind that existing flow. Three tailoring roles remain planner, editor and reviewer; the bookkeeper is a separate backend capability, not a mandatory fourth model turn on every run.

There are two operating triggers: **primarily**, saved changes to project/role information cause the bookkeeper to maintain the affected packets and their source relationships; **occasionally**, a planner question during tailoring invokes a focused clarification. No information change and no question means no bookkeeper AI work. It does not automatically inspect or revisit every tailoring run.

## Preparation responsibilities

- Detect relevant entry changes, coalesce saves and schedule only affected preparation.
- Supply immutable current originals and applicable matrix material to the preparation workflow.
- Check stable source/packet/fact identities, parent hashes, validation status and completeness before publication.
- Maintain current/superseded/conflicting relationships without erasing history or inventing facts.
- Publish coherent ready manifests; late work cannot replace newer source versions.
- Preserve independent semantic validation; the bookkeeper cannot certify its own unsupported narrative as new fact.

## Tailoring clarification request

The app provides a narrowly scoped request on behalf of the planner. Format and function names are implementation choices. The semantic request contains:

- Active tailoring run ID and frozen bundle ID.
- Relevant entry/packet revision and fact/source identifiers if known.
- A specific question or missing detail, with why the packet did not answer it.
- The permitted response/source budget and original-snapshot scope.

Example: “For this order workflow, which frozen evidence describes what the concurrency tests verified, and what contribution did the candidate make?” This is a source clarification, not a request to invent a metric, rebuild the portfolio or select the resume's projects.

The planner drafts from the packet's facts, metrics and qualifications. Original-source references are opaque lookup handles for the bookkeeper. When a detail is unclear, send the relevant packet data, its reference and a focused question. The bookkeeper resolves the handle against the entry's frozen app sources and returns the supported clarification and any qualifications. Keep source IDs, snapshot IDs, original-field paths and citation markers out of resume bullet text and the rendered document. Internal fact IDs can still bind draft claims to evidence for verification.

Try deterministic fact/reference lookup first. If interpretation is necessary, a bounded AI clarification reads relevant original passages from the run's pinned snapshots. Avoid resending the entire KB. Exact-version repeated answers may be reused; reuse must include question/scope and source/packet/policy versions so different revisions are not conflated.

## Response contract

Return a focused answer with original references, relevant eligibility/ownership/measurement qualifications and an explicit outcome:

| Outcome | Meaning and caller behavior |
| --- | --- |
| Answered | Supported by the frozen entry's packet or original sources; expose stable references and bounded supporting evidence for reviewer verification |
| Not in frozen sources | The requested fact is unavailable; omit/narrow the claim or record the honest gap |
| Conflict | Frozen sources materially disagree; return the conflict and qualifications without silently choosing a new fact |
| Needs preparation | Packet support is incomplete or a newer source version is required; record a preparation issue rather than rebuilding during tailoring |

If an answer introduces eligible source-backed detail omitted from the packet, save it as an immutable run-specific evidence supplement with the same frozen parent IDs. Validate references, entailment, metric scope, contribution boundaries and final printed wording. A valid reference ID alone is not sufficient proof. The final reviewer receives that supplement. Original frozen packets/manifests remain unchanged.

If support exists only in information added after the run froze, report that limitation. Do not silently import live facts. An ordinary future preparation may publish a newer bundle; using it requires an explicit new/refrozen run, preserving prior outputs and usage.

## Boundaries and controls

Maintain a separate Q&A packet across tailoring runs. Log each actual planner question and the bookkeeper's answer or unresolved outcome. Each record carries the entry, source and packet revisions, question scope, supporting references, qualifications and validation status. Keep the question history available to the bookkeeper. The app supplies only applicable, validated answers with the project and work packets. A prior answer can resolve a later equivalent question when the frozen evidence and scope still match. Revalidate on source changes. Preserve older answers for history and exclude them from current drafting evidence.

For a new answer during tailoring, retain the frozen run supplement before considering it for future reuse. Apply the same eligibility and ownership rules as other packet facts. Reuse must preserve distinctions such as candidate implementation versus later audit work. Keep reference handles out of resume wording. Record answer reuse and payload size alongside clarification calls to test whether carrying the Q&A packet improves consistency, runtime and total tokens across repeated runs.

The bookkeeper cannot rewrite user source facts, change frozen Education/header, alter the active packet bundle, select the project allocation, approve the final resume, weaken checks, or substitute a billing/provider path. It does not loop recursively with the planner or trigger new packet-preparation inference inside the tailoring workflow.

Bound clarification requests, retries, reopened source volume and response size. Exhausted budgets yield a visible unresolved result or narrower supported claim, not fabricated certainty. Repeated omissions create preparation-quality issues for future publication; they do not justify routine full-source processing on every run.

Record initial/update preparation costs separately. Clarification initiated by a tailoring run is part of that run's total cost, with a separate fallback subtotal; do not hide it in preparation or exclude it from the efficiency comparison. Keep cached/uncached input, output, latency, failures and unknown usage explicit.

## Acceptance examples

- A complete packet answers ordinary drafting questions without invoking the bookkeeper.
- A focused clarification returns the candidate's supported contribution and test scope from the correct frozen entry; unrelated entries/live edits cannot leak into the answer.
- An unsupported performance request returns no evidence rather than extrapolating a benchmark from implementation scope.
- A planned/superseded passage is not promoted to eligible proof; a current correction is traceable.
- A source edit during clarification does not alter its frozen answer or active packet bundle.
- Repeated exact-version questions can reuse validated answers without new inference; changed questions/sources cannot receive an incorrectly cached answer.
- A packet omission produces a validated run supplement when supported, a future preparation issue, and measurable fallback usage.
- Quota, cancellation, failed validation and conflicting evidence preserve history and do not publish partial packet updates.

The preparation worker uses bounded calls and durable scheduling. No new user-facing packet workflow or always-running agent is required by this contract.
