import type {TailoringSelection,Prisma} from "@/generated/prisma/client";
import {evidenceDigest} from "../evidence-packets/contracts";
import {conflictRequest} from "../execution/conflicts";
import {escalation,validateDecision,type Conflict} from "../execution/management";
import {interrupted,subscriptionHeld} from "../execution/recovery";
import {asJson,ownedWrite} from "./queue";
import type {FrozenInput} from "./contracts";

type Question={entryId:string;question:string;factIds:string[]};
type Resolve=(question:Question,disagreement:string)=>Promise<void>;
export const resolvers=new WeakMap<FrozenInput,Resolve>();
const wait=()=>Object.assign(Error("Manager awaiting capacity"),{code:"usage-unavailable"});
const review=()=>Error("Bookkeeper evidence conflict requires human review.");

export function managerResolver(run:TailoringSelection,input:FrozenInput,signal:AbortSignal):Resolve {
  return async(question,disagreement)=>{
    const checkpoint=evidenceDigest({generation:run.generation,packet:input.packetEvidence?.exportDigest,question,disagreement});
    const id=evidenceDigest({run:run.id,checkpoint});
    const payload=conflictRequest.parse({id,checkpoint,model:input.model,effort:input.effort,runKey:"tailoring:"+(input.runtimeRunId??run.id)+":"+(input.modelRevision??input.preparedAt),
      findings:[question.question,disagreement],references:[question.entryId,...question.factIds],
      allowed:["rephrase-supported","request-review"]});
    const transact=<T>(fn:(tx:Prisma.TransactionClient,state:Conflict,status:string)=>Promise<T>)=>
      ownedWrite(run.id,run.owner!,async tx=>{
        const current=await tx.tailoringSelection.findUniqueOrThrow({where:{id:run.id}});
        if(current.generation!==run.generation)throw Error("Stale manager checkpoint.");
        const row=await tx.workflowConflict.upsert({where:{id},create:{id,runId:run.id,
          generation:run.generation,checkpoint,findings:asJson(payload)},update:{}});
        const paused=!!(await tx.tailoringControl.findUnique({where:{id:"queue"}}))?.paused;
        return fn(tx,{...payload,attempts:row.attempts,paused,cancelled:current.cancelRequested,
          held:await subscriptionHeld(tx),unresolved:["WAITING","RESERVED","DECIDED"].includes(row.state)},row.state);
      });
    const route=await transact(async(tx,state,status)=>{
      if(state.paused||state.held)return "wait";
      if(status==="RESOLVED")return "done";
      if(status==="DECIDED")return "apply";
      if(escalation(state)!=="reason"){
        if(status==="RESERVED")await tx.workflowConflict.update({where:{id},data:{state:"REVIEW"}});
        return "review";
      }
      await tx.workflowConflict.update({where:{id,state:"WAITING",attempts:0},data:{state:"RESERVED",attempts:1}});
      return "reason";
    });
    if(route==="wait")throw wait();
    if(route==="done")return;
    if(route==="review")throw review();
    if(route==="reason"){
      let proposed:unknown;
      try {
        const token=process.env.DOSSIER_SECRET;
        if(!token)throw review();
        const response=await fetch((process.env.WORKER_URL??"http://worker:4310").replace(/\/$/,"")+"/manager/resolve",{
          method:"POST",redirect:"error",headers:{"content-type":"application/json","x-worker-token":token},
          body:JSON.stringify(payload),signal:AbortSignal.any([signal,AbortSignal.timeout(120000)])});
        const result=await response.json();
        if(!response.ok)throw Object.assign(Error("Manager unavailable"),{code:result.code});
        proposed=result;
      }catch(error){
        if(interrupted(error)||(error instanceof Error && "code" in error && ["auth","model-unavailable"].includes(String(error.code)))){
          await transact(async tx=>tx.workflowConflict.update({where:{id,state:"RESERVED"},data:{state:"WAITING",attempts:0}}));
          throw error;
        }
        proposed=null;
      }
      await transact(async tx=>tx.workflowConflict.update({where:{id,state:"RESERVED"},
        data:{state:"DECIDED",decision:asJson(proposed??{error:"Manager response unavailable"})}}));
    }
    const outcome=await transact(async(tx,state,status)=>{
      if(state.paused||state.held)return "wait";
      if(status!=="DECIDED")return "review";
      const row=await tx.workflowConflict.findUniqueOrThrow({where:{id}});
      const action=validateDecision(state,row.decision);
      const resolved=action?.action==="rephrase-supported";
      await tx.workflowConflict.update({where:{id,state:"DECIDED"},data:{state:resolved?"RESOLVED":"REVIEW"}});
      return resolved?"done":"review";
    });
    if(outcome==="wait")throw wait();
    if(outcome==="review")throw review();
  };
}
