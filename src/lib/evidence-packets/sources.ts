import {z} from "zod";
import {evidenceDigest,sourceSetDigest,type OriginalSource} from "./contracts";

const text=z.string();
const row=z.object({id:text,bullets:text.default(""),skills:z.array(z.object({skillId:text})).default([])}).passthrough();
const kbSchema=z.object({skills:z.array(z.object({id:text,name:text})),projects:z.array(row.extend({name:text,link:text})),experience:z.array(row.extend({role:text,company:text,location:text})),details:z.array(z.object({kind:text,entryId:text,context:text,architecture:text,architectureImage:text.default(""),includeSwe:z.boolean(),includeData:z.boolean()})),facts:z.array(z.object({id:text,text})).default([])});
const engSchema=z.object({projects:z.array(z.object({projectId:text,problemsAndConstraints:text,decisionsAndReasoning:text}))});
export const descriptorSchema=z.object({id:text,kind:z.enum(["project","experience"]),label:text,metadata:z.record(text,text)}).strict();
export const originalsSchema=z.array(z.object({id:text,entryId:text,snapshotId:text,field:text,text:text.max(1_000_000)}).strict());
export const sourceEntriesSchema=z.array(z.object({entryId:text,kind:z.enum(["project","experience"]),sourceId:text,sourceDigest:text.regex(/^[a-f0-9]{64}$/)}).strict());
export type SourceEntry=z.infer<typeof sourceEntriesSchema>[number];
export type SourceDraft={descriptor:z.infer<typeof descriptorSchema>;fields:Record<string,string>;digest:string};
const SOURCE_ADAPTER_V1="evidence-sources@1";
export const SOURCE_ADAPTER_VERSION=SOURCE_ADAPTER_V1;

/** Deterministic original-source adapter. No model, inferred facts or summaries. */
function entrySourcesV1(kbRaw:unknown,engineeringRaw:unknown):SourceDraft[] {
 const kb=kbSchema.parse(kbRaw),eng=engSchema.parse(engineeringRaw);
 const skills=new Map(kb.skills.map(s=>[s.id,s.name]));
 const all=[...kb.projects.map(r=>({kind:"project" as const,r})),...kb.experience.map(r=>({kind:"experience" as const,r}))];
 if(new Set(all.map(e=>e.r.id)).size!==all.length)throw Error("Packet entry identities must be distinct across projects and roles.");
 return all.sort((a,b)=>a.r.id<b.r.id?-1:a.r.id>b.r.id?1:0).map(({kind,r})=>{
  const d=kb.details.find(d=>d.kind===kind&&d.entryId===r.id),e=eng.projects.find(e=>kind==="project"&&e.projectId===r.id);
  const metadata:Record<string,string>={};
  for(const key of ["name","link","role","company","location","sort","startYear","startMonth","endYear","endMonth","current"]){const value=r[key];if(value!==undefined&&value!==null)metadata[key]=String(value);}
  metadata.includeSwe=String(d?.includeSwe??true);metadata.includeData=String(d?.includeData??true);
  if(kb.facts.length)metadata.sharedFactsRequireEntryRelevanceReview="true";
  const name=kind==="project"?String(r.name).trim():String(r.role).trim();
  if(!name)metadata.labelIsPlaceholder="true";
  const label=kind==="project"?(name||"Untitled project"):(name||"Untitled role")+(String(r.company).trim()?" | "+String(r.company):"");
  const descriptor={id:r.id,kind,label,metadata};
  const names=r.skills.map(s=>{const name=skills.get(s.skillId);if(name===undefined)throw Error("Entry skill reference is missing.");return name;}).sort();
  const fields:Record<string,string>={identity:JSON.stringify(descriptor),bullets:r.bullets,context:d?.context??"",architecture:d?.architecture??"",architectureImage:d?.architectureImage??"",skills:JSON.stringify(names)};
  // No entity routing exists for global facts yet. Conservatively invalidate
  // potentially affected entries; M2 must assess relevance, not borrow claims.
  fields.sharedProfileFacts=JSON.stringify(kb.facts.toSorted((a,b)=>a.id<b.id?-1:a.id>b.id?1:0));
  if(kind==="project"){fields.problemsAndConstraints=e?.problemsAndConstraints??"";fields.decisionsAndReasoning=e?.decisionsAndReasoning??"";}
  return {descriptor,fields,digest:evidenceDigest({adapterVersion:SOURCE_ADAPTER_V1,descriptor,fields})};
 });
}
/** Preserve existing implementations when adding a future extraction policy. */
export function entrySourcesFor(version:string,kbRaw:unknown,engineeringRaw:unknown):SourceDraft[] {
 if(version!==SOURCE_ADAPTER_V1)throw Error("Unknown evidence source adapter version.");
 return entrySourcesV1(kbRaw,engineeringRaw);
}
export const entrySources=(kbRaw:unknown,engineeringRaw:unknown)=>entrySourcesFor(SOURCE_ADAPTER_VERSION,kbRaw,engineeringRaw);
export function originalFields(draft:SourceDraft,snapshotId:string):OriginalSource[] {
 return Object.entries(draft.fields).map(([field,text])=>({id:draft.descriptor.id+":"+field,entryId:draft.descriptor.id,snapshotId,field,text}));
}
export function originalMetadata(originals:OriginalSource[]) {
 return originals.map(({text,...source})=>({...source,digest:evidenceDigest(text)}));
}
export const originalsDigest=(originals:OriginalSource[])=>sourceSetDigest(originalMetadata(originals));
