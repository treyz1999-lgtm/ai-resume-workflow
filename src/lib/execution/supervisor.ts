import "server-only";
import {Registry,type Workflow} from "./management";
import {claimScan} from "../discovery/store";
import {executeScan} from "../discovery/scheduler";
import {claimRun} from "../tailoring/queue";
import {executeTailoring} from "../tailoring/runner";
import {schedulePreparation,claimPreparation,executePreparation,publishPreparedIfComplete} from "../evidence-packets/preparation";
import {executePacketCall} from "../evidence-packets/preparation-runner";

// Claims are database-fenced inside each workflow. Only the selected row crosses
// this handoff. A process crash before run() is covered by lease reclamation.
function lane<T extends {id:string;owner:string|null}>(name:string,claim:()=>Promise<T|null>,
  run:(row:T)=>Promise<void>,resource:(row:T)=>"backend"|"subscription"):Workflow {
  let claimed:T|null=null;
  return {
    name,
    async ready(){
      claimed=await claim();
      return claimed?[{id:claimed.id,checkpoint:claimed.owner!,resource:resource(claimed),dependencies:[],state:"ready"}]:[];
    },
    async run(work){
      const row=claimed;
      claimed=null;
      if(!row || row.owner!==work.checkpoint || row.id!==work.id)throw Error("Stale dispatch");
      await run(row);
      return "checkpointed";
    },
  };
}

const runtime=globalThis as typeof globalThis & {workflowTimer?:ReturnType<typeof setInterval>};
export function startWorkflowManager(){
  if(runtime.workflowTimer)return;
  const registry=new Registry();
  registry.register(lane("discovery",claimScan,executeScan,()=>"backend"));
  registry.register(lane("tailoring",claimRun,executeTailoring,row=>
    (row.frozen as {provider?:string}|null)?.provider==="configured"?"backend":"subscription"));
  registry.register(lane("bookkeeper",async()=>{
    await schedulePreparation();
    const job=await claimPreparation();
    if(!job)await publishPreparedIfComplete();
    return job;
  },async job=>{
    await executePreparation(job,executePacketCall);
    await publishPreparedIfComplete();
  },()=>"subscription"));
  const tick=()=>void registry.tick(name=>console.error("Workflow poll failed. Retrying.",name));
  runtime.workflowTimer=setInterval(tick,5000);
  runtime.workflowTimer.unref();
  tick();
}
