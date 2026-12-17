import "server-only";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {Prisma,type PrismaClient} from "@/generated/prisma/client";
import {prisma} from "../prisma";
import {captureKnowledgeSnapshot} from "../knowledge";
import {captureProjectEngineeringSnapshot} from "../project-engineering";
import {evidenceDigest,validatePacket,validateManifest,PACKET_POLICY,type EvidencePacket} from "./contracts";
import {entrySources,entrySourcesFor,SOURCE_ADAPTER_VERSION,originalFields,originalMetadata,originalsDigest,originalsSchema,descriptorSchema,sourceEntriesSchema,type SourceEntry} from "./sources";

type Tx=Prisma.TransactionClient;
const json=(value:unknown)=>value as Prisma.InputJsonValue;
const lock=(tx:Tx)=>tx.$executeRaw`SELECT pg_advisory_xact_lock(2802026)`;
export const packetIdFor=(kind:string,entryId:string)=>"packet-"+evidenceDigest({kind,entryId});

async function loadEntry(tx:Tx,id:string) {
 const row=await tx.evidenceEntrySource.findUniqueOrThrow({where:{id},include:{kbSnapshot:true,engineeringSnapshot:true}});
 const draft=entrySourcesFor(row.adapterVersion,row.kbSnapshot.payload,row.engineeringSnapshot.payload).find(e=>e.descriptor.id===row.entryId&&e.descriptor.kind===row.kind);
 const originals=originalsSchema.parse(row.originals),descriptor=descriptorSchema.parse(row.descriptor);
 if(!draft||draft.digest!==row.digest||evidenceDigest(descriptor)!==evidenceDigest(draft.descriptor)||evidenceDigest(originalFields(draft,row.id))!==evidenceDigest(originals)||originalsDigest(originals)!==row.sourceDigest)throw Error("Stored entry source provenance changed.");
 return {row,originals,descriptor};
}
async function loadSources(tx:Tx,id:string) {
 const row=await tx.evidenceSourceSet.findUniqueOrThrow({where:{id},include:{kbSnapshot:true,engineeringSnapshot:true}});
 const entries=sourceEntriesSchema.parse(row.entries),drafts=entrySourcesFor(row.adapterVersion,row.kbSnapshot.payload,row.engineeringSnapshot.payload);
 if(new Set(entries.map(e=>e.entryId)).size!==entries.length||entries.length!==drafts.length||evidenceDigest({adapterVersion:row.adapterVersion,kbSnapshotId:row.kbSnapshotId,engineeringSnapshotId:row.engineeringSnapshotId,entries})!==row.digest)throw Error("Stored source-set inventory changed.");
 for(const entry of entries){const source=await loadEntry(tx,entry.sourceId),draft=drafts.find(d=>d.descriptor.id===entry.entryId&&d.descriptor.kind===entry.kind);if(!draft||source.row.entryId!==entry.entryId||source.row.kind!==entry.kind||source.row.digest!==draft.digest||entry.sourceDigest!==source.row.sourceDigest)throw Error("Source set mixes entry revisions.");}
 return {row,entries};
}
const parents=(row:{id:string;kbSnapshotId:string},entries:SourceEntry[])=>({requestedSourceRevision:row.id,profileSnapshotId:row.kbSnapshotId,entries:entries.map(e=>({entryId:e.entryId,sourceDigest:e.sourceDigest}))});
export async function loadPacket(tx:Tx,id:string) {
 const row=await tx.evidencePacketRevision.findUniqueOrThrow({where:{id}}),source=await loadEntry(tx,row.entrySourceId);
 const packet=validatePacket(row.payload,source.originals);
 if(packet.preparation.state!=="ready"||packet.id!==packetIdFor(source.row.kind,source.row.entryId)||packet.id!==row.packetId||packet.revision!==row.revision||packet.policy!==row.policy||evidenceDigest(packet.entry)!==evidenceDigest(source.descriptor)||evidenceDigest(packet)!==row.digest)throw Error("Stored packet revision changed.");
 return {row,packet,source};
}
async function loadPackets(tx:Tx,ids:string[]) {
 const result:Awaited<ReturnType<typeof loadPacket>>[]=[];
 for(const id of ids)result.push(await loadPacket(tx,id));
 return result;
}
async function loadBundle(tx:Tx,id:string) {
 const row=await tx.evidenceBundle.findUniqueOrThrow({where:{id},include:{items:true}}),source=await loadSources(tx,row.sourceSetId);
 const loaded=await loadPackets(tx,row.items.map(item=>item.packetRevisionId));
 const packets=loaded.map(p=>p.packet);
 const manifest=validateManifest(row.manifest,packets,parents(source.row,source.entries));
 if(manifest.id!==row.id||evidenceDigest(manifest)!==row.digest||row.items.some(item=>!loaded.some(p=>p.row.id===item.packetRevisionId&&p.packet.entry.id===item.entryId))||loaded.some(p=>!source.entries.some(e=>e.sourceId===p.row.entrySourceId&&e.entryId===p.packet.entry.id)))throw Error("Stored bundle binding changed.");
 return {row,source,loaded,manifest};
}

/** M2 will call this after saves. M1 provides storage only: no inference. */
export async function requestPreparedSources(db:PrismaClient=prisma) {
 return db.$transaction(async tx=>{
  await lock(tx);const kb=await captureKnowledgeSnapshot(tx),engineering=await captureProjectEngineeringSnapshot(tx);
  const drafts=entrySources(kb.payload,engineering.payload),entries:SourceEntry[]=[];
  for(const draft of drafts){
   let row=await tx.evidenceEntrySource.findUnique({where:{kind_entryId_digest:{kind:draft.descriptor.kind,entryId:draft.descriptor.id,digest:draft.digest}}});
   if(!row){const id=randomUUID(),originals=originalFields(draft,id);row=await tx.evidenceEntrySource.create({data:{id,entryId:draft.descriptor.id,kind:draft.descriptor.kind,adapterVersion:SOURCE_ADAPTER_VERSION,digest:draft.digest,sourceDigest:originalsDigest(originals),descriptor:json(draft.descriptor),originals:json(originals),kbSnapshotId:kb.id,engineeringSnapshotId:engineering.id}});}
   entries.push({entryId:row.entryId,kind:draft.descriptor.kind,sourceId:row.id,sourceDigest:row.sourceDigest});
  }
  const digest=evidenceDigest({adapterVersion:SOURCE_ADAPTER_VERSION,kbSnapshotId:kb.id,engineeringSnapshotId:engineering.id,entries});
  let source=await tx.evidenceSourceSet.findUnique({where:{digest}});
  if(!source)source=await tx.evidenceSourceSet.create({data:{digest,adapterVersion:SOURCE_ADAPTER_VERSION,kbSnapshotId:kb.id,engineeringSnapshotId:engineering.id,entries:json(entries)}});
  const control=await tx.evidencePublication.findUnique({where:{id:"packets"}});
  if(!control)await tx.evidencePublication.create({data:{id:"packets",desiredSourceSetId:source.id}});
  else if(control.desiredSourceSetId!==source.id)await tx.evidencePublication.update({where:{id:"packets"},data:{desiredSourceSetId:source.id}});
  return {sourceSetId:source.id,profileSnapshotId:kb.id,entries};
 },{timeout:60000});
}

/** App supplies immutable inputs and canonical output identity to preparation. */
export async function packetPreparationInput(entrySourceId:string,db:PrismaClient=prisma) {
 return db.$transaction(async tx=>{const source=await loadEntry(tx,entrySourceId),packetId=packetIdFor(source.row.kind,source.row.entryId);
  const last=await tx.evidencePacketRevision.findFirst({where:{packetId},orderBy:{revision:"desc"}});
  return {entry:source.descriptor,originals:source.originals,sourceDigest:source.row.sourceDigest,sources:originalMetadata(source.originals),packetId,nextRevision:(last?.revision??0)+1};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:60000});
}
export async function savePacketRevision(entrySourceId:string,raw:unknown,db:PrismaClient=prisma) {
 return db.$transaction(tx=>savePacketRevisionInTransaction(entrySourceId,raw,tx),{timeout:60000});
}
export async function savePacketRevisionInTransaction(entrySourceId:string,raw:unknown,tx:Tx) {
  await lock(tx);const source=await loadEntry(tx,entrySourceId),p=validatePacket(raw,source.originals);
  if(p.preparation.state!=="ready"||p.id!==packetIdFor(source.row.kind,source.row.entryId)||evidenceDigest(p.entry)!==evidenceDigest(source.descriptor))throw Error("Packet identity or readiness differs from prepared source.");
  const digest=evidenceDigest(p),existing=await tx.evidencePacketRevision.findUnique({where:{digest}});if(existing)return existing;
  const last=await tx.evidencePacketRevision.findFirst({where:{packetId:p.id},orderBy:{revision:"desc"}});
  if(p.revision!==(last?.revision??0)+1)throw Error("Packet revision was already advanced; reload preparation inputs.");
  return tx.evidencePacketRevision.create({data:{packetId:p.id,revision:p.revision,entrySourceId,policy:p.policy,digest,payload:json(p)}});
}
export async function publishPreparedBundle(sourceSetId:string,packetRevisionIds:string[],expectedBundleId:string|null,db:PrismaClient=prisma,expectedGeneration?:number) {
 return db.$transaction(async tx=>{await lock(tx);const control=await tx.evidencePublication.findUniqueOrThrow({where:{id:"packets"}});
  if(expectedGeneration!==undefined){
   const [preparation]=await tx.$queryRaw<{enabled:boolean;generation:number;processedGeneration:number}[]>`SELECT "enabled","generation","processedGeneration" FROM "EvidencePreparationControl" WHERE "id"='preparation' FOR UPDATE`;
   if(!preparation?.enabled||preparation.generation!==expectedGeneration||preparation.processedGeneration!==expectedGeneration)throw Error("Saved evidence changed before publication.");
  }
  if(control.desiredSourceSetId!==sourceSetId||control.bundleId!==expectedBundleId)throw Error("Publication target changed; reload preparation state.");
  const source=await loadSources(tx,sourceSetId);
  if(new Set(packetRevisionIds).size!==packetRevisionIds.length)throw Error("Duplicate publication packet.");
  const loaded=await loadPackets(tx,packetRevisionIds);
  if(loaded.some(p=>!source.entries.some(e=>e.sourceId===p.row.entrySourceId&&e.entryId===p.packet.entry.id)))throw Error("Publication mixes packet source revisions.");
  const ordered=source.entries.map(e=>loaded.find(p=>p.packet.entry.id===e.entryId));
  if(ordered.some(p=>!p)||ordered.length!==loaded.length)throw Error("Publication requires every requested entry exactly once.");
  if(control.bundleId){const prior=await loadBundle(tx,control.bundleId);if(prior.row.sourceSetId===sourceSetId&&prior.loaded.length===loaded.length&&prior.loaded.every(p=>packetRevisionIds.includes(p.row.id)))return prior.row;}
  const id=randomUUID(),manifest=validateManifest({policy:PACKET_POLICY,id,requestedSourceRevision:sourceSetId,profileSnapshotId:source.row.kbSnapshotId,packets:ordered.map(p=>({entryId:p!.packet.entry.id,packetId:p!.packet.id,revision:p!.packet.revision,digest:p!.row.digest}))},loaded.map(p=>p.packet),parents(source.row,source.entries));
  const bundle=await tx.evidenceBundle.create({data:{id,sourceSetId,digest:evidenceDigest(manifest),manifest:json(manifest)}});
  await tx.evidenceBundleItem.createMany({data:loaded.map(p=>({bundleId:id,entryId:p.packet.entry.id,packetRevisionId:p.row.id}))});
  const updated=await tx.evidencePublication.updateMany({where:{id:"packets",desiredSourceSetId:sourceSetId,bundleId:expectedBundleId},data:{bundleId:id}});
  if(updated.count!==1)throw Error("Publication changed concurrently.");return bundle;
 },{timeout:60000});
}

function packetView(p:EvidencePacket) {
 const facts=p.facts.filter(f=>f.eligibility==="current").map(({supersedes:_history,...f})=>{void _history;return f;});
 const current=new Set(facts.map(f=>f.id)),evidenceIds=new Set(facts.flatMap(f=>f.evidenceIds));
 const evidence=p.evidence.filter(e=>evidenceIds.has(e.id)),sourceIds=new Set(evidence.map(e=>e.sourceId));
 return {id:p.id,revision:p.revision,policy:p.policy,entry:p.entry,sourceDigest:p.sourceDigest,purpose:p.purpose,facts,evidence,sources:p.sources.filter(s=>sourceIds.has(s.id)),metrics:p.metrics,accomplishments:p.accomplishments,context:p.context.filter(c=>c.factIds.every(id=>current.has(id))),gaps:p.gaps,inactiveFactCount:p.facts.length-facts.length};
}
const bounded=<T>(value:T)=>{if(Buffer.byteLength(JSON.stringify(value))>8*1024*1024)throw Error("Prepared evidence export exceeds the supported size; nothing was truncated.");return value;};
export async function exportPreparedEvidence(bundleId:string,entryIds?:string[],db:PrismaClient=prisma) {
 return db.$transaction(async tx=>{const b=await loadBundle(tx,bundleId),ids=entryIds??b.manifest.packets.map(p=>p.entryId);
  if(new Set(ids).size!==ids.length||ids.some(id=>!b.manifest.packets.some(p=>p.entryId===id)))throw Error("Unknown or duplicate exported entry.");
  const selected=new Set(ids),packets=b.manifest.packets.filter(p=>selected.has(p.entryId)).map(ref=>{const loaded=b.loaded.find(p=>p.packet.entry.id===ref.entryId)!;return {packetDigest:loaded.row.digest,...packetView(loaded.packet)};});
  const value={format:"prepared-evidence-export@1",bundleId,manifestDigest:b.row.digest,profileSnapshotId:b.source.row.kbSnapshotId,packets};
  return bounded({...value,exportDigest:evidenceDigest(value)});
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:60000});
}

const reusableAnswerSchema = z.object({
 bundleId:z.string().min(1),
 entryId:z.string().min(1),
 packetDigest:z.string().regex(/^[a-f0-9]{64}$/),
 question:z.string().trim().min(1).max(1000),
 answer:z.string().trim().min(1).max(4000),
 factIds:z.array(z.string().min(1)).min(1).max(20),
}).strict();

/** Inputs from the Bookkeeper's validated-answer store, never from the planner. */
export type ReusableBookkeeperAnswer = z.infer<typeof reusableAnswerSchema>;

const answerPrefix=(bundleId:string)=>"workflow.bookkeeper.answer.v2."+bundleId+".";
const answerMatches=(answer:ReusableBookkeeperAnswer,packet:ReturnType<typeof packetView>&{packetDigest:string})=>
 packet.entry.id===answer.entryId&&packet.packetDigest===answer.packetDigest&&
 new Set(answer.factIds).size===answer.factIds.length&&
 answer.factIds.every(id=>packet.facts.some(fact=>fact.id===id));

const answerReviewSchema=z.object({
 answerExecutionId:z.uuid(),reviewExecutionId:z.uuid(),
 citations:z.array(z.object({sourceId:z.string().min(1),quote:z.string().min(1).max(4000)}).strict()).min(1).max(12),
}).strict();
const storedAnswerSchema=z.object({answer:reusableAnswerSchema,review:answerReviewSchema,digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const validAnswerReview=(answer:ReusableBookkeeperAnswer,review:z.infer<typeof answerReviewSchema>,
 entry:Awaited<ReturnType<typeof loadPacket>>)=>{
 const evidenceIds=new Set(entry.packet.facts.filter(fact=>answer.factIds.includes(fact.id)).flatMap(fact=>fact.evidenceIds));
 return review.answerExecutionId!==review.reviewExecutionId&&review.citations.every(citation=>
  entry.packet.evidence.some(item=>evidenceIds.has(item.id)&&item.sourceId===citation.sourceId)&&
  entry.source.originals.some(original=>original.id===citation.sourceId&&original.text.includes(citation.quote)));
};

/** Called after independent review of a focused answer. A frozen revision owns its answer. */
export async function saveValidatedBookkeeperAnswer(raw:ReusableBookkeeperAnswer,attestation:z.input<typeof answerReviewSchema>,db:PrismaClient=prisma) {
 const answer=reusableAnswerSchema.parse(raw);
 const review=answerReviewSchema.parse(attestation);
 return db.$transaction(async tx=>{
  await lock(tx);
  const bundle=await loadBundle(tx,answer.bundleId);
  const entry=bundle.loaded.find(item=>item.packet.entry.id===answer.entryId);
  if(!entry||!answerMatches(answer,{packetDigest:entry.row.digest,...packetView(entry.packet)})||!validAnswerReview(answer,review,entry)){
   throw Error("Bookkeeper answer does not match current facts in the named frozen packet.");
  }
  const normalized={...answer,factIds:[...answer.factIds].sort()};
  const key=answerPrefix(answer.bundleId)+evidenceDigest(normalized);
  const body={answer:normalized,review};
  await tx.setting.upsert({where:{key},create:{key,value:JSON.stringify({...body,digest:evidenceDigest(body)})},update:{}});
  return normalized;
 },{timeout:60000});
}

export class PacketPublicationUnavailableError extends Error {}

/** Freeze the published, track-eligible portfolio and applicable validated answers for a new run. */
export async function freezeTailoringEvidence(
 track:"swe"|"data",
 db:PrismaClient=prisma,
) {
 return db.$transaction(tx=>freezeTailoringEvidenceInTransaction(track,tx),
  {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:60000});
}

export async function freezeTailoringEvidenceInTransaction(track:"swe"|"data",tx:Tx) {
  const control=await tx.evidencePublication.findUnique({where:{id:"packets"}});
  if(!control?.bundleId)throw new PacketPublicationUnavailableError("Prepare and publish portfolio evidence before starting packet-backed tailoring.");
  const preparation=await tx.evidencePreparationControl.findUnique({where:{id:"preparation"}});
  if(preparation?.enabled&&preparation.generation!==preparation.processedGeneration) {
    throw new PacketPublicationUnavailableError("Saved portfolio changes are still being prepared. Retry when the Knowledge base shows packets are up to date.");
  }
  const bundle=await loadBundle(tx,control.bundleId);
  if(bundle.row.sourceSetId!==control.desiredSourceSetId) {
    throw new PacketPublicationUnavailableError("The latest portfolio evidence has not been published yet. Retry after packet preparation finishes.");
  }
  if(preparation&&!preparation.enabled&&preparation.generation!==preparation.processedGeneration) {
    // Imports and manual publication can leave a dirty signal even when the
    // live content is identical. Compare the captured content before using it.
    const kb=await captureKnowledgeSnapshot(tx);
    const engineering=await captureProjectEngineeringSnapshot(tx);
    if(kb.digest!==bundle.source.row.kbSnapshot.digest||
      engineering.digest!==bundle.source.row.engineeringSnapshot.digest) {
      throw new PacketPublicationUnavailableError("Saved portfolio changes need preparation. Enable packet preparation and retry once the Knowledge base is up to date.");
    }
  }
  const eligibility=track==="swe"?"includeSwe":"includeData";
  const packets=bundle.manifest.packets.flatMap(ref=>{
   const loaded=bundle.loaded.find(item=>item.packet.entry.id===ref.entryId)!;
   if(loaded.packet.entry.metadata[eligibility]!=="true")return [];
   return [{packetDigest:loaded.row.digest,...packetView(loaded.packet)}];
  });
  const stored=await tx.setting.findMany({where:{key:{startsWith:answerPrefix(bundle.row.id)}},orderBy:{key:"asc"}});
  const answers=stored.flatMap(row=>{
   let raw:unknown;
   try{raw=JSON.parse(row.value);}catch{return [];}
   const parsed=storedAnswerSchema.safeParse(raw);
   if(!parsed.success)return [];
   const {digest,...body}=parsed.data;
   const {bundleId,entryId,factIds,question,answer}=body.answer;
   const loaded=bundle.loaded.find(item=>item.packet.entry.id===entryId);
   if(digest!==evidenceDigest(body)||bundleId!==bundle.row.id||!loaded||
     !packets.some(packet=>answerMatches(body.answer,packet))||!validAnswerReview(body.answer,body.review,loaded))return [];
   return [{entryId,question,answer,factIds:[...factIds].sort()}];
  });
  const uniqueAnswers=new Map(answers.map(answer=>[evidenceDigest(answer),answer]));
  const qa=[...uniqueAnswers.keys()].sort().map(digest=>uniqueAnswers.get(digest)!);
  const value={format:"packet-tailoring-input@1",track,bundleId:bundle.row.id,
   manifestDigest:bundle.row.digest,profileSnapshotId:bundle.source.row.kbSnapshotId,packets,qa};
  return bounded({...value,exportDigest:evidenceDigest(value)});
}

export async function resolvePacketEvidence(bundleId:string,entryId:string,factIds:string[],db:PrismaClient=prisma) {
 if(factIds.length>20||new Set(factIds).size!==factIds.length)throw Error("Clarification needs at most twenty distinct fact references.");
 return db.$transaction(async tx=>{const b=await loadBundle(tx,bundleId),p=b.loaded.find(p=>p.packet.entry.id===entryId);if(!p)throw Error("Entry is absent from this frozen bundle.");
  const facts=factIds.map(id=>{const f=p.packet.facts.find(f=>f.id===id);if(!f)throw Error("Unknown fact in frozen entry.");return f;}),refs=new Set(facts.flatMap(f=>f.evidenceIds)),evidence=p.packet.evidence.filter(e=>refs.has(e.id));
  return bounded({bundleId,entryId,packetDigest:p.row.digest,facts,evidence,originals:p.source.originals.filter(o=>evidence.some(e=>e.sourceId===o.id))});
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:60000});
}
/** Called inside archive restore before commit, not merely checksum checking. */
export async function validateEvidenceStorage(tx:Tx) {
 for(const row of await tx.evidenceEntrySource.findMany({select:{id:true}}))await loadEntry(tx,row.id);
 for(const row of await tx.evidenceSourceSet.findMany({select:{id:true}}))await loadSources(tx,row.id);
 for(const row of await tx.evidencePacketRevision.findMany({select:{id:true}}))await loadPacket(tx,row.id);
 for(const row of await tx.evidenceBundle.findMany({select:{id:true}}))await loadBundle(tx,row.id);
 for(const row of await tx.evidencePublication.findMany()){if(row.id!=="packets")throw Error("Unknown publication pointer.");await loadSources(tx,row.desiredSourceSetId);if(row.bundleId)await loadBundle(tx,row.bundleId);}
}
/** Full user-data replacement only; normal entry deletion preserves history. */
export async function clearEvidenceStorage(tx:Tx) {
 await tx.setting.deleteMany({where:{key:{startsWith:"workflow.bookkeeper.answer."}}});
 await tx.evidencePreparationJob.deleteMany();await tx.evidencePreparationControl.deleteMany();
 await tx.evidencePublication.deleteMany();await tx.evidenceBundleItem.deleteMany();await tx.evidenceBundle.deleteMany();
 await tx.evidencePacketRevision.deleteMany();await tx.evidenceSourceSet.deleteMany();await tx.evidenceEntrySource.deleteMany();
}
