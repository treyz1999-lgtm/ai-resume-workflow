import "server-only";
import {connectionStage,diagnostic,failureCode,retryConnection} from "../execution/status";
import {interrupted,waitStage} from "../execution/recovery";
import {journalFor} from "./journal";
import {managerResolver,resolvers} from "./conflict-resolution";
import type { TailoringSelection } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { asJson, LEASE_MS, ownedWrite } from "./queue";
import { clarifyPacketPlan, planProjects, composeResume, editResume, reviewResume, reviewRenderedSpace } from "./workflow";
import { renderTailoring } from "./render";
import type { FrozenInput, RenderedDocument, ReviewResult, SelectionPlan, TailoredContent } from "./contracts";
import { checkFrozenFaangParents } from "./faang-freeze";
import type { TaskMetric } from "./metrics";
import {assertProtectedSections} from "./grounding";
import {isCorrectableFitFailure} from "./recovery";
import {adjudicatePageSpace} from "./review-adjudication";
import {evidenceDigest} from "../evidence-packets/contracts";

// Replacing an unavailable model must not grant new editorial or fit attempts.
function correctionIdentity(value:unknown){
  if(!value || typeof value!=="object" || Array.isArray(value))return null;
  return evidenceDigest(Object.fromEntries(Object.entries(value).filter(([key])=>
    !["model","effort","bookkeeper","modelRevision"].includes(key))));
}

export async function executeTailoring(run: TailoringSelection) {
  const attemptStarted = Date.now();
  const priorMetrics = (run.matchReport as { workflowMetrics?: { calls?: TaskMetric[]; attempts?: { startedAt: string; elapsedMs: number }[] } } | null)?.workflowMetrics;
  const calls: TaskMetric[] = [...(priorMetrics?.calls ?? [])];
  const attempts = [...(priorMetrics?.attempts ?? [])];
  const metrics = () => ({ calls, attempts: [...attempts, { startedAt: new Date(attemptStarted).toISOString(), elapsedMs: Date.now()-attemptStarted }],
    tokenCoverage: calls.length && calls.every(call => call.tokens !== null) ? "complete" : "partial-or-unavailable",
    reportedTokenTotals: calls.some(call => call.tokens) ? calls.filter(call => call.tokens).reduce((sum, call) => ({inputTokens: sum.inputTokens+call.tokens!.inputTokens, outputTokens: sum.outputTokens+call.tokens!.outputTokens, cachedInputTokens: sum.cachedInputTokens+call.tokens!.cachedInputTokens, reasoningOutputTokens: sum.reasoningOutputTokens+call.tokens!.reasoningOutputTokens, totalTokens: sum.totalTokens+call.tokens!.totalTokens}), {inputTokens:0, outputTokens:0, cachedInputTokens:0, reasoningOutputTokens:0, totalTokens:0}) : null,
    note: "Reported totals cover calls with usage only. Missing/failed-call consumption is unknown, not zero. Cached input is a subset of input; reasoning is a subset of output. Attempt wall time includes rendering/review and excludes queue wait." });
  const owner = run.owner!;
  const signal = new AbortController();
  let checking = false;
  const heartbeat = setInterval(async () => {
    if (checking) return;
    checking = true;
    try {
      const now = new Date();
      const renewed = await prisma.tailoringSelection.updateMany({ where: { id: run.id, status: "RUNNING", owner, cancelRequested: false, leaseUntil: { gt: now } }, data: { leaseUntil: new Date(now.getTime() + LEASE_MS) } });
      if (!renewed.count) signal.abort();
    } catch { signal.abort(); } finally { checking = false; }
  }, 3_000);
  heartbeat.unref?.();
  const save = (data: Parameters<typeof prisma.tailoringSelection.update>[0]["data"]) =>
    ownedWrite(run.id, owner, tx => tx.tailoringSelection.update({ where: { id: run.id }, data }));
  const record = async (metric: TaskMetric) => { calls.push(metric); await save({ matchReport: asJson({ workflowMetrics: metrics() }) }); };
  try {
    const snapshot = await prisma.knowledgeSnapshot.findUniqueOrThrow({ where: { id: run.kbSnapshotId! } });
    const frozen=run.frozen as unknown as Omit<FrozenInput,"kb">;
    const input: FrozenInput = { ...frozen, kb: snapshot.payload, runtimeRunId:frozen.runtimeRunId ?? run.id };
    const journal=(stored:unknown)=>journalFor(input,run.generation,stored,async state=>{await save({recovery:asJson(state)});});
    let progress=journal(run.recovery);
    resolvers.set(input,managerResolver(run,input,signal.signal));
    if(input.packetEvidence){
      const {exportDigest,...payload}=input.packetEvidence;
      if(payload.profileSnapshotId!==snapshot.id||evidenceDigest(payload)!==exportDigest)throw Error("Frozen packet evidence was changed.");
    }else await checkFrozenFaangParents(input, run.kbSnapshotId!);
    const identity=correctionIdentity(run.frozen);
    const previous = Array.isArray(run.history) ? run.history.at(-1) : null;
    if (previous && typeof previous === "object" && "reason" in previous && typeof previous.reason === "string") input.revisionFeedback = previous.reason;
    if (previous && typeof previous === "object" && "content" in previous && previous.content) input.priorContent = previous.content as unknown as TailoredContent;
    if (previous && typeof previous === "object" && "renderFeedback" in previous && previous.renderFeedback) input.renderFeedback = previous.renderFeedback as unknown as FrozenInput["renderFeedback"];
    // A validation failure after generation advance has no current PDF/content.
    // A later explicit retry must retain the rejected baseline, identified as
    // an older draft from these exact frozen sources rather than current geometry.
    if(input.options.mode==="faang"&&(!input.priorContent||!input.renderFeedback)){
      const baseline=Array.isArray(run.history)?run.history.toReversed().find(item=>item&&typeof item==="object"&&"frozen" in item&&correctionIdentity(item.frozen)===identity&&"content" in item&&item.content):undefined;
      if(baseline&&typeof baseline==="object"){
        if(!input.priorContent&&"content" in baseline)input.priorContent=baseline.content as unknown as TailoredContent;
        if(!input.renderFeedback&&"renderFeedback" in baseline&&baseline.renderFeedback){
          const feedback=baseline.renderFeedback as unknown as NonNullable<FrozenInput["renderFeedback"]>;
          input.renderFeedback={text:feedback.text,verification:{...feedback.verification,feedbackBasis:"previous-draft",feedbackGeneration:"generation" in baseline?baseline.generation:null}};
        }
      }
    }
    let plan = run.plan as unknown as SelectionPlan | null;
    if (!plan) {
      await save({ stage: "Comparing all projects" });
      plan = await planProjects(input, signal.signal, record);
      if(!input.packetEvidence){
        const projects = (input.kb as { projects: { id: string }[] }).projects;
        const portfolio = new Set(projects.map(project => project.id));
        if (plan.reviewed.length !== portfolio.size || new Set(plan.reviewed.map(p => p.id)).size !== portfolio.size || plan.reviewed.some(p => !portfolio.has(p.id))
          || plan.selected.length !== 5 || new Set(plan.selected).size !== 5 || plan.selected.some(id => !portfolio.has(id))) throw new Error("The planner must review the complete portfolio and select five distinct supported projects.");
      }
      await save({ plan: asJson(plan) });
    }
    if(input.packetEvidence&&plan.packetPlan?.clarifications.length){
      await save({stage:"Resolving focused Bookkeeper questions"});
      plan=await clarifyPacketPlan(input,plan,signal.signal,async next=>{
        delete progress.dependency;
        progress.calls={};
        await save({plan:asJson(next),recovery:asJson(progress)});
      },record);
    }
    let theme = run.themeSnapshot as Record<string, unknown> | null;
    if (input.options.themeId && !theme) {
      theme = await prisma.theme.findUnique({ where: { id: input.options.themeId } });
      if (!theme) throw new Error("The selected presentation theme is unavailable.");
      theme = JSON.parse(JSON.stringify(theme)) as Record<string, unknown>;
      await save({ themeSnapshot: asJson(theme) });
    }
    let content = run.content as unknown as TailoredContent | null;
    if (input.options.mode === "faang" && (!plan.approvedContent || (input.revisionFeedback && !content && !progress.composed))) {
      await save({stage:"Planner selecting accomplishments and exact wording"});
      plan = await composeResume(input,plan,signal.signal,record);
      progress.composed=true;
      await save({plan:asJson(plan),recovery:asJson(progress)});
    }
    if (!content) {
      await save({ stage: "Editing from frozen evidence" });
      content = await editResume(input, plan, signal.signal, record);
      await save({ content: asJson(content) });
    }
    if(input.options.mode === "faang")assertProtectedSections(input,content);
    const revisions = await prisma.tailoringRevision.findMany({ where: { runId: run.id, generation: run.generation } });
    let documents: RenderedDocument[] = revisions.map(doc => ({ ...doc, kind: doc.kind as RenderedDocument["kind"], format: doc.format as RenderedDocument["format"], verification: doc.verification as Record<string, unknown> }));
    let fitFailure:ReviewResult|null=null;
    const renderAndStore=async():Promise<ReviewResult|null>=>{
      await save({ stage: "Rendering and inspecting documents" });
      try { documents = await renderTailoring(content!, theme, signal.signal); }
      catch(error){
        if(input.options.mode!=="faang"||!isCorrectableFitFailure(error))throw error;
        documents=[];
        return {verified:false,score:null,problems:[error.message],report:{fitFailure:error.message}};
      }
      if (documents.length !== (input.options.coverLetter ? 2 : 1) || documents.filter(doc => doc.kind === "resume").length !== 1 ||
        documents.filter(doc => doc.kind === "letter").length !== Number(input.options.coverLetter)) throw new Error("The renderer did not return the requested documents.");
      await ownedWrite(run.id, owner, tx => tx.tailoringRevision.createMany({ data: documents.map(doc => ({
        ...doc, runId: run.id, generation: run.generation, pdf: new Uint8Array(doc.pdf), preview: new Uint8Array(doc.preview), verification: asJson(doc.verification), evidence: asJson(content!.evidence),
      })) }));
      return null;
    };
    if (!documents.length) fitFailure=await renderAndStore();
    const assessDraft=async()=>{
      if(fitFailure)return fitFailure;
      if(input.options.mode==="faang"&&!input.packetEvidence&&!progress.spaceReviewed){
        await save({stage:"Planner evaluating rendered page space"});
        const space=await reviewRenderedSpace(input,plan!,content!,documents,signal.signal,record);
        plan={...plan!,renderedSpaceReview:space};
        progress.spaceReviewed=true;
        await save({plan:asJson(plan),recovery:asJson(progress)});
      }
      await save({stage:"Reviewing PDF evidence and crafting"});
      const review=await reviewResume(input,plan!,content!,documents,signal.signal,record);
      return input.options.mode==="faang"&&!input.packetEvidence?adjudicatePageSpace(review,plan!.renderedSpaceReview):review;
    };
    let assessed = await assessDraft();
    // Planner owns semantic corrections; editor applies them; independent reviewer
    // rechecks. Each revision is retained, and the three worker contexts continue.
    const remaining={fit:3,editorial:2};
    for(const item of Array.isArray(run.history)?run.history:[]){
      if(!item || typeof item!=="object" || Array.isArray(item) || item.v6AutoCorrection!==true ||
        correctionIdentity(item.frozen)!==identity) continue;
      // Older runs stored the renderer failure inside the assessment.
      const report=item.report as {report?:{fitFailure?:string}}|null;
      const kind=item.correctionKind==="fit" || (!item.correctionKind && report?.report?.fitFailure) ? "fit" : "editorial";
      remaining[kind]--;
    }
    while(input.options.mode==="faang" && !assessed.verified){
      const correctionKind=fitFailure?"fit":"editorial";
      if(remaining[correctionKind]<=0)break;
      remaining[correctionKind]--;
      const nextGeneration=run.generation+1;
      const rendered=documents.find(doc=>doc.kind==="resume");
      const renderFeedback=rendered?{text:rendered.text,verification:rendered.verification}:fitFailure?{text:"",verification:{fitFailure:fitFailure.problems.join(" ")}}:undefined;
      const history=[...(Array.isArray(run.history)?run.history:[]),{generation:run.generation,kbSnapshotId:run.kbSnapshotId,frozen:run.frozen,plan,content,report:assessed,reason:assessed.problems.join("\n"),v6AutoCorrection:true,correctionKind,...(renderFeedback?{renderFeedback}:{})}];
      await save({history:asJson(history),generation:nextGeneration,content:Prisma.DbNull,stage:correctionKind==="fit"?"Planner correcting page fit":"Planner resolving review findings"});
      run.history=asJson(history) as typeof run.history;
      run.generation=nextGeneration;
      progress=journal(null);
      input.revisionFeedback=assessed.problems.join("\n"); input.priorContent=content;
      input.renderFeedback=renderFeedback;
      plan=await composeResume(input,plan,signal.signal,record);
      progress.composed=true;
      await save({plan:asJson(plan),recovery:asJson(progress),content:Prisma.DbNull,stage:"Editor applying planner correction"});
      content=await editResume(input,plan,signal.signal,record);
      assertProtectedSections(input,content);
      await save({content:asJson(content),stage:"Rendering corrected document"});
      fitFailure=await renderAndStore();
      assessed=await assessDraft();
    }
    const review = { ...assessed, runtimeCompletedAt:new Date().toISOString(), workflowMetrics: metrics() };
    await ownedWrite(run.id, owner, async tx => {
      await tx.tailoringRevision.updateMany({ where: { runId: run.id, generation: run.generation }, data: { matchReport: asJson(review) } });
      const ready = review.verified && review.problems.length === 0;
      const submitted = ready && await tx.tailoringSelection.count({ where: { id: run.id, submission: { isNot: null } } });
      await tx.tailoringSelection.update({ where: { id: run.id }, data: {
        status: submitted ? "SUBMITTED" : ready ? "PENDING" : "FAILED",
        stage: submitted ? "Verified revision after submission" : ready ? "Pending submission" : "Verification failed",
        score: ready ? review.score : null, error: ready ? null : review.problems.join(" ").slice(0, 2000) || "The reviewer could not verify this revision.",
        matchReport: asJson(review), recovery:Prisma.DbNull, owner: null, leaseUntil: null,
      } });
    });
  } catch (error) {
    const active = { id: run.id, owner, status: "RUNNING", leaseUntil: { gt: new Date() } };
    await prisma.tailoringSelection.updateMany({ where: { ...active, cancelRequested: true }, data: { status: "CANCELLED", stage: "Cancelled", matchReport: asJson({ workflowMetrics: metrics() }), owner: null, leaseUntil: null } });
    if(interrupted(error)){
      await prisma.tailoringSelection.updateMany({where:{...active,cancelRequested:false},data:{
        status:"QUEUED",stage:waitStage,error:null,owner:null,leaseUntil:null,matchReport:asJson({workflowMetrics:metrics()}),
      }});
      return;
    }
    const retry=retryConnection(error,run.disconnects);
    const code=failureCode(error);
    if(retry || diagnostic(code)){
      await prisma.tailoringSelection.updateMany({where:{...active,cancelRequested:false},data:{
        ...(retry?{...retry,stage:connectionStage,error:null}:{status:"FAILED",stage:"Requires attention",error:diagnostic(code),owner:null,leaseUntil:null}),
        matchReport:asJson({workflowMetrics:metrics()})
      }});
      return;
    }
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Preparation failed.";
    if(code==="model-unavailable"){
      await prisma.tailoringSelection.updateMany({where:{...active,cancelRequested:false},data:{
        status:"FAILED",stage:"Model unavailable",owner:null,leaseUntil:null,
        error:"Save an available workflow model and effort in Discovery. Manual retry will apply the saved choices to remaining steps.",
        matchReport:asJson({workflowMetrics:metrics()})
      }});
      return;
    }
    const stage = /^V6 requires a current context matrix/.test(message) ? "Build context matrix" :
      /^(Preparation needs five projects|Add a name to the validated profile)/.test(message) ? "Update project library" :
      /FAANG claim cites|A claim references unsupported source evidence|Claim contains a metric absent|Unknown profile skill|overflow|printable page|one page|required hyperlink|missing protected fields|font cannot render/i.test(message) ? "Revise document" : "Preparation blocked";
    await prisma.tailoringSelection.updateMany({ where: { ...active, cancelRequested: false }, data: { status: "FAILED", stage, error: message, recovery:Prisma.DbNull, matchReport: asJson({ workflowMetrics: metrics() }), owner: null, leaseUntil: null } });
  } finally { clearInterval(heartbeat); signal.abort(); }
}
