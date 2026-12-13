# Tailoring guides

V2 identifies the application and how it delivers evidence. V6.7 identifies the editorial standard refined during the Amazon iterations. The final submission included further manual edits. It sets the quality bar without supplying facts or a required project list.

| Setting on a fresh run | Evidence | Guide |
| --- | --- | --- |
| FAANG, SWE, packet mode enabled | Published packets and reviewed Q&A, with focused Bookkeeper lookup | [Writing standard](v2-writing.md) and [agent instructions](v2-agents.md) |
| FAANG, SWE, packet mode disabled | Frozen KB, engineering originals and matrix | [Legacy V6.7 with allocation correction](legacy-v67.md) |
| V5 or default, including Auto and Data | Frozen KB and posting | [Legacy V5](legacy-v5.md) |

Packet mode is the existing DOSSIER_PACKET_TAILORING=1 switch. A missing bundle requires preparation. It does not silently switch a job to legacy mode. The queue pins evidence and guidance for retries.

## What carried forward

| Pre-packet guidance | V2 equivalent |
| --- | --- |
| Sections 1–5 | Writing §§1–5 cover two audiences, accomplishment selection, flexible XYZ, skill placement and scoped evidence. |
| Sections 6–7 and the allocation correction | Writing §§6–7 compare credible whole pages including shorter Experience, preserve professional ownership and distinguish unrelated results. |
| Sections 8–9 | Agent instructions assign inputs and outputs per stage. Same-entry fact IDs replace original quotations for tailoring. The Bookkeeper alone handles cited passage lookup. |
| Sections 10–12 | Writing §§8–12 and independent review apply the research and annotation lessons without importing candidate facts, historical scores or source retrieval tasks. |
| V6.7 and minor refinements | Compare five candidates and display three to five complete projects. Preserve three substantive bullets as a baseline, allowing two when justified, demonstrated fundamentals, varied truthful ownership, estimate scope and frozen coursework. |

Only planning sees all eligible packets. Composition and review see the shortlisted projects and roles. The editor returns approved content exactly. The app renders it. The reviewer assesses the actual render and sends material findings through the existing correction cycle. No additional model stage is required.

## Maintenance

Edit the two V2 Markdown sources and run `node scripts/bundle-tailoring.mjs` before building both services. The app and worker use the same bundled text. The legacy files are verified reading copies of the existing bundled guidance. Keep historical instructions and schemas available for replay when changing versions. Run `guide-parity.test.ts` to check bundle parity, isolation and prior-version behavior.
