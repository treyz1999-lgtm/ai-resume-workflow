import {afterAll,afterEach,beforeEach,expect,it,vi} from "vitest";
import {createTestClient,resetDatabase} from "@/test/db";
import {claimRun, pauseQueue} from "../tailoring/queue";
import {finalizeAdmission} from "./admission";
import {scanLock} from "./store";
import {saveDiscoveryConfig,selectForTailoring,removeTailoringSelection} from "./service";
import {DEFAULT_DISCOVERY_CONFIG} from "./contracts";

vi.mock("@/lib/prisma",async()=>({prisma:(await import("@/test/db")).createTestClient()}));
const db=createTestClient();
beforeEach(()=>resetDatabase(db));
afterAll(()=>db.$disconnect());
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

async function fixture(score:number|null){
  return db.discoveryPosting.create({data:{
    identityKey:"fixture",occurrenceKey:"first",source:"URL",url:"https://example.org/original",externalId:"id",
    company:"",role:"",jd:"Develop and test a service.",complete:true,postingEvidence:{},kbSnapshotId:"snapshot",
    analysisState:score===null?"FALLBACK":"ANALYZED",
    ...(score===null?{analysisError:"Unverified preview"}:{coverage:{score,keywordCoverage:100}}),
  }});
}
const configure=(autoQueueMinimum?:number)=>saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,autoQueueMinimum});
const finalize=(id:string)=>db.$transaction(async tx=>{await scanLock(tx);await finalizeAdmission(tx,id,"snapshot");});
it.each([[79,80,0],[80,80,1],[81,80,1],[null,0,1],[null,1,0],[0,0,1],[100,100,1]] as const)(
  "applies %s at %i without any inference",async(score,minimum,count)=>{
    const transport=vi.fn(()=>{throw Error("No model calls during admission");});
    vi.stubGlobal("fetch",transport);
    vi.stubEnv("DOSSIER_SECRET","");
    const posting=await fixture(score);
    await configure(minimum);
    await Promise.all([finalize(posting.id),finalize(posting.id)]);
    expect(transport).not.toHaveBeenCalled();
    expect(await db.tailoringSelection.count()).toBe(count);
    const saved=await db.discoveryPosting.findUniqueOrThrow({where:{id:posting.id}});
    expect(saved.coverage).toEqual(score===null?null:{score,keywordCoverage:100});
    if(count){
      const queued=await db.tailoringSelection.findFirstOrThrow();
      expect(queued.admissionReason).toContain(score===null?"unscored":score+"%");
      expect(await claimRun()).toBeNull();
      await removeTailoringSelection(queued.id);
      await finalize(posting.id);
      expect(await db.tailoringSelection.count()).toBe(0);
    }
  });
it("does not backfill after enabling or lowering the minimum",async()=>{
  const row=await fixture(90);
  await finalize(row.id);
  await configure(0);
  await finalize(row.id);
  expect(await db.tailoringSelection.count()).toBe(0);
});
it("serializes manual and automatic admission and retains the original selection after a rescan",async()=>{
  const row=await fixture(null);
  await configure(0);
  await pauseQueue(true);
  await Promise.all([finalize(row.id),selectForTailoring([row.id])]);
  expect(await db.tailoringSelection.count()).toBe(1);
  await db.discoveryPosting.update({where:{id:row.id},data:{url:"https://example.org/new",source:"TEXT",jd:"Changed"}});
  const later=new Date(Date.now()+60000);
  expect(await claimRun(later)).toBeNull();
  await pauseQueue(false);
  expect((await claimRun(later))?.frozen).toMatchObject({url:row.url,source:row.source,jd:row.jd,company:"",role:""});
});
it("requires complete, eligible, finalized input and current settings",async()=>{
  const row=await fixture(100);
  await configure(0);
  for(const patch of [{complete:false},{complete:true,analysisState:"PENDING"},{analysisState:"HELD"},{analysisState:"ANALYZED",state:"DISMISSED"}]){
    await db.discoveryPosting.update({where:{id:row.id},data:patch});
    await finalize(row.id);
    expect(await db.tailoringSelection.count()).toBe(0);
  }
});
it.each([-1,0.5,101])("rejects threshold %i",async n=>{await expect(configure(n)).rejects.toThrow();});
