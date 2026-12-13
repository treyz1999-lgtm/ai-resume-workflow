import "server-only";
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
export type PreparationExecutor=(call:{id:string;stage:"build"|"validate";prompt:string;model:string},signal:AbortSignal)=>Promise<{structured:unknown;tokens:TokenConsumption|null}>;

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
  for(const entry of source.entries){
   if(await tx.evidencePacketRevision.findFirst({where:{entrySourceId:entry.sourceId}}))continue;
   await tx.evidencePreparationJob.upsert({where:{entrySourceId:entry.sourceId},create:{entrySourceId:entry.sourceId,sourceSetId:source.sourceSetId,model:current.model,policy:PREPARATION_POLICY},update:{sourceSetId:source.sourceSetId}});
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
   await tx.evidencePreparationCall.updateMany({where:{jobId:job.id,status:"RUNNING"},data:{status:"INTERRUPTED",error:"Worker interrupted; consumption unavailable unless recorded.",finishedAt:now}});
   await tx.evidencePreparationJob.update({where:{id:job.id},data:{status:job.cancelRequested?"CANCELLED":"BLOCKED",owner:null,leaseUntil:null,feedback:"Interrupted preparation requires an explicit retry; call budget is preserved."}});
  }
  const preparation=await tx.evidencePreparationControl.findUnique({where:{id:"preparation"}});
  if(!preparation?.enabled||preparation.generation!==preparation.processedGeneration)return null;
  if(await tx.tailoringSelection.count({where:{status:"RUNNING"}})||await tx.evidencePreparationJob.count({where:{status:"RUNNING"}}))return null;
  const control=await tx.evidencePublication.findUnique({where:{id:"packets"}});if(!control)return null;
  const source=await tx.evidenceSourceSet.findUniqueOrThrow({where:{id:control.desiredSourceSetId}});
  const ids=sourceEntriesSchema.parse(source.entries).map(e=>e.sourceId);
  // Obsolete queued work never spends inference; history remains.
  await tx.evidencePreparationJob.updateMany({where:{status:"QUEUED",entrySourceId:{notIn:ids}},data:{status:"SUPERSEDED"}});
  const row=await tx.evidencePreparationJob.findFirst({where:{status:"QUEUED",cancelRequested:false,entrySourceId:{in:ids}},orderBy:{createdAt:"asc"}});if(!row)return null;
  return tx.evidencePreparationJob.update({where:{id:row.id},data:{status:"RUNNING",owner:randomUUID(),leaseUntil:new Date(now.getTime()+LEASE)}});
 });
}
export async function retryPreparation(id:string,db:PrismaClient=prisma){
 return db.$transaction(async tx=>{await lockPreparationQueue(tx);const row=await tx.evidencePreparationJob.findUniqueOrThrow({where:{id},include:{calls:true}});
  if(!["BLOCKED","FAILED","CANCELLED"].includes(row.status)||row.calls.length+(row.draft?1:2)>MAX_PREPARATION_CALLS)throw Error("Preparation cannot retry or lacks the call budget to validate a packet.");
  return tx.evidencePreparationJob.update({where:{id},data:{status:"QUEUED",cancelRequested:false,owner:null,leaseUntil:null}});
 });
}
export async function cancelPreparation(id:string,db:PrismaClient=prisma){
 await db.evidencePreparationJob.updateMany({where:{id,status:"QUEUED"},data:{status:"CANCELLED",cancelRequested:true}});
 await db.evidencePreparationJob.updateMany({where:{id,status:"RUNNING"},data:{cancelRequested:true}});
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
  let draft=job.draft?packetSchema.parse(job.draft):undefined,feedback=job.feedback??undefined;
  while(true){
   await owned(db,job.id,owner);
   const previous=await db.evidencePreparationCall.findMany({where:{jobId:job.id},orderBy:{ordinal:"asc"}});
   if(previous.length+(draft?1:2)>MAX_PREPARATION_CALLS)throw Error("Preparation lacks the call budget to validate a packet.");
   const stage=draft?"validate":"build",id=randomUUID();
   const prompt=preparationPrompt(stage,input,draft,feedback);
   await db.evidencePreparationCall.create({data:{id,jobId:job.id,ordinal:previous.length+1,stage,inputDigest:evidenceDigest({policy:job.policy,model:job.model,prompt}),contentDigest:draft?packetContentDigest(draft):null}});
   let output:Awaited<ReturnType<PreparationExecutor>>;
   try{output=await execute({id,stage,prompt,model:job.model},controller.signal);}
   catch(error){
    const e=error as {code?:string;tokens?:TokenConsumption;tokenConsumption?:TokenConsumption};
    await db.evidencePreparationCall.update({where:{id},data:{status:"FAILED",error:e.code??"transport",tokens:json(e.tokens??e.tokenConsumption??null),finishedAt:new Date()}});throw Error(e.code??"Preparation transport/auth/quota interruption; retry explicitly.");
   }
   await db.evidencePreparationCall.update({where:{id},data:{status:"COMPLETED",result:json(output.structured),tokens:output.tokens?json(output.tokens):Prisma.DbNull,finishedAt:new Date()}});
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
   await db.evidencePreparationJob.updateMany({where:{id:job.id,owner,status:"RUNNING",cancelRequested:false},data:{draft:draft?json(draft):Prisma.DbNull,feedback}});
  }
 }catch(error){
  const message=error instanceof Error?error.message:"Preparation failed";
  await db.evidencePreparationJob.updateMany({where:{id:job.id,owner,status:"RUNNING",cancelRequested:true},data:{status:"CANCELLED",owner:null,leaseUntil:null}});
  await db.evidencePreparationJob.updateMany({where:{id:job.id,owner,status:"RUNNING",cancelRequested:false},data:{status:"BLOCKED",feedback:message.slice(0,4000),owner:null,leaseUntil:null}});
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
