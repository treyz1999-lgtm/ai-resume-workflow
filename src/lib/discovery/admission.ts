import type { DiscoveryPosting } from "@/generated/prisma/client";
import {shouldQueue} from "../execution/management";
import {DEFAULT_DISCOVERY_PREFERENCES,discoveryPreferencesSchema} from "../knowledge-contracts";
import {matchesPreferences} from "./preferences";
import {configFrom,json,type Db} from "./store";
import type {CoverageReport,DiscoveryAnalysis} from "./contracts";

export function snapshotPosting(row:DiscoveryPosting){
  const {jd,url,source,company,role,extracted}=row;
  return json({jd,url,source,company,role,extracted});
}

// Called under the same scan lock and transaction that finalizes this result.
// A decision belongs to one posting occurrence, including when automation is off.
export async function finalizeAdmission(tx:Db,id:string,revision:string){
  const row=await tx.discoveryPosting.findUniqueOrThrow({where:{id},include:{selection:{select:{id:true}}}});
  if(row.autoDecision || !row.complete || !row.jd.trim() || row.kbSnapshotId!==revision ||
    !["ANALYZED","FALLBACK"].includes(row.analysisState))return;
  const settings=configFrom((await tx.discoveryControl.findUnique({where:{id:"discovery"}}))?.config);
  const minimum=settings.autoQueueMinimum;
  const score=row.analysisState==="ANALYZED" && !row.analysisError ? (row.coverage as CoverageReport|null)?.score??null:null;
  const fields=row.extracted as DiscoveryAnalysis["extracted"]|null;
  const raw=await tx.setting.findUnique({where:{key:"workflow.discovery"}});
  let preferences=DEFAULT_DISCOVERY_PREFERENCES;
  let valid=true;
  if(raw){
    try{preferences=discoveryPreferencesSchema.parse(JSON.parse(raw.value));}catch{valid=false;}
  }
  const eligible=valid && row.state!=="DISMISSED" && !row.selection && matchesPreferences({
    company:row.company,role:row.role,jd:row.jd,location:[fields?.location,fields?.arrangement].filter(Boolean).join(" · "),
    remote:fields?.arrangement?.toLowerCase()==="remote"?true:null,salary:fields?.salaryOriginal??"",
  },preferences);
  const admitted=shouldQueue({postingId:id,revision,complete:row.complete,eligible,
    result:score===null?{kind:"fallback"}:{kind:"analyzed",coverage:score}},
    {enabled:minimum!==undefined,minimum:minimum??0});
  const outcome=admitted?"queued":minimum===undefined?"off":eligible?"below-minimum":"excluded";
  await tx.discoveryPosting.update({where:{id},data:{autoDecision:json({outcome,score,minimum:minimum??null,revision})}});
  if(!admitted)return;
  const admissionReason=score===null?"Auto-queued because a 0% minimum includes unscored postings.":
    `Auto-queued at ${score}% KB evidence coverage with a ${minimum}% minimum.`;
  await tx.tailoringSelection.create({data:{postingId:id,selectedPosting:snapshotPosting(row),admissionReason,
    startAfter:new Date(Date.now()+30_000),stage:"Auto-queued"}});
}
