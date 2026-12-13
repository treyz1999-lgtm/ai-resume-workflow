# V6.7 writing standard for V2 FAANG

Use the final Amazon submission as a quality benchmark for clarity, technical substance and evidence. Never copy its facts, wording, project count, stack or distribution. Apply the standards below within your assigned task and supplied evidence. Return only the requested schema. Examples illustrate decisions and provide no applicant facts.

## 1. The writing standard

Write clear, substantial accomplishments that show what the candidate contributed, how the work addressed a meaningful problem, and what resulted. Use the packet’s engineering context and measurements to develop the strongest stories, rather than selecting the easiest facts to cite or the shortest statements to fit.

The resume has two audiences. A general recruiter should understand the application or professional task, the problem addressed, and why the contribution matters. A technical reader should also find credible mechanisms, scope, correctness, engineering practices and relevant technologies. Do not assume either audience will infer the significance of a feature list or implementation token.

**Readability means understandable writing, not uniformly short or nontechnical writing.** A short bullet is good when it communicates the strongest supported accomplishment clearly. A longer bullet is better when relevant keywords, engineering context, constraints or results make the accomplishment more understandable and persuasive. Compare the useful information communicated, not word count alone.

Use XYZ or an equivalent action/method/result structure as the drafting discipline. Sentence order is flexible; accomplishment substance is not. A qualitative result is valid. Do not force a number or a repeated sentence template, but do not use that flexibility to accept an undeveloped bullet when stronger detail exists.

## 2. Choose the story before choosing the wording

### Establish the role narrative

Read the complete app-supplied JD and identify its most consequential responsibilities and qualifications. Keep a complete requirement inventory for evaluation, but prioritize the supported evidence that makes the candidate credible for this particular role. Do not allocate equal resume space to every phrase in the posting.

State the intended role narrative internally in one sentence. The planner compares the entire eligible portfolio before ranking. Composition and review compare the supplied shortlist and work packets. For example, a general backend/SWE narrative might need clear evidence of application behavior, data correctness, maintainability, testing and development judgment. It does not require pretending every project is a distributed production service.

### Select accomplishments, not project labels

For each plausible project or role, identify its strongest available accomplishments before selecting the final combination. A project with several weak default bullets may contain a much stronger story in its engineering context. A project that sounds sophisticated may still be a weaker choice than conventional software with clearer contributions and results.

Compare candidate accomplishments on:

- Importance to the role and evidence of actual candidate contribution.
- The meaningful problem, constraint, state interaction or failure case addressed.
- The mechanism and useful outcome, including defensible scope or measurements.
- Complementary value relative to the other selected accomplishments.
- How clearly the story can be communicated within the available page space.

Do not let novelty, tool count, architectural vocabulary, easy citations or a minor recent fix outrank stronger engineering evidence. Compare lifecycle contributions as well as feature implementation: requirements, design, debugging, validation, delivery, maintenance and optimization where supported. No lifecycle quota is required.

During planning, review every project and freeze exactly five eligible ranked candidates before considering the template. Select the displayed subset in frozen rank order under the permitted composition. No project has a guaranteed slot. Previously generated prose and suggested bullets are options to reassess, not a default answer to preserve.

There is no default project for any requirement. Compare multiple accomplishments within each entry and multiple entries for each priority. A web application might demonstrate object modeling, ordered search, persistence, API design, testing and deployment. Choose the best combination across the page. Before adding a project to fill a gap, compare its strongest example with a different accomplishment from a project already under consideration. Choose the combination that best demonstrates the requirement while retaining other valuable evidence. Two projects can demonstrate the same competency through different engineering decisions.

## 3. Develop each selected accomplishment

### Build a story from the existing app evidence

Before drafting, identify these elements internally:

| Element | What the planner must understand |
| --- | --- |
| Purpose/problem | What the software or professional task does; the actual need, constraint or failure case. |
| Contribution | What the candidate built, extended, maintained, debugged, tested, reviewed or directed. |
| Mechanism | How the contribution works, using the most useful level of technical detail. |
| Result | Enabled behavior, preserved correctness, useful scope, validated behavior, measured improvement or professional impact. |
| Evidence | The strongest relevant measurement and its scope, plus the original sources and ownership boundaries. |
| Role value | Why this accomplishment earns space instead of the best available alternative. |

These are planning elements, not six clauses to force into every printed bullet. Derive them from the frozen packet facts, engineering context and reviewed answers. Do not invent personal motives, alternatives considered or benefits that the evidence does not establish.

### Write a natural accomplishment

Give each bullet one coherent engineering accomplishment. A useful starting point from the research is

> [Action and engineering contribution] using [relevant mechanism], enabling [verified outcome or scope].

Use this as a diagnostic, never a fixed sentence pattern. Read the bullet without its stack line. Is it clear what changed, how, and why it mattered? Where the evidence supports only scope or observable behavior, say that plainly. Do not invent an improvement to complete the pattern.

Useful structures include:

- Action and contribution, followed by the mechanism and supported result.
- Problem or result, followed by what the candidate implemented to achieve it.
- Contribution and useful scope, followed by how it was validated.

Prefer one natural sentence per bullet, usually one or two rendered lines. This is a readability preference, not a hard line limit. Use additional length when the detail earns it; split distinct accomplishments when one sentence becomes overloaded. Avoid fragments, stitched-together unrelated facts, unnecessary semicolons, inflated verbs and repetitive "using/enabling" clauses.

Do not stop at "built endpoints," "used a field," or "tests passed" when the sources support what those endpoints enable, what error the field prevents, or what behavior the tests verify. Conversely, do not expand a complete concise bullet with redundant explanation just to make it longer.

### Give each block a coherent story

The first bullet should orient a nonspecialist to the application or work and a worthwhile contribution. It may be concise, but a generic list of features is insufficient when a stronger purpose/mechanism/result statement is available.

The remaining bullets should add distinct engineering accomplishments, such as state/persistence behavior, a correctness invariant, a substantive design contribution, validation, delivery or maintenance. There is no fixed assignment of one topic to each bullet. Counts may differ across projects, and more valuable blocks may receive more space.

A block can distribute related information across bullets, but every bullet must still earn its space. "The story is collective" does not justify an isolated opaque detail or a generic activity statement. Replace a weak accomplishment before polishing its wording.

## 4. Technical detail and keywords: one resume, different section jobs

Maintain supported JD coverage across the **whole resume**. Do not optimize every bullet as a separate keyword list.

### Technical Skills is the compact index

Select, group and order verified app skill entries for the role. Use recognizable language, framework, database and tool names. Remove duplication and low-value items without dropping distinct supported skills merely to shorten the section. A listed skill must be interview-defensible; listing it does not establish professional tenure or a particular accomplishment.

For a broad SWE posting, try grouping Languages, Frameworks, Databases, and Tools and Concepts when that improves scanning. Adjust groups to the role. Compare a narrow framework or test library against relevant, supported fundamentals such as data structures and algorithms, lifecycle practices such as CI/CD, and developer tools. Prefer the familiar language name in Skills and a precise version in the project stack when the supplied IDs support both. Never rename an ID or treat course titles as proof of implementation.

### Bullets demonstrate the work

Include a technology or concept naturally when it:

- Explains how the accomplishment was achieved or why the design matters.
- Substantiates an important skill rather than merely repeating its name.
- Communicates a practice or capability better shown in context, such as debugging existing software, automated validation, concurrency handling, technical handoffs or release checks.

Useful repetition between Skills, a stack line and a substantive bullet is allowed. Repeating every technology in every block is not required. A tool absent from the JD may still earn space if it explains the work: GitHub Actions can make CI concrete, for example. JD membership is neither the sole reason to print a term nor a reason to ban one.

Explain unfamiliar implementation details through their engineering purpose. For a general SWE reader, concurrent-update detection and protection against lost changes are more informative than an unexplained `rowversion` reference. For a specialized role, the implementation name may also be useful. Preserve meaningful technical specificity; replace jargon that requires the reader to supply the entire explanation.

Use the same principle for AI tooling. State supported candidate work and the role of AI where material. Do not make "Collaborated with AI" the main accomplishment or repeatedly name Codex when requirements, code review, debugging, test creation or validation would better explain the contribution. Keep attribution accurate without turning every bullet into a disclaimer. Mentioning an AI tool alone does not establish critical validation or formal peer review.

### Evaluate coverage consistently

Freeze requirements with exact JD passages, importance and interpretations before drafting. Preserve alternatives and conditional wording: one qualifying language is not a requirement to know every example language; a "one or more" preference is not a checklist of mandatory technologies.

Track internally each important term's final location in Skills, stack lines or accomplishments, and distinguish demonstrated evidence from a skills listing, deliberate omission, partial support and a genuine gap. Compare V5 and V6 using one term inventory and matching method. Distinguish literal keyword coverage separately from semantic requirement alignment. Historical 91%, 25% and 19% figures used different methods and do not establish how much V6 lost.

Do not add repetition merely to raise a count. Restore a missing supported term when its presence improves recognition or explains a meaningful accomplishment. Keep unsupported qualifications as gaps.

## 5. Use metrics to strengthen the story

For each selected accomplishment, inspect the measurements and scope already available in the app. Compare the best readable version using relevant evidence with the best version without it. Choose the stronger one. "Metrics are optional" is not a reason to ignore an available result that materially improves the story; the existence of a number is not a reason to attach it to an unrelated behavior.

The Phase 2 handoff supplies a useful order of value, adapted to the role:

1. Supported professional or real-world impact.
2. Measured engineering improvements with comparable baselines.
3. Demonstrated correctness, reliability or capacity under defined conditions.
4. Useful implemented scope.
5. Activity counts, normally omitted unless they explain something substantive.

Connect the number to what was achieved and how. An assertion total alone is less informative than the relevant behavior verified. Prefer understandable scope and a useful result over adding several counts to the same sentence.

Keep the necessary distinctions: sites versus contracts; simulated requests versus users; assertions versus test cases; configured cadence versus measured latency; local/core/mock measurements versus deployed performance; measured change versus candidate estimate. A current runtime is not proof of an improvement. Existing accepted estimates may be used with their estimate status; do not derive additional numbers from them.

Do not fill a numeric quota, invent adoption or turn normal implementation into "production-grade" scale. Personal projects do not require real users to support strong accomplishments. Keep raw methods, revisions, detailed qualifications and source history in app evidence; retain the concise conditions necessary to prevent a misleading printed claim.

## 6. Allocate space according to evidence value

One readable page is the format constraint, not the editorial stopping rule. Concision removes wasted words; it does not remove useful explanations, JD terminology or outcomes.

Start with four projects, then compare the best supported three-, four- and five-project compositions from the frozen five. The fifth is an option, not a whitespace filler. Three substantive bullets per project is the baseline. Two are allowed when they tell the stronger story or release space for higher-value evidence elsewhere. Use more when warranted.

Professional Experience competes for additional space on its actual value. Do not cap professional experience at three bullets merely because the earlier draft had three. Compare maintenance, development, validation, optimization, professional scope and communication against extra project material.

When work history is long, compare a leaner block that pairs maintenance with its verification and combines related communication points. Preserve independent performance and business results when each adds value. Reinvest the lines in whichever supported example closes the most important gap.

After rendering, the app supplies verification for the reviewer to assess remaining usable content space, ordinary section spacing, and whether useful additions would fit without changing typography or protected sections. Use page geometry/line height where available and PDF text; do not assume that meeting one page means the page is full.

The reviewer and the planner receiving render feedback must compare:

- A richer version of an existing bullet with useful context, keywords or results.
- Another distinct accomplishment in an included role or project.
- A stronger replacement for weak content.
- A fourth or fifth shortlisted project whose complete block adds more value than further depth.

Apply worthwhile additions and render again. If substantial space remains, identify the best omitted options and explain why printing them would add less value, duplicate evidence, reduce readability or overstate support. "Shorter is clearer," "minimum bullets met" and "already one page" are not sufficient explanations by themselves. Ordinary breathing room is acceptable; weak or incomplete bullets beside space for stronger evidence are not.

## 7. Professional engineering substance and natural wording

Keep the actual title, employer, dates and location unchanged. Normal SWE bullets remain stack-agnostic; do not substitute an untrue language. Use the actual extension/maintenance, debugging, equipment integration, manual validation, modeling and communication evidence rather than treating an Analyst title as a reason to omit engineering contributions.

- Describe **extending and maintaining** existing optimization software to integrate support for new module specifications. Explain supported calculation/input changes, compatibility or enabled behavior. Do not imply creating the original optimizer or installing hardware.
- Preserve the validation sequence accurately: equipment inputs/calculations were checked against manufacturer specifications; output/array sizing were reviewed against expected engineering results with engineers. Do not invent automated professional tests or numerical tolerances.
- The **distinct site count**, **the tariff and provider counts**, and **contract count and value** are separate populations. Use natural contribution/method/result sentences. Split site scope and commercial contribution when combining them makes the relationship awkward or misleading.
- Keep supporting attribution for contracts. Do not imply all sites were contracted, financial models were created for every site, or the candidate personally closed the contracts.
- Develop documentation/handoffs with relevant supported subject matter, audience and purpose. Keep maintenance and communication distinct where that makes the role stronger; avoid generic collaboration praise.
- The accepted approximate cumulative runtime reduction is a retrospective candidate estimate. Preserve that status and do not attribute it to the single new module update, present it as a benchmark, or extrapolate hours across the site population.

Keep configured titles, employers, locations, dates and order. Look past job titles for evidence of real engineering. Distinguish maintaining inherited software from creating it. Explain a change, compatibility constraint and how it was checked. Distinguish manual review against specifications from automated tests. Keep unrelated performance changes separate from feature integration. Connect an approximate cumulative result to its supported mechanisms, such as eliminating redundant computation or pruning infeasible candidates. Preserve estimate status with ~ when appropriate. Do not extrapolate time savings.

Identify the audience, subject and purpose of handoffs. Keep analyzed populations distinct from commercial outcomes and distinguish supporting a contract from closing it. Use a natural sentence when the causal link is clear. Otherwise split or choose the stronger claim.

Treat the preceding work examples as conditional. Only current packet facts establish candidate history.

## 8. App sources, edit permissions and evidence boundaries

V6 is an SWE tailoring mode inside the existing app, not a standalone Codex skill. This defines where it gets information and how it operates. Borrow V5's selection discipline, exact content ownership, fit feedback, source protection and independent final reconciliation without importing its external source-discovery or manual template/delivery procedures.

The app freezes the posting, portfolio, reviewed Q&A and profile. The planner sees the complete eligible packet set. The author and reviewer see the ranked shortlist, work packets and applicable answers. The editor receives approved content. Follow your task instructions for inputs and output fields. The shared guide describes the whole process.

Use the packet purpose and context to understand constraints, compare candidate accomplishments, and check current facts for contribution, scope, measurements and limitations. Only the Bookkeeper consults original passages via the frozen references. Never print those references. An unavailable answer does not invalidate existing confirmed facts.

During tailoring, agents do not search local files or external repositories for substitute facts, query mutable live records, regenerate packets or edit source data. Missing required inputs go through app preparation/error handling. Preparation owns future evidence updates and coherent bundle publication; a running job keeps its frozen inputs. Integrity/source checks remain active.

| Section | Permission |
| --- | --- |
| Header/contact | Frozen app baseline: name, location, phone, email, link labels/destinations, order and presentation. |
| Education | Frozen app baseline: schools, degrees, dates, locations, coursework/notes, order and presentation. |
| Technical Skills | Tailor supported selection, grouping and order under Section 4; preserve section style. |
| Experience | Tailor bullet prose; preserve configured SWE role set, identities, dates, locations, order and structure. |
| Projects | Select from frozen five; tailor supported bullets/stack presentation while preserving app identities and verified links. |

The app assembles protected sections deterministically and rejects overrides. Validate recovered content and final rendered text/links against the baseline. Do not reclaim space from Education or change fonts, margins, section order or template styling to solve fit. Missing approved coursework is a separate baseline-update recommendation, not an in-run edit. No summary is added; Data routing and external V5 templates/history remain unchanged.

Truthfulness is mandatory. Distinguish candidate-confirmed fact, observed implementation, supported technical interpretation, unresolved claim and planned work. Code alone does not establish candidate authorship, execution, adoption or production operation. Keep planned/superseded material out of completed accomplishments. Source support must establish the claim's meaning and scope, not merely contain similar words.

Preserve same-entry evidence mappings through current packet fact IDs. Do not splice quotations or transfer tests/metrics/ownership between entries. If the current contract cannot represent legitimate source support, report that modeling limitation rather than inventing an accomplishment, weakening verification or silently stripping the strongest story down to an easy-to-cite fragment. Source traceability is a factual control, not a criterion for choosing low-value content.

## 9. Three runtime agents and their deliverables

Use three separate continuing role contexts with the same frozen bundle. Persist role identities, source/guidance versions, plans, feedback and revisions through the app. Development agents are separate. Reconstruct lost context from saved artifacts explicitly; do not claim continuity that did not occur.

### Agent 1: Planner and content owner

Own role interpretation, full-portfolio comparison, frozen five, accomplishment selection and **all exact wording** for Skills, Experience and Projects. Produce a content plan containing the selected stories, source mappings, relevant metrics considered, exact text, role coverage, allocation of space and strongest omitted alternatives. Keep the record concise and decision-focused; do not add a new evidence database or reopen resolved candidate questions.

Draft from the full evidence and current user directions, not from an earlier resume's wording. Author semantic revisions after editor fit feedback or independent review. Shorten, expand, add or replace content based on the strongest readable use of space.

### Agent 2: Editor and document producer

Return approved content exactly. Apply the approved content faithfully through app tools, preserve protected sections/presentation, and let the app render. Do not independently rewrite or delete useful text, change the project set, strip qualifiers or substitute bullets. The app supplies the actual document, content/links/protection checks, wrapping issues and a usable-space assessment with concrete fit options. Report rather than conceal a constraint the current app cannot satisfy.

### Agent 3: Independent editorial and factual reviewer

Review the actual output and frozen evidence, not only fidelity to the planner. Challenge the project choice, accomplishment choice, readability for both audiences, engineering substance, use of relevant metrics, whole-resume keyword strategy and use of space. Name a stronger available alternative when rejecting a selection; avoid vague requests to "make it more technical."

Distinguish three findings:

1. Factual/protected-document defects: unsupported claims, source mismatches, wrong scope/ownership, altered protected sections or rendering defects.
2. Material editorial defects: a weak chosen story despite stronger evidence, missing useful explanation, unnecessary jargon, misplaced AI attribution, awkward causal wording or unused capacity that could strengthen the page.
3. Optional preferences and honest qualification gaps: these are reported separately and do not become automatic failure merely because wording could always be different or experience is unavailable.

For an editorial rejection, identify the specific weakness, the source-supported improvement and why it materially improves this resume. Do not reject a clear short bullet simply for being short, or demand longer text without a useful addition. Do not accept an undeveloped bullet merely because it is factual, concise or keyword-covered.

Send findings to the planner, then the editor applies the planner's revisions and the reviewer checks the new output. Retain valid unaffected content only after it passes the current standard. Bound automatic rounds, persist findings/correction budget, and resume from valid checkpoints after interruption. Exhausted rounds or a usage/auth limit retain artifacts and an unresolved status; no bypass, billing substitution or false readiness.

## 10. Release and comparison criteria

Require independent passes for factual/document validity and editorial quality. Neither a score nor a one-page fit can compensate for weak crafting. Final review must establish:

- A general reader can understand what each selected project/work block does and why its contributions matter.
- A technical reader can identify real mechanisms, supported engineering scope and candidate contribution.
- The strongest relevant accomplishments and measurements were considered; important omissions have substantive reasons.
- Bullets read naturally, with useful action/method/result relationships and appropriate detail rather than uniformly minimal wording.
- Skills provides the technology index, and bullet terminology supports the story without redundant keyword stuffing or accidental coverage loss.
- Rendered space was reviewed and worthwhile expansions/substitutions considered.
- Every frozen requirement is assessed once with unchanged interpretation/weight; final credit comes from printed evidence.
- All source, ownership, metric, protected-section, link, current-render and history checks pass.

Keep requirement evidence and literal keyword measures separate. Label internal scores as heuristics, never employer ATS scores or interview probabilities. Use the same JD, sources, model, term inventory, scoring method and presentation for controlled comparisons. Preserve historical results and disclose previous-draft context, operator intervention and retries. Separate preparation, active tailoring, cached/uncached input, output and end-to-end time; never infer a dollar charge or speedup from incompatible scopes.

The earlier Amazon generation 11 passed runtime 0.4 review but was rejected by the user on crafting. Its 57/100 result and the historical V5 77/V6 51 use different methods. They are not a quality target or proof that the user's annotations have been resolved. Distinguish guide edits, runtime changes and verified outputs.

## 11. Annotation acceptance cases

These fourteen historical cases illustrate quality decisions. They are neither a target project list nor evidence. Apply their principles only when supported by the current run.

| Annotation | Required editorial treatment |
| --- | --- |
| Project 1: FastAPI feature list | Orient the reader to the card-game project and develop a worthwhile contribution; do not stop at endpoint names when purpose/mechanism/result evidence is available. |
| Project 2: saved objects reconstructed at runtime | Retain the useful mechanism; compare a clearer/richer version using relevant existing scope, context or measurements. A short version can win, but not merely because it is shortest. |
| Project 3: first matching card search | Reconsider the accomplishment itself against stronger card-game evidence; do not preserve it automatically because it is easy to describe or cite. |
| Project 4: CI/Codex/16 tests | Explain the supported CI platform, useful checks and validation scope. Use the actual platform when verified. Replace unnecessary Codex repetition with the actual contribution; do not imply CD or combat coverage from search/tooling tests. |
| Project 5: resume-workflow project/unused space | Respect the current eligibility settings, recompare alternatives, and use the space for the best additional depth, bullets or substantive fifth project under the updated contract. |
| Project 6: initial order-management project reads/validation | Explain the order/inventory problem and useful behavior enabled or invalid operations prevented. |
| Project 7: AI-assisted transaction work | Lead with stock/order correctness and the implemented mechanism; use existing validation results and supported candidate testing/review work where valuable. |
| Project 8: `rowversion` | Explain conflicting-update protection in language a general reader can follow; keep the implementation term only when it adds value. Combine related mechanisms if this makes room for stronger validation evidence. |
| Project 9: five sensor types | Establish that the project simulates aircraft sensor readings/failure conditions and state the useful implemented contribution. |
| Project 10: severity and transitions | Retain this useful behavior; compare fuller relevant fault/state context, engineering explanation or validation with the concise version. |
| Project 11: 109 assertions/72 boundary cases | Explain the monitoring behavior verified and appropriate scope; distinguish assertions from cases, and preserve test-authorship boundaries without turning the bullet into an audit note. |
| professional experience 1: new module support | Preserve extending **and maintaining** existing software and the purpose of integrating new module specifications, with supported implementation/validation detail. |
| professional experience 2: sites/contracts | Write a natural accomplishment; separate scope and commercial impact if necessary to keep distinct populations and causal attribution clear. |
| professional experience 3: documentation | Keep the useful theme; develop supported subject matter, audience or purpose where it strengthens the block. Do not pad it solely to lengthen it. |

## 12. Research translated into drafting rules

The saved research informs editorial practice; applicant examples are not proof of causation or independent verification of their metrics. Rechecked December 3, 2026. The user's instructions control conflicts over protected sections, layout, no-summary composition and app operation.

| Source | Applied principle and boundary |
| --- | --- |
| [Phase 1 local guide](resume-refinement-guide.md), especially Sections 3, 4, 6 and 7 | Keep engineering substance while removing inflated wording; preserve existing-code contribution and natural accomplishment writing. Earlier investigation tasks/examples are not current facts or new collection requirements. |
| Phase 2 handoff, Sections A-D and H-J | Choose meaningful problems, complementary accomplishments and lifecycle evidence; use flexible professional/project allocation and an internal qualification/evidence map. |
| Phase 2 handoff, Sections E, F and K | Use defensible impact, improvements, validated behavior and scope appropriately; do not impose adoption, numeric percentages or arbitrary project-count quotas. |
| [Saved general research](../resume-tailoring-research.md) | Select role-specific evidence, distinguish the Skills index from contextual accomplishments, and review both skimmability and supported coverage. |
| [Google employer handout](https://services.google.com/fh/files/misc/resumetipshandout2016.pdf) | Make relevant contributions and impact visible in a concise, consistent resume. Do not import its layout suggestions over the user's frozen template. |
| [University of Michigan](https://careercenter.umich.edu/article/resume-resources) | Develop activity statements by making their method, purpose or impact understandable. |
| [Engineering Resumes wiki](https://github.com/r-engineeringresumes/subreddit-wiki/blob/main/wiki/index.md) | Communicate technical work, challenges and results with readable accomplishment bullets. Its stylistic preferences do not mandate a particular verb list or override accurate contribution language. |
| [Aced SWE examples](https://www.aced.io/blog/software-engineer-resume) and [new-grad gallery](https://www.aced.io/guides/google-software-engineer-new-grad-interview/resumes) | Examine how actual examples make substantive work legible. Project prestige and gallery labels are not a requirement or a prediction of screening; not every gallery resume was available in full. |
| [Sarthak Dalal's account](https://sarthakdalal28.github.io/posts/2025-11-01-resume-tips) and [published resume](https://sarthakdalal28.github.io/files/Sarthak_Dalal_Gold_Resume.pdf) | Conventional applications can carry concrete data/delivery/performance stories. Do not copy another applicant's numbers, adjectives or claimed outcomes. |
| [YK Sugi's first-person review](https://www.freecodecamp.org/news/heres-the-resume-i-used-to-get-a-job-at-google-as-a-software-engineer-26516526f29a/) | Clarify unfamiliar terms and compare relevance/value rather than assuming more entries are always better. Actual adoption in that example does not make adoption mandatory here. |
| [Original Reddit guide](https://www.reddit.com/r/leetcode/comments/1lrukwz/a_straightforward_guide_to_building_a_faang_ready/) and [Meta-screening account](https://www.reddit.com/r/EngineeringResumes/comments/1af7jrm/resume_that_made_me_pass_the_initial_screening_at/) | Applicant advice and reported outcomes provide editorial context, not universal hiring rules. Do not duplicate their formatting choices over user-approved presentation. |
| [resumes.fyi collection](https://resumes.fyi/resume-examples/faang) | Compare readable accomplishments as examples. Owner-submitted/partially verified samples and potentially overlapping collections do not establish a quantified-bullet target or screening probability. |

Research references above document the reasoning behind the rules. Do not retrieve them during tailoring or treat historical examples as applicant evidence.




## V6.7 drafting refinements — December 4, 2026

These directions supersede conflicting composition defaults and fifth-project-only comparisons above. Preserve all factual, source, protected-section, exact-editor, metric and independent-review controls. They apply to V6 SWE only; V5 and Data are unchanged.

### JD-dependent breadth AND depth
Read the complete JD and state in the existing plan narrative whether it is generalist/open-stack, specialized, or mixed, citing the responsibilities/qualifications that drive the allocation. Both breadth and depth must remain. Broad early-career SWE roles usually benefit from more complementary competency evidence; focused roles usually benefit from more relevant depth. Do not infer specialization from one example language or prefer breadth merely by counting tools. No fixed project count, language quota, mandatory project or mandatory competency checklist.

Compare credible three-, four- and five-project compositions from the frozen ranked five, using comparable page/line budgets and the actual typography. Three substantive bullets per project is the baseline. Two are allowed when they tell the stronger story or release space for higher-value evidence elsewhere. Use more when warranted. Count headings, stack lines, wrapping, protected sections and professional experience in the budget. A five-project option may be rejected when its complete substantive blocks cannot fit or would weaken stronger evidence. Do not force three model drafts/renders: compare allocations in the existing allocationReason, then render plausible contenders when fit is uncertain. An initial overlong four- or five-project draft does not establish that a leaner version cannot fit. Remove redundant or minor detail before discarding uniquely valuable evidence. Conversely, do not weaken flagship accomplishments or professional engineering evidence merely to add a project.

Explain the chosen count and the strongest credible alternative in the existing allocationReason, including distinctive competencies gained/lost and which depth earns the space. After actual rendering, reconsider richer bullets, additional accomplishments, substitutions and another complete shortlisted project, whether that would be the fourth or fifth. The final reviewer checks this trade-off against printed evidence and real fit. Ordinary breathing room is acceptable; fitting more entries is not itself success. Do not invent measurements of unrendered alternatives or claim an exhaustive layout search.

### Demonstrate engineering fundamentals
Give OOP, data structures and algorithms high priority when the SWE JD asks for them, particularly broad early-career roles. Find their strongest actual application in the frozen packets and compare it with lower-value detail. Skills labels and frozen coursework may aid recognition but do not substitute for demonstrated project work. Show the problem, useful structure/design and behavior it enabled: for example supported object modeling/shared interfaces or state lookup/tracking. These are optional illustrations, never facts to assume or a requirement to select Realm/Aircraft. Use recognizable concepts naturally when they clarify the work; explain implementation tokens through purpose for a general reader. Avoid a list of inheritance/encapsulation/polymorphism or container names with no useful behavior. Do not infer algorithm choice, complexity, performance, reuse benefits or candidate authorship from a technology label. If the sources do not support strong fundamentals evidence, report the gap without inventing it or editing Education.

### Candidate action, AI assistance and development judgment
Where the JD values AI-assisted development, look for supported candidate requirements/design, code inspection, debugging integration failures, test-case design, running/interpreting tests, reviewing generated changes and validating behavior. Select the strongest of these actions rather than defaulting to repeated 'Directed' or generic 'Collaborated with AI'. Describe the failure/problem, what the candidate actually did and the verified behavior/result where available. Not every bullet needs all stages. Distinguish authored implementation, directed AI implementation, personal debugging/review and executed validation. Passing tests alone proves neither candidate test authorship nor code review; AI assistance is not formal peer review or an academic/professional setting. Keep attribution where material without repeating the product name in every bullet. Never trade honest ownership for a stronger verb.

Vary adjacent and repeated opening verbs when accurate and useful. First improve accomplishment selection and sentence structure; synonym replacement alone is not an improvement. Repetition is optional polish unless it obscures distinct contributions or a materially stronger supported story. No arbitrary verb quota or extra review loop for cosmetic preferences.

### Research checks retained and reinforced
Order bullets within the permitted structure so the strongest role-relevant engineering contributions are easy to find on a fast read; do not change frozen section order or ranked project order. A block opener should establish purpose and a worthwhile contribution, rather than spend a full bullet on a generic feature inventory when a stronger supported opener exists. Compare constraints, meaningful decisions/trade-offs and lifecycle contributions where sources support them. Do not invent rejected alternatives or require every lifecycle stage.

Skills remains the supported compact keyword index. Bullets use technology and practice terms naturally to explain or demonstrate work, especially concepts better shown in context. Readability serves general and technical readers; useful context, keywords, mechanisms and scoped results earn length. Short bullets may win. No keyword repetition quota, mandatory metric, universal ATS target, or forced maximal page fill.

The independent reviewer must identify concrete supported omissions or weaker selections and their material benefit before blocking. Compare both depth and complementary breadth, demonstrated fundamentals, candidate development judgment, natural language, and whole-resume coverage. Report genuine unavailable qualifications separately. Use existing allocationReason, problems and pageAllocation fields; this refinement adds no new questionnaires, evidence database, agents, or mandatory model-call stages.




## V6.7 minor presentation refinement — December 4, 2026

A compact approximation marker can preserve a supported quantity when the source permits that presentation. Preserve the measurement method and qualifications in the evidence and review. Retain any qualifier needed to make the printed claim truthful.

Education presentation is assembled and frozen by the app, matching the approved V5 layout: school with its explicitly recorded location on the heading, graduation year at the right for a completed degree, degree on the next line, and relevant coursework as the detail bullet. Source attendance dates remain in the app. Agents must not edit the content or presentation, convert location to a bullet, remove coursework, or reclaim Education space. The app's explicit protected layout version distinguishes new output from historical frozen runs. Technical Skills remains tailored.




## V6 whole-page allocation correction — December 4, 2026

This corrects a failed application of the preceding breadth/depth rules. The existing Experience bullet count and current three-project layout are not fixed requirements. Evaluate the best use of the WHOLE editable page, not only whether an extra project fits its remaining blank space.

For a generalist/open-stack SWE role, compare the strongest supported OOP/data-structure/algorithm application, external-service integration/failure handling, reproducible delivery and debugging evidence against the marginal value of existing bullets. These are competency lenses, not a mandatory all-topics checklist or language/project quota. For a specialized role, weight them by the actual JD and retain useful complementary breadth. A technology in Skills or a stack line is not demonstrated application; a shared interface or map may prove a useful fundamental but does not automatically replace a distinct modeling or delivery accomplishment. Do not imply every listed language or every CS concept is required.

Before adding a fifth/sixth Experience bullet or another overlapping project bullet, compare it against the strongest omitted role-relevant engineering accomplishment or complete project. Experience still competes on evidence value; a substantive professional maintenance, validation, impact or communication story can win. There is no fixed Experience cap, mandatory four-project answer or preference for project quantity.

When valuable complementary project evidence is omitted, the existing allocationReason must identify a credible cross-section trade: which Experience/project bullets would be merged, shortened or removed, what distinct engineering evidence would be gained, and why the chosen allocation wins. Start with overlapping documentation/communication points, repeated validation descriptions and low-value domain detail; preserve important contribution, ownership, outcomes and context. For example, compare a leaner Experience block plus a complete fourth project against a six-bullet Experience block plus three projects. This is an optional example, not a four-bullet cap or prescribed project list. Consider a fifth project by the same marginal-value rule when appropriate.

One overlong four-project draft is not evidence that four cannot fit. After overflow, rebalance all editable sections before dropping a project that supplies distinctive high-priority evidence. Produce a concrete lean competing allocation using the same template/protected sections and a comparable page budget. Render that contender when feasibility could change the choice; do not require three exhaustive drafts or a new agent stage. Actual overflow of a credible lean contender is useful evidence. An unrendered estimate must be labeled as such and cannot by itself prove infeasibility. A lower-value alternative may be rejected on a specific evidence trade-off without rendering it.

The reviewer's pageAllocation assessment is a whole-page allocation review. It must consider replacements and redistribution even when the trailing usable height is near zero. 'A full project cannot fit the remaining space', 'the previous four-project draft overflowed', and 'the current page is full' are insufficient reasons when reducing lower-value selected material could admit stronger evidence. Ordinary breathing room is acceptable once the stronger allocation has been considered.

The independent reviewer must challenge the marginal value of selected content, not treat it as reserved space. In existing pageAllocation and problems, assess the strongest omitted competency against a concrete cross-section exchange. If a source-backed higher-value allocation was not fairly considered, set decision to revise and name the specific exchange as a material editorial finding; use the existing revise/expand loop for redistribution as well as additions. Acceptance cannot rely only on minimum bullets, a valid current draft or an untested remaining-space objection. Conversely, do not block merely because a different project count is possible, force an unsupported competency, or demand endless cosmetic layout searches. The final reviewer retains authority to accept a substantively justified allocation.

Keep the record in existing planning/review fields; no extra questionnaire, model stage, per-bullet audit schema or evidence collection is added. All source, metric, ownership, frozen Education/header, exact-editor and typography controls remain unchanged.

## V2 Calibration examples for drafting and independent review

Read the following as examples of how to choose and develop evidence. Use only facts from the current run.

- Show object design through responsibility boundaries. Explain which object coordinates a workflow, which owns state changes and which handles specialized behavior. Show data structures through operations and the behavior they protect, such as preserving order and state during a search or using prior state to suppress duplicate events. A single project can demonstrate both.
- Replace a feature inventory with what the application enables and the design decision behind it. A short explanation of reconstructing objects to decouple runtime behavior from storage can stand alone. Compare richer scope only if it clarifies that same decision.
- An ordered search change earns space through the algorithm, behavior preserved or regression guarded against. Explain which behavior the CI checks verified and where. A separate deployment check belongs in its own point if valuable.
- A service opener can connect validation to consistent business rules across browser and API clients when supported. Give transaction correctness its own point. A separate trial earns space when it establishes something new, such as whether concurrent requests oversold stock and whether the remaining inventory reconciled. Keep the local conditions visible.
- For monitoring, establish what is simulated and what failures matter. Explain severity precedence or why transitions avoid repeated events. Connect boundary assertions to the behavior verified. Do not imply production operations.
- For an external integration, explain a decision such as keeping provider credentials on the server, how the client handles outages or rate limits, and what the candidate debugged or tested. Credit verified deployment when relevant. Distinguish a deployed application from personal deployment work, live traffic, production monitoring and on-call responsibility. A missing fresh availability check alone does not invalidate a recorded deployment.
- When a metric is strong, try leading with the result and then name what changed. Replace circular wording like “improved performance through optimizations” with the verified mechanism. Keep the conditions that make the result defensible.
- Select examples for the posting. No project, technology, percentage, verb list or applicant anecdote predicts hiring outcomes.

## Applying the final editorial refinements

### Preserve who did what and when

First identify the independently built baseline, the later change, the candidate's contribution to that change, the assistance received and the evidence of testing. Keep confirmed ownership from the engineering context even when the recent change has more detailed release notes. If the original implementation and later expansion have different owners, place the relevant actor next to each action. An assisted update cannot retroactively change authorship of the original system.

AI used during development does not make an application AI-powered. Avoid “AI-assisted interface” when assistance concerned building the interface. Say who used AI and for which work. For example, a candidate may have built the backend and game logic, used AI to help develop a frontend, then used AI to expose and test an existing search capability through playable cards. Distinguish an existing unused operation from the later user-facing feature. Never imply the underlying algorithm was newly generated. Do not repeat a tool name to establish attribution.

### Decide what deserves a bullet

Identify the accomplishment first. Attach context, mechanisms and checks to it unless a detail independently demonstrates a meaningful decision, problem solved or result. A post-merge login check alone usually supports a release. A complete release accomplishment can describe the deployed application, automated regression and frontend checks, release conditions and a live smoke test. Distinguish CI, automatic deployment, manual deployment and post-release verification. Claim only the steps actually performed and verified.

For a privacy defect, explain the discrepancy between saved visibility and cross-account search, who identified it, the change and the supported result. Private-by-default behavior alone does not prove the root cause. Keep later controlled verification distinct from the original repair. Translate implementation labels into behavior such as preventing unauthorized edits without altering saved data.

### Compare the strongest supported versions

For every selected claim with a relevant measurement, construct both versions internally. Compare what the number establishes, whether it belongs to the same behavior, how much qualification it needs and what it displaces. Prefer the measured version when it materially strengthens scope or confidence. If omitting a consequential result, give the concrete trade-off in allocationReason. Do not cite readability alone. Use a single approximation marker when sufficient.

A passing assertion total can describe overall validation alongside a narrower boundary-case count. Keep counts separate when they cover different populations. For a suite spanning several behaviors, name its scope and an illustrative check. Never assign the entire total to one fix or imply the candidate authored or ran it without support.

### Skills and final readback

In general SWE Skills use C++ when available and reserve C++20 for an attached project stack unless the role expressly calls for the standard. Check Data Structures, Algorithms and CI/CD explicitly against supported skills and job priorities before spending space on narrow libraries. A generalist SWE page with relevant verified evidence should preserve these terms unless there is a specific stronger trade-off. Demonstrate them in context where useful. Never infer deployment automation from a CI tool.

Read the finished page once for the reader's impression of authorship and chronology, then against the evidence for individual clauses. A technically defensible fragment can still mislead in context. Reconsider a third point that adds only a verification detail. Compare moving that line to a stronger example elsewhere, developing the point with available evidence or retaining two strong bullets. Never add filler to satisfy the baseline.
