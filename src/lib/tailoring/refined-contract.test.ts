import { expect, it } from "vitest";
import { assertEditorFidelity, assertProtectedSections, buildContent, checkPlan, validateContentPlan } from "./grounding";
import { faangPlanSchema, schemaFor, taskInstructions } from "./tasks";
import { buildMatrixInput } from "../project-matrix-task";
import { FAANG_GUIDANCE_DIGEST, FAANG_POLICY_VERSION, faangDigest } from "./faang-contracts";
import type { FrozenInput } from "./contracts";

const projects = Array.from({length: 5}, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, link: `https://example.com/${i}`, sort: i, bullets: "Built service.\nValidated state.\nDocumented setup." }));
const kb = { fields: [{key:"name",value:"Fictional Candidate"},{key:"github",value:"https://example.com/profile"}], skills:[{id:"s1",name:"Python"}], projects, experience:[], education:[{id:"e1",school:"Fixture University",degree:"Mathematics",notes:"Data Structures"}], details:[],facts:[] };
const matrixInput = buildMatrixInput(kb, {schemaVersion:1,projects:[{projectId:"p0",problemsAndConstraints:"Sixteen tests passed locally.",decisionsAndReasoning:""}]});
const input: FrozenInput = {kb,jd:"Programming required. Documentation preferred.",company:"Fixture",role:"Engineer",preparedAt:"2026-12-03",provider:"configured",model:"fixture",options:{track:"swe",mode:"faang",themeId:null,coverLetter:false},faang:{policyVersion:FAANG_POLICY_VERSION,guidanceDigest:FAANG_GUIDANCE_DIGEST,kbSnapshotId:"kb",engineeringSnapshotId:"engineering",input:matrixInput,inputDigest:faangDigest(matrixInput),matrixStatus:"current",matrixSnapshotId:"matrix",matrix:{projects:matrixInput.projects.map(p=>({projectId:p.id,accomplishments:[],gaps:[]}))}}};
const plan = {reviewed:projects.map(p=>({id:p.id,reason:"Supported service."})),selected:projects.map(p=>p.id),rationale:"Complementary evidence.",requirements:[{id:"R1",jdQuote:"Programming required.",importance:"core" as const,interpretation:"Programming skill."},{id:"R2",jdQuote:"Documentation preferred.",importance:"preference" as const,interpretation:"Documentation evidence."}]};
function withCrafting<T extends {projects:{id:string;bullets:{text:string}[]}[];experience:{id:string;bullets:{text:string}[]}[]}>(draft:T) {
 return {...draft,craftingPlan:[...draft.projects,...draft.experience].flatMap(entry=>entry.bullets.map(b=>({sourceId:entry.id,bulletText:b.text,problem:"Preserve correct service behavior.",contribution:"Implemented and validated the documented behavior.",mechanism:"The source-backed service implementation.",result:"The behavior described by the bullet.",metricDecision:"Retain only scoped numbers in original evidence.",roleValue:"Demonstrates implementation, validation or documentation."}))),alternatives:[]};
}
const content = withCrafting({track:"swe",compositionReason:"Three projects preserve distinct useful evidence.",skills:[{category:"Languages",skillIds:["s1"]}],experience:[],letter:[],projects:projects.slice(0,3).map(p=>({id:p.id,stack:[],bullets:p.bullets.split("\n").map(text=>({text,quote:text}))}))});

it("checks protected sections after JSON persistence without depending on object key order",()=>{
 const built=buildContent(input,plan,content);
 const persisted=JSON.parse(JSON.stringify(built));
 persisted.resume.contact=Object.fromEntries(Object.entries(persisted.resume.contact).reverse());
 expect(()=>assertProtectedSections(input,persisted)).not.toThrow();
 persisted.resume.education[0].details=[];
 expect(()=>assertProtectedSections(input,persisted)).toThrow("Education changed");
});

it("preserves the complete Education baseline including coursework across tailoring",()=>{
 const coursework="Relevant Coursework: Data Structures, Discrete Mathematics";
 const baseline={...input,kb:{...kb,education:kb.education.map(entry=>({...entry,notes:"Fixture City\n"+coursework}))}};
 const result=buildContent(baseline,plan,content);
 expect(result.resume.education[0].details).toEqual(["Fixture City",coursework]);
 expect(()=>assertProtectedSections(baseline,result)).not.toThrow();
 result.resume.education[0].details = ["Fixture City"];
 expect(()=>assertProtectedSections(baseline,result)).toThrow("Education changed");
});

it("freezes the versioned Education heading, graduation year and coursework while preserving legacy assembly",()=>{
 const baseline:FrozenInput={...input,educationLayout:"v5-graduation-year",kb:{...kb,education:kb.education.map(entry=>({...entry,startYear:2020,startMonth:1,endYear:2024,endMonth:5,current:false,notes:"Location: Fixture City, AZ\nRelevant Coursework: Data Structures"}))}};
 const built=buildContent(baseline,plan,content);
 expect(built.resume.education[0]).toEqual({school:"Fixture University",degree:"Mathematics",location:"Fixture City, AZ",dates:"2024",details:["Relevant Coursework: Data Structures"]});
 expect(()=>assertProtectedSections(baseline,JSON.parse(JSON.stringify(built)))).not.toThrow();
 for(const key of ["location","dates","details"] as const){
  const altered=JSON.parse(JSON.stringify(built));
  altered.resume.education[0][key]=key==="details"?[]:"Changed";
  expect(()=>assertProtectedSections(baseline,altered)).toThrow("Education changed");
 }
 const {educationLayout:_layout,...legacy}=baseline;void _layout;
 expect(buildContent(legacy,plan,content).resume.education[0]).toMatchObject({dates:"Jan 2020 – May 2024",details:["Location: Fixture City, AZ","Relevant Coursework: Data Structures"]});
 const {craftingPlan:_crafting,alternatives:_alternatives,...v5Content}=content;void _crafting;void _alternatives;
 const {requirements:_requirements,...v5Plan}=plan;void _requirements;
 const v5Input:FrozenInput={...baseline,options:{...baseline.options,mode:"v5"}};
 expect(buildContent(v5Input,v5Plan,v5Content).resume.education).toEqual(buildContent(legacy,plan,content).resume.education);
});

it("requires a fixed V6 requirement inventory without changing the V5 plan contract",()=>{
  const {requirements: _requirements,...legacy}=plan; void _requirements;
  expect(schemaFor("plan","v5").safeParse(legacy).success).toBe(true);
  expect(faangPlanSchema.safeParse(legacy).success).toBe(false);
  expect(checkPlan(input,plan).requirements).toHaveLength(2);
  expect(()=>checkPlan(input,{...plan,requirements:[plan.requirements[0],plan.requirements[0]]})).toThrow("distinct IDs");
  expect(()=>checkPlan(input,{...plan,requirements:[{...plan.requirements[0],jdQuote:"Unstated requirement"}]})).toThrow("exact unique JD");
});

it("accepts the exact planner content and rejects editor semantic changes",()=>{
  const approved=validateContentPlan(input,plan,content);
  expect(buildContent(input,{...plan,approvedContent:approved},content).resume.skills[0].items).toEqual(["Python"]);
  const changed=structuredClone(content); changed.projects[0].bullets[0].text="Replaced contribution.";
  expect(()=>assertEditorFidelity(approved,changed)).toThrow("planner-approved");
  expect(()=>buildContent(input,{...plan,approvedContent:approved},changed)).toThrow("planner-approved");
});

it("assembles protected header and Education from app facts and rejects output overrides",()=>{
  const result=buildContent(input,plan,content);
  expect(result.resume.contact.github).toBe("https://example.com/profile");
  expect(result.resume.education[0].details).toEqual(["Data Structures"]);
  expect(()=>buildContent(input,plan,{...content,education:[]})).toThrow();
  expect(()=>buildContent(input,plan,{...content,contact:{name:"Override"}})).toThrow();
});

it("normalizes written numeric equivalents without granting unsupported metrics",()=>{
  const draft=structuredClone(content);
  draft.projects[0].bullets[0]={text:"16 tests passed locally.",quote:"Sixteen tests passed locally."};
  expect(buildContent(input,plan,withCrafting(draft)).resume.projects[0].bullets[0]).toContain("16");
  draft.projects[0].bullets[0].text="17 tests passed locally.";
  expect(()=>buildContent(input,plan,withCrafting(draft))).toThrow("metric absent");
});

it("keeps Skills tailored and app-only three-role ownership explicit",()=>{
  expect(taskInstructions("compose","faang")).toContain("sole content owner");
  expect(taskInstructions("edit","faang")).toContain("Reproduce its exact");
  expect(taskInstructions("review","faang")).toContain("requirementId");
  expect(taskInstructions("compose","faang")).toContain("Technical Skills");
  const review={problems:[],editorialProblems:[],omissions:[],keywords:[],craftingReview:{readerClarity:true,engineeringSubstance:true,keywordUse:true,spaceUse:true,explanation:"Distinct supported fixture contributions."},spaceDecision:{strongestAddition:"More service detail.",decision:"retain",reason:"Additional fixture detail would repeat evidence."},requirements:[{requirementId:"R1",jdQuote:"Programming required.",importance:"core",alignment:"absent",pdfQuote:"",kbQuote:"",sourceId:"",explanation:"Not shown."}]};
  expect(schemaFor("review","faang").safeParse(review).success).toBe(true);
  const {requirementId:_id,...withoutId}=review.requirements[0];void _id;
  expect(schemaFor("review","faang").safeParse({...review,requirements:[withoutId]}).success).toBe(false);
});

it("requires each crafting story to stay synchronized with its displayed contribution",()=>{
  const changed=structuredClone(content);
  changed.projects[0].bullets[0].text="Built a different service.";
  expect(()=>buildContent(input,plan,changed)).toThrow("crafting plan");
});
