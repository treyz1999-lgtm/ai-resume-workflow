import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tailoringPreferencesSchema } from "../knowledge-contracts";
import { buildMatrixInput } from "../project-matrix-task";
import { FAANG_POLICY_VERSION, FAANG_GUIDANCE_DIGEST, faangDigest, validateFrozenFaang } from "./faang-contracts";
import { buildContent, inputInventory, quoted } from "./grounding";
import { instructions, taskInstructions, taskPrompt } from "./tasks";
import { editResume, reviewResume, reviewRenderedSpace, assessReview } from "./workflow";
import {FAANG_GUIDANCE_V67_MINOR_DIGEST} from "./faang-guidance";
import { tokenConsumption } from "./metrics";
import {decodePromptData} from "./prompt-data";
import type { FrozenInput, RenderedDocument } from "./contracts";
const complete = vi.hoisted(() => vi.fn());
vi.mock("../ai", () => ({ getAiProvider: async () => ({ complete }) }));
const projects = Array.from({length:6},(_,i)=>({id:"p"+i,name:"Project "+i,link:"https://example.com/"+i,sort:i,bullets:"Built a service.\nValidated state changes.\nDocumented deployment."}));
const kb = {fields:[{key:"name",value:"Fictional Candidate"}],skills:[],projects,experience:[],education:[],details:[],facts:[]};
function fixture(note="Measured 20 local test requests with no failures."): FrozenInput {
  const input = buildMatrixInput(kb,{schemaVersion:1,projects:[{projectId:"p0",problemsAndConstraints:note,decisionsAndReasoning:""}]});
  return {kb,jd:"Software development required.",company:"Fixture",role:"Engineer",preparedAt:"2026-12-02",provider:"codex",runtimeRunId:"fixture-run",model:"fixture",options:{track:"swe",mode:"faang",themeId:null,coverLetter:false},faang:{policyVersion:FAANG_POLICY_VERSION,guidanceDigest:FAANG_GUIDANCE_DIGEST,kbSnapshotId:"kb1",engineeringSnapshotId:"eng1",input,inputDigest:faangDigest(input),matrixStatus:"current",matrix:{projects:input.projects.map(p=>({projectId:p.id,accomplishments:[],gaps:[]}))},matrixSnapshotId:"matrix1"}};
}
const plan={reviewed:projects.map(p=>({id:p.id,reason:"Reviewed original evidence."})),selected:projects.slice(0,5).map(p=>p.id),rationale:"Complementary supported contributions.",requirements:[{id:"R1",jdQuote:"Software development required.",importance:"core" as const,interpretation:"Software development."}]};
function withCrafting<T extends {projects:{id:string;bullets:{text:string}[]}[];experience:{id:string;bullets:{text:string}[]}[]}>(draft:T) {
 return {...draft,craftingPlan:[...draft.projects,...draft.experience].flatMap(entry=>entry.bullets.map(b=>({sourceId:entry.id,bulletText:b.text,problem:"Preserve correct service behavior.",contribution:"Implemented and validated the documented behavior.",mechanism:"The source-backed service implementation.",result:"The supported behavior described in the bullet.",metricDecision:"Use only scoped numbers in the cited original evidence.",roleValue:"Demonstrates implementation, validation or documentation."}))),alternatives:[]};
}
const edit=withCrafting({track:"swe",compositionReason:"Three supported projects.",skills:[],experience:[],letter:[],projects:projects.slice(0,3).map(p=>({id:p.id,stack:[],bullets:p.bullets.split("\n").map(text=>({text,quote:text}))}))});
const reviewCrafting={craftingReview:{readerClarity:true,engineeringSubstance:true,keywordUse:true,spaceUse:true,explanation:"The fixture provides distinct service, validation and documentation evidence."},spaceDecision:{strongestAddition:"Additional service detail from an omitted project.",decision:"retain" as const,reason:"The omitted fixture repeats the selected implementation and validation evidence."}};
beforeEach(()=>{
 complete.mockReset();vi.stubEnv("DOSSIER_SECRET","fictional-test-secret");
 vi.stubGlobal("fetch",async(url:string,options:{body:string})=>{
  const {data,mode}=JSON.parse(options.body);const task=url.split('/').at(-1) as 'edit'|'review';
  const result=await complete({system:taskInstructions(task,mode),messages:[{content:taskPrompt(task,data,mode)}]});
  return new Response(JSON.stringify(result),{status:200});
 });
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("keeps legacy preferences and V5 prompt bytes while rejecting FAANG Data/Auto",()=>{
  const legacy={track:"auto",themeId:null,coverLetter:false};
  expect(tailoringPreferencesSchema.parse(legacy)).toEqual(legacy);
  for(const track of ["auto","data"])expect(tailoringPreferencesSchema.safeParse({...legacy,track,mode:"faang"}).success).toBe(false);
  expect(taskPrompt("plan",{})).toBe(instructions.plan+"\n\n{}");
  expect(taskInstructions("edit","faang")).toContain("exact structured content");
  expect(taskInstructions("review","faang")).toContain('Do not claim independent visual inspection');
  expect(taskInstructions("review","v5")).toBe(instructions.review);
});
it("grounds same-project supplemental metrics without treating matrix paraphrases as evidence",()=>{
  const input=fixture();const draft=structuredClone(edit);
  draft.projects[0].bullets[0]={text:"Validated 20 local test requests.",quote:"Measured 20 local test requests with no failures."};
  expect(buildContent(input,plan,withCrafting(draft)).resume.projects[0].bullets[0]).toContain("20 local");
  expect(buildContent(input,plan,withCrafting(draft)).evidence[0].sourceId).toBe('p0:supplement.problemsAndConstraints');
  const {craftingPlan:_stories,alternatives:_alternatives,...legacyDraft}=draft;void _stories;void _alternatives;
  expect(()=>buildContent({...input,options:{...input.options,mode:"v5"}},{reviewed:plan.reviewed,selected:plan.selected,rationale:plan.rationale},legacyDraft)).toThrow("unsupported source");
  draft.projects[1].bullets[0]=draft.projects[0].bullets[0];
  expect(()=>buildContent(input,plan,withCrafting(draft))).toThrow("unsupported source");
});

it("recognizes original prepared field IDs without transferring evidence between projects or into V5",()=>{
 const input=fixture();const sources=inputInventory(input).sources;
 expect(quoted(sources,'p0:supplement.problemsAndConstraints','Measured 20 local test requests with no failures.')).toBe(true);
 expect(quoted(sources,'p1:supplement.problemsAndConstraints','Measured 20 local test requests with no failures.')).toBe(false);
 expect(quoted(inputInventory({...input,options:{...input.options,mode:'v5'}}).sources,'p0:supplement.problemsAndConstraints','Measured 20 local test requests with no failures.')).toBe(false);
});

it("reviews original supplemental field citations and reports honest gaps without inventing visual verification",async()=>{
 const input=fixture();input.jd+=' Cloud experience preferred.';
 const draft=structuredClone(edit);draft.projects[0].bullets[0]={text:'Validated 20 local test requests.',quote:'Measured 20 local test requests with no failures.'};
 const content=buildContent(input,plan,withCrafting(draft));
 const documents:RenderedDocument[]=[{kind:'resume',format:'latex',source:'',pdf:new Uint8Array(),preview:new Uint8Array(),text:[content.resume.contact.name,...content.resume.projects.flatMap(p=>[p.name,...p.bullets])].join('\n'),verification:{pages:1}}];
 const reviewPlan={...plan,requirements:[...plan.requirements,{id:'R2',jdQuote:'Cloud experience preferred.',importance:'preference' as const,interpretation:'Cloud evidence.'}]};
 const report={...reviewCrafting,problems:[],editorialProblems:[],omissions:[],requirements:[{requirementId:'R1',jdQuote:'Software development required.',importance:'core',alignment:'direct',pdfQuote:draft.projects[0].bullets[0].text,kbQuote:draft.projects[0].bullets[0].quote,sourceId:'p0:supplement.problemsAndConstraints',explanation:'Original field evidence.'},{requirementId:'R2',jdQuote:'Cloud experience preferred.',importance:'preference',alignment:'absent',pdfQuote:'',kbQuote:'',sourceId:'',explanation:'Not demonstrated.'}],keywords:[]};
 complete.mockResolvedValue(report);
 expect((await reviewResume(input,reviewPlan,content,documents,new AbortController().signal)).verified).toBe(true);
 const prompt=complete.mock.calls[0][0].messages[0].content;const data=decodePromptData(JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n')+2))) as {reviewContract:{validOriginalSourceIds:string[];documentScope:string}};
 expect(data.reviewContract.validOriginalSourceIds).toContain('p0:supplement.problemsAndConstraints');
 expect(data.reviewContract.documentScope).toContain('not visual image input');
 const transferred=structuredClone(report);transferred.requirements[0].sourceId='p1:supplement.problemsAndConstraints';
 expect(assessReview(input,content,documents,transferred,reviewPlan).verified).toBe(false);
});
it("rejects altered frozen KB and source digests",()=>{
  const input=fixture();const changed=structuredClone(input);
  (changed.kb as typeof kb).projects[0].bullets="Unrelated replacement.";
  expect(()=>inputInventory(changed)).toThrow("frozen original");
  changed.faang!.input.sources[0].text="Tampered source";
  expect(()=>validateFrozenFaang(changed.faang)).toThrow("digest changed");
});
it("rejects cropped planned source qualifications",()=>{
  const input=fixture("## Planned\nAdd 20 tests in the future.");const draft=structuredClone(edit);
  draft.projects[0].bullets[0]={text:"Added 20 tests.",quote:"Add 20 tests in the future."};
  expect(()=>buildContent(input,plan,withCrafting(draft))).toThrow("planned, unverified");
  const unresolved = fixture("## Unresolved\nMeasured 20 tests successfully.");
  draft.projects[0].bullets[0]={text:"Measured 20 tests successfully.",quote:"Measured 20 tests successfully."};
  expect(()=>buildContent(unresolved,plan,withCrafting(draft))).toThrow("planned, unverified");
});

it("reports every rejected qualification to the editor without accepting legacy examples",()=>{
  const input=fixture("## Planned\nAdd 20 tests.\nBuild monitoring.");const draft=structuredClone(edit);
  draft.projects[0].bullets[0]={text:"Added 20 tests.",quote:"Add 20 tests."};
  draft.projects[0].bullets[1]={text:"Built monitoring.",quote:"Build monitoring."};
  try{buildContent(input,plan,withCrafting(draft));throw Error("Expected rejection");}
  catch(error){expect((error as Error).message).toContain("Added 20 tests.");expect((error as Error).message).toContain("Built monitoring.");}
  expect(()=>buildContent(input,plan,withCrafting(draft))).toThrow("Rejected source qualification: ## planned");
});
it.each(["missing","stale","invalid"] as const)("blocks %s matrices before model inference",async status=>{
  const input=fixture();input.faang!.matrixStatus=status;input.faang!.matrix=null;input.faang!.matrixSnapshotId=null;
  expect(()=>buildContent(input,plan,edit)).toThrow("requires a current context matrix");
  await expect(editResume(input,plan,new AbortController().signal)).rejects.toThrow("requires a current context matrix");
  expect(complete).not.toHaveBeenCalled();
  input.faang!.matrixSnapshotId="untrusted";
  expect(()=>inputInventory(input)).toThrow("cannot supply claims");
});
it("sends mode-specific full originals to the Codex worker and records unavailable tokens honestly",async()=>{
  complete.mockResolvedValue(edit);const record=vi.fn(async()=>{});const input=fixture();
  await editResume(input,plan,new AbortController().signal,record);
  expect(complete.mock.calls[0][0].system).toContain("V6 editor/document producer");
  expect(complete.mock.calls[0][0].messages[0].content).toContain("Measured 20 local test requests");
  expect(record).toHaveBeenCalledWith(expect.objectContaining({task:"edit",outcome:"completed",tokens:null}));
});

it("corrects a V6 content rejection once with the same originals and records both calls",async()=>{
  const input=fixture();const invalid=structuredClone(edit);invalid.projects[0].bullets[0].quote="Spliced invented quotation.";
  complete.mockResolvedValueOnce(invalid).mockResolvedValueOnce(edit);const record=vi.fn(async()=>{});
  expect((await editResume(input,plan,new AbortController().signal,record)).resume.projects).toHaveLength(3);
  expect(complete).toHaveBeenCalledTimes(2);expect(record).toHaveBeenCalledTimes(2);
  const prompt=complete.mock.calls[1][0].messages[0].content;
  const corrected=decodePromptData(JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n")+2))) as Record<string,unknown>;
  expect(corrected.kb).toEqual(input.kb);expect(corrected.faang).toEqual(input.faang);expect(corrected.plan).toEqual(plan);
  expect(corrected.revisionFeedback).toContain("exact contiguous passage");
});

it("does not retry transport failures or accept a second invalid V6 edit",async()=>{
  complete.mockRejectedValueOnce(new Error("quota"));
  await expect(editResume(fixture(),plan,new AbortController().signal)).rejects.toThrow("quota");expect(complete).toHaveBeenCalledOnce();
  complete.mockReset();const invalid=structuredClone(edit);invalid.projects[0].bullets[0].quote="Invented quote.";complete.mockResolvedValue(invalid);
  await expect(editResume(fixture(),plan,new AbortController().signal)).rejects.toThrow("unsupported source");expect(complete).toHaveBeenCalledTimes(2);
});
it("only accepts actual nonnegative integer token counts",()=>{
  expect(tokenConsumption({inputTokens:10,outputTokens:5,cachedInputTokens:2,reasoningOutputTokens:1,totalTokens:15})).toEqual({inputTokens:10,outputTokens:5,cachedInputTokens:2,reasoningOutputTokens:1,totalTokens:15});
  expect(tokenConsumption({inputTokens:-1})).toBeNull();expect(tokenConsumption(null)).toBeNull();
});

it("exposes whole-page allocations to new-policy space review without changing historical requests",async()=>{
 const input=fixture();const content=buildContent(input,plan,edit);
 content.resume.experience=[{role:"Analyst",company:"Fixture",location:"Fixture City",dates:"2024",includeSwe:true,includeData:true,bullets:Array(6).fill("Supported work.")},
  {role:"Hidden role",company:"Fixture",location:"",dates:"2023",includeSwe:false,includeData:true,bullets:Array(8).fill("Not printed.")}];
 const documents:RenderedDocument[]=[{kind:"resume",format:"latex",source:"",pdf:new Uint8Array(),preview:new Uint8Array(),text:"One-page fixture",verification:{pages:1,contentSpace:{remainingUsableHeightPt:0}}}];
 const response={decision:"revise",reason:"Trade redundant professional material for distinct project evidence.",options:[{action:"addProject",sourceId:"p3",addition:"A complete supported project block.",benefit:"Distinct engineering evidence."}]};
 complete.mockResolvedValue(response);
 await reviewRenderedSpace(input,plan,content,documents,new AbortController().signal);
 const data=decodePromptData(JSON.parse(complete.mock.calls[0][0].messages[0].content.split("\n\n").at(-1)!)) as {allocationContext:{experience:unknown[];projects:unknown[]};documents:{verification:{contentSpace:{remainingUsableHeightPt:number}}}[]};
 expect(data.allocationContext.experience).toEqual([{role:"Analyst",company:"Fixture",bulletCount:6}]);
 expect(data.allocationContext.projects).toEqual(content.resume.projects.map(p=>({name:p.name,bulletCount:3})));
 expect(data.documents[0].verification.contentSpace.remainingUsableHeightPt).toBe(0);
 const historical=structuredClone(input);historical.faang!.guidanceDigest=FAANG_GUIDANCE_V67_MINOR_DIGEST;
 await reviewRenderedSpace(historical,plan,content,documents,new AbortController().signal);
 const oldData=decodePromptData(JSON.parse(complete.mock.calls[1][0].messages[0].content.split("\n\n").at(-1)!)) as Record<string,unknown>;
 expect(oldData).not.toHaveProperty("allocationContext");
});
