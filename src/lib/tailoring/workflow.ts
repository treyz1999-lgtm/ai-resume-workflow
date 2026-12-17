import "server-only";
import {resolvers} from "./conflict-resolution";
import {checkpointedCall,receiptId,pendingQuestion} from "./journal";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getAiProvider } from "../ai";
import type { FrozenInput, RenderedDocument, ReviewResult, SelectionPlan, TailoredContent } from "./contracts";
import { buildContent, checkPlan, fold, inputInventory, inventory, quoted, validateContentPlan } from "./grounding";
import { taskInstructions, reviewSchema, schemaFor, spaceReviewSchema, taskPrompt, type Task } from "./tasks";
import { tokenConsumption, type MetricRecorder } from "./metrics";
import { correctionFailureFeedback } from "./recovery";
import { supportsWholePageAllocation, guidanceForDigest } from "./faang-guidance";
import { allocationContext } from "./allocation-context";
import {packetPromptEvidence} from "./packet-grounding";
import {buildPacketContent} from "./packet-content";
import {
  checkPacketDraft,checkPacketEdit,checkPacketPlan,packetGuidanceFor,PACKET_TAILORING_POLICY,
  bookkeeperAnswerSchema,bookkeeperReviewSchema,packetDraftSchema,packetQualityCriteria,packetReviewResult,packetSchemaFor,usesPacketAllocationReview,type PacketTask,
} from "./packet-tasks";
import {resolvePacketEvidence,saveValidatedBookkeeperAnswer} from "../evidence-packets/storage";
import {QUALITY_WEIGHTS} from "./quality-rubric";
import { normalizePdfTypography, removePdfLineHyphenation } from "./pdf-text";

async function execute(task: Task|PacketTask, input: FrozenInput, data: unknown, signal: AbortSignal, record?: MetricRecorder, executionId?:string):Promise<unknown> {
  signal.throwIfAborted();
  return checkpointedCall(input,task,data,async()=>{
  const start = Date.now();
  let tokens: ReturnType<typeof tokenConsumption> = null;
  let outcome: "completed" | "failed" = "failed";
  const clarification=task==="clarify" || task==="clarify-review";
  const {model,effort}=clarification && input.bookkeeper ? input.bookkeeper : input;
  let agent: TaskMetricAgent | undefined;
  try {
  signal.throwIfAborted();
  const mode = input.options.mode ?? "v5";
  const packetTask=input.packetEvidence&&task!=="space"?task:null;
  if(input.packetEvidence&&!packetTask)throw Error("Packet page review belongs to the independent reviewer.");
  const packetPolicy = input.packetPolicy;
  if(packetTask&&!packetGuidanceFor(packetPolicy?.version,packetPolicy?.guidanceDigest)) {
    throw Error("The frozen packet guidance is not available in this app version.");
  }
  if(!packetTask&&(task==="clarify"||task==="clarify-review"))throw Error("Bookkeeper tasks require frozen packet evidence.");
  if (mode === "faang" && input.provider !== "codex") throw new Error("V6 three-agent execution requires the subscription-authenticated Codex worker; no provider substitution was made.");
  const role = task === "edit" ? "editor" : task === "review" ? "reviewer" :
    task === "clarify" ? "bookkeeper" : task === "clarify-review" ? "bookkeeper-reviewer" : "planner";
  if (mode === "faang" && !input.runtimeRunId) throw new Error("V6 runtime run identity is missing.");
  const sourceKey = createHash("sha256").update(JSON.stringify(packetTask?
    {policy:input.packetPolicy,exportDigest:input.packetEvidence!.exportDigest,jd:input.jd,options:input.options}:
    {kb:input.kb,jd:input.jd,faang:input.faang,options:input.options,educationLayout:input.educationLayout})).digest("hex");
  const lineage=createHash("sha256").update(sourceKey+":"+model+(effort?":"+effort:"")+(input.modelRevision??"")).digest("hex").slice(0,24);
  const payload = mode === "faang" ? { ...(data as Record<string, unknown>), ...(input.educationLayout ? {educationLayout:input.educationLayout} : {}), _runtime: { runKey: input.runtimeRunId+"_"+lineage, role, sourceKey } } : data;
  if(!packetTask)inputInventory(input);
  if(input.provider==="configured"){
    const prompt=taskPrompt(task as Task,payload,mode);
    const provider=await getAiProvider();
    const result = await provider.complete({system:taskInstructions(task as Task,mode,mode === "faang" ? guidanceForDigest(input.faang?.guidanceDigest) : undefined),messages:[{role:"user",content:prompt}],schema:schemaFor(task as Task,mode) as z.ZodType<unknown>,schemaName:"tailoring_"+task,maxTokens:16000,signal});
    outcome = "completed"; return result;
  }
  const token=process.env.DOSSIER_SECRET;
  if(!token)throw new Error("The execution worker is not configured.");
  const response=await fetch((process.env.WORKER_URL??"http://worker:4310").replace(/\/$/,"")+"/tailoring/ai/"+task,{
    method:"POST",redirect:"error",headers:{"content-type":"application/json","x-worker-token":token},
    body:JSON.stringify({data:packetTask?{...payload as object,policy:packetPolicy?.version,guidanceDigest:packetPolicy?.guidanceDigest}:payload,
      model,effort,runKey:input.runtimeRunId ? (clarification?"clarification:":"tailoring:")+input.runtimeRunId+":"+(input.modelRevision??input.preparedAt) : undefined,mode:packetTask?"faang-packets":mode,...(executionId?{executionId}:{})}),signal:AbortSignal.any([signal,AbortSignal.timeout(240000)])});
  const agentHeader = response.headers.get("x-tailoring-agent-thread");
  if (agentHeader) agent = JSON.parse(agentHeader) as TaskMetricAgent;
  const reader=response.body?.getReader();
  try { tokens = tokenConsumption(JSON.parse(response.headers.get("x-tailoring-token-consumption") ?? "null")); } catch { /* Provider did not report usable usage. */ }
  if(!reader)throw new Error("The tailoring worker returned no response.");
  const chunks:Uint8Array[]=[];let size=0;
  try {
    for (;;) {const {done,value}=await reader.read();if(done)break;size+=value.length;
      if(size>2*1024*1024){await reader.cancel();throw new Error("Tailoring response exceeded its limit.");}chunks.push(value);}
  } finally {reader.releaseLock();}
  const result=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!response.ok) {
    const messages:Record<string,string>={"model-unavailable":"The frozen model or effort is unavailable. Check workflow models before starting a new run.",auth:"Reconnect ChatGPT in Connections and retry this preparation.",quota:"The Codex usage limit was reached. Retry this preparation after reset.",context:"The tailoring request exceeded the model context capacity. Evidence was not truncated; reduce duplicated request context before retrying.",cancelled:"Tailoring was cancelled.","invalid-result":"Codex returned an invalid structured tailoring result."};
    throw Object.assign(new Error(messages[result.code]??"Codex could not complete this tailoring stage. Retry after checking Connections."),{code:result.code});
  }
  const parsed = (packetTask?packetSchemaFor(packetTask,packetPolicy?.guidanceDigest):schemaFor(task as Task,mode)).parse(result); outcome = "completed"; return parsed;
  } finally {
    await record?.({task, startedAt: new Date(start).toISOString(), elapsedMs: Date.now()-start, provider: input.provider, model, outcome, tokens, ...(agent ? { agent } : {})});
  }
  },executionId);
}
type TaskMetricAgent = { role: string; threadId: string; turnId?: string; resumed: boolean };

export async function clarifyPacketPlan(input:FrozenInput,initial:SelectionPlan,signal:AbortSignal,
  checkpoint:(plan:SelectionPlan)=>Promise<void>,record?:MetricRecorder):Promise<SelectionPlan>{
  const frozen=input.packetEvidence;
  if(!frozen||!initial.packetPlan)return initial;
  const plan={...initial,packetClarifications:[...(initial.packetClarifications??[])]};
  const matches=(a:{entryId:string;question:string;factIds:string[]},b:typeof a)=>
    a.entryId===b.entryId&&fold(a.question)===fold(b.question)&&
    [...a.factIds].sort().join("\n")===[...b.factIds].sort().join("\n");
  for(const question of initial.packetPlan.clarifications){
    if(plan.packetClarifications.some(answer=>matches(answer,question)))continue;
    const cached=frozen.qa.find(answer=>matches(answer,question));
    if(cached){
      plan.packetClarifications.push({...question,answer:cached.answer,outcome:"answered",reused:true});
      await checkpoint(plan);
      continue;
    }
    await pendingQuestion(input,question);
    const packet=frozen.packets.find(item=>item.entry.id===question.entryId);
    const lookup=await resolvePacketEvidence(frozen.bundleId,question.entryId,question.factIds);
    if(!packet||lookup.packetDigest!==packet.packetDigest)throw Error("Bookkeeper lookup returned a different frozen packet.");
    const passages=lookup.evidence.map(evidence=>{
      const original=lookup.originals.find(source=>source.id===evidence.sourceId);
      const start=original?.text.indexOf(evidence.quote)??-1;
      if(!original||start<0)throw Error("Bookkeeper lookup returned unsupported quoted evidence.");
      return {sourceId:original.id,text:original.text.slice(Math.max(0,start-500),start+evidence.quote.length+500)};
    });
    const request={question:question.question,facts:lookup.facts,passages};
    const answerExecutionId=receiptId(input,"clarify",request);
    const answer=bookkeeperAnswerSchema.parse(await execute("clarify",input,request,signal,record,answerExecutionId));
    if(answer.outcome==="answered"){
      if(!answer.citations.length||answer.citations.some(citation=>
        !passages.some(passage=>passage.sourceId===citation.sourceId&&passage.text.includes(citation.quote)))) {
        throw Error("Bookkeeper answer cites unsupported source text.");
      }
      const reviewExecutionId=receiptId(input,"clarify-review",{...request,answer});
      const review=bookkeeperReviewSchema.parse(await execute("clarify-review",input,{...request,answer},signal,record,reviewExecutionId));
      if(review.supported&&!review.problems.length){
        await saveValidatedBookkeeperAnswer({...question,bundleId:frozen.bundleId,packetDigest:packet.packetDigest,answer:answer.answer},
          {answerExecutionId,reviewExecutionId,citations:answer.citations});
        plan.packetClarifications.push({...question,answer:answer.answer,outcome:"answered",reused:false});
      }else {
        plan.packetClarifications.push({...question,answer:"Independent review did not substantiate the requested answer.",
          outcome:"unavailable",reused:false});
      }
    }else if(answer.outcome==="conflict"){
      const resolve=resolvers.get(input);
      if(!resolve)throw Error("Bookkeeper evidence conflict requires human review.");
      await resolve(question,answer.answer);
      plan.packetClarifications.push({...question,answer:"Omit the disputed detail and use only independently supported facts.",outcome:"conflict",reused:false});
    }else {
      plan.packetClarifications.push({...question,answer:"The Bookkeeper could not verify an answer in the frozen passages.",
        outcome:answer.outcome,reused:false});
    }
    await checkpoint(plan);
  }
  return plan;
}

export async function composeResume(input:FrozenInput,plan:SelectionPlan,signal:AbortSignal,record?:MetricRecorder):Promise<SelectionPlan>{
  if(input.packetEvidence){
    if(!plan.packetPlan)throw Error("Frozen packet shortlist is missing.");
    const {kb,skills}=inventory(input.kb);
    const shortlist=input.packetPolicy?.evidenceScope === "shortlist-and-roles" ? plan.selected : undefined;
    const data={jd:input.jd,evidence:packetPromptEvidence(input.packetEvidence,shortlist),plan:plan.packetPlan,bookkeeper:plan.packetClarifications,
      skills:[...skills].map(([id,name])=>({id,name})),
      projectStack:kb.projects.filter(project=>plan.selected.includes(project.id)).map(project=>({entryId:project.id,skillIds:project.skills.map(skill=>skill.skillId)})),
      options:input.options,revisionFeedback:input.revisionFeedback,priorContent:input.priorContent,renderFeedback:input.renderFeedback};
    const approvedContent=checkPacketDraft(input.packetEvidence,plan.packetPlan,[...skills.keys()],await execute("compose",input,data,signal,record));
    buildPacketContent(input,{id:input.packetEvidence.profileSnapshotId,payload:input.kb},input.packetEvidence,plan.packetPlan,approvedContent);
    return {...plan,approvedContent};
  }
  checkPlan(input,plan);
  const data={kb:input.kb,jd:input.jd,options:input.options,faang:input.faang,plan,
    ...(supportsWholePageAllocation(input.faang?.guidanceDigest) ? {allocationContext:allocationContext(input.priorContent)} : {}),
    revisionFeedback:input.revisionFeedback,priorContent:input.priorContent,renderFeedback:input.renderFeedback};
  let value = await execute("compose",input,data,signal,record);
  for(let correction=0;;correction++) {
    try { return {...plan,approvedContent:validateContentPlan(input,plan,value)}; }
    catch(error) {
      if(correction>=1)throw error;
      try {
        value=await execute("compose",input,{...data,rejectedContent:value,revisionFeedback:[input.revisionFeedback,error instanceof Error?error.message:"Source validation failed."].filter(Boolean).join("\n")},signal,record);
      } catch (failure) {
        // Keep the actual repair request when a correction is interrupted.
        // A generic transport message alone caused blind full-draft retries.
        throw correctionFailureFeedback(error,failure);
      }
    }
  }
}
export async function reviewRenderedSpace(input:FrozenInput,plan:SelectionPlan,content:TailoredContent,documents:RenderedDocument[],signal:AbortSignal,record?:MetricRecorder){
  const result=spaceReviewSchema.parse(await execute("space",input,{kb:input.kb,jd:input.jd,faang:input.faang,options:input.options,plan,content,
    ...(supportsWholePageAllocation(input.faang?.guidanceDigest) ? {allocationContext:allocationContext(content)} : {}),
    documents:documents.map(d=>({kind:d.kind,text:d.text,verification:d.verification}))},signal,record));
  const {sources}=inputInventory(input);
  if(result.options.some(option=>!sources.has(option.sourceId)))throw new Error("Rendered-space option cites an unknown source.");
  return result;
}
export async function planProjects(input:FrozenInput,signal:AbortSignal,record?: MetricRecorder):Promise<SelectionPlan>{
  const posting=input.source?{posting:{url:input.url,source:input.source,role:input.role,company:input.company}}:{};
  if(input.packetEvidence){
    const packetPlan=checkPacketPlan(input.packetEvidence,input.jd,await execute("plan",input,{
      ...posting,jd:input.jd,evidence:packetPromptEvidence(input.packetEvidence),
    },signal,record));
    return {reviewed:packetPlan.reviewed.map(item=>({id:item.entryId,reason:item.reason})),
      selected:packetPlan.shortlist,rationale:packetPlan.narrative,packetPlan};
  }
  const {eligible}=inputInventory(input);
  if(eligible.length<5)throw new Error("Preparation needs five projects with validated evidence, names and public project links. Found "+eligible.length+".");
  // No theme or track is supplied before the plan is frozen.
  return checkPlan(input,await execute("plan",input,{...posting,kb:input.kb,jd:input.jd,eligible,...(input.options.mode === "faang" ? {faang:input.faang} : {})},signal,record));
}
export async function editResume(input:FrozenInput,plan:SelectionPlan,signal:AbortSignal,record?: MetricRecorder):Promise<TailoredContent>{
  if(input.packetEvidence){
    if(!plan.packetPlan)throw Error("Frozen packet shortlist is missing.");
    const approved=packetDraftSchema.parse(plan.approvedContent);
    const edited=checkPacketEdit(approved,await execute("edit",input,{jd:input.jd,approved},signal,record));
    return buildPacketContent(input,{id:input.packetEvidence.profileSnapshotId,payload:input.kb},input.packetEvidence,plan.packetPlan,edited);
  }
  checkPlan(input,plan);
  const data={kb:input.kb,jd:input.jd,company:input.company,role:input.role,options:input.options,plan,revisionFeedback:input.revisionFeedback,priorContent:input.priorContent,...(input.options.mode === "faang" ? {faang:input.faang,approvedContent:plan.approvedContent} : {})};
  const first=await execute("edit",input,data,signal,record);
  try { return buildContent(input,plan,first); }
  catch(error) {
    if(input.options.mode!=="faang")throw error;
    signal.throwIfAborted();
    const feedback=error instanceof Error?error.message:"The edit failed source or composition validation.";
    // One content correction only. Transport/auth/quota errors above never
    // retry here; all model calls retain the same sources/plan and usage recorder.
    const corrected=await execute("edit",input,{...data,revisionFeedback:[input.revisionFeedback,feedback].filter(Boolean).join("\n"),rejectedEdit:first},signal,record);
    return buildContent(input,plan,corrected);
  }
}
/** Poppler can omit a space between positioned HTML words (e.g. ReportingAnalyst).
 * Only spaces present in the expected phrase may disappear. Match whole words
 * at its edges so SQL cannot receive credit from NoSQL. */
function pdfMatcher(extracted: string) {
  const text = fold(normalizePdfTypography(extracted));
  const joined = fold(normalizePdfTypography(removePdfLineHyphenation(extracted)));
  return (value: string) => {
    const phrase = fold(normalizePdfTypography(value));
    if (!phrase) return false;
    const literal = phrase.split(" ").map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(" ?");
    const start = /^[\p{L}\p{N}_]/u.test(phrase) ? "(?<![\\p{L}\\p{N}_])" : "";
    const end = /[\p{L}\p{N}_]$/u.test(phrase) ? "(?![\\p{L}\\p{N}_])" : "";
    const pattern = new RegExp(start + literal + end, "u");
    return pattern.test(text) || pattern.test(joined);
  };
}

export function assessReview(input:FrozenInput, content:TailoredContent, documents:RenderedDocument[], value:unknown, plan?:SelectionPlan):ReviewResult{
  const result=schemaFor("review",input.options.mode ?? "v5").parse(value) as z.infer<typeof reviewSchema>;
  const faangResult = input.options.mode === "faang" ? schemaFor("review","faang").parse(value) as Omit<typeof result,"requirements"> & {editorialProblems:string[]; omissions:{sourceId:string;evidence:string;reason:string}[]; requirements:(typeof result.requirements[number] & {requirementId:string})[];craftingReview:{readerClarity:boolean;engineeringSubstance:boolean;keywordUse:boolean;spaceUse:boolean;explanation:string};spaceDecision:{strongestAddition:string;decision:"expand"|"retain";reason:string}} : null;
  const {sources}=inputInventory(input);
  const problems=[...result.problems];
  if (faangResult) {
    problems.push(...faangResult.editorialProblems);
    if(!faangResult.craftingReview.readerClarity||!faangResult.craftingReview.engineeringSubstance||!faangResult.craftingReview.keywordUse||!faangResult.craftingReview.spaceUse)problems.push("Crafting review requires revision: "+faangResult.craftingReview.explanation);
    if(faangResult.spaceDecision.decision==="expand")problems.push("A stronger use of rendered space remains: "+faangResult.spaceDecision.strongestAddition+". "+faangResult.spaceDecision.reason);
    const expected = plan?.requirements;
    if (!expected?.length) problems.push("The frozen V6 requirement inventory is missing.");
    const rows = faangResult.requirements;
    if (expected && (rows.length !== expected.length || new Set(rows.map(r=>r.requirementId)).size !== expected.length ||
      expected.some(r=>!rows.some(row=>row.requirementId===r.id && row.jdQuote===r.jdQuote && row.importance===r.importance)))) problems.push("Review requirements differ from the frozen inventory.");
  }
  const resume=documents.find(d=>d.kind==="resume");
  const shown=pdfMatcher(resume?.text??"");
  const letterShows=pdfMatcher(documents.find(d=>d.kind==="letter")?.text??"");
  if(documents.filter(d=>d.kind==="resume").length!==1 || documents.filter(d=>d.kind==="letter").length!==(content.letter?1:0))problems.push("Rendered document inventory does not match the run options.");
  for(const expected of [content.resume.contact.name,...content.resume.projects.flatMap(p=>[p.name,...p.bullets]),...content.resume.experience.flatMap(e=>[e.role,e.company,...e.bullets]),...content.resume.education.flatMap(e=>[e.school,e.degree])]){
    if(!shown(expected))problems.push("Expected resume content is missing from PDF text: "+expected);
  }
  if(content.letter?.paragraphs.some(p=>!letterShows(p)))problems.push("Expected cover letter content is missing from its PDF.");
  const seen=new Set<string>(); let earned=0,possible=0;
  const jd=fold(input.jd);
  for(const match of result.requirements){
    const key=fold(match.jdQuote);
    if(seen.has(key)||!jd.includes(key))problems.push("Repeated or unsupported JD requirement in the match report.");
    seen.add(key);
    const weight=match.importance==="core"?2:1;possible+=weight;
    if(match.alignment==="absent"){
      if(match.pdfQuote||match.kbQuote||match.sourceId)problems.push("Absent requirement incorrectly cites evidence.");
    }else if(!match.pdfQuote.trim()||!shown(match.pdfQuote)||!quoted(sources,match.sourceId,match.kbQuote)){
      problems.push("Requirement credit lacks demonstrated PDF and KB evidence.");
    }else earned+=weight*(match.alignment==="direct"?1:0.5);
  }
  const keywords=[...new Set(result.keywords.map(fold))];
  if(keywords.some(k=>!jd.includes(k)))problems.push("A reported keyword is absent from the JD.");
  const verified=problems.length===0;
  return {verified,problems,score:verified?Math.round(100*earned/possible):null,report:{method:input.options.mode === "faang" ? "v6-faang-evidence@3" : "v5-evidence@1",basis:"final resume PDF",requirements:faangResult?.requirements ?? result.requirements,...(faangResult?{editorialProblems:faangResult.editorialProblems,omissions:faangResult.omissions,craftingReview:faangResult.craftingReview,spaceDecision:faangResult.spaceDecision}:{}),
    keywords:keywords.map(keyword=>({keyword,covered:shown(keyword)})),keywordCoverage:keywords.length?Math.round(100*keywords.filter(shown).length/keywords.length):null}};
}
export async function reviewResume(input:FrozenInput,plan:SelectionPlan,content:TailoredContent,documents:RenderedDocument[],signal:AbortSignal,record?: MetricRecorder):Promise<ReviewResult>{
  if(input.packetEvidence){
    const shortlist=input.packetPolicy?.evidenceScope === "shortlist-and-roles" ? plan.selected : undefined;
    const requireAllocation=usesPacketAllocationReview(input.packetPolicy?.guidanceDigest);
    const {problems,score,allocation}=packetReviewResult(await execute("review",input,{
      jd:input.jd,evidence:packetPromptEvidence(input.packetEvidence,shortlist),requirements:plan.packetPlan?.requirements,
      shortlist:plan.selected,bookkeeper:plan.packetClarifications,
      qualityRubric:{maximumPoints:QUALITY_WEIGHTS,criteria:packetQualityCriteria},
      ...(requireAllocation ? {allocationReview:allocationContext(content)} : {}),
      content,documents:documents.map(doc=>({kind:doc.kind,text:doc.text,verification:doc.verification})),
    },signal,record),requireAllocation);
    const resume=documents.find(doc=>doc.kind==="resume");
    const shown=pdfMatcher(resume?.text??"");
    const expected=[content.resume.contact.name,...content.resume.projects.flatMap(item=>[item.name,...item.bullets]),
      ...content.resume.experience.flatMap(item=>[item.role,item.company,...item.bullets]),
      ...content.resume.education.flatMap(item=>[item.school,item.degree,...(item.details??[])])];
    if(expected.some(item=>item.trim()&&!shown(item)))problems.push("Approved or protected resume content is missing from PDF text.");
    const letter=documents.find(doc=>doc.kind==="letter");
    if(content.letter?.paragraphs.some(item=>!pdfMatcher(letter?.text??"")(item)))problems.push("Approved cover letter text is missing from its PDF.");
    return {verified:problems.length===0,problems,score,report:{method:PACKET_TAILORING_POLICY,basis:"final resume PDF",simulatedGrade:score,...(allocation?{pageAllocation:allocation}:{})}};
  }
  const data={kb:input.kb,jd:input.jd,options:input.options,plan,content,documents:documents.map(d=>({kind:d.kind,text:d.text,verification:d.verification})),...(input.options.mode === "faang" ? {faang:input.faang,reviewContract:{
    validOriginalSourceIds:[...inputInventory(input).sources.keys()],
    ...(supportsWholePageAllocation(input.faang?.guidanceDigest) ? {allocationReview:allocationContext(content)} : {}),
    ...(input.educationLayout ? {educationBaseline:"App-protected V5 presentation: Location: notes supply the inline school location, a completed degree shows its graduation year only, degree is the next line, and remaining notes including coursework are detail bullets. Full attendance dates remain in the original KB but are not required to print. Compare against this deterministic baseline; never request agent edits to Education."} : {}),
    citationPolicy:"Entry IDs and exact field IDs from faang.input.sources both identify original evidence. Supplemental fields are original source context, not matrix paraphrases. Require exact contiguous current-original passages, allowing several passages from the same entry to jointly support a bullet. content.evidence contains a separate record for each passage; evaluate their combined support and preserve every source qualification. Do not require one passage to establish every clause when the complete eligible same-entry mapping already does so.",
    sourceEligibilityRule:"A valid source ID does not make every passage eligible. The writer's validator rejects quotations under planned, unverified, unresolved, superseded, optional or future qualifiers, including preserved legacy headings. Apply that same rule to requested additions and citation repairs: do not demand a result supported only by such a passage. Prefer a supported functional outcome from current original evidence; a qualitative outcome is sufficient. If current support is absent, report the limitation rather than asking the writer to bypass it.",
    pageSpaceDecisionAuthority:supportsWholePageAllocation(input.faang?.guidanceDigest)
      ? "Independently assess the whole editable page: Experience and Projects compete for space. Compare omitted complementary engineering evidence with a concrete exchange of lower-value selected bullets. Current counts are not reserved allocations. Unproven fit, a full current page, or one overlong draft alone cannot justify retaining lower-value content: require a specific evidence/value trade-off, and a credible lean contender render when feasibility could change the decision. A material missed reallocation uses expand and spaceUse false even if no trailing space remains. A justified lower-value alternative can be retained without another render; no fixed project count or endless search. Planner suggestions remain advisory; your factual and editorial verdict is binding."
      : "You independently adjudicate the planner's renderedSpaceReview suggestions against the actual page and role value. A planner proposal is not automatically a blocking defect: choose expand and flag spaceUse false for a substantial feasible improvement, or retain with spaceUse true when the alternative is lower-value, duplicative or unproven to fit. Your source, crafting and space verdict remains binding.",
    blockingProblems:"Use problems for actual unsupported/overstated claims, scope/ownership errors, evidence mismatches, composition or rendered-document defects. Report honest missing JD qualifications in requirements/alignment/keywords; missing experience alone does not make a truthful resume invalid.",
    documentScope:"Supplied materials contain actual PDF text and renderer verification, not visual image input. Evaluate those supplied materials; do not claim independent visual inspection. Operator visual QA is separate. Lack of image input alone is not a rendered-document defect.",
    eligibilityPolicy:"Planner eligible IDs mean a named, evidenced record with a public link, not an endorsement of current working/deployed status. All projects are reviewed; limitations affect ranking and claims. A broken unselected project does not invalidate the displayed subset. Never credit broken/planned functionality as verified working functionality.",
  }} : {})};
  return assessReview(input,content,documents,await execute("review",input,data,signal,record),plan);
}
