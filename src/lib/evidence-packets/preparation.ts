import "server-only";
import {failureCode,retryConnection} from "../execution/status";
import {interrupted,subscriptionHeld} from "../execution/recovery";
import {discoveryConfigSchema} from "../discovery/contracts";
import {randomUUID} from "node:crypto";
import {Prisma,type PrismaClient} from "@/generated/prisma/client";
import {prisma} from "../prisma";
import {sourceEntriesSchema} from "./sources";
import {evidenceDigest,packetContentDigest,packetSchema} from "./contracts";
import {requestPreparedSources,packetPreparationInput,savePacketRevisionInTransaction,publishPreparedBundle} from "./storage";
import {PREPARATION_POLICY,MAX_PREPARATION_CALLS,preparationPrompt,bindDraft,attestPacket,semanticReviewSchema,reviewPassed,type PreparationInput} from "./preparation-task";
import type {TokenConsumption} from "../tailoring/metrics";
import { lockPreparationQueue } from "./preparation-lock";

const json=(v:unknown)=>v as Prisma.InputJsonValue;
const LEASE=90_000;
export type PreparationExecutor=(call:{id:string;stage:"build"|"validate";prompt:string;model:string;effort?:string;runKey?:string},signal:AbortSignal,context:{db:PrismaClient;input:PreparationInput;feedback?:string;owner:string;jobId:string})=>Promise<{structured:unknown;tokens:TokenConsumption|null}>;

/** Only rollout enables inference. Saves already leave durable dirty signals. */
export async function setPreparationEnabled(enabled:boolean,model:string,db:PrismaClient=prisma){
 return db.evidencePreparationControl.upsert({where:{id:"preparation"},create:{enabled,model,generation:1},update:{enabled,model}});
}
export async function schedulePreparation(db:PrismaClient=prisma,now=new Date()){
 const c=await db.evidencePreparationControl.findUnique({where:{id:"preparation"}});
 if(!c?.enabled||c.generation===c.processedGeneration||now.getTime()-c.changedAt.getTime()<5000)return false;
 const source=await requestPreparedSources(db);
 return db.$transaction(async tx=>{
  await lockPreparationQueue(tx);
  const current=await tx.evidencePreparationControl.findUniqueOrThrow({where:{id:"preparation"}});
  const publication=await tx.evidencePublication.findUniqueOrThrow({where:{id:"packets"}});
  if(!current.enabled||publication.desiredSourceSetId!==source.sourceSetId)return false;
  // A concurrently saved edit remains dirty for the next capture.
  const config=discoveryConfigSchema.safeParse((await tx.discoveryControl.findUnique({where:{id:"discovery"}}))?.config);
  const choice=config.data?.bookkeeper;
  for(const entry of source.entries){
   if(await tx.evidencePacketRevision.findFirst({where:{entrySourceId:entry.sourceId}}))continue;
   await tx.evidencePreparationJob.upsert({where:{entrySourceId:entry.sourceId},create:{entrySourceId:entry.sourceId,sourceSetId:source.sourceSetId,model:choice?.model??current.model,effort:choice?.effort,policy:PREPARATION_POLICY},update:{sourceSetId:source.sourceSetId}});
   await tx.evidencePreparationJob.updateMany({where:{entrySourceId:entry.sourceId,status:"SUPERSEDED"},data:{status:"QUEUED"}});
  }
  await tx.evidencePreparationControl.updateMany({where:{id:"preparation",generation:c.generation},data:{processedGeneration:c.generation}});
  return true;
 });
}
export async function claimPreparation(db:PrismaClient=prisma,now=new Date()){
 return db.$transaction(async tx=>{
  await lockPreparationQueue(tx);
  const stale=await tx.evidencePreparationJob.findMany({where:{status:"RUNNING",leaseUntil:{lte:now}}});
  for(const job of stale){
   const recovered=await tx.evidencePreparationJob.updateMany({
    where:{id:job.id,owner:job.owner,status:"RUNNING",leaseUntil:{lte:now},cancelRequested:job.cancelRequested},
    data:{status:job.cancelRequested?"CANCELLED":"QUEUED",owner:null,leaseUntil:null},
   });
   if(recovered.count)await tx.evidencePreparationCall.updateMany({where:{jobId:job.id,status:"RUNNING"},data:{status:"INTERRUPTED",error:"Worker interrupted; consumption unavailable unless recorded.",finishedAt:now}});
  }
  const preparation=await tx.evidencePreparationControl.findUnique({where:{id:"preparation"}});
  if(!preparation?.enabled||preparation.generation!==preparation.processedGeneration)return null;
  if(await subscriptionHeld(tx))return null;
  if(await tx.tailoringSelection.count({where:{status:"RUNNING"}})||await tx.evidencePreparationJob.count({where:{status:"RUNNING"}}))return null;
  const control=await tx.evidencePublication.findUnique({where:{id:"packets"}});if(!control)return null;
  const source=await tx.evidenceSourceSet.findUniqueOrThrow({where:{id:control.desiredSourceSetId}});
  const ids=sourceEntriesSchema.parse(source.entries).map(e=>e.sourceId);
  // Obsolete queued work never spends inference; history remains.
  await tx.evidencePreparationJob.updateMany({where:{status:"QUEUED",entrySourceId:{notIn:ids}},data:{status:"SUPERSEDED"}});
  const row=await tx.evidencePreparationJob.findFirst({where:{status:"QUEUED",cancelRequested:false,entrySourceId:{in:ids}},orderBy:{createdAt:"asc"}});if(!row || (row.retryAt && row.retryAt>now))return null;
  return tx.evidencePreparationJob.update({where:{id:row.id},data:{status:"RUNNING",retryAt:null,owner:randomUUID(),leaseUntil:new Date(now.getTime()+LEASE)}});
 });
}
export async function retryPreparation(id:string,db:PrismaClient=prisma){
 return db.$transaction(async tx=>{await lockPreparationQueue(tx);const row=await tx.evidencePreparationJob.findUniqueOrThrow({where:{id},include:{calls:true}});
  const pending=row.calls.some(call=>call.status==="COMPLETED" && call.ordinal>row.appliedOrdinal);
  if(!["BLOCKED","FAILED","CANCELLED"].includes(row.status)||!pending && row.calls.filter(call=>call.status!=="INTERRUPTED").length+(row.draft?1:2)>MAX_PREPARATION_CALLS)throw Error("Preparation cannot retry or lacks the call budget to validate a packet.");
  if(!pending && row.feedback==="model-unavailable"){
    const config=discoveryConfigSchema.safeParse((await tx.discoveryControl.findUnique({where:{id:"discovery"}}))?.config);
    const choice=config.data?.bookkeeper;
    const control=await tx.evidencePreparationControl.findUniqueOrThrow({where:{id:"preparation"}});
    return tx.evidencePreparationJob.update({where:{id},data:{status:"QUEUED",retryAt:null,disconnects:0,cancelRequested:false,owner:null,leaseUntil:null,
      feedback:null,model:choice?.model??control.model,effort:choice?.effort??null}});
  }
  return tx.evidencePreparationJob.update({where:{id},data:{status:"QUEUED",retryAt:null,disconnects:0,cancelRequested:false,owner:null,leaseUntil:null}});
 });
}
export async function cancelPreparation(id:string,db:PrismaClient=prisma){
 await db.$transaction(async tx=>{
  await lockPreparationQueue(tx);
  await tx.evidencePreparationJob.updateMany({where:{id,status:"QUEUED"},data:{status:"CANCELLED",cancelRequested:true}});
  await tx.evidencePreparationJob.updateMany({where:{id,status:"RUNNING"},data:{cancelRequested:true}});
 });
}
async function owned(db:PrismaClient,id:string,owner:string){
 const row=await db.evidencePreparationJob.findFirst({where:{id,owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}}});
 if(!row)throw Error("Preparation ownership expired or was cancelled.");return row;
}
export async function executePreparation(job:NonNullable<Awaited<ReturnType<typeof claimPreparation>>>,execute:PreparationExecutor,db:PrismaClient=prisma){
 const controller=new AbortController(),owner=job.owner!;
 let timerBusy=false;
 const heartbeat=setInterval(()=>{if(timerBusy)return;timerBusy=true;void db.evidencePreparationJob.updateMany({where:{id:job.id,owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}},data:{leaseUntil:new Date(Date.now()+LEASE)}}).then(r=>{if(r.count!==1)controller.abort();}).catch(()=>controller.abort()).finally(()=>{timerBusy=false;});},10_000);
 heartbeat.unref?.();
 try{
  if(job.policy!==PREPARATION_POLICY)throw Error("Unknown preparation policy.");
  const input=await packetPreparationInput(job.entrySourceId,db);
  let draft=job.draft?packetSchema.parse(job.draft):undefined,feedback=job.feedback && !["transport","section-timeout","auth","context"].includes(job.feedback)?job.feedback:undefined;
  let applied=job.appliedOrdinal;
  while(true){
   await owned(db,job.id,owner);
   if(!(await db.evidencePreparationControl.findUnique({where:{id:"preparation"}}))?.enabled || await subscriptionHeld(db)){
    throw Object.assign(Error("Waiting for preparation capacity."),{code:"usage-unavailable"});
   }
   const previous=await db.evidencePreparationCall.findMany({where:{jobId:job.id},orderBy:{ordinal:"asc"}});
   if(!feedback && !draft && applied>0){
    const last=previous.find(c=>c.ordinal===applied&&c.status==="COMPLETED"&&c.stage==="validate");
    if(last){
     const review=semanticReviewSchema.safeParse(last.result);
     if(review.success&&!reviewPassed(review.data))feedback=JSON.stringify(review.data);
    }
   }
   const pending=previous.find(call=>call.status==="COMPLETED" && call.ordinal>applied);
   const spent=previous.filter(call=>call.status!=="INTERRUPTED").length;
   if(!pending && spent+(draft?1:2)>MAX_PREPARATION_CALLS)throw Error("Preparation lacks the call budget to validate a packet.");
   const stage=draft?"validate":"build",id=pending?.id??randomUUID();
   const prompt=preparationPrompt(stage,input,draft,feedback);
   const inputDigest=evidenceDigest({policy:job.policy,model:job.model,...(job.effort?{effort:job.effort}:{}),prompt});
   let output:Awaited<ReturnType<PreparationExecutor>>;
   if(pending){
    if(pending.inputDigest!==inputDigest || pending.stage!==stage)throw Error("Saved call does not match the current packet checkpoint.");
    output={structured:pending.result,tokens:null};
   }else{
   await db.$transaction(async tx=>{
    await lockPreparationQueue(tx);
    await tx.evidencePreparationJob.findFirstOrThrow({where:{id:job.id,owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}}});
    await tx.evidencePreparationCall.create({data:{id,jobId:job.id,ordinal:previous.length+1,stage,inputDigest,contentDigest:draft?packetContentDigest(draft):null}});
   });
   try{output=await execute({id,stage,prompt,model:job.model,effort:job.effort??undefined,runKey:'preparation:'+job.id+':'+previous.filter(call=>call.error==="model-unavailable").length},controller.signal,{db,input,feedback,owner,jobId:job.id});}
   catch(error){
    const e=error as {code?:string;tokens?:TokenConsumption;tokenConsumption?:TokenConsumption};
    await db.evidencePreparationCall.updateMany({where:{id,status:"RUNNING",job:{owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}}},data:{status:interrupted(error)||["section-timeout","transport","auth","context","model-unavailable"].includes(failureCode(error)??"")?"INTERRUPTED":"FAILED",error:e.code??"transport",tokens:json(e.tokens??e.tokenConsumption??null),finishedAt:new Date()}});
    if(interrupted(error)||failureCode(error))throw error;
    throw Error(e.code??"Preparation transport interruption; retry explicitly.");
   }
   await db.evidencePreparationCall.update({where:{id,status:"RUNNING",job:{owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}}},data:{status:"COMPLETED",result:json(output.structured),tokens:output.tokens?json(output.tokens):Prisma.DbNull,finishedAt:new Date()}});
   }
   applied=pending?.ordinal??previous.length+1;
   await owned(db,job.id,owner);
   if(stage==="build"){
    try{draft=bindDraft(output.structured,input,id);feedback=undefined;}
    catch(error){feedback=error instanceof Error?error.message:"Invalid packet body";draft=undefined;}
   }else{
    const review=semanticReviewSchema.safeParse(output.structured);
    if(review.success&&reviewPassed(review.data)){
     const packet=attestPacket(draft!,input,id,review.data);
     await saveExecutedPacket(job.id,owner,packet,input,db);
     return;
    }
    feedback=review.success?JSON.stringify(review.data):"Validator returned malformed review.";draft=undefined;
   }
   await db.evidencePreparationJob.updateMany({where:{id:job.id,owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}},data:{draft:draft?json(draft):Prisma.DbNull,feedback:feedback??null,appliedOrdinal:applied}});
  }
 }catch(error){
  const message=failureCode(error)??(error instanceof Error?error.message:"Preparation failed");
  const retry=retryConnection(error,job.disconnects);
  await db.$transaction(async tx=>{
   await lockPreparationQueue(tx);
   const active={id:job.id,owner,status:"RUNNING",leaseUntil:{gt:new Date()}};
   const cancelled=await tx.evidencePreparationJob.updateMany({where:{...active,cancelRequested:true},data:{status:"CANCELLED",owner:null,leaseUntil:null}});
   if(cancelled.count)await tx.evidencePreparationCall.updateMany({where:{jobId:job.id,status:"RUNNING"},data:{status:"INTERRUPTED",finishedAt:new Date(),error:"Cancelled"}});
   else {
    // A saved receipt is bound to the original prompt, including validation feedback.
    const checkpoint=await tx.evidencePreparationJob.findUniqueOrThrow({where:{id:job.id},select:{appliedOrdinal:true}});
    const pending=await tx.evidencePreparationCall.findFirst({where:{jobId:job.id,status:"COMPLETED",ordinal:{gt:checkpoint.appliedOrdinal}},select:{id:true}});
    await tx.evidencePreparationJob.updateMany({where:{...active,cancelRequested:false},data:retry??(interrupted(error)?{status:"QUEUED",owner:null,leaseUntil:null}:{status:"BLOCKED",...(pending?{}:{feedback:message.slice(0,4000)}),owner:null,leaseUntil:null})});
   }
  });
 }finally{clearInterval(heartbeat);controller.abort();}
}
/** Receipts come from persisted calls, never model-created execution IDs. */
async function saveExecutedPacket(jobId:string,owner:string,packet:ReturnType<typeof attestPacket>,input:PreparationInput,db:PrismaClient){
 const builder=await db.evidencePreparationCall.findUniqueOrThrow({where:{id:packet.preparation.builderExecutionId}});
 const validator=await db.evidencePreparationCall.findUniqueOrThrow({where:{id:packet.preparation.validation!.executionId}});
 if(builder.jobId!==jobId||validator.jobId!==jobId||builder.stage!=="build"||validator.stage!=="validate"||builder.status!=="COMPLETED"||validator.status!=="COMPLETED"||validator.contentDigest!==packetContentDigest(packet)||!reviewPassed(semanticReviewSchema.parse(validator.result)))throw Error("Packet execution receipts do not prove independent validation.");
 const rebuilt=bindDraft(builder.result,input,builder.id);
 if(packetContentDigest(rebuilt)!==packetContentDigest(packet))throw Error("Builder execution content changed.");
 return db.$transaction(async tx=>{
  await lockPreparationQueue(tx);
  const job=await tx.evidencePreparationJob.findUniqueOrThrow({where:{id:jobId}});
  const stored=await savePacketRevisionInTransaction(job.entrySourceId,packet,tx);
  const completed=await tx.evidencePreparationJob.updateMany({
   where:{id:jobId,owner,status:"RUNNING",cancelRequested:false,leaseUntil:{gt:new Date()}},
   data:{status:"READY",packetRevisionId:stored.id,owner:null,leaseUntil:null,draft:json(packet),feedback:null},
  });
  if(completed.count!==1)throw Error("Preparation ownership expired or was cancelled.");
 },{timeout:60000});
}
export async function publishPreparedIfComplete(db:PrismaClient=prisma){
 const preparation=await db.evidencePreparationControl.findUnique({where:{id:"preparation"}});
 if(!preparation?.enabled||preparation.generation!==preparation.processedGeneration)return null;
 const control=await db.evidencePublication.findUnique({where:{id:"packets"}});if(!control)return null;
 if(control.bundleId&&(await db.evidenceBundle.findUnique({where:{id:control.bundleId},select:{sourceSetId:true}}))?.sourceSetId===control.desiredSourceSetId)return null;
 const set=await db.evidenceSourceSet.findUniqueOrThrow({where:{id:control.desiredSourceSetId}}),entries=sourceEntriesSchema.parse(set.entries),ids:string[]=[];
 for(const e of entries){const row=await db.evidencePacketRevision.findFirst({where:{entrySourceId:e.sourceId},orderBy:{revision:"desc"}});if(!row)return null;ids.push(row.id);}
 return publishPreparedBundle(set.id,ids,control.bundleId,db,preparation.generation);
}
