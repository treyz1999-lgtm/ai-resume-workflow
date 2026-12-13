# V6.7 writing standard for V2 FAANG

Use the final Amazon submission as a quality benchmark for clarity, technical substance and evidence. Never copy its facts, wording, project count, stack or distribution. Apply the standards below within your assigned task and supplied evidence. Return only the requested schema. Examples illustrate decisions and provide no applicant facts.

## 1. The writing standard

Write clear, substantial accomplishments that show what the candidate contributed, how the work addressed a meaningful problem, and what resulted. Use the frozen packets’ engineering context and measurements to develop the strongest stories, rather than selecting the easiest facts to cite or the shortest statements to fit.

The resume has two audiences. A general recruiter should understand the application or professional task, the problem addressed, and why the contribution matters. A technical reader should also find credible mechanisms, scope, correctness, engineering practices and relevant technologies. Do not assume either audience will infer the significance of a feature list or implementation token.

**Readability means understandable writing, not uniformly short or nontechnical writing.** A short bullet is good when it communicates the strongest supported accomplishment clearly. A longer bullet is better when relevant keywords, engineering context, constraints or results make the accomplishment more understandable and persuasive. Compare the useful information communicated, not word count alone.

Use XYZ or an equivalent action/method/result structure as the drafting discipline. Sentence order is flexible; accomplishment substance is not. A qualitative result is valid. Do not force a number or a repeated sentence template, but do not use that flexibility to accept an undeveloped bullet when stronger detail exists.

## 2. Choose the story before choosing the wording

### Establish the role narrative

Read the complete app-supplied JD and identify its most consequential responsibilities and qualifications. Keep a complete requirement inventory for evaluation, but prioritize the supported evidence that makes the candidate credible for this particular role. Do not allocate equal resume space to every phrase in the posting.

State the intended role narrative internally in one sentence. The planner compares the entire eligible portfolio and professional experience against it before shortlisting. During composition and review compare the supplied shortlist and role packets only. For example, a general backend/SWE narrative might need clear evidence of application behavior, data correctness, maintainability, testing and development judgment. It does not require pretending every project is a distributed production service.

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
| Evidence | The strongest relevant measurement and its scope, plus the supporting facts and ownership boundaries. |
| Role value | Why this accomplishment earns space instead of the best available alternative. |

These are planning elements, not six clauses to force into every printed bullet. Derive them from current same-entry packet facts and validated clarifications. Do not invent personal motives, alternatives considered or benefits that the evidence does not establish.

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

Evaluate each frozen JD passage with its priority and interpretation intact. Preserve conditions and alternatives. “One of” does not mean every example is required. Internally distinguish literal keyword presence, a listed skill, demonstrated application, partial support, deliberate omission and a true gap. Credit only printed evidence. Check for lost terms after edits and restore useful supported terminology without stuffing. A platform used for CI does not by itself establish continuous deployment.

## 5. Use metrics to strengthen the story

For each selected accomplishment, inspect the measurements and scope already available in the app. Compare the best readable version using relevant evidence with the best version without it. Choose the stronger one. "Metrics are optional" is not a reason to ignore an available result that materially improves the story; the existence of a number is not a reason to attach it to an unrelated behavior.

Adapt the research’s order of value to the role:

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

Read the posting as generalist, specialized or mixed based on responsibilities and constraints. Keep both breadth and depth. General roles often benefit from complementary examples of modeling, integration, failure handling, debugging and reproducible delivery. A specialist role may reward deeper proof of a particular constraint or trade-off. One language example does not determine the role.

Compare credible three-, four- and five-project compositions from the ranked five on comparable page budgets. Include headings, stacks, wrapping, skills, professional experience and protected sections. Each displayed project needs at least three distinct substantive grounded bullets. Give high-value entries more depth when justified. If an entry cannot support a complete block, compare another candidate or fewer projects. Never split one thought into fragments to reach a minimum.

Professional Experience competes for additional space on its actual value. Do not cap professional experience at three bullets merely because the earlier draft had three. Compare maintenance, development, validation, optimization, professional scope and communication against extra project material.

When work history is long, compare a leaner block that pairs maintenance with its verification and combines related communication points. Preserve independent performance and business results when each adds value. Reinvest the lines in whichever supported example closes the most important gap.

Before a fifth or sixth work bullet or overlapping project point, compare the strongest omitted accomplishment or complete project. Try shortening low-value domain detail, repeated validation or overlapping handoffs first. Name which lines could change and which competency would be gained or lost. A full page or an overlong first draft does not establish that a leaner alternative cannot fit. Compare substitutions even with zero trailing space. Use the same template. Treat unrendered fit as an estimate.

After rendering, compare these uses of the measured capacity across the entire editable page.

- A richer version of an existing bullet with useful context, keywords or results.
- Another distinct accomplishment in an included role or project.
- A stronger replacement for weak content.
- A complete fourth or fifth shortlisted project when it adds more than deepening the others.

Ordinary breathing room is fine when stronger choices have been considered. Do not pad the page. A plausible material improvement should go through the existing correction and render cycle. Only actual render evidence establishes fit.

## 7. Professional engineering and contribution

Keep configured titles, employers, locations, dates and order. Look past job titles for evidence of real engineering. Distinguish maintaining inherited software from creating it. Explain a change, compatibility constraint and how it was checked. Distinguish manual review against specifications from automated tests. Keep unrelated performance changes separate from feature integration. Connect an approximate cumulative result to its supported mechanisms, such as eliminating redundant computation or pruning infeasible candidates. Preserve estimate status with ~ when appropriate. Do not extrapolate time savings.

Identify the audience, subject and purpose of handoffs. Keep analyzed populations distinct from commercial outcomes and distinguish supporting a contract from closing it. Use a natural sentence when the causal link is clear. Otherwise split or choose the stronger claim.

## 8. Fundamentals and engineering judgment

Give OOP, data structures and algorithms high priority when the SWE JD asks for them, particularly broad early-career roles. Find their strongest actual application in the frozen packet facts and compare it with lower-value detail. Skills labels and frozen coursework may aid recognition but do not substitute for demonstrated project work. Show the problem, useful structure/design and behavior it enabled: for example supported object modeling/shared interfaces or state lookup/tracking. These are optional illustrations, never facts to assume or a reason to assume project eligibility. Use recognizable concepts naturally when they clarify the work; explain implementation tokens through purpose for a general reader. Avoid a list of inheritance/encapsulation/polymorphism or container names with no useful behavior. Do not infer algorithm choice, complexity, performance, reuse benefits or candidate authorship from a technology label. If the sources do not support strong fundamentals evidence, treat it as a gap without inventing it or editing Education.

### Candidate action, AI assistance and development judgment
Where the JD values AI-assisted development, look for supported candidate requirements/design, code inspection, debugging integration failures, test-case design, running/interpreting tests, reviewing generated changes and validating behavior. Select the strongest of these actions rather than defaulting to repeated 'Directed' or generic 'Collaborated with AI'. Describe the failure/problem, what the candidate actually did and the verified behavior/result where available. Not every bullet needs all stages. Distinguish authored implementation, directed AI implementation, personal debugging/review and executed validation. Passing tests alone proves neither candidate test authorship nor code review; AI assistance is not formal peer review or an academic/professional setting. Keep attribution where material without repeating the product name in every bullet. Never trade honest ownership for a stronger verb.

Vary adjacent and repeated opening verbs when accurate and useful. First improve accomplishment selection and sentence structure; synonym replacement alone is not an improvement. Repetition is optional polish unless it obscures distinct contributions or a materially stronger supported story. No arbitrary verb quota or extra review loop for cosmetic preferences.

Order bullets within the permitted structure so the strongest role-relevant engineering contributions are easy to find on a fast read; do not change frozen section order or ranked project order. A block opener should establish purpose and a worthwhile contribution, rather than spend a full bullet on a generic feature inventory when a stronger supported opener exists. Compare constraints, meaningful decisions/trade-offs and lifecycle contributions where sources support them. Do not invent rejected alternatives or require every lifecycle stage.

Skills remains the supported compact keyword index. Bullets use technology and practice terms naturally to explain or demonstrate work, especially concepts better shown in context. Readability serves general and technical readers; useful context, keywords, mechanisms and scoped results earn length. Short bullets may win. No keyword repetition quota, mandatory metric, universal ATS target, or forced maximal page fill.

## 9. Calibration examples for drafting and independent review

Read the following as examples of how to choose and develop evidence. Use only facts from the current run.

- Show object design through responsibility boundaries. Explain which object coordinates a workflow, which owns state changes and which handles specialized behavior. Show data structures through operations and the behavior they protect, such as preserving order and state during a search or using prior state to suppress duplicate events. A single project can demonstrate both.
- Replace a feature inventory with what the application enables and the design decision behind it. A short explanation of reconstructing objects to decouple runtime behavior from storage can stand alone. Compare richer scope only if it clarifies that same decision.
- An ordered search change earns space through the algorithm, behavior preserved or regression guarded against. Explain which behavior the CI checks verified and where. A separate deployment check belongs in its own point if valuable.
- A service opener can connect validation to consistent business rules across browser and API clients when supported. Give transaction correctness its own point. A separate trial earns space when it establishes something new, such as whether concurrent requests oversold stock and whether the remaining inventory reconciled. Keep the local conditions visible.
- For monitoring, establish what is simulated and what failures matter. Explain severity precedence or why transitions avoid repeated events. Connect boundary assertions to the behavior verified. Do not imply production operations.
- For an external integration, explain a decision such as keeping provider credentials on the server, how the client handles outages or rate limits, and what the candidate debugged or tested. Credit verified deployment when relevant. Distinguish a deployed application from personal deployment work, live traffic, production monitoring and on-call responsibility. A missing fresh availability check alone does not invalidate a recorded deployment.
- When a metric is strong, try leading with the result and then name what changed. Replace circular wording like “improved performance through optimizations” with the verified mechanism. Keep the conditions that make the result defensible.
- Select examples for the posting. No project, technology, percentage, verb list or applicant anecdote predicts hiring outcomes.
