import "server-only";
import {loadHold,diagnostic,queueLabel} from "../execution/status";
import {prisma} from "../prisma";
import {sourceEntriesSchema} from "./sources";
import {MAX_PREPARATION_CALLS} from "./preparation-task";

export async function loadPreparationStatus() {
  const control = await prisma.evidencePreparationControl.findUnique({where:{id:"preparation"}});
  if (!control?.enabled) return null;
  const publication = await prisma.evidencePublication.findUnique({where:{id:"packets"},include:{desiredSourceSet:true,bundle:true}});
  if (!publication || control.generation !== control.processedGeneration) {
    return {message:"Preparing packets for saved changes.",retryIds:[]};
  }
  if (publication.bundle?.sourceSetId === publication.desiredSourceSetId) {
    return {message:"Evidence packets are up to date.",retryIds:[]};
  }
  const entries = sourceEntriesSchema.parse(publication.desiredSourceSet.entries);
  const hold=await loadHold(prisma);
  const jobs = await prisma.evidencePreparationJob.findMany({
    where:{entrySourceId:{in:entries.map(entry=>entry.sourceId)},status:{in:["BLOCKED","FAILED","CANCELLED","RUNNING","QUEUED"]}},
    orderBy:{createdAt:"asc"},select:{status:true,retryAt:true,disconnects:true,id:true,feedback:true,draft:true,appliedOrdinal:true,calls:{where:{status:"COMPLETED"},select:{ordinal:true}},_count:{select:{calls:{where:{status:{not:"INTERRUPTED"}}}}}},
  });
  const retryIds = jobs.filter(job=>!["RUNNING","QUEUED"].includes(job.status)&&(job.calls.some(call=>call.ordinal>job.appliedOrdinal)||job._count.calls+(job.draft?1:2)<=MAX_PREPARATION_CALLS)).map(job=>job.id);
  const active=jobs.find(job=>job.status==="RUNNING")??jobs.find(job=>job.status==="QUEUED");
  const attention=jobs.filter(job=>job.status==="BLOCKED"||job.status==="FAILED");
  const detail=attention.map(job=>diagnostic(job.feedback)).find(Boolean);
  const message = jobs.some(job=>job.feedback==="model-unavailable") ? "Bookkeeper model unavailable. Save an available model and effort in Discovery before retrying with those settings." : attention.length
    ? detail??"Some evidence packets need attention. Saved portfolio changes are available in the app."
    : "Preparing packets for saved changes.";
  const progress=active?"Bookkeeper · "+queueLabel(active,false,hold)+". ":"";
  return {message:progress+(attention.length?message:active?"":jobs.length?"Packet preparation cancelled.":message),retryIds,hold:active?hold:null};
}
