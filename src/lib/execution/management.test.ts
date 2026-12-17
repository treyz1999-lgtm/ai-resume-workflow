import {expect,it,vi} from "vitest";
import {assessUsage, intervalMs, WorkflowManager, type UsageStatus} from "../../../worker/workflow-manager";
import {Registry, escalation, shouldQueue, validateDecision, type Conflict} from "./management";

const sample = (usedPercent:number) => ({rateLimits:{primary:{usedPercent}}});
it("blocks missing readings, recovers on a real check and forgets obsolete windows on sign-out",async()=>{
  let now=0;
  let state:UsageStatus|null=null;
  const manager=new WorkflowManager(async change=>state=await change(state),()=>now);
  await manager.admit(async()=>({rateLimits:{primary:{usedPercent:10},secondary:{usedPercent:20}}}));
  await expect(manager.admit(async()=>sample(10))).rejects.toMatchObject({code:"usage-unavailable"});
  now+=intervalMs;
  expect((await manager.poll(async()=>{throw Error("offline")}))?.reason).toBe("unknown");
  await manager.signedOut();
  await manager.admit(async()=>sample(15));
  await expect(manager.admit(async()=>sample(100))).rejects.toMatchObject({code:"quota"});
  await manager.signedOut();
  const read=vi.fn(async()=>sample(12));
  await expect(manager.admit(read)).rejects.toMatchObject({code:"quota"});
  expect(read).not.toHaveBeenCalled();
  now+=intervalMs;
  await manager.admit(read);
});
it.each([[89,"ready"],[90,"reserve"],[100,"reserve"],[-1,"unknown"],[101,"unknown"]] as const)("checks %i used", (used,reason)=>{
  expect(assessUsage(sample(used),0,null).reason).toBe(reason);
});
it("requires all previously observed windows even when a partial read appears healthy",()=>{
  const status = assessUsage({...sample(1),rateLimitsByLimitId:{codex:{secondary:{usedPercent:94,resetsAt:12}}}},0,null);
  expect(status).toMatchObject({window:"secondary",remaining:6,resetAt:12000,nextCheck:intervalMs});
  for (const raw of [null,{},sample(0),{rateLimits:{primary:{usedPercent:"0"}}}]) {
    expect(assessUsage(raw,intervalMs,status)).toMatchObject({reason:"unknown",remaining:null});
  }
  expect(assessUsage({...sample(5),rateLimitsByLimitId:{other:{primary:{usedPercent:100}}}},0,null).reason).toBe("ready");
});
it("stops on an explicit quota response and never extends the clock on a blocked retry",async()=>{
  let now=0;
  let state:UsageStatus|null=null;
  const manager=new WorkflowManager(async change=>state=await change(state),()=>now);
  const read=vi.fn(async()=>sample(20));
  await manager.admit(read);
  await manager.providerStop();
  now=intervalMs-1;
  await expect(manager.admit(read)).rejects.toMatchObject({code:"quota"});
  expect(read).toHaveBeenCalledTimes(1);
  now++;
  await manager.poll(read);
  expect(read).toHaveBeenCalledTimes(2);
  await manager.poll(read);
  expect(read).toHaveBeenCalledTimes(2);
});
it("serializes three competing execution requests and releases on failure",async()=>{
  const manager=new WorkflowManager(async()=>null);
  let active=0;
  const result=await Promise.allSettled([0,1,2].map(i=>manager.dispatch(new AbortController().signal,async()=>{
    expect(++active).toBe(1);
    await Promise.resolve();
    active--;
    if (!i) throw Error("test");
  })));
  expect(result.map(r=>r.status)).toEqual(["rejected","fulfilled","fulfilled"]);
});
it("allows backend work during a hold and admits complete unscored fallback only at zero",async()=>{
  const registry=new Registry();
  const run=vi.fn(async()=>"completed" as const);
  for (const name of ["discovery","tailoring","bookkeeper","future"]) registry.register({name,run,
    ready:async()=>[{id:name,checkpoint:"1",resource:name==="future"?"backend":"subscription",dependencies:[],state:"ready"}]});
  expect((await registry.candidates(true)).map(c=>c.work.id)).toEqual(["future"]);
  const job={postingId:"a",revision:"1",complete:true,eligible:true,result:{kind:"fallback" as const}};
  expect(shouldQueue(job,{enabled:true,minimum:0})).toBe(true);
  expect(shouldQueue(job,{enabled:true,minimum:1})).toBe(false);
  expect(shouldQueue(job,{enabled:false,minimum:0})).toBe(false);
  expect(run).not.toHaveBeenCalled();
});
it("dispatches independent lanes while busy and isolates a failed queue",async()=>{
  const registry=new Registry();
  const errors=vi.fn();
  let release!:()=>void;
  const waiting=new Promise<void>(resolve=>{release=resolve;});
  const called:string[]=[];
  for(const name of ["busy","failed","free"])registry.register({
    name,
    async ready(){
      if(name==="failed")throw Error("offline");
      return [{id:name,checkpoint:name,state:"ready",dependencies:[],resource:"backend"}];
    },
    async run(){
      called.push(name);
      if(name==="busy")await waiting;
      return "completed";
    },
  });
  await registry.tick(errors);
  await new Promise(resolve=>setImmediate(resolve));
  await registry.tick(errors);
  release();
  expect(called).toEqual(["busy","free","free"]);
  expect(errors).toHaveBeenCalledWith("failed");
});

it("only permits a bounded escalation on the current checkpoint",()=>{
  const conflict:Conflict={id:"a",checkpoint:"1",attempts:0,paused:false,cancelled:false,held:false,
    unresolved:true,allowed:["ask-bookkeeper"],findings:[],references:[]};
  expect(escalation(conflict)).toBe("reason");
  expect(escalation({...conflict,held:true})).toBe("wait");
  const current={...conflict,attempts:1};
  expect(escalation(current)).toBe("review");
  const reply={conflict:"a",checkpoint:"1",action:"ask-bookkeeper",rationale:"Clarify ownership."};
  expect(validateDecision(current,reply)).toEqual(reply);
  for (const change of [{paused:true},{unresolved:false},{checkpoint:"2"},{held:true},{cancelled:true}])
    expect(validateDecision({...current,...change},reply)).toBeNull();
  expect(validateDecision(current,{...reply,action:"submit"})).toBeNull();
});
