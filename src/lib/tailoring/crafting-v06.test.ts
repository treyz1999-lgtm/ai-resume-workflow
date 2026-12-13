import {expect,it} from "vitest";
import {buildContent,validateContentPlan,assertEditorFidelity} from "./grounding";
import {editSchema,faangEditSchema,schemaFor,taskInstructions} from "./tasks";
import {buildMatrixInput} from "../project-matrix-task";
import {FAANG_GUIDANCE_DIGEST,FAANG_POLICY_VERSION,faangDigest} from "./faang-contracts";
import type {FrozenInput} from "./contracts";

const projects=Array.from({length:5},(_,i)=>({id:`p${i}`,name:`Project ${i}`,link:`https://example.com/p${i}`,sort:i,bullets:"Built a service.\nPreserved saved state.\nValidated failure cases."}));
const role={id:"r1",sort:0,role:"Analyst",company:"Example",location:"Example City",bullets:"Maintained existing software."};
const kb={fields:[{key:"name",value:"Fictional Candidate"}],skills:[{id:"python",name:"Python"}],projects,experience:[role],education:[],details:[],facts:[]};
const original=buildMatrixInput(kb,{schemaVersion:1,projects:[]});
const input:FrozenInput={kb,jd:"Programming required. Validation preferred.",company:"Fixture",role:"Engineer",preparedAt:"2026-12-03",provider:"codex",runtimeRunId:"fresh-fixture",model:"fixture",options:{track:"swe",mode:"faang",themeId:null,coverLetter:false},faang:{policyVersion:FAANG_POLICY_VERSION,guidanceDigest:FAANG_GUIDANCE_DIGEST,kbSnapshotId:"kb",engineeringSnapshotId:"engineering",input:original,inputDigest:faangDigest(original),matrixStatus:"current",matrixSnapshotId:"matrix",matrix:{projects:original.projects.map(p=>({projectId:p.id,accomplishments:[],gaps:[]}))}}};
const plan={reviewed:projects.map(p=>({id:p.id,reason:"Reviewed service and validation evidence."})),selected:projects.map(p=>p.id),rationale:"Complementary supported work.",requirements:[{id:"R1",jdQuote:"Programming required.",importance:"core" as const,interpretation:"Programming experience."},{id:"R2",jdQuote:"Validation preferred.",importance:"preference" as const,interpretation:"Validation evidence."}]};
function draft(count=4){
 const chosen=projects.slice(0,count).map(p=>({id:p.id,stack:[],bullets:p.bullets.split("\n").map(text=>({text,quote:text}))}));
 const experience=[{id:role.id,bullets:[{text:role.bullets,quote:role.bullets}]}];
 return {track:"swe" as const,compositionReason:"Selected useful work and used remaining space deliberately.",skills:[{category:"Languages",skillIds:["python"]}],projects:chosen,experience,letter:[],craftingPlan:[...chosen,...experience].flatMap(entry=>entry.bullets.map(b=>({sourceId:entry.id,bulletText:b.text,problem:"Existing documented software behavior.",contribution:"Candidate contribution is bounded by the original evidence.",mechanism:"Supported service/state/validation behavior.",result:"Implemented behavior is demonstrated; no invented improvement.",metricDecision:"No relevant numeric measurement is present in this fixture.",roleValue:"Useful supported engineering evidence."}))),alternatives:[] as {sourceId:string;evidence:string;reasonOmitted:string}[]};
}

it("requires drafting artifacts for V6 without changing the legacy edit contract",()=>{
 const {craftingPlan:_stories,alternatives:_alternatives,...legacy}=draft();void _stories;void _alternatives;
 expect(editSchema.safeParse(legacy).success).toBe(true);
 expect(faangEditSchema.safeParse(legacy).success).toBe(false);
 expect(faangEditSchema.safeParse(draft()).success).toBe(true);
});

it("combines separate original passages for one V6 accomplishment without splicing or borrowing",()=>{
 const value=faangEditSchema.parse(draft());
 value.projects[0].bullets[0]={text:"Built a service that preserved saved state.",quote:["Built a service.","Preserved saved state."]};
 value.craftingPlan[0].bulletText=value.projects[0].bullets[0].text;
 const result=buildContent(input,plan,value);
 expect(result.resume.projects[0].bullets[0]).toBe(value.projects[0].bullets[0].text);
 expect(result.evidence.filter(e=>e.text===value.projects[0].bullets[0].text).map(e=>e.quote)).toEqual(["Built a service.","Preserved saved state."]);
 const {craftingPlan:_c,alternatives:_a,...legacy}=value;void _c;void _a;
 expect(editSchema.safeParse(legacy).success).toBe(false);
 value.projects[0].bullets[0].quote=["Built a service.",role.bullets];
 expect(()=>buildContent(input,plan,value)).toThrow("unsupported source");
 value.projects[0].bullets[0].quote=["Built a service. ... Preserved saved state."];
 expect(()=>buildContent(input,plan,value)).toThrow("unsupported source");
});

it("checks each V6 passage's status and uses their combined numeric support",()=>{
 const prepare=(text:string)=>{
  const source=buildMatrixInput(kb,{schemaVersion:1,projects:[{projectId:"p0",problemsAndConstraints:text,decisionsAndReasoning:""}]});
  return {...input,faang:{...input.faang!,input:source,inputDigest:faangDigest(source)}};
 };
 const value=faangEditSchema.parse(draft());
 value.projects[0].bullets[0]={text:"Validated 16 checks and 8 failure cases.",quote:["Ran 16 checks.","Retested 8 failure cases."]};
 value.craftingPlan[0].bulletText=value.projects[0].bullets[0].text;
 expect(buildContent(prepare("Ran 16 checks.\nRetested 8 failure cases."),plan,value).resume.projects[0].bullets[0]).toContain("16 checks");
 expect(()=>buildContent(prepare("Ran 16 checks.\n## Planned\nRetested 8 failure cases."),plan,value)).toThrow("planned, unverified");
 value.projects[0].bullets[0].text="Validated 99 checks and 8 failure cases.";
 value.craftingPlan[0].bulletText=value.projects[0].bullets[0].text;
 expect(()=>buildContent(prepare("Ran 16 checks.\nRetested 8 failure cases."),plan,value)).toThrow("missing numeral(s) 99");
});

it("constrains V6 skill selectors to frozen app IDs while allowing an empty profile",()=>{
 const valid=draft();
 expect(schemaFor("compose","faang",["python"]).safeParse(valid).success).toBe(true);
 expect(schemaFor("edit","faang",["different-id"]).safeParse(valid).success).toBe(false);
 expect(schemaFor("compose","faang",[]).safeParse({...valid,skills:[]}).success).toBe(true);
 expect(schemaFor("compose","faang",[]).safeParse(valid).success).toBe(false);
 const {craftingPlan:_c,alternatives:_a,...legacy}=valid;void _c;void _a;
 expect(schemaFor("edit","v5",[]).safeParse(legacy).success).toBe(true);
});

it("permits a substantive fifth V6 project while preserving V5's four-project maximum",()=>{
 expect(buildContent(input,plan,draft(5)).resume.projects).toHaveLength(5);
 const {craftingPlan:_stories,alternatives:_alternatives,...legacy}=draft(5);void _stories;void _alternatives;
 const v5plan={reviewed:plan.reviewed,selected:plan.selected,rationale:plan.rationale};
 expect(()=>buildContent({...input,options:{...input.options,mode:"v5"}},v5plan,legacy)).toThrow("three or four");
});

it("requires exactly one same-entry crafting story for every displayed bullet",()=>{
 const missing=draft();missing.craftingPlan.pop();
 expect(()=>buildContent(input,plan,missing)).toThrow("every displayed");
 const transferred=draft();transferred.craftingPlan[0].sourceId="p4";
 expect(()=>buildContent(input,plan,transferred)).toThrow("every displayed");
 const duplicate=draft();duplicate.craftingPlan[1]=duplicate.craftingPlan[0];
 expect(()=>buildContent(input,plan,duplicate)).toThrow("exactly once");
});

it("retains decision artifacts through planner validation, editor fidelity and content assembly",()=>{
 const approved=faangEditSchema.parse(validateContentPlan(input,plan,draft()));
 const built=buildContent(input,{...plan,approvedContent:approved},approved);
 expect(built.craftingPlan).toEqual(approved.craftingPlan);
 expect(built.alternatives).toEqual([]);
 expect(()=>assertEditorFidelity(approved,{...approved,craftingPlan:approved.craftingPlan.map((s,i)=>i? s:{...s,result:"Independent editor rewrite"})})).toThrow("planner-approved");
});

it("does not turn readable short bullets into length or metric quotas",()=>{
 const built=buildContent(input,plan,draft());
 expect(built.resume.projects[0].bullets[0]).toBe("Built a service.");
 expect(built.craftingPlan?.[0].metricDecision).toContain("No relevant numeric measurement");
 expect(taskInstructions("compose","faang")).toContain("NOT uniformly short");
 expect(taskInstructions("review","faang")).toContain("short bullets can pass");
 expect(taskInstructions("review","faang")).toContain("Skills as the compact index");
});

it("grounds omitted alternatives and exposes explicit independent crafting and space decisions",()=>{
 const good=draft(3);good.alternatives=[{sourceId:"p4",evidence:"Validated failure cases.",reasonOmitted:"Other selected validation evidence is more useful in the actual available space."}];
 expect(buildContent(input,plan,good).alternatives).toHaveLength(1);
 good.alternatives[0].evidence="Invented performance result.";
 expect(()=>buildContent(input,plan,good)).toThrow("contiguous original");
 expect(schemaFor("review","faang").safeParse({problems:[],editorialProblems:[],omissions:[],keywords:[],requirements:[{requirementId:"R1",jdQuote:"Programming required.",importance:"core",alignment:"absent",pdfQuote:"",kbQuote:"",sourceId:"",explanation:"Fixture has no displayed evidence."}]}).success).toBe(false);
 expect(schemaFor("space","faang").safeParse({decision:"retain",reason:"The best addition duplicates stronger evidence.",options:[]}).success).toBe(true);
 const json=JSON.stringify(schemaFor("plan","faang").toJSONSchema());
 expect(json).not.toContain("approvedContent");expect(json).not.toContain("renderedSpaceReview");
});
