# V2 M4 packet-backed FAANG tailoring

## Run guidance

The app freezes the published portfolio, applicable reviewed Bookkeeper Q&A, and the executable policy at the start of a packet-backed SWE run. A retry uses that same evidence. The current policy is `faang-packet-tailoring@1`. See the [mode and guide index](tailoring/README.md) for the writing standard, agent instructions and frozen versions.

- **Planner.** Read the JD and assess eligibility separately from the strength of the resume. Compare the full eligible portfolio, shortlist exactly five eligible projects, and compare feasible page allocations. Use three to five projects when the evidence supports them. Give open-stack roles complementary breadth and focused roles more depth, while preserving both. Consider reducing Experience when another project or additional engineering evidence does more for the JD.
- **Accomplishments.** Show what problem the work solved, the candidate's contribution, and the engineering mechanism or verified result that makes it credible. Use XYZ where it fits, preserve scope on metrics, and keep strong qualitative results. Evaluate each project across all supported competencies. For example, a card-game project can demonstrate OOP, ordered search, backend design, testing, or deployment depending on what earns space for the role. Use technical terms naturally, especially when they explain the work. Use Technical Skills for supported JD keywords and CI/CD where appropriate. Describe AI assistance when relevant or needed for accurate attribution.
- **Editor.** Preserve approved factual content and project links while fitting the page. Header and Education, including coursework, come from the protected template and profile. Technical Skills remains tailored.
- **Bullet focus and allocation.** Give each bullet one engineering accomplishment. Separate independent contributions and keep direct validation with the behavior it checks. Compare concrete broader and leaner layouts. When a weaker project crowds out useful engineering detail, shorten it or remove it. The reviewer checks every rendered bullet and calls out material splits or reallocations before approving the page.
- The packet planner and reviewer use the established FAANG writing and breadth/depth guidance. The final reviewer records a separate page-allocation decision after seeing the rendered page and its space estimate. Require three substantive bullets as a baseline, allowing two when justified on new runs, compare a concrete use of the available space, and request a correction for material omissions independently of the grade.
- **Independent reviewer.** Check the printed resume, evidence support and attribution, JD coverage, readability, and page allocation. Challenge meaningful omissions within the eligible evidence. Use the [quality benchmark](V2_RESUME_QUALITY.md) to calibrate engineering evidence and readability. Display the simulated grade as informational. A strong resume can score lower against a lower-fit JD.
- **Bookkeeper.** Normal runs receive prebuilt project and work packets with applicable Q&A. A focused question may include a packet reference so the Bookkeeper can retrieve relevant evidence. A different review execution must validate an answer before it can be reused. Keep internal references out of the PDF, and report a genuine evidence gap when a claim cannot be supported. Packet preparation takes place in the separate saved-edit workflow.

The packet-backed path is enabled for FAANG SWE on the app service with `DOSSIER_PACKET_TAILORING=1`. Legacy jobs retain their original input and replay policy.

## Verification

The focused regression suite passed 40 tests across packet storage, the queue runner, and resume edits. Coverage includes immutable inputs on reclaim, missing publication handling, source and answer validation, and grouped evidence on edited bullets. The independent review also led to pinning the policy digest, checking the actual edited content, and recording separate answer and review execution provenance.

The isolated fixture uses fictional evidence. The release comparison is in [M5 release verification](V2_M5_REVIEW.md).

The live fictional run reached Pending submission with a one-page PDF and a simulated grade of 88/100. The attempt took 50.9 seconds excluding queue wait. Its four model calls reported 92,578 input tokens (61,440 cached and 31,138 uncached) and 1,935 output tokens. A separate Bookkeeper check produced a reviewed answer and reused it with no further model calls.
