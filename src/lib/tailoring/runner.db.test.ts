import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { createTestClient } from "@/test/db";
import { resetDatabase } from "@/test/db";
import { fictionalResume } from "@/lib/templates/v5";
import { cancelRun, claimRun, loadQueue, retryRun } from "./queue";
import {managerResolver} from "./conflict-resolution";
import { executeTailoring } from "./runner";
import { planProjects, composeResume, editResume, reviewResume, reviewRenderedSpace } from "./workflow";
import { renderTailoring } from "./render";
import type { FrozenInput, RenderedDocument } from "./contracts";
import { MATRIX_POLICY_VERSION } from "../project-matrix-contracts";
import { inventory } from "./grounding";
import { formatDateRange } from "../profile";
import {packetExample} from "../evidence-packets/examples";
import {packetContentDigest} from "../evidence-packets/contracts";
import {packetPreparationInput,publishPreparedBundle,requestPreparedSources,savePacketRevision} from "../evidence-packets/storage";
import { claimPreparation, schedulePreparation, setPreparationEnabled } from "../evidence-packets/preparation";
import { PACKET_GUIDANCE_DIGEST, PACKET_TAILORING_POLICY, packetGuidanceFor, packetReviewResult, packetTaskInstructions } from "./packet-tasks";
import { QUALITY_WEIGHTS } from "./quality-rubric";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("./workflow", () => ({ planProjects: vi.fn(), composeResume: vi.fn(), editResume: vi.fn(), reviewResume: vi.fn(), reviewRenderedSpace: vi.fn() }));
vi.mock("./render", () => ({ renderTailoring: vi.fn() }));
const prisma = () => db.client!;
const projectIds = ["aurora", "beacon", "cedar", "delta", "ember", "flint"];
const plan = { reviewed: projectIds.map(id => ({ id, reason: "Reviewed the validated project evidence." })), selected: projectIds.slice(0, 5), rationale: "Best match for the role." };
const content = { track: "swe" as const, resume: fictionalResume, letter: null, evidence: [] };
function contentForInput(input: FrozenInput) {
  if (input.options.mode !== "faang") return content;
  const { kb } = inventory(input.kb);
  const fields = Object.fromEntries(kb.fields.map(field => [field.key, field.value]));
  return { ...content, resume: { ...content.resume,
    contact: { name: fields.name, email: fields.email, phone: fields.phone,
      location: [fields.city, fields.country].filter(Boolean).join(", "),
      website: fields.website, linkedin: fields.linkedin, github: fields.github },
    education: kb.education.toSorted((a, b) => a.sort - b.sort).map(education => ({
      school: education.school, degree: education.degree, dates: formatDateRange(education),
      details: education.notes.split("\n").filter(Boolean),
    })),
  } };
}
const doc: RenderedDocument = { kind: "resume", format: "latex", source: "fictional-source", text: "fictional-text",
  pdf: new Uint8Array([1, 2]), preview: new Uint8Array([3, 4]), verification: { pages: 1 } };
const report = { verified: true, problems: [], score: 75, report: { basis: "fixture" } };
const row = (id: string) => prisma().tailoringSelection.findUniqueOrThrow({ where: { id } });
const revisions = (id: string) => prisma().tailoringRevision.findMany({ where: { runId: id }, orderBy: { generation: "asc" } });
async function claim() {
  const selected = await claimRun();
  if (!selected) throw new Error("Expected the fixture role to be claimable");
  return selected;
}
async function retry(id: string) {
  await retryRun(id);
  await executeTailoring(await claim());
  return row(id);
}
beforeEach(async () => {
  vi.resetAllMocks();
  await resetDatabase(prisma());
  await prisma().project.createMany({ data: projectIds.map(id => ({ id, name: "Example " + id })) });
  const posting = await prisma().discoveryPosting.create({ data: { identityKey: "role", occurrenceKey: "role-1", source: "TEXT", externalId: "fixture", jd: "SQL is required.", postingEvidence: {}, complete: true } });
  await prisma().tailoringSelection.create({ data: { postingId: posting.id } });
  vi.mocked(planProjects).mockResolvedValue(plan);
  vi.mocked(composeResume).mockResolvedValue({ ...plan, approvedContent: { fixture: "planner-approved" } });
  vi.mocked(editResume).mockImplementation(async input => contentForInput(input));
  vi.mocked(renderTailoring).mockResolvedValue([doc]);
  vi.mocked(reviewResume).mockResolvedValue(report);
  vi.mocked(reviewRenderedSpace).mockResolvedValue({decision:"retain",reason:"No stronger supported addition fits this fixture.",options:[]});
});
afterAll(() => prisma().$disconnect());

it("resumes after a socket failure without repeating the planner or charging a correction",async()=>{
  const first=await claim();
  vi.mocked(editResume).mockRejectedValueOnce(new TypeError("fetch failed",{cause:Object.assign(Error(),{code:"ECONNRESET"})}));
  await executeTailoring(first);
  const waiting=await row(first.id);
  expect(waiting).toMatchObject({status:"QUEUED",disconnects:1,stage:"Waiting for connection",owner:null,generation:first.generation});
  expect(await claimRun()).toBeNull();
  await executeTailoring((await claimRun(waiting.retryAt!))!);
  expect(planProjects).toHaveBeenCalledTimes(1);
  expect(await row(first.id)).toMatchObject({status:"PENDING",generation:first.generation});
});
it("retains the frozen JD and changes only model choices after an explicit unavailable-model retry",async()=>{
  const {DEFAULT_DISCOVERY_CONFIG}=await import("../discovery/contracts");
  const config={...DEFAULT_DISCOVERY_CONFIG,model:"search",tailoring:{model:"prepare",effort:"high"},bookkeeper:{model:"books",effort:"low"}};
  await prisma().discoveryControl.create({data:{id:"discovery",config}});
  const first=await claim();
  expect(first.frozen).toMatchObject({model:"prepare",effort:"high",bookkeeper:config.bookkeeper});
  vi.mocked(planProjects).mockRejectedValueOnce(Object.assign(Error("missing"),{code:"model-unavailable"}));
  await executeTailoring(first);
  expect((await row(first.id)).stage).toBe("Model unavailable");
  await prisma().discoveryControl.updateMany({data:{config:{...config,tailoring:{model:"replacement"}}}});
  await retryRun(first.id);
  const next=await claim();
  expect(next.kbSnapshotId).toBe(first.kbSnapshotId);
  expect(next.frozen).toMatchObject({model:"replacement",bookkeeper:config.bookkeeper,jd:"SQL is required."});
});
it("escalates uncertain execution after reserving a conflict and never asks twice",async()=>{
  const run=await claim();
  const resolve=managerResolver(run,run.frozen as unknown as FrozenInput,new AbortController().signal);
  const question={entryId:"project",question:"Which release was measured?",factIds:["release"]};
  const send=vi.fn(async()=>{
    expect(await prisma().workflowConflict.findFirst()).toMatchObject({state:"RESERVED",attempts:1});
    throw Object.assign(Error("dropped"),{code:"ECONNRESET"});
  });
  vi.stubEnv("DOSSIER_SECRET","fictional");
  vi.stubGlobal("fetch",send);
  try{
    for(let i=0;i<2;i++)await expect(resolve(question,"Ambiguous release scope")).rejects.toThrow("human review");
    expect(send).toHaveBeenCalledTimes(1);
    expect(await prisma().workflowConflict.findFirst()).toMatchObject({state:"REVIEW",attempts:1});
  }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();}
});
it("persists a conflict through a hold, resolves once and rejects stale or unsafe decisions",async()=>{
  const run=await claim();
  const resolve=managerResolver(run,run.frozen as unknown as FrozenInput,new AbortController().signal);
  const question={entryId:"project",question:"Who wrote it?",factIds:["ownership"]};
  const key="workflow-manager.subscription.v1";
  vi.stubEnv("DOSSIER_SECRET","fixture");
  const requester=vi.fn(async(_url:string,options:{body:string})=>{
    const {id,checkpoint}=JSON.parse(options.body);
    return Response.json({conflict:id,checkpoint,action:"rephrase-supported",rationale:"Omit disputed facts."});
  });
  vi.stubGlobal("fetch",requester);
  try{
    await prisma().setting.create({data:{key,value:'{"reason":"quota"}'}});
    await expect(resolve(question,"Conflicting ownership")).rejects.toMatchObject({code:"usage-unavailable"});
    expect(requester).not.toHaveBeenCalled();
    await prisma().setting.update({where:{key},data:{value:'{"reason":"ready"}'}});
    await resolve(question,"Conflicting ownership");
    await resolve(question,"Conflicting ownership");
    expect(requester).toHaveBeenCalledTimes(1);
    expect(await prisma().workflowConflict.findFirstOrThrow()).toMatchObject({state:"RESOLVED",attempts:1});
    requester.mockResolvedValueOnce(Response.json({action:"approve"}));
    await expect(resolve(question,"Different disagreement")).rejects.toThrow("human review");
    await expect(resolve(question,"Different disagreement")).rejects.toThrow("human review");
    expect(requester).toHaveBeenCalledTimes(2);
    expect(await prisma().workflowConflict.count({where:{state:"REVIEW"}})).toBe(1);
    const summary=(await loadQueue()).rows[0].managerDecision;
    expect(summary).toContain("Manager requested human review");
    expect(summary).toContain("Who wrote it?");
    expect(summary).toContain("Omit disputed facts.");
    expect(summary).not.toContain("ownership");
  }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();}
});

it.each(["plan","edit","review"])("reclaims a quota-interrupted %s without repeating completed stages",async stage=>{
  const run=await claim();
  const key="workflow-manager.subscription.v1";
  const fail=async()=>{
    await prisma().setting.create({data:{key,value:'{"reason":"quota"}'}});
    throw Object.assign(Error("quota"),{code:"quota"});
  };
  if(stage==="plan")vi.mocked(planProjects).mockImplementationOnce(fail);
  if(stage==="edit")vi.mocked(editResume).mockImplementationOnce(fail);
  if(stage==="review")vi.mocked(reviewResume).mockImplementationOnce(fail);
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"QUEUED",stage:"Waiting for usage reset",owner:null,leaseUntil:null});
  expect(await claimRun()).toBeNull();
  await prisma().tailoringControl.upsert({where:{id:"queue"},create:{paused:true},update:{paused:true}});
  await prisma().setting.update({where:{key},data:{value:'{"reason":"ready"}'}});
  expect(await claimRun()).toBeNull();
  await prisma().tailoringControl.update({where:{id:"queue"},data:{paused:false}});
  const next=await claim();
  expect(next.frozen).toEqual(run.frozen);
  await executeTailoring(next);
  expect((await row(run.id)).status).toBe("PENDING");
  expect(planProjects).toHaveBeenCalledTimes(stage==="plan"?2:1);
  expect(editResume).toHaveBeenCalledTimes(stage==="edit"?2:1);
  expect(renderTailoring).toHaveBeenCalledTimes(1);
  expect(reviewResume).toHaveBeenCalledTimes(stage==="review"?2:1);
});

it.each(["fit","editorial"])("resumes the editor on a %s correction without spending another planner correction",async kind=>{
  const run=await claimPreparedV6();
  if(kind==="fit")vi.mocked(renderTailoring).mockRejectedValueOnce(Error("must fit one page"));
  else vi.mocked(reviewResume).mockResolvedValueOnce({verified:false,problems:["Material weakness."],score:null,report:{}});
  vi.mocked(editResume).mockImplementationOnce(async input=>contentForInput(input))
    .mockRejectedValueOnce(Object.assign(Error("quota"),{code:"quota"}));
  await executeTailoring(run);
  expect((await row(run.id)).status).toBe("QUEUED");
  await executeTailoring(await claim());
  const result=await row(run.id);
  expect(result.status).toBe("PENDING");
  expect(composeResume).toHaveBeenCalledTimes(2);
  expect((result.history as {correctionKind:string}[]).filter(x=>x.correctionKind===kind)).toHaveLength(1);
});

it("keeps the guidance from an already frozen M4 run available for replay", () => {
  const historicalDigest = "a104965eb6e55ae7eb3f4c55aa6467a84d2eca49ac2ae31438dfa1aa42be1e76";
  const releaseDigest = "7243ccc3cfd12dddce6d4ee3eafe53c1dd86b07d42f76894dfe4ad36d40e9826";
  expect(packetGuidanceFor(PACKET_TAILORING_POLICY, historicalDigest)).toBe(packetTaskInstructions);
  const prior = packetGuidanceFor(PACKET_TAILORING_POLICY, releaseDigest);
  const current = packetGuidanceFor(PACKET_TAILORING_POLICY, PACKET_GUIDANCE_DIGEST);
  expect(prior).toBeDefined();
  expect(current?.compose).toContain("Give each bullet one coherent engineering accomplishment");
  expect(current?.review).toContain("Inspect every rendered Experience and Projects bullet");
  expect(current).not.toBe(prior);
  expect(current?.compose).toContain("Compare credible three-, four- and five-project compositions");
  expect(packetGuidanceFor(PACKET_TAILORING_POLICY, "invalid")).toBeUndefined();
});

it("requires rendered allocation review independently of the simulated grade", () => {
  const response = {problems:[],criteria:QUALITY_WEIGHTS};
  expect(packetReviewResult(response).problems).toEqual([]);
  expect(() => packetReviewResult(response,true)).toThrow();
  const result=packetReviewResult({...response,pageAllocation:{
    decision:"revise",currentAllocation:"Three single-bullet projects and seven usable lines.",
    strongestAlternative:"Add a grounded failure-handling bullet to the integration project.",
    reason:"The addition demonstrates a distinct requirement and plausibly fits.",
  }},true);
  expect(result.score).toBe(100);
  expect(result.problems[0]).toContain("failure-handling");
});

it("serializes preparation and tailoring claims", async () => {
  const db = prisma();
  await setPreparationEnabled(true, "fixture", db);
  await schedulePreparation(db, new Date(Date.now() + 6000));
  const claimed = await Promise.all([claimRun(), claimPreparation(db)]);
  expect(claimed.filter(Boolean)).toHaveLength(1);
  const [tailoring, preparation] = await Promise.all([
    db.tailoringSelection.count({where:{status:"RUNNING"}}),
    db.evidencePreparationJob.count({where:{status:"RUNNING"}}),
  ]);
  expect(tailoring + preparation).toBe(1);
});

it("pins a fresh SWE packet run without rebuilding evidence and reuses that input on reclaim",async()=>{
  const db=prisma();
  await db.project.updateMany({data:{link:"https://example.com/project",bullets:"Built a fictional local test application."}});
  const source=await requestPreparedSources(db);
  const revisions=[];
  for(const entry of source.entries){
    const input=await packetPreparationInput(entry.sourceId,db);
    const original=input.originals.find(item=>item.field==="bullets")!;
    const packet=packetExample("sparse").packet;
    Object.assign(packet,{id:input.packetId,revision:input.nextRevision,entry:input.entry,
      sourceDigest:input.sourceDigest,sources:input.sources,purpose:["f1"],conflicts:[],gaps:[],
      evidence:[{id:"e1",sourceId:original.id,quote:original.text,eligibility:"current",qualifications:[]}],
      facts:[{id:"f1",text:original.text,eligibility:"current",basis:"source_statement",evidenceIds:["e1"],qualifications:[],supersedes:[]}],
      accomplishments:[],metrics:[],context:[],
      coverage:input.originals.map(item=>({sourceId:item.id,disposition:item.id===original.id?"represented":"context",
        factIds:item.id===original.id?["f1"]:[],reason:"Fixture provenance."})),
    });
    packet.preparation.validation!.sourceDigest=input.sourceDigest;
    packet.preparation.validation!.contentDigest=packetContentDigest(packet);
    revisions.push((await savePacketRevision(entry.sourceId,packet,db)).id);
  }
  const bundle=await publishPreparedBundle(source.sourceSetId,revisions,null,db);
  await db.setting.create({data:{key:"workflow.tailoring",value:JSON.stringify({track:"swe",mode:"faang",themeId:null,coverLetter:false})}});
  vi.stubEnv("DOSSIER_PACKET_TAILORING","1");
  try{
    const first=await claim();
    const frozen=first.frozen as unknown as FrozenInput;
    expect(first.kbSnapshotId).toBe(source.profileSnapshotId);
    expect(frozen.packetEvidence).toMatchObject({bundleId:bundle.id,track:"swe",qa:[]});
    expect(frozen.packetPolicy).toMatchObject({version:"faang-packet-tailoring@1",guidanceDigest:expect.stringMatching(/^[a-f0-9]{64}$/)});
    expect(frozen.faang).toBeUndefined();
    expect(await db.projectMatrixSnapshot.count()).toBe(0);
    expect(await db.evidencePreparationJob.count()).toBe(0);
    await db.project.update({where:{id:projectIds[0]},data:{bullets:"Changed after claim."}});
    await db.tailoringSelection.update({where:{id:first.id},data:{leaseUntil:new Date(0)}});
    const recovered=await claim();
    expect(recovered.frozen).toEqual(first.frozen);
    expect(recovered.kbSnapshotId).toBe(first.kbSnapshotId);
  }finally{vi.unstubAllEnvs();}
},25000);

it("fails a packet run without a publication and lets the next run proceed",async()=>{
  const db=prisma();
  const first=await db.tailoringSelection.findFirstOrThrow();
  await db.setting.create({data:{key:"workflow.tailoring",value:JSON.stringify({track:"swe",mode:"faang",themeId:null,coverLetter:false})}});
  vi.stubEnv("DOSSIER_PACKET_TAILORING","1");
  try{
    expect(await claimRun()).toBeNull();
    expect(await row(first.id)).toMatchObject({status:"FAILED",stage:"Publish portfolio packets"});
    const posting=await db.discoveryPosting.create({data:{identityKey:"next-role",occurrenceKey:"role-2",source:"TEXT",
      externalId:"fixture-2",jd:"SQL is required.",postingEvidence:{},complete:true}});
    const next=await db.tailoringSelection.create({data:{postingId:posting.id}});
    await db.setting.update({where:{key:"workflow.tailoring"},data:{value:JSON.stringify({track:"swe",mode:"v5",themeId:null,coverLetter:false})}});
    expect((await claim()).id).toBe(next.id);
  }finally{vi.unstubAllEnvs();}
});

/** Publish the fictional matrix through the same missing-input/retry boundary
 * exercised by the application; no real applicant data or model call is used. */
async function claimPreparedV6() {
  await prisma().setting.create({ data: { key: "workflow.tailoring", value: JSON.stringify({ track: "swe", mode: "faang", themeId: null, coverLetter: false }) } });
  const initial = await claim();
  await executeTailoring(initial);
  expect(await row(initial.id)).toMatchObject({ status: "FAILED", stage: "Build context matrix" });
  const frozen = initial.frozen as unknown as FrozenInput;
  await prisma().projectMatrixSnapshot.create({ data: {
    kbSnapshotId: initial.kbSnapshotId!, engineeringSnapshotId: frozen.faang!.engineeringSnapshotId,
    inputDigest: frozen.faang!.inputDigest, policyVersion: MATRIX_POLICY_VERSION, input: frozen.faang!.input,
    payload: { projects: frozen.faang!.input.projects.map(p => ({ projectId: p.id, accomplishments: [], gaps: ["Fictional sparse project."] })) },
    provider: "fixture", model: "fixture",
  } });
  await retryRun(initial.id);
  return claim();
}

it("automatically repairs an initial V6 page overflow before independent review",async()=>{
  const run=await claimPreparedV6();const initialGeneration=run.generation;
  vi.mocked(renderTailoring).mockRejectedValueOnce(new Error("The rendered document must fit one page. Rendered pages: 2."));
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"PENDING",generation:initialGeneration+1});
  expect(renderTailoring).toHaveBeenCalledTimes(2);
  expect(composeResume).toHaveBeenCalledTimes(2);
  expect(vi.mocked(composeResume).mock.lastCall![0].renderFeedback).toEqual({text:"",verification:{fitFailure:expect.stringContaining("Rendered pages: 2")}});
  expect(reviewResume).toHaveBeenCalledOnce();
  expect(await revisions(run.id)).toHaveLength(1);
});

it("keeps two editorial corrections after three page-fit corrections",async()=>{
  const run=await claimPreparedV6();
  const overflow=new Error("The rendered document must fit one page. Rendered pages: 2.");
  for(let i=0;i<3;i++)vi.mocked(renderTailoring).mockRejectedValueOnce(overflow);
  for(let i=0;i<2;i++)vi.mocked(reviewResume).mockResolvedValueOnce({
    verified:false,problems:["Restore supported evidence."],score:90,report:{},
  });
  await executeTailoring(run);
  const saved=await row(run.id);
  expect(saved.status).toBe("PENDING");
  expect(renderTailoring).toHaveBeenCalledTimes(6);
  expect(reviewResume).toHaveBeenCalledTimes(3);
  expect((saved.history as {correctionKind:string;v6AutoCorrection?:boolean}[]).filter(h=>h.v6AutoCorrection).map(h=>h.correctionKind))
    .toEqual(["fit","fit","fit","editorial","editorial"]);
});

it.each(["fit","editorial"])("keeps exhausted %s attempts after an explicit model replacement",async kind=>{
  const run=await claimPreparedV6();
  const old={v6AutoCorrection:true,correctionKind:kind,frozen:run.frozen!};
  const history=Array.from({length:kind==="fit"?3:2},()=>old);
  await prisma().tailoringSelection.update({where:{id:run.id},data:{
    status:"FAILED",owner:null,leaseUntil:null,stage:"Model unavailable",history:JSON.parse(JSON.stringify(history))
  }});
  if(kind==="fit")vi.mocked(renderTailoring).mockRejectedValue(new Error("Document text extends outside the printable page."));
  else vi.mocked(reviewResume).mockResolvedValue({verified:false,problems:["Material issue"],score:null,report:{}});
  const next=await retry(run.id);
  expect(next).toMatchObject({status:"FAILED",stage:"Verification failed",generation:run.generation});
  expect(next.frozen).toHaveProperty("modelRevision");
  expect(renderTailoring).toHaveBeenCalledTimes(1);
});
it("recognizes fit corrections stored before separate budgets",async()=>{
  const run=await claimPreparedV6();
  const fitFailure="The rendered document must fit one page. Rendered pages: 2.";
  const old={v6AutoCorrection:true,frozen:run.frozen!,report:{report:{fitFailure}}};
  run.history=JSON.parse(JSON.stringify([old,old]));
  vi.mocked(renderTailoring).mockRejectedValueOnce(new Error(fitFailure));
  vi.mocked(reviewResume).mockResolvedValueOnce({verified:false,problems:["Missing contribution"],score:null,report:{}});
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"PENDING"});
  expect(renderTailoring).toHaveBeenCalledTimes(3);
  expect(reviewResume).toHaveBeenCalledTimes(2);
});
it("bounds repeated V6 fit corrections and never publishes an overflow",async()=>{
  const run=await claimPreparedV6();const initialGeneration=run.generation;
  vi.mocked(renderTailoring).mockRejectedValue(new Error("Document text extends outside the printable page."));
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"FAILED",stage:"Verification failed",generation:initialGeneration+3});
  expect(renderTailoring).toHaveBeenCalledTimes(4);
  expect(reviewResume).not.toHaveBeenCalled();
  expect(await revisions(run.id)).toHaveLength(0);
  expect((await loadQueue()).rows[0].documents).toEqual([]);
});

it("does not treat renderer transport failure as a content-fit correction",async()=>{
  const run=await claimPreparedV6();
  vi.mocked(renderTailoring).mockRejectedValueOnce(new Error("Document worker disconnected."));
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"FAILED",stage:"Preparation blocked",generation:run.generation});
  expect(renderTailoring).toHaveBeenCalledOnce();
  expect(composeResume).toHaveBeenCalledOnce();
  expect(reviewResume).not.toHaveBeenCalled();
});

it("lets independent review adjudicate planner page-space alternatives",async()=>{
  const run=await claimPreparedV6();const initialGeneration=run.generation;
  vi.mocked(reviewRenderedSpace).mockResolvedValueOnce({decision:"revise",reason:"A useful supported detail fits.",options:[]});
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"PENDING",generation:initialGeneration,score:75});
  expect(reviewResume).toHaveBeenCalledOnce();
  expect(composeResume).toHaveBeenCalledOnce();
});

it("retains cumulative usage through a normal rewrite retry without a private helper",async()=>{
  const run=await claim();
  vi.mocked(editResume).mockImplementationOnce(async (_input,_plan,_signal,record)=>{
    await record?.({task:"edit",startedAt:new Date().toISOString(),elapsedMs:10,provider:"codex",model:"fixture",outcome:"completed",tokens:{inputTokens:10,outputTokens:2,cachedInputTokens:3,reasoningOutputTokens:0,totalTokens:12}});
    throw new Error("Claim contains a metric absent from its cited evidence.");
  });
  await executeTailoring(run);
  await retryRun(run.id);
  expect((await row(run.id)).matchReport).toMatchObject({workflowMetrics:{reportedTokenTotals:{totalTokens:12}}});
  await executeTailoring(await claim());
  expect((await row(run.id)).matchReport).toMatchObject({workflowMetrics:{calls:[expect.objectContaining({task:"edit"})],attempts:[expect.any(Object),expect.any(Object)],reportedTokenTotals:{inputTokens:10,totalTokens:12}}});
});

it("carries current-generation render feedback into an explicit V6 verification retry",async()=>{
  const run=await claimPreparedV6();
  vi.mocked(reviewResume).mockResolvedValue({verified:false,score:null,problems:["Revise the validation story."],report:{}});
  vi.mocked(renderTailoring).mockResolvedValueOnce([{...doc,text:"first generation"}]).mockResolvedValueOnce([{...doc,text:"second generation"}]).mockResolvedValueOnce([{...doc,text:"latest generation"}]);
  await executeTailoring(run);
  await retryRun(run.id);
  const queued=await row(run.id);
  expect((queued.history as {renderFeedback?:unknown}[]).at(-1)?.renderFeedback).toEqual({text:"latest generation",verification:doc.verification});
});

it("recovers prior-draft geometry after a validation failure advances generation without a PDF",async()=>{
  const run=await claimPreparedV6();
  vi.mocked(reviewResume).mockResolvedValueOnce({verified:false,score:null,problems:["Strengthen the supported test story."],report:{}});
  vi.mocked(composeResume).mockResolvedValueOnce({...plan,approvedContent:{fixture:"first-approved"}}).mockRejectedValueOnce(new Error("Claim contains a metric absent from its cited evidence. Correction transport failed."));
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"FAILED",stage:"Revise document",content:null});
  await retry(run.id);
  expect(vi.mocked(composeResume).mock.lastCall![0]).toMatchObject({priorContent:expect.any(Object),renderFeedback:{text:doc.text,verification:{feedbackBasis:"previous-draft"}}});
});

it("resumes planner correction after composition fails without rendering rejected content as a new generation", async () => {
  const run = await claimPreparedV6();
  const initialGeneration = run.generation;
  const rejected = { verified: false, problems: ["Restore available validation evidence."], score: null, report: {} };
  vi.mocked(reviewResume).mockResolvedValueOnce(rejected);
  vi.mocked(composeResume)
    .mockResolvedValueOnce({ ...plan, approvedContent: { fixture: "first-approved" } })
    .mockRejectedValueOnce(new Error("Planner transport disconnected during correction."));

  await executeTailoring(run);
  const interrupted = await row(run.id);
  const rejectedContent = await vi.mocked(editResume).mock.results[0].value;
  expect(interrupted).toMatchObject({ status: "FAILED", stage: "Preparation blocked", generation: initialGeneration + 1, content: null });
  expect(interrupted.history).toEqual(expect.arrayContaining([expect.objectContaining({ v6AutoCorrection: true, reason: rejected.problems[0], content: rejectedContent })]));
  expect(await revisions(run.id)).toHaveLength(1);
  expect(renderTailoring).toHaveBeenCalledTimes(1);

  vi.mocked(renderTailoring).mockResolvedValueOnce([{ ...doc, source: "recovered-planner-correction" }]);
  const recovered = await retry(run.id);
  expect(recovered).toMatchObject({ status: "PENDING", generation: interrupted.generation });
  expect(composeResume).toHaveBeenCalledTimes(3);
  expect(vi.mocked(composeResume).mock.lastCall![0]).toMatchObject({ revisionFeedback: rejected.problems[0], priorContent: JSON.parse(JSON.stringify(rejectedContent)) });
  expect(editResume).toHaveBeenCalledTimes(2);
  expect(renderTailoring).toHaveBeenCalledTimes(2);
  expect((await revisions(run.id)).map(revision => ({ generation: revision.generation, source: revision.source }))).toEqual([
    { generation: interrupted.generation - 1, source: doc.source },
    { generation: interrupted.generation, source: "recovered-planner-correction" },
  ]);
});

it("persists the two-round V6 automatic correction cap across explicit retries", async () => {
  const run = await claimPreparedV6();
  vi.mocked(reviewResume).mockResolvedValue({ verified: false, problems: ["Material editorial issue remains."], score: null, report: {} });

  await executeTailoring(run);
  const exhausted = await row(run.id);
  expect(exhausted).toMatchObject({ status: "FAILED", stage: "Verification failed", score: null });
  expect(reviewResume).toHaveBeenCalledTimes(3);
  expect(composeResume).toHaveBeenCalledTimes(3);
  expect(await revisions(run.id)).toHaveLength(3);
  const markers = (history: unknown) => (history as { v6AutoCorrection?: boolean }[]).filter(entry => entry.v6AutoCorrection === true);
  expect(markers(exhausted.history)).toHaveLength(2);

  const retried = await retry(run.id);
  expect(retried).toMatchObject({ status: "FAILED", stage: "Verification failed", generation: exhausted.generation + 1 });
  // Explicit retry may ask the planner for a new revision, but cannot silently
  // reset the spent automatic budget and launch another two correction rounds.
  expect(reviewResume).toHaveBeenCalledTimes(4);
  expect(composeResume).toHaveBeenCalledTimes(4);
  expect(await revisions(run.id)).toHaveLength(4);
  expect(markers(retried.history)).toHaveLength(2);
  expect((await loadQueue()).rows[0].documents).toEqual([]);
});

it("blocks V6 without a matrix and refreezes the newly built matrix on explicit retry", async () => {
  await prisma().setting.create({data:{key:"workflow.tailoring",value:JSON.stringify({track:"swe",mode:"faang",themeId:null,coverLetter:false})}});
  const first=await claim();await executeTailoring(first);
  expect(await row(first.id)).toMatchObject({status:"FAILED",stage:"Build context matrix"});
  expect(planProjects).not.toHaveBeenCalled();expect(await revisions(first.id)).toEqual([]);
  const frozen=first.frozen as unknown as FrozenInput;
  const matrix={projects:frozen.faang!.input.projects.map(p=>({projectId:p.id,accomplishments:[],gaps:["Fictional sparse project."]}))};
  const saved=await prisma().projectMatrixSnapshot.create({data:{kbSnapshotId:first.kbSnapshotId!,engineeringSnapshotId:frozen.faang!.engineeringSnapshotId,inputDigest:frozen.faang!.inputDigest,policyVersion:MATRIX_POLICY_VERSION,input:frozen.faang!.input,payload:matrix,provider:"fixture",model:"fixture"}});
  await retryRun(first.id);const second=await claim();
  expect((second.frozen as unknown as FrozenInput).faang).toMatchObject({matrixStatus:"current",matrixSnapshotId:saved.id});
  expect(second.history).toEqual([expect.objectContaining({frozen:expect.objectContaining({faang:expect.objectContaining({matrixStatus:"missing"})})})]);
  await executeTailoring(second);
  expect(await row(first.id)).toMatchObject({status:"PENDING",generation:2});
  expect(planProjects).toHaveBeenCalledOnce();
});

it("retains an active-call metric when cancellation fences the normal save", async () => {
  vi.mocked(planProjects).mockImplementationOnce(async (_input, _signal, record) => {
    const active = await prisma().tailoringSelection.findFirstOrThrow({ where: { status: "RUNNING" } });
    await prisma().tailoringSelection.update({ where: { id: active.id }, data: { cancelRequested: true } });
    await record?.({ task: "plan", startedAt: new Date().toISOString(), elapsedMs: 12, provider: "codex", model: "fixture", outcome: "failed", tokens: null });
    throw new Error("Cancelled");
  });
  const run = await claim(); await executeTailoring(run);
  const result = await row(run.id);
  expect(result.status).toBe("CANCELLED");
  expect(result.matchReport).toMatchObject({ workflowMetrics: { calls: [expect.objectContaining({ task: "plan", elapsedMs: 12, outcome: "failed" })], reportedTokenTotals: null } });
});

it("revises rejected FAANG citations with feedback while retaining the frozen plan and prior usage", async () => {
  const run=await claim();
  vi.mocked(editResume).mockRejectedValueOnce(new Error("FAANG claim cites planned, unverified or superseded source context. Revise current citations."));
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({status:"FAILED",stage:"Revise document",plan});
  expect(await retry(run.id)).toMatchObject({status:"PENDING",generation:2,kbSnapshotId:run.kbSnapshotId,plan});
  expect(planProjects).toHaveBeenCalledOnce();
  expect(vi.mocked(editResume).mock.lastCall![0].revisionFeedback).toContain("Revise current citations");
  expect((await row(run.id)).history).toEqual([expect.objectContaining({generation:1,report:expect.objectContaining({workflowMetrics:expect.any(Object)})})]);
});

it("reuses the actual stored PDF and source on reviewer transport retry even after the posting changes", async () => {
  const run = await claim();
  vi.mocked(reviewResume).mockRejectedValueOnce(new Error("Reviewer disconnected."));
  await executeTailoring(run);
  const [first] = await revisions(run.id);
  expect(first.matchReport).toBeNull();
  expect((await loadQueue()).rows[0].documents).toEqual([]);
  await prisma().discoveryPosting.update({ where: { id: run.postingId }, data: { jd: "Another job description." } });
  expect(await retry(run.id)).toMatchObject({ status: "PENDING", generation: 1, kbSnapshotId: run.kbSnapshotId, score: 75 });
  const [input, , , documents] = vi.mocked(reviewResume).mock.lastCall!;
  expect(input.jd).toBe("SQL is required.");
  expect(documents[0]).toMatchObject({ source: first.source, text: first.text, pdf: first.pdf });
  expect((await revisions(run.id)).map(d => d.id)).toEqual([first.id]);
  expect(editResume).toHaveBeenCalledTimes(1);
  expect(renderTailoring).toHaveBeenCalledTimes(1);
});

it("keeps rejected revision bytes and supplies the review findings to a new edit on retry", async () => {
  const run = await claim();
  vi.mocked(reviewResume).mockResolvedValueOnce({ verified: false, problems: ["Unsupported ownership claim."], score: null, report: {} });
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({ status: "FAILED", stage: "Verification failed", score: null });
  const [rejected] = await revisions(run.id);
  vi.mocked(renderTailoring).mockResolvedValueOnce([{ ...doc, source: "corrected-source" }]);
  expect(await retry(run.id)).toMatchObject({ status: "PENDING", generation: 2, plan, kbSnapshotId: run.kbSnapshotId });
  expect(vi.mocked(editResume).mock.lastCall![0].revisionFeedback).toContain("Unsupported ownership claim");
  expect(planProjects).toHaveBeenCalledTimes(1);
  const [old, current] = await revisions(run.id);
  expect(old).toEqual(rejected);
  expect(current).toMatchObject({ source: "corrected-source", generation: 2 });
  expect((await loadQueue()).rows[0].documents.map(d => d.id)).toEqual([current.id]);
});

it("regenerates content after a page overflow without releasing a partial document", async () => {
  vi.mocked(renderTailoring).mockRejectedValueOnce(new Error("The rendered document must fit one page."));
  const run = await claim();
  await executeTailoring(run);
  expect(await revisions(run.id)).toHaveLength(0);
  expect(await row(run.id)).toMatchObject({ status: "FAILED", stage: "Revise document" });
  expect(await retry(run.id)).toMatchObject({ status: "PENDING", generation: 2 });
  expect(vi.mocked(editResume).mock.lastCall![0].revisionFeedback).toContain("one page");
  expect(reviewResume).toHaveBeenCalledTimes(1);
});

it("recaptures the KB on explicit retry of a project library blocker", async () => {
  vi.mocked(planProjects).mockRejectedValueOnce(new Error("Preparation needs five projects with verified evidence."));
  const run = await claim();
  await executeTailoring(run);
  await prisma().project.update({ where: { id: "ember" }, data: { bullets: "Added validated SQL evidence." } });
  const prepared = await retry(run.id);
  expect(prepared.status).toBe("PENDING");
  expect(prepared.kbSnapshotId).not.toBe(run.kbSnapshotId);
  expect(prepared.history).toEqual([expect.objectContaining({ kbSnapshotId: run.kbSnapshotId, generation: 1 })]);
});

it("stops at planning when a complete portfolio is not reviewed", async () => {
  const run = await claim();
  vi.mocked(planProjects).mockResolvedValueOnce({ ...plan, reviewed: plan.reviewed.slice(0, 5) });
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({ status: "FAILED", plan: null });
  expect(editResume).not.toHaveBeenCalled();
  expect(await revisions(run.id)).toEqual([]);
});

it("rejects render results with an unrequested letter before storing any document", async () => {
  const run = await claim();
  vi.mocked(renderTailoring).mockResolvedValueOnce([doc, { ...doc, kind: "letter" }]);
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({ status: "FAILED", error: expect.stringContaining("requested documents") });
  expect(await revisions(run.id)).toEqual([]);
  expect(reviewResume).not.toHaveBeenCalled();
});

it("honors cancellation during inference and rejects its late result", async () => {
  const run = await claim();
  vi.mocked(editResume).mockImplementationOnce(async () => { await cancelRun(run.id); return content; });
  await executeTailoring(run);
  expect(await row(run.id)).toMatchObject({ status: "CANCELLED", plan, content: null, owner: null });
  expect(renderTailoring).not.toHaveBeenCalled();
  expect(await revisions(run.id)).toEqual([]);
});

it("enforces ownership if an expired reviewer returns after the replacement claim", async () => {
  const original = await claim();
  vi.mocked(reviewResume).mockImplementationOnce(async () => {
    await prisma().tailoringSelection.update({ where: { id: original.id }, data: { leaseUntil: new Date(0) } });
    const replacement = await claim();
    expect(replacement.owner).not.toBe(original.owner);
    return report;
  });
  await executeTailoring(original);
  expect(await row(original.id)).toMatchObject({ status: "RUNNING", score: null });
  expect((await revisions(original.id))[0].matchReport).toBeNull();
  await executeTailoring(await row(original.id));
  expect(await row(original.id)).toMatchObject({ status: "PENDING", score: 75 });
  expect(renderTailoring).toHaveBeenCalledTimes(1);
});
