import { createHash } from "node:crypto";
import { z } from "zod";

export const PACKET_POLICY = "prepared-evidence@1" as const;
const id = z.string().trim().min(1).max(300);
const prose = z.string().trim().min(1).max(200_000);
const ids = z.array(id);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const eligibility = z.enum(["current", "planned", "unverified", "superseded", "conflicting"]);
export const packetSchema = z.object({
  policy: z.literal(PACKET_POLICY), id, revision: z.number().int().positive(),
  entry: z.object({id, kind:z.enum(["project","experience"]), label:prose, metadata:z.record(z.string(),z.string())}).strict(),
  sourceDigest: digest,
  sources:z.array(z.object({id,entryId:id,snapshotId:id,field:id,digest}).strict()),
  purpose:ids,
  evidence:z.array(z.object({id,sourceId:id,quote:prose,eligibility,qualifications:z.array(prose)}).strict()),
  facts:z.array(z.object({id,text:prose,eligibility,basis:z.enum(["source_statement","candidate_confirmed","artifact_observed","technical_interpretation"]),evidenceIds:ids.min(1),qualifications:z.array(prose),supersedes:ids}).strict()),
  metrics:z.array(z.object({id,factIds:ids.min(1),display:prose,kind:z.enum(["scope","measurement","improvement","estimate","configured"]),value:z.union([z.number(),prose]),unit:prose,environment:prose.nullable(),method:prose.nullable(),baseline:prose.nullable(),limitations:z.array(prose)}).strict()),
  accomplishments:z.array(z.object({id,title:prose,problem:ids,constraints:ids,contribution:ids,mechanism:ids,decisions:ids,outcomes:ids,metricIds:ids,
    competencies:z.array(z.object({name:id,factIds:ids.min(1)}).strict()),lifecycle:z.array(z.object({stage:id,factIds:ids.min(1)}).strict()),limitations:ids}).strict()),
  context:z.array(z.object({text:prose,factIds:ids.min(1)}).strict()),
  coverage:z.array(z.object({sourceId:id,disposition:z.enum(["represented","context","archived","needs_review"]),factIds:ids,reason:prose}).strict()),
  conflicts:z.array(z.object({id,factIds:ids.min(1),material:z.boolean(),resolved:z.boolean(),explanation:prose}).strict()),
  gaps:z.array(prose),
  preparation:z.object({state:z.enum(["draft","ready","needs_review"]),builderExecutionId:id,validation:z.object({executionId:id,sourceDigest:digest,contentDigest:digest,
    support:z.boolean(),coverage:z.boolean(),ownership:z.boolean(),metrics:z.boolean(),conflicts:z.boolean()}).strict().nullable()}).strict(),
}).strict();
export type EvidencePacket = z.infer<typeof packetSchema>;
export type OriginalSource = {id:string;entryId:string;snapshotId:string;field:string;text:string};
const lexical=(a:string,b:string)=>a<b?-1:a>b?1:0;

/** Canonical object ordering makes content IDs independent of serializer key order. */
export function evidenceDigest(value: unknown): string {
  const ordered = (item:unknown):unknown => Array.isArray(item) ? item.map(ordered)
    : item && typeof item === "object" ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>lexical(a,b)).map(([k,v])=>[k,ordered(v)])) : item;
  return createHash("sha256").update(JSON.stringify(ordered(value))).digest("hex");
}
export const sourceSetDigest = (sources:EvidencePacket["sources"]) => evidenceDigest(sources.toSorted((a,b)=>lexical(a.id,b.id)));
export function packetContentDigest(packet:EvidencePacket) {
  const {preparation:_preparation,...content}=packet;void _preparation;
  return evidenceDigest(content);
}
function assertReady(p:EvidencePacket) {
  const v=p.preparation.validation;
  if(p.preparation.state!=="ready"||!v||v.executionId===p.preparation.builderExecutionId||v.sourceDigest!==p.sourceDigest||v.contentDigest!==packetContentDigest(p)||![v.support,v.coverage,v.ownership,v.metrics,v.conflicts].every(Boolean))throw Error("Ready packet needs independent successful validation for these sources and content.");
  if(p.conflicts.some(c=>c.material&&!c.resolved)||p.coverage.some(c=>c.disposition==="needs_review"))throw Error("Ready packet has unresolved preparation issues.");
}

/** Mechanical provenance/eligibility checks. Semantic support and completeness
 * still require the separate validator; its IDs alone do not prove execution. */
export function validatePacket(raw:unknown, originals:readonly OriginalSource[]):EvidencePacket {
  const p=packetSchema.parse(raw);
  const unique=(values:string[])=>new Set(values).size===values.length;
  for(const [label,rows] of Object.entries({sources:p.sources,evidence:p.evidence,facts:p.facts,metrics:p.metrics,accomplishments:p.accomplishments,conflicts:p.conflicts})) {
    if(!unique(rows.map(row=>row.id)))throw Error("Duplicate packet "+label+" identity.");
  }
  if(!unique(originals.map(s=>s.id)))throw Error("Duplicate original source identity.");
  const expected=originals.filter(s=>s.entryId===p.entry.id);
  const sourceMismatch=p.sources.some(s=>s.entryId!==p.entry.id||!expected.some(o=>o.id===s.id&&o.snapshotId===s.snapshotId&&o.field===s.field&&evidenceDigest(o.text)===s.digest));
  if(p.sources.length!==expected.length||sourceMismatch)throw Error("Packet source inventory or parent changed.");
  if(p.sourceDigest!==sourceSetDigest(p.sources))throw Error("Packet source digest changed.");
  const evidence=new Map(p.evidence.map(e=>[e.id,e]));const facts=new Map(p.facts.map(f=>[f.id,f]));
  const sources=new Map(expected.map(s=>[s.id,s]));const metrics=new Set(p.metrics.map(m=>m.id));
  for(const e of p.evidence)if(!sources.get(e.sourceId)?.text.includes(e.quote))throw Error("Evidence is not an exact same-entry original passage.");
  for(const f of p.facts)for(const ref of f.evidenceIds){
    const e=evidence.get(ref);if(!e)throw Error("Unknown fact evidence.");
    if(f.eligibility==="current"&&e.eligibility!=="current")throw Error("Current fact promotes ineligible evidence: "+JSON.stringify(f.id)+" cites "+JSON.stringify(e.id)+" ("+e.eligibility+").");
  }
  const checkFacts=(refs:string[],current:boolean)=>{for(const ref of refs){const f=facts.get(ref);if(!f)throw Error("Unknown packet fact "+JSON.stringify(ref)+". Use only declared fact IDs: "+JSON.stringify([...facts.keys()])+".");if(current&&f.eligibility!=="current")throw Error("Selectable story uses ineligible fact.");}};
  for(const f of p.facts)for(const ref of f.supersedes)if(ref===f.id||facts.get(ref)?.eligibility!=="superseded")throw Error("Invalid superseded fact relationship.");
  checkFacts(p.purpose,true);
  for(const m of p.metrics){checkFacts(m.factIds,true);if(m.kind==="estimate"&&!m.limitations.length)throw Error("Estimate needs its limitations.");if(m.kind==="improvement"&&!m.baseline)throw Error("Measured improvement needs a baseline.");}
  for(const a of p.accomplishments){
    const refs=[...a.problem,...a.constraints,...a.contribution,...a.mechanism,...a.decisions,...a.outcomes,...a.limitations,...a.competencies.flatMap(c=>c.factIds),...a.lifecycle.flatMap(c=>c.factIds)];
    if(!refs.length)throw Error("Accomplishment needs supported facts.");checkFacts(refs,true);
    if(a.metricIds.some(ref=>!metrics.has(ref)))throw Error("Unknown story metric.");
  }
  for(const c of p.context)checkFacts(c.factIds,false);
  for(const c of p.conflicts)checkFacts(c.factIds,false);
  if(!unique(p.coverage.map(c=>c.sourceId))||p.coverage.length!==p.sources.length||p.coverage.some(c=>!sources.has(c.sourceId)))throw Error("Every source field needs one coverage disposition.");
  for(const c of p.coverage){checkFacts(c.factIds,false);if(c.disposition==="represented"&&!c.factIds.length)throw Error("Represented source needs facts.");}
  if(p.preparation.state==="ready")assertReady(p);
  return p;
}

export const manifestSchema=z.object({policy:z.literal(PACKET_POLICY),id,requestedSourceRevision:id,profileSnapshotId:id,
  packets:z.array(z.object({entryId:id,packetId:id,revision:z.number().int().positive(),digest}).strict())}).strict();
export type PacketManifest=z.infer<typeof manifestSchema>;
export type ManifestParents={requestedSourceRevision:string;profileSnapshotId:string;entries:{entryId:string;sourceDigest:string}[]};
export function validateManifest(raw:unknown,packets:readonly EvidencePacket[],expected:ManifestParents):PacketManifest {
  const m=manifestSchema.parse(raw);
  if(m.requestedSourceRevision!==expected.requestedSourceRevision||m.profileSnapshotId!==expected.profileSnapshotId||new Set(expected.entries.map(e=>e.entryId)).size!==expected.entries.length||m.packets.length!==expected.entries.length)throw Error("Manifest source/profile parents differ.");
  if(new Set(m.packets.map(p=>p.entryId)).size!==m.packets.length||new Set(m.packets.map(p=>p.packetId)).size!==m.packets.length||m.packets.length!==packets.length)throw Error("Manifest packet inventory differs.");
  for(const ref of m.packets){const p=packets.find(p=>p.id===ref.packetId&&p.entry.id===ref.entryId&&p.revision===ref.revision);if(!p||p.preparation.state!=="ready"||evidenceDigest(p)!==ref.digest||p.preparation.validation?.contentDigest!==packetContentDigest(p))throw Error("Manifest references an unavailable or changed ready packet.");
    assertReady(packetSchema.parse(p));
    if(!expected.entries.some(e=>e.entryId===p.entry.id&&e.sourceDigest===p.sourceDigest))throw Error("Manifest packet source revision differs.");}
  return m;
}
