import "server-only";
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
  const jobs = await prisma.evidencePreparationJob.findMany({
    where:{entrySourceId:{in:entries.map(entry=>entry.sourceId)},status:{in:["BLOCKED","FAILED","CANCELLED"]}},
    select:{id:true,draft:true,_count:{select:{calls:true}}},
  });
  const retryIds = jobs.filter(job=>job._count.calls+(job.draft?1:2)<=MAX_PREPARATION_CALLS).map(job=>job.id);
  const message = jobs.length
    ? "Some evidence packets need attention. Saved portfolio changes are available in the app."
    : "Preparing packets for saved changes.";
  return {message,retryIds};
}
