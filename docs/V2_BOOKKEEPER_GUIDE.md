# Bookkeeper agent guide

Use this guide with the [bookkeeper contract](V2_BOOKKEEPER_CONTRACT.md). The bookkeeper maintains source-backed evidence packets for the app. The tailorer uses those packets to choose evidence and write for a job.

## Prepare an entry

1. Receive the app's frozen project or role identity and originals. Carry forward the candidate's settled ownership answers and the scope of dated verification. The app supplies IDs, source hashes and revision metadata.
2. Fill the shared form with purpose, evidence, facts, metrics, accomplishments, context, coverage, conflicts and gaps. Explain what the entry does and preserve distinct supported concepts across the whole entry. Leave unsupported sections empty. Preserve precise ownership, numeric qualification and status. Public deployment, tests and ongoing production operation are separate claims.
3. Keep passages exact and use same-entry references. A current fact can cite only current evidence. Preserve historical observations as dated context and supersede only claims explicitly replaced by later evidence. Record unresolved conflicts and missing facts without guessing.
4. For initial preparation and every update, process one entry and one source slice or form field per generation call. Never request the entire form in a single model turn. Reuse validated checkpoints for identical inputs. For an isolated passage replacement, rebind the exact quotation and revise only its dependent facts when the existing references remain valid. Otherwise assemble from individual source slices followed by purpose, metrics, accomplishments, context and gaps. The app owns identifiers, leases, checkpointing and assembly. Preserve the order of events and distinguish original implementation from later development assistance.
5. Assemble and mechanically validate the draft, then submit it to a separate semantic reviewer with the frozen originals. Validate factual support, coverage, ownership, metrics and conflicts. A passing review must bind to the exact source and content digests. An interrupted attempt or unresolved material issue stays out of the eligible bundle.

## Export and later clarification

The app publishes a coherent complete bundle and supplies eligible packet views. Export is deterministic. References stay available to the bookkeeper for lookup and to the app for verification. They stay out of resume wording.

The complete bundle serves both tracks. Before handing packets to a tailorer, the app must select entry IDs using the frozen `includeSwe` or `includeData` field for the target track. An unfiltered export is suitable for bundle verification. It is not the input to a track-specific tailoring run.

For app publication, use the entry source IDs and next revision from `packetPreparationInput` before independent validation. A private pilot file uses a local snapshot identity. Matching source text makes that draft reusable, but it still needs binding and validation against the authoritative app input before publication. Do not rewrite the source or content digest on an existing attestation. Publication checks the exact ready revisions, complete entry inventory and current desired source set. Export the published bundle and compare its manifest against the current 17-entry inventory before reporting completion.

1. Capture the current app source set with `requestPreparedSources`. Confirm the inventory contains 15 projects and two roles. For each staged packet, compare the entry descriptor and complete original fields with the authoritative input. Rebuild changed entries from their new sources.
2. Bind matching drafts with `rebindPacketDraft`, independently validate the bound candidate, and save the attested revision with `savePacketRevision`. Retain the source-set ID and each saved revision ID. If the source set or revision advances during preparation, reload it and recheck the affected entries.
3. Publish the complete revision list with `publishPreparedBundle` using the expected current bundle ID. Read the active bundle back through the app and compare `exportPreparedEvidence` against the captured inventory. Confirm each entry appears once, its revision and digest match the published manifest, and the export contains only eligible facts. Repeat the export and compare its digest to verify determinism.

The app can save independently validated answers under the frozen bundle, entry, packet digest and current fact IDs. The tailoring handoff reads those saved answers with the track-eligible packets in a single snapshot. Entries outside the target track and answers tied to another bundle stay out of the payload.

In a packet-backed run, a focused question identifies the frozen entry, fact references and precise gap. The runtime checks the frozen Q&A first. If there is no match, it resolves the references against the frozen bundle and supplies bounded excerpts to the Bookkeeper. A separate Bookkeeper reviewer evaluates the answer using the same excerpts. Only independently supported answers enter reusable Q&A. Unavailable, conflicting and preparation-needed outcomes are recorded on the run, separately from reusable answers.

The bookkeeper does not rank projects for a JD or write resume bullets. The planner compares evidence across all eligible entries. Any new detail found during a run can inform future preparation. The active run retains its frozen evidence.

## Implementation checks

- [Preparation prompts and form](../src/lib/evidence-packets/preparation-task.ts) define the inputs, blank form, builder output and review criteria.
- [Preparation lifecycle](../src/lib/evidence-packets/preparation.ts) implements source scheduling, leases, call records, independent attestation and bounded retries. [Preparation tests](../src/lib/evidence-packets/preparation.db.test.ts) exercise reuse, cancellation, interruption and publication fencing with fictional sources.
- [Storage and export](../src/lib/evidence-packets/storage.ts) enforce exact revision identity and complete bundles. [Storage tests](../src/lib/evidence-packets/storage.db.test.ts) verify rejection of incomplete publication and successful export of all 15 fictional projects and two fictional roles.

When reporting an initial build, distinguish structurally valid drafts, independently reviewed private packets, and app-published revisions. Include confirmed counts for each and report missing or stale entries explicitly.

The initial live handoff was verified on December 11, 2026. The active local bundle contained 17 independently reviewed revisions, with 16 eligible for SWE and 17 eligible for Data. Repeated full exports matched, the track filters excluded the Data-only work role from SWE, and the bookkeeper looked up exact frozen evidence for a published metric. The local publication verification record is kept in the private workspace.

For M4 local verification, set `DOSSIER_PACKET_TAILORING=1` on the app service and select FAANG mode with the explicit SWE track. A new run freezes the published bundle, its matching profile and applicable Q&A when claimed. Reclaims use the persisted input. Previously frozen runs, V5 mode and the other track settings keep their existing path during the opt-in rollout.

Carry forward confirmed KB facts and dated verification within their recorded scope. If a draft links a fact to the wrong passage, repair the link using the saved evidence. Lack of a new check does not invalidate a recorded deployment or completed verification. State present-day availability or broader behavior only when separately supported.
