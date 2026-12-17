import { z } from "zod";

export type Work = {
  id:string;
  checkpoint:string;
  resource:"subscription"|"backend";
  dependencies:readonly string[];
  state:"ready"|"paused"|"cancelled"|"blocked";
};
export type Outcome = "completed"|"checkpointed"|"waiting"|"failed";
export interface Workflow {
  name:string;
  ready():Promise<readonly Work[]>;
  run(work:Work,signal:AbortSignal):Promise<Outcome>;
}

export class Registry {
  private workflows = new Map<string,Workflow>();
  private running = new Set<string>();
  private lastClaim?:string;
  private checking=false;
  /** Poll each independent claim once. Never hold the polling loop across inference. */
  async tick(onFailure:(name:string)=>void) {
    if(this.checking)return;
    this.checking=true;
    try {
      const entries=[...this.workflows.values()];
      const offset=entries.findIndex(w=>w.name===this.lastClaim)+1;
      for(const workflow of [...entries.slice(offset),...entries.slice(0,offset)]){
        if(this.running.has(workflow.name))continue;
        try{
          const work=(await workflow.ready()).find(w=>w.state==="ready"&&!w.dependencies.length);
          if(!work)continue;
          // Independent background scans must not reset the rotation of shared preparation work.
          if(work.resource==="subscription")this.lastClaim=workflow.name;
          this.running.add(workflow.name);
          void Promise.resolve().then(()=>workflow.run(work,new AbortController().signal))
            .catch(()=>onFailure(workflow.name)).finally(()=>this.running.delete(workflow.name));
        }catch{onFailure(workflow.name);}
      }
    }finally{this.checking=false;}
  }
  register(workflow:Workflow) {
    if (!workflow.name || this.workflows.has(workflow.name)) throw Error("Invalid or duplicate workflow.");
    this.workflows.set(workflow.name,workflow);
  }
  async candidates(held:boolean) {
    const results = await Promise.all([...this.workflows.values()].map(async workflow =>
      (await workflow.ready()).filter(work => work.state==="ready" && !work.dependencies.length &&
        (!held || work.resource==="backend")).map(work=>({workflow,work}))));
    return results.flat();
  }
}

export type DiscoveryHandoff = {
  postingId:string;
  revision:string;
  eligible:boolean;
  complete:boolean;
  result:{kind:"pending"}|{kind:"fallback"}|{kind:"analyzed";coverage:number};
};

export function shouldQueue(job:DiscoveryHandoff, settings:{enabled:boolean; minimum:number}) {
  if (!settings.enabled || !job.complete || !job.eligible || job.result.kind==="pending") return false;
  const score = job.result.kind==="fallback" ? 0 : job.result.coverage;
  return [score,settings.minimum].every(value=>Number.isFinite(value) && value>=0 && value<=100)
    && score>=settings.minimum;
}

const action = z.enum(["ask-bookkeeper","rephrase-supported","request-review"]);
export const decision = z.object({
  conflict:z.string().min(1), checkpoint:z.string().min(1), action,
  rationale:z.string().trim().min(1).max(400),
}).strict();
export type Conflict = {
  id:string; checkpoint:string; attempts:number; paused:boolean; cancelled:boolean; held:boolean;
  unresolved:boolean; allowed:readonly z.infer<typeof action>[];
  findings:readonly string[]; references:readonly string[];
};
export function escalation(c:Conflict) {
  if (!c.unresolved || c.cancelled || c.paused) return "skip";
  if (c.attempts>=1 || !c.allowed.some(a=>a!=="request-review")) return "review";
  if (c.held) return "wait";
  return "reason";
}

// Called under the checkpoint lock with current permissions, after reserving one attempt.
export function validateDecision(current:Conflict, proposed:unknown) {
  const parsed = decision.safeParse(proposed);
  if (!parsed.success || current.attempts!==1 || current.cancelled || current.paused ||
      current.held || !current.unresolved || current.id!==parsed.data.conflict ||
      current.checkpoint!==parsed.data.checkpoint || !current.allowed.includes(parsed.data.action)) return null;
  return parsed.data;
}
