import {afterAll,expect,it,vi} from "vitest";
import {createTestClient,resetDatabase} from "@/test/db";
import {DEFAULT_DISCOVERY_CONFIG} from "../discovery/contracts";
import {claimPreparation,executePreparation,retryPreparation,publishPreparedIfComplete,schedulePreparation,setPreparationEnabled} from "./preparation";
import {packetPreparationInput,publishPreparedBundle} from "./storage";
import {newPacketForm,packetSectionPrompt,packetSectionSchemas,packetDraftSchema} from "./preparation-task";

vi.mock("@/lib/env",()=>({env:{DOSSIER_SECRET:"s".repeat(32)}}));
const db=createTestClient();
afterAll(()=>db.$disconnect());

it("parks interrupted Bookkeeper calls without consuming a packet correction",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"retry",name:"Fictional project"}});
  await setPreparationEnabled(true,"fixture",db);
  await schedulePreparation(db,new Date(Date.now()+6000));
  const job=(await claimPreparation(db))!;
  await executePreparation(job,async()=>{throw Object.assign(Error("lost"),{code:"transport"});},db);
  const saved=await db.evidencePreparationJob.findUniqueOrThrow({where:{id:job.id}});
  expect(saved).toMatchObject({status:"QUEUED",owner:null,disconnects:1});
  expect(await claimPreparation(db)).toBeNull();
  expect(await claimPreparation(db,saved.retryAt!)).toMatchObject({id:job.id,status:"RUNNING",retryAt:null});
  expect(await db.evidencePreparationCall.findFirst()).toMatchObject({status:"INTERRUPTED"});
});
it("freezes the Bookkeeper override at scheduling",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"fixture",name:"Fictional project"}});
  await db.discoveryControl.create({data:{id:"discovery",config:{...DEFAULT_DISCOVERY_CONFIG,model:"discovery",bookkeeper:{model:"books",effort:"high"}}}});
  await setPreparationEnabled(true,"legacy",db);
  await schedulePreparation(db,new Date(Date.now()+6000));
  await db.discoveryControl.updateMany({data:{config:DEFAULT_DISCOVERY_CONFIG}});
  const job=(await claimPreparation(db))!;
  expect(job).toMatchObject({model:"books",effort:"high"});
  await executePreparation(job,async()=>{throw Object.assign(Error("unsupported"),{code:"model-unavailable"});},db);
  await db.discoveryControl.updateMany({data:{config:{...DEFAULT_DISCOVERY_CONFIG,bookkeeper:{model:"other",effort:"low"}}}});
  await retryPreparation(job.id,db);
  expect(await claimPreparation(db)).toMatchObject({model:"other",effort:"low"});
  expect(await db.evidencePreparationCall.findFirst()).toMatchObject({status:"INTERRUPTED"});
});
it("coalesces saved edits, validates independently and reuses unchanged entries",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"fixture",name:"Fictional project"}});
  await db.project.update({where:{id:"fixture"},data:{name:"Fictional prototype"}});
  const later=()=>new Date(Date.now()+6000);
  expect(await schedulePreparation(db,later())).toBe(false);
  await setPreparationEnabled(true,"fixture",db);
  expect(await schedulePreparation(db,later())).toBe(true);
  const job=(await claimPreparation(db))!;
  const input=await packetPreparationInput(job.entrySourceId,db);
  const firstForm=newPacketForm(input);
  const {evidence,facts,coverage,conflicts,...storySections}=firstForm;
  const evidenceSection=packetSectionSchemas.evidence.parse({evidence,facts,coverage,conflicts});
  expect(packetSectionPrompt("stories",input,evidenceSection)).not.toContain('"originals"');
  expect(packetDraftSchema.parse({...evidenceSection,...packetSectionSchemas.stories.parse(storySections)})).toEqual(firstForm);
  firstForm.gaps.push("A note for this copy only.");
  expect(newPacketForm(input).gaps).toEqual([]);
  const executor=vi.fn(async (call:{stage:string})=>({tokens:null,structured:call.stage==="build"?{
    purpose:[],evidence:[],facts:[],metrics:[],accomplishments:[],context:[],conflicts:[],gaps:["No implemented work supplied."],
    coverage:input.sources.map(source=>({sourceId:source.id,disposition:"context",factIds:[],reason:"Sparse fictional fixture."})),
  }:{support:true,coverage:true,ownership:true,metrics:true,conflicts:true,problems:[]}}));
  expect(await publishPreparedIfComplete(db)).toBeNull();
  // Repeated quota interruptions must leave the validated-call budget intact.
  let current=job;
  for(let i=0;i<4;i++){
    await executePreparation(current,async call=>{
      if(call.stage==="validate")throw Object.assign(Error("quota"),{code:"quota"});
      return executor(call);
    },db);
    current=(await claimPreparation(db))!;
    expect(current.draft).toBeTruthy();
    expect(current.id).toBe(job.id);
  }
  // Fail after both receipts have committed, before the packet is published.
  const lookup=vi.spyOn(db.evidencePreparationCall,"findUniqueOrThrow").mockRejectedValueOnce(Error("save interrupted"));
  try{await executePreparation(current,executor,db);}finally{lookup.mockRestore();}
  expect(await db.evidencePreparationJob.findUniqueOrThrow({where:{id:job.id}})).toMatchObject({status:"BLOCKED",feedback:null});
  await retryPreparation(job.id,db);
  current=(await claimPreparation(db))!;
  await executePreparation(current,executor,db);
  expect(executor).toHaveBeenCalledTimes(2);
  const completed=await db.evidencePreparationJob.findUniqueOrThrow({where:{id:job.id}});
  expect(completed.status).toBe("READY");
  const beforeSave=await db.evidencePreparationControl.findUniqueOrThrow({where:{id:"preparation"}});
  await db.project.update({where:{id:"fixture"},data:{name:"Fictional prototype"}});
  await expect(publishPreparedBundle(job.sourceSetId,[completed.packetRevisionId!],null,db,beforeSave.generation)).rejects.toThrow("Saved evidence changed");
  await schedulePreparation(db,later());
  expect(await publishPreparedIfComplete(db)).toBeTruthy();
  await db.project.update({where:{id:"fixture"},data:{name:"Fictional prototype"}});
  expect(await schedulePreparation(db,later())).toBe(true);
  expect(await claimPreparation(db)).toBeNull();
  await db.project.create({data:{id:"cancel-fixture",name:"Cancelled prototype"}});
  await schedulePreparation(db,later());
  const cancelled=(await claimPreparation(db))!;
  const cancelInput=await packetPreparationInput(cancelled.entrySourceId,db);
  const secondForm=newPacketForm(cancelInput);
  expect(secondForm.coverage.map(row=>row.sourceId)).toEqual(cancelInput.originals.map(source=>source.id));
  expect(secondForm.coverage.some(row=>firstForm.coverage.some(old=>old.sourceId===row.sourceId))).toBe(false);
  expect(secondForm.facts).toEqual([]);
  const {cancelPreparation}=await import("./preparation");
  await executePreparation(cancelled,async call=>{
    if(call.stage==="validate"){
      await cancelPreparation(cancelled.id,db);
      return executor(call);
    }
    const result=await executor(call);
    return {...result,structured:{...result.structured,coverage:cancelInput.sources.map(source=>({sourceId:source.id,disposition:"context",factIds:[],reason:"Sparse fictional fixture."}))}};
  },db);
  expect(await db.evidencePacketRevision.count({where:{entrySourceId:cancelled.entrySourceId}})).toBe(0);
  expect((await db.evidencePreparationJob.findUniqueOrThrow({where:{id:cancelled.id}})).status).toBe("CANCELLED");
  expect(await publishPreparedIfComplete(db)).toBeNull();
});

it("fences late packet results and reclaims a crashed worker",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"stale-fixture",name:"Fixture"}});
  await setPreparationEnabled(true,"fixture",db);
  await schedulePreparation(db,new Date(Date.now()+6000));
  const job=(await claimPreparation(db))!;
  await executePreparation(job,async()=>{
    await db.evidencePreparationJob.update({where:{id:job.id},data:{leaseUntil:new Date(0)}});
    return {structured:{stale:true},tokens:null};
  },db);
  const fresh=await claimPreparation(db);
  expect(fresh?.id).toBe(job.id);
  expect(fresh?.owner).not.toBe(job.owner);
  expect(await db.evidencePreparationCall.findFirstOrThrow()).toMatchObject({status:"INTERRUPTED",result:null});
});

it("does not resurrect a cancelled job when quota returns",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"cancel-quota",name:"Fixture"}});
  await setPreparationEnabled(true,"fixture",db);
  await schedulePreparation(db,new Date(Date.now()+6000));
  const job=(await claimPreparation(db))!;
  const {cancelPreparation}=await import("./preparation");
  let cancel:Promise<void>|undefined;
  await executePreparation(job,async()=>{
    cancel=cancelPreparation(job.id,db);
    throw Object.assign(Error("quota"),{code:"quota"});
  },db);
  await cancel;
  expect(await claimPreparation(db)).toBeNull();
  expect(await db.evidencePreparationJob.findUniqueOrThrow({where:{id:job.id}})).toMatchObject({status:"CANCELLED",owner:null});
});

it("preserves quota and interrupted receipts across automatic recovery",async()=>{
  await resetDatabase(db);
  await db.project.create({data:{id:"quota-fixture",name:"Fictional project"}});
  await setPreparationEnabled(true,"fixture",db);
  await schedulePreparation(db,new Date(Date.now()+6000));
  const first=(await claimPreparation(db))!;
  const key="workflow-manager.subscription.v1";
  await executePreparation(first,async()=>{
    await db.setting.create({data:{key,value:'{"reason":"quota"}'}});
    throw Object.assign(Error("Quota reached"),{code:"quota"});
  },db);
  expect(await claimPreparation(db)).toBeNull();
  const {cancelPreparation}=await import("./preparation");
  await db.setting.update({where:{key},data:{value:'{"reason":"ready"}'}});
  const second=(await claimPreparation(db))!;
  await db.evidencePreparationCall.create({data:{id:"interrupted",jobId:second.id,ordinal:2,stage:"build",inputDigest:"fixture"}});
  const recovered=await claimPreparation(db,new Date(Date.now()+100_000));
  expect(recovered?.id).toBe(first.id);
  expect(recovered?.owner).not.toBe(second.owner);
  expect((await db.evidencePreparationCall.findUniqueOrThrow({where:{id:"interrupted"}})).status).toBe("INTERRUPTED");
  await cancelPreparation(first.id,db);
  await executePreparation(recovered!,async()=>{throw Error("cancelled")},db);
  expect(await claimPreparation(db)).toBeNull();
  expect(await db.evidencePreparationCall.count({where:{jobId:first.id}})).toBe(2);
  expect(await publishPreparedIfComplete(db)).toBeNull();
});
