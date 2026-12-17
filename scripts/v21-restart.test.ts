import {afterAll,expect,it,vi} from "vitest";
import {Pool} from "pg";
import {createTestClient,testDatabaseUrl} from "@/test/db";
import {intervalMs,postgresStore,WorkflowManager} from "../worker/workflow-manager";
import {claimScan,enqueueScan} from "@/lib/discovery/store";
import {executeScan} from "@/lib/discovery/scheduler";
import {analyzePosting} from "@/lib/discovery/analysis";
import {resolveIntake} from "@/lib/discovery/sources";
import {selectForTailoring,saveDiscoveryConfig} from "@/lib/discovery/service";
import {DEFAULT_DISCOVERY_CONFIG} from "@/lib/discovery/contracts";
import {claimRun,cancelRun,pauseQueue} from "@/lib/tailoring/queue";
import {markTailoringSubmitted} from "@/lib/tailoring/submission";
import {claimPreparation,schedulePreparation,setPreparationEnabled,executePreparation,cancelPreparation} from "@/lib/evidence-packets/preparation";

vi.mock("@/lib/prisma",async()=>({prisma:(await import("@/test/db")).createTestClient()}));
vi.mock("@/lib/discovery/analysis",()=>({analyzePosting:vi.fn()}));
vi.mock("@/lib/discovery/sources",()=>({resolveIntake:vi.fn()}));
const url=new URL(testDatabaseUrl());
if(url.pathname!=="/v21_restart_test" || url.hostname!=="127.0.0.1")throw Error("Use the isolated restart database only.");
const db=createTestClient();
const pool=new Pool({connectionString:url.href});
afterAll(async()=>{await db.$disconnect();await pool.end();});
const phase=process.env.M6_PHASE;
const now=Date.UTC(2026,11,16);
const posting={source:"TEXT" as const,externalId:"fixture",company:"Fictional Labs",role:"Engineer",url:"https://example.org/job",jd:"Build SQL services.",complete:true,
  postingEvidence:{raw:"",kind:"unknown" as const,observedAt:new Date(now).toISOString(),date:null,earliest:null,latest:null,reposted:false}};

it("checks durable recovery in a separate process · "+phase,async()=>{
  if(phase==="seed"){
    expect(await db.discoveryPosting.count()).toBe(0);
    const old=await db.tailoringSelection.create({data:{id:"history",status:"PENDING",posting:{create:{...posting,externalId:"old",url:"https://example.org/old",occurrenceKey:"old",identityKey:"old"}},frozen:posting}});
    const resume=await db.tailoringRevision.create({data:{runId:old.id,kind:"resume",format:"latex",source:"fixture",text:"fixture",
      pdf:new Uint8Array([7,8]),preview:new Uint8Array(),verification:{},evidence:[],
      matchReport:{verified:true,problems:[],score:74,report:{method:"v5-evidence@1"}}}});
    await markTailoringSubmitted(old.id,resume.id,null,"2026-12-16");
    await db.project.create({data:{name:"Fixture",id:"project"}});
    await setPreparationEnabled(true,"fixture",db);
    await schedulePreparation(db,new Date(Date.now()+6000));
    const job=(await claimPreparation(db))!;
    await executePreparation(job,async()=>{throw Object.assign(Error("hold"),{code:"quota"});},db);
    await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,autoQueueMinimum:0});
    await enqueueScan({jd:posting.jd,url:posting.url,role:posting.role,company:posting.company});
    vi.mocked(resolveIntake).mockResolvedValue(posting);
    vi.mocked(analyzePosting).mockImplementationOnce(async()=>{
      const manager=new WorkflowManager(postgresStore(pool),()=>now);
      await manager.admit(async()=>({rateLimits:{primary:{usedPercent:90},secondary:{usedPercent:55}}}));
      throw Error("Expected reserve hold");
    });
    await executeScan((await claimScan())!);
    const held=await db.discoveryPosting.findFirstOrThrow({where:{analysisState:"HELD"}});
    await selectForTailoring([held.id]);
    const extra=await db.tailoringSelection.create({data:{id:"cancelled",posting:{create:{...posting,externalId:"cancel",url:"https://example.org/cancel",identityKey:"cancel",occurrenceKey:"cancel"}}}});
    await cancelRun(extra.id);
    expect(await db.tailoringSelection.count({where:{status:"QUEUED"}})).toBe(1);
    await pauseQueue(true);
    expect(await claimScan()).toBeNull();
    expect(await claimPreparation(db)).toBeNull();
    expect(await claimRun()).toBeNull();
    return;
  }
  expect(phase).toBe("resume");
  let clock=now+intervalMs-1;
  const managers=[1,2,3].map(()=>new WorkflowManager(postgresStore(pool),()=>clock));
  const check=vi.fn(async()=>({rateLimits:{primary:{usedPercent:89},secondary:{usedPercent:55}}}));
  expect(await managers[0].poll(check)).toMatchObject({remaining:10,nextCheck:now+intervalMs});
  expect(check).not.toHaveBeenCalled();
  expect(await claimScan()).toBeNull();
  expect(await claimPreparation(db)).toBeNull();
  clock++;
  await Promise.all(managers.map(m=>m.poll(check)));
  expect(check).toHaveBeenCalledTimes(1);
  expect(await claimRun()).toBeNull();
  await pauseQueue(false);
  const [scan,run,packet]=await Promise.all([claimScan(),claimRun(),claimPreparation(db)]);
  expect(scan).toBeTruthy();
  expect([run,packet].filter(Boolean)).toHaveLength(1);
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error("bad preview"),{code:"schema"}));
  await executeScan(scan!);
  expect(resolveIntake).not.toHaveBeenCalled();
  expect(analyzePosting).toHaveBeenCalledOnce();
  expect(await db.discoveryPosting.count({where:{analysisState:"FALLBACK"}})).toBe(1);
  expect(await db.tailoringSelection.count({where:{status:{in:["QUEUED","RUNNING"]}}})).toBe(1);
  const queued=await db.tailoringSelection.findFirstOrThrow({where:{id:{notIn:["history","cancelled"]}}});
  expect(queued.selectedPosting).toMatchObject({jd:posting.jd,url:posting.url,source:"TEXT"});
  expect(await db.tailoringSelection.findUnique({where:{id:"cancelled"}})).toMatchObject({status:"CANCELLED"});
  expect(await db.evidencePreparationCall.findFirst()).toMatchObject({status:"INTERRUPTED"});
  if(packet){
    await cancelPreparation(packet.id,db);
    await executePreparation(packet,async()=>{throw Error("cancelled");},db);
    expect(await claimRun()).toMatchObject({id:queued.id});
  }else{
    await cancelRun(queued.id);
    await claimRun(new Date(Date.now()+120000));
    expect(await claimPreparation(db)).toBeTruthy();
  }
  const history=await db.tailoringSubmission.findFirstOrThrow({include:{application:true}});
  expect(history).toMatchObject({runId:"history",score:74,application:{postingText:posting.jd}});
  expect(Array.from((await db.tailoringRevision.findUniqueOrThrow({where:{id:history.resumeRevisionId}})).pdf)).toEqual([7,8]);
});
