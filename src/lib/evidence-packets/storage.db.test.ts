import {WorkflowManager} from "../../../worker/workflow-manager";
import {clarifyPacketPlan} from "../tailoring/workflow";
import {journalFor} from "../tailoring/journal";
import {PACKET_GUIDANCE_DIGEST,PACKET_TAILORING_POLICY} from "../tailoring/packet-tasks";
import type {FrozenInput,SelectionPlan} from "../tailoring/contracts";
import {afterAll,beforeEach,expect,it,vi} from "vitest";
import {createHash,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {createTestClient,resetDatabase} from "@/test/db";
import {packetExample} from "./examples";
import {packetContentDigest,evidenceDigest} from "./contracts";
import {requestPreparedSources,packetPreparationInput,savePacketRevision,publishPreparedBundle,exportPreparedEvidence,freezeTailoringEvidence,resolvePacketEvidence,saveValidatedBookkeeperAnswer} from "./storage";
import {ARCHIVE_V3_TABLES,exportWorkflowArchive,restoreWorkflowArchive,type WorkflowArchive} from "../workflow-archive";
import {buildExport} from "../data-export";
import {importExport,parseExport} from "../data-import";
import { schedulePreparation, setPreparationEnabled } from "./preparation";
import { packetPromptEvidence } from "../tailoring/packet-grounding";

vi.mock("@/lib/prisma",async()=>({prisma:(await import("@/test/db")).createTestClient()}));
vi.mock("@/lib/env",()=>({env:{DOSSIER_SECRET:"s".repeat(32)}}));
const db=createTestClient();
beforeEach(async()=>{await resetDatabase(db);await db.profileField.create({data:{key:"name",value:"Fictional Candidate"}});
 await db.project.create({data:{id:"p1",name:"Dispatch simulator",link:"https://example.com/dispatch",bullets:"Built a local state tracker."}});
 await db.project.create({data:{id:"p2",name:"Order simulator",link:"https://example.com/orders",bullets:"Validated local order updates."}});
 await db.experience.create({data:{id:"e1",role:"Analyst",company:"Fictional Labs",bullets:"Maintained an existing estimator."}});
 await db.knowledgeDetail.create({data:{kind:"project",entryId:"p1",context:"Earlier obsolete fixture wording."}});
});
afterAll(()=>db.$disconnect());
async function prepare(sourceId:string){
 const input=await packetPreparationInput(sourceId,db),p=packetExample("sparse").packet;
 p.id=input.packetId;p.revision=input.nextRevision;p.entry=input.entry;p.sourceDigest=input.sourceDigest;p.sources=input.sources;
 const original=input.originals.find(o=>o.field==="bullets")!;
 p.purpose=["f1"];p.facts=[{id:"f1",text:original.text,eligibility:"current",basis:"source_statement",evidenceIds:["e1"],qualifications:["Fictional local scope."],supersedes:[]}];
 p.evidence=[{id:"e1",sourceId:original.id,quote:original.text,eligibility:"current",qualifications:["Fictional local scope."]}];
 p.accomplishments=[{id:"a1",title:"Scoped fixture work",problem:[],constraints:[],contribution:["f1"],mechanism:[],decisions:[],outcomes:[],metricIds:[],competencies:[],lifecycle:[],limitations:[]}];
 p.gaps=[];p.coverage=input.originals.map(o=>({sourceId:o.id,disposition:o.field==="bullets"?"represented":"context",factIds:o.field==="bullets"?["f1"]:[],reason:"Fictional fixture source accounting."}));
 const old=input.originals.find(o=>o.field==="context"&&o.text);
 if(old){p.evidence.push({id:"e-old",sourceId:old.id,quote:old.text,eligibility:"superseded",qualifications:[]});p.facts.push({id:"f-old",text:old.text,eligibility:"superseded",basis:"source_statement",evidenceIds:["e-old"],qualifications:[],supersedes:[]});p.facts[0].supersedes=["f-old"];}
 p.preparation.validation!.sourceDigest=input.sourceDigest;p.preparation.validation!.contentDigest=packetContentDigest(p);
 const row=await savePacketRevision(sourceId,p,db);return {row,packet:p};
}
async function ready(){const sources=await requestPreparedSources(db),packets=await Promise.all(sources.entries.map(e=>prepare(e.sourceId)));const bundle=await publishPreparedBundle(sources.sourceSetId,packets.map(p=>p.row.id),null,db);return {sources,packets,bundle};}

it("passes a focused question through one shared slot and reuses its verified answer on the next run",async()=>{
 const {bundle}=await ready();
 const evidence=await freezeTailoringEvidence("swe",db);
 const source=(await resolvePacketEvidence(bundle.id,"p1",["f1"],db)).evidence[0];
 const plan={packetPlan:{clarifications:[{entryId:"p1",question:"What was built?",factIds:["f1"]}]}} as unknown as SelectionPlan;
 const input={runtimeRunId:"run",preparedAt:"fixture",options:{mode:"faang"},provider:"codex",model:"writer",
   bookkeeper:{model:"books",effort:"low"},packetEvidence:evidence,
   packetPolicy:{version:PACKET_TAILORING_POLICY,guidanceDigest:PACKET_GUIDANCE_DIGEST}} as unknown as FrozenInput;
 const manager=new WorkflowManager(async()=>null);
 const signal=AbortSignal.timeout(4000);
 let active=0;
 const turns:string[]=[];
 async function turn<T>(name:string,work:()=>T){
   return manager.dispatch(signal,async()=>{
     expect(++active).toBe(1);
     turns.push(name);
     try{await new Promise(resolve=>setImmediate(resolve));return work();}finally{active--;}
   });
 }
 let saved:unknown;
 journalFor(input,1,null,async state=>{saved=structuredClone(state);});
 const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
   expect(saved).toMatchObject({dependency:{entryId:"p1"}});
   expect(JSON.parse(String(init.body))).toMatchObject({model:"books",effort:"low"});
   return url.endsWith("/clarify")?turn("answer",()=>Response.json({outcome:"answered",answer:source.quote,
     citations:[{sourceId:source.sourceId,quote:source.quote}]})):turn("review",()=>Response.json({supported:true,problems:[]}));
 });
 vi.stubEnv("DOSSIER_SECRET","fixture");
 vi.stubGlobal("fetch",fetcher);
 try{
   const initial=await turn("planner",()=>plan);
   const [result]=await Promise.all([clarifyPacketPlan(input,initial,signal,async()=>{}),turn("discovery",()=>true)]);
   await turn("resume",()=>expect(result.packetClarifications?.[0]).toMatchObject({answer:source.quote,reused:false}));
   expect(turns).toEqual(["planner","discovery","answer","review","resume"]);
   const next={...input,runtimeRunId:"next",packetEvidence:await freezeTailoringEvidence("swe",db)};
   expect((await clarifyPacketPlan(next,plan,signal,async()=>{})).packetClarifications?.[0]).toMatchObject({answer:source.quote,reused:true});
   expect(fetcher).toHaveBeenCalledTimes(2);
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();}
});

it("refuses stale evidence before capture and until the new source set is published", async () => {
 const {bundle}=await ready();
 await setPreparationEnabled(true,"fixture",db);
 const later=()=>new Date(Date.now()+6000);
 await schedulePreparation(db,later());
 expect((await freezeTailoringEvidence("swe",db)).bundleId).toBe(bundle.id);

 await db.project.update({where:{id:"p1"},data:{bullets:"Updated the fictional dispatch tracker."}});
 await expect(freezeTailoringEvidence("swe",db)).rejects.toThrow("still being prepared");
 await schedulePreparation(db,later());
 await expect(freezeTailoringEvidence("swe",db)).rejects.toThrow("has not been published");
});

it("verifies saved content before using a manually published bundle while preparation is off", async () => {
 const {bundle}=await ready();
 expect((await freezeTailoringEvidence("swe",db)).bundleId).toBe(bundle.id);
 await db.profileField.update({where:{key:"name"},data:{value:"Updated fictional name"}});
 await expect(freezeTailoringEvidence("swe",db)).rejects.toThrow("Enable packet preparation");
});

it("freezes the eligible packets and only matching validated answers",async()=>{
 await db.knowledgeDetail.create({data:{kind:"experience",entryId:"e1",includeSwe:false,includeData:true}});
 const {bundle}=await ready();
 const full=await exportPreparedEvidence(bundle.id,undefined,db);
 const project=full.packets.find(packet=>packet.entry.id==="p1")!;
 const role=full.packets.find(packet=>packet.entry.id==="e1")!;
 const answer={bundleId:bundle.id,entryId:"p1",packetDigest:project.packetDigest,
  question:"What did this project implement?",answer:project.facts[0].text,factIds:["f1"]};
 const roleAnswer={...answer,entryId:"e1",packetDigest:role.packetDigest,answer:role.facts[0].text};
 const review=(packet:typeof project)=>({answerExecutionId:randomUUID(),reviewExecutionId:randomUUID(),
  citations:[{sourceId:packet.evidence[0].sourceId,quote:packet.evidence[0].quote}]});
 const attestation=review(project);
 await saveValidatedBookkeeperAnswer(answer,attestation,db);
 await saveValidatedBookkeeperAnswer(answer,attestation,db);
 await saveValidatedBookkeeperAnswer(roleAnswer,review(role),db);
 await expect(saveValidatedBookkeeperAnswer({...answer,packetDigest:"0".repeat(64)},attestation,db)).rejects.toThrow("does not match");
 await expect(saveValidatedBookkeeperAnswer({...answer,factIds:["f-old"]},attestation,db)).rejects.toThrow("does not match");
 await expect(saveValidatedBookkeeperAnswer(answer,{...attestation,reviewExecutionId:attestation.answerExecutionId},db)).rejects.toThrow("does not match");
 await expect(saveValidatedBookkeeperAnswer(answer,{...attestation,citations:[{...attestation.citations[0],quote:"not in the original"}]},db)).rejects.toThrow("does not match");
 const swe=await freezeTailoringEvidence("swe",db);
 expect(swe.packets.map(packet=>packet.entry.id)).toEqual(["p1","p2"]);
 expect(swe.qa).toEqual([{entryId:"p1",question:answer.question,answer:answer.answer,factIds:["f1"]}]);
 expect(await freezeTailoringEvidence("swe",db)).toEqual(swe);
 const data=await freezeTailoringEvidence("data",db);
 expect(data.packets.some(packet=>packet.entry.id==="e1")).toBe(true);
 expect(data.qa.some(item=>item.entryId==="e1")).toBe(true);
 const scoped=packetPromptEvidence(data,["p2"]);
 expect(scoped.packets.map(packet=>packet.entry.id)).toEqual(data.packets.filter(packet=>packet.entry.id!=="p1").map(packet=>packet.entry.id));
 expect(scoped.qa.map(item=>item.entryId)).toEqual(["e1"]);
 const archive=await exportWorkflowArchive(db);
 await resetDatabase(db);
 await restoreWorkflowArchive(archive,db);
 expect(await freezeTailoringEvidence("swe",db)).toEqual(swe);
 expect(await freezeTailoringEvidence("data",db)).toEqual(data);
});

it("publishes and exports a complete 15-project and two-role portfolio",async()=>{
 const existing=await db.project.count();
 await db.project.createMany({data:Array.from({length:15-existing},(_,i)=>({
  id:"portfolio-"+i,name:"Fictional project "+i,bullets:"Implemented a local example with scoped evidence.",
 }))});
 const roles=await db.experience.count();
 await db.experience.createMany({data:Array.from({length:2-roles},(_,i)=>({
  id:"work-"+i,role:"Fictional Analyst "+i,company:"Example Employer",bullets:"Validated fictional report data.",
 }))});
 const sources=await requestPreparedSources(db),packetIds:string[]=[];
 for(const entry of sources.entries)packetIds.push((await prepare(entry.sourceId)).row.id);
 await expect(publishPreparedBundle(sources.sourceSetId,packetIds.slice(0,-1),null,db)).rejects.toThrow();
 const bundle=await publishPreparedBundle(sources.sourceSetId,packetIds,null,db);
 const result=await exportPreparedEvidence(bundle.id,undefined,db);
 expect(result.packets.map(packet=>packet.entry.id)).toEqual(sources.entries.map(entry=>entry.entryId));
 expect(result.packets.filter(packet=>packet.entry.kind==="project")).toHaveLength(15);
 expect(result.packets.filter(packet=>packet.entry.kind==="experience")).toHaveLength(2);
},20000);
function rechecksum(a:WorkflowArchive){a.sha256=createHash("sha256").update(JSON.stringify({payload:a.payload,templateSource:a.templateSource})).digest("hex");return a;}

it("refuses to relabel populated unversioned experimental source history",async()=>{
 const migration=readFileSync("prisma/migrations/20261204000100_evidence_source_adapter_version/migration.sql","utf8");
 const guard=migration.slice(0,migration.indexOf('ALTER TABLE'));
 await expect(db.$executeRawUnsafe(guard)).resolves.toBeDefined();
 await requestPreparedSources(db);
 await expect(db.$executeRawUnsafe(guard)).rejects.toThrow("Unversioned experimental evidence sources exist");
 expect(await db.evidenceEntrySource.count()).toBe(3);
});

it("reuses no-op source captures and only changes the affected entry",async()=>{
 const a=await requestPreparedSources(db),again=await requestPreparedSources(db);expect(again).toEqual(a);
 expect(await db.evidenceEntrySource.count()).toBe(3);
 await db.experience.update({where:{id:"e1"},data:{bullets:"Maintained and manually checked estimator outputs."}});
 const b=await requestPreparedSources(db);expect(b.sourceSetId).not.toBe(a.sourceSetId);
 expect(b.entries.filter(e=>e.kind==="project")).toEqual(a.entries.filter(e=>e.kind==="project"));
 expect(await db.evidenceEntrySource.count()).toBe(4);
});
it("accounts for unfinished entries without inventing a project name or completed claims",async()=>{
 await db.project.create({data:{id:"unfinished"}});
 const set=await requestPreparedSources(db),entry=set.entries.find(e=>e.entryId==="unfinished")!,input=await packetPreparationInput(entry.sourceId,db);
 expect(input.entry.label).toBe("Untitled project");expect(input.entry.metadata.name).toBe("");expect(input.entry.metadata.labelIsPlaceholder).toBe("true");
 const p=packetExample("sparse").packet;p.id=input.packetId;p.revision=input.nextRevision;p.entry=input.entry;p.sources=input.sources;p.sourceDigest=input.sourceDigest;
 p.purpose=[];p.facts=[];p.evidence=[];p.coverage=input.sources.map(s=>({sourceId:s.id,disposition:"context",factIds:[],reason:"Incomplete original entry; no confirmed accomplishments."}));
 p.preparation.validation!.sourceDigest=input.sourceDigest;p.preparation.validation!.contentDigest=packetContentDigest(p);
 await expect(savePacketRevision(entry.sourceId,p,db)).resolves.toMatchObject({packetId:input.packetId});
 expect((await db.project.findUniqueOrThrow({where:{id:"unfinished"}})).name).toBe("");
});
it("does not silently reuse packets when an unrouted global fact changes",async()=>{
 const a=await requestPreparedSources(db);await db.fact.create({data:{text:"A new candidate-confirmed ownership qualification."}});
 const b=await requestPreparedSources(db);
 expect(b.entries.every(e=>e.sourceId!==a.entries.find(old=>old.entryId===e.entryId)!.sourceId)).toBe(true);
 const input=await packetPreparationInput(b.entries[0].sourceId,db);
 expect(input.entry.metadata.sharedFactsRequireEntryRelevanceReview).toBe("true");
 expect(input.originals.find(o=>o.field==="sharedProfileFacts")?.text).toContain("ownership qualification");
});
it("requires all exact requested packet sources and fences late publication",async()=>{
 const a=await requestPreparedSources(db),one=await prepare(a.entries[0].sourceId);
 await expect(publishPreparedBundle(a.sourceSetId,[one.row.id],null,db)).rejects.toThrow("every requested entry");
 expect(await db.evidenceBundle.count()).toBe(0);
 await db.project.update({where:{id:"p1"},data:{bullets:"Changed original state tracker."}});await requestPreparedSources(db);
 await expect(publishPreparedBundle(a.sourceSetId,[one.row.id],null,db)).rejects.toThrow("target changed");
 expect((await db.evidencePublication.findUniqueOrThrow({where:{id:"packets"}})).bundleId).toBeNull();
});
it("exports stable eligible packets, preserves qualifications and resolves inactive history only by explicit reference",async()=>{
 const a=await ready(),first=await exportPreparedEvidence(a.bundle.id,undefined,db),second=await exportPreparedEvidence(a.bundle.id,undefined,db);
 expect(second).toEqual(first);expect(first.packets).toHaveLength(3);
 expect(JSON.stringify(first)).not.toContain("Earlier obsolete fixture wording");
 expect(first.packets.flatMap(p=>p.facts).every(f=>f.qualifications.includes("Fictional local scope."))).toBe(true);
 const history=await resolvePacketEvidence(a.bundle.id,"p1",["f-old"],db);expect(history.facts[0].eligibility).toBe("superseded");
 expect(history.originals[0].text).toContain("Earlier obsolete");
 await expect(exportPreparedEvidence(a.bundle.id,["foreign"],db)).rejects.toThrow("Unknown");
 await expect(resolvePacketEvidence(a.bundle.id,"p2",["f-old"],db)).rejects.toThrow("Unknown fact");
});
it("pins old bundles across edits/deletion while new profile-only manifests reuse packets",async()=>{
 const a=await ready(),old=await exportPreparedEvidence(a.bundle.id,undefined,db);
 await db.profileField.update({where:{key:"name"},data:{value:"Updated fictional name"}});
 const b=await requestPreparedSources(db);expect(b.entries).toEqual(a.sources.entries);
 const published=await publishPreparedBundle(b.sourceSetId,a.packets.map(p=>p.row.id),a.bundle.id,db);
 expect((await exportPreparedEvidence(published.id,undefined,db)).profileSnapshotId).not.toBe(old.profileSnapshotId);
 await db.project.delete({where:{id:"p2"}});await requestPreparedSources(db);
 expect(await exportPreparedEvidence(a.bundle.id,undefined,db)).toEqual(old);
 expect(await db.evidencePacketRevision.count()).toBe(3);
});
it("keeps packet saves and bundle publication idempotent and history immutable",async()=>{
 const a=await ready(),p=a.packets[0];expect((await savePacketRevision(p.row.entrySourceId,p.packet,db)).id).toBe(p.row.id);
 expect((await publishPreparedBundle(a.sources.sourceSetId,a.packets.map(p=>p.row.id),a.bundle.id,db)).id).toBe(a.bundle.id);
 await expect(db.evidencePacketRevision.update({where:{id:p.row.id},data:{digest:"changed"}})).rejects.toThrow("immutable");
 await expect(db.evidenceBundle.update({where:{id:a.bundle.id},data:{digest:"changed"}})).rejects.toThrow("immutable");
 expect(await db.evidenceBundle.count()).toBe(1);
});
it("rejects mixed revisions and stale compare-and-swap without changing the ready pointer",async()=>{
 const a=await ready();await db.project.update({where:{id:"p1"},data:{bullets:"A changed local tracker."}});const b=await requestPreparedSources(db);
 await expect(publishPreparedBundle(b.sourceSetId,a.packets.map(p=>p.row.id),a.bundle.id,db)).rejects.toThrow("mixes packet source");
 await expect(publishPreparedBundle(b.sourceSetId,[],null,db)).rejects.toThrow("target changed");
 expect((await db.evidencePublication.findUniqueOrThrow({where:{id:"packets"}})).bundleId).toBe(a.bundle.id);
});
it("round-trips v4 packet history, pending desired sources and sequence state",async()=>{
 const a=await ready(),before=await exportPreparedEvidence(a.bundle.id,undefined,db);
 await db.profileField.update({where:{key:"name"},data:{value:"Next fictional name"}});const pending=await requestPreparedSources(db);
 const archive=await exportWorkflowArchive(db);expect(archive.version).toBe(4);await resetDatabase(db);await restoreWorkflowArchive(JSON.parse(JSON.stringify(archive)),db);
 expect(await exportPreparedEvidence(a.bundle.id,undefined,db)).toEqual(before);
 expect(await db.evidencePublication.findUniqueOrThrow({where:{id:"packets"}})).toMatchObject({bundleId:a.bundle.id,desiredSourceSetId:pending.sourceSetId});
 const max=(await db.evidenceSourceSet.findFirstOrThrow({orderBy:{version:"desc"}})).version;
 await db.profileField.update({where:{key:"name"},data:{value:"Third fictional name"}});const next=await requestPreparedSources(db);
 expect((await db.evidenceSourceSet.findUniqueOrThrow({where:{id:next.sourceSetId}})).version).toBeGreaterThan(max);
},30000);
it("rolls back a rechecksummed archive whose packet content or original source was changed",async()=>{
 const a=await ready(),before=await exportPreparedEvidence(a.bundle.id,undefined,db),archive=await exportWorkflowArchive(db);
 for(const table of ["EvidencePacketRevision","EvidenceEntrySource"]){
  const bad=structuredClone(archive),row=bad.payload[table][0];
  if(table==="EvidencePacketRevision"){
   const payload=row.payload as typeof a.packets[0]["packet"];payload.facts[0].text="Unsupported substituted fact";row.digest=evidenceDigest(payload);
  }else{const originals=row.originals as {text:string}[];originals[0].text="Changed original";}
  await expect(restoreWorkflowArchive(rechecksum(bad),db)).rejects.toThrow();
  expect(await exportPreparedEvidence(a.bundle.id,undefined,db)).toEqual(before);
 }
},30000);
it("restores true v3 archives with empty V2 storage and clears it on legacy import",async()=>{
 const a=await ready(),full=await exportWorkflowArchive(db);
 const legacy=rechecksum({...full,version:3,payload:Object.fromEntries(ARCHIVE_V3_TABLES.map(t=>[t,full.payload[t]]))});
 await restoreWorkflowArchive(legacy,db);expect(await db.evidencePacketRevision.count()).toBe(0);expect(await db.evidencePublication.count()).toBe(0);
 expect(await db.project.count()).toBe(2);
 await restoreWorkflowArchive(full,db);expect(await db.evidenceBundle.findUnique({where:{id:a.bundle.id}})).not.toBeNull();
 const parsed=parseExport(JSON.stringify(await buildExport(db)));if(!parsed.ok)throw Error(parsed.error);
 await importExport(db,parsed.data);expect(await db.evidenceEntrySource.count()).toBe(0);expect(await db.evidenceSourceSet.count()).toBe(0);
},30000);
