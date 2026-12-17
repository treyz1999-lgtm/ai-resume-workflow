import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { resetDatabase, type createTestClient } from "@/test/db";
import {DEFAULT_DISCOVERY_CONFIG} from "./contracts";
import type { DiscoveryAnalysis, DiscoveryInput } from "./contracts";
import { enqueueScan, retryScan } from "./store";
import { discoveryTick } from "./scheduler";
import { collectDiscovery, resolveIntake } from "./sources";
import { analyzePosting } from "./analysis";
import { selectForTailoring,saveDiscoveryConfig,stopDiscovery } from "./service";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("./sources", () => ({ collectDiscovery: vi.fn(), resolveIntake: vi.fn() }));
vi.mock("./analysis", () => ({ analyzePosting: vi.fn() }));
const prisma = () => db.client!;
const posting: DiscoveryInput = {
  source: "TEXT", externalId: "sql-role", company: "Example", role: "Analyst", url: "", jd: "SQL is required.", complete: true,
  postingEvidence: { raw: "", kind: "unknown", observedAt: "2026-11-10T10:00:00.000Z", date: null, earliest: null, latest: null, reposted: false },
};
const result: DiscoveryAnalysis = {
  extracted: { company: "Example", role: "Analyst", track: "data", location: null, arrangement: null, salaryOriginal: null, salaryMin: null,
    salaryMax: null, salaryCurrency: null, salaryPeriod: null, experienceOriginal: null, experienceBand: null, requisition: null, postingDateOriginal: null },
  requirements: [{ text: "SQL", jdQuote: "SQL is required.", importance: "core", evidence: "absent", kbQuotes: [], explanation: "No evidence." }],
  keywords: [{ keyword: "SQL", covered: false }],
};
beforeEach(async () => { vi.resetAllMocks(); await resetDatabase(prisma()); });
afterAll(() => prisma().$disconnect());
it("keeps model errors out of fallback and applies a saved replacement only on manual retry",async()=>{
  await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,model:"removed",autoQueueMinimum:0});
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error("Unavailable"),{code:"model-unavailable"})).mockResolvedValue(result);
  await enqueueScan({url:"",jd:posting.jd,company:"",role:""});
  await discoveryTick();
  const scan=await prisma().discoveryScan.findFirstOrThrow();
  expect(scan.stage).toBe("Model unavailable");
  expect(await prisma().tailoringSelection.count()).toBe(0);
  await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,model:"replacement",effort:"low"});
  await retryScan(scan.id);
  await discoveryTick();
  expect(vi.mocked(analyzePosting).mock.calls[1][2]).toMatchObject({model:"replacement",effort:"low"});
  expect(await prisma().discoveryScan.findFirst()).toMatchObject({status:"COMPLETED",kbSnapshotId:scan.kbSnapshotId});
});
it("retries a dropped worker twice without rescanning, auto-queueing or looping forever",async()=>{
  await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,autoQueueMinimum:0});
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockRejectedValue(Object.assign(Error("lost"),{code:"transport"}));
  await enqueueScan({url:"",jd:posting.jd,company:"",role:""});
  await discoveryTick();
  for(const count of [1,2]){
    const scan=await prisma().discoveryScan.findFirstOrThrow();
    expect(scan).toMatchObject({status:"QUEUED",owner:null,stage:"Waiting for connection",disconnects:count});
    expect(await discoveryTick(new Date(scan.retryAt!.getTime()-1))).toBe(false);
    expect(await discoveryTick(scan.retryAt!)).toBe(true);
  }
  expect(await prisma().discoveryScan.findFirst()).toMatchObject({status:"FAILED",retryAt:null,disconnects:2});
  expect(await prisma().tailoringSelection.count()).toBe(0);
  expect(resolveIntake).toHaveBeenCalledTimes(1);
  expect(analyzePosting).toHaveBeenCalledTimes(3);
});
it.each(["auth","context","transport","cancelled"])("does not auto-queue on %s",async code=>{
  await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,autoQueueMinimum:0});
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error(code),{code}));
  await enqueueScan({url:"",jd:posting.jd,company:"",role:""});
  await discoveryTick();
  expect(await prisma().discoveryPosting.findFirstOrThrow()).toMatchObject({analysisState:"ERROR",autoDecision:null});
  expect(await prisma().tailoringSelection.count()).toBe(0);
});
it("isolates a context overflow and still analyzes the next role",async()=>{
  vi.mocked(collectDiscovery).mockResolvedValue({postings:[posting,{...posting,externalId:"second"}],sources:[]});
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error("limit"),{code:"context"})).mockResolvedValue(result);
  await enqueueScan();
  await discoveryTick();
  expect(await prisma().discoveryPosting.count({where:{analysisState:"ANALYZED"}})).toBe(1);
  expect((await prisma().discoveryPosting.findFirstOrThrow({where:{analysisState:"ERROR"}})).analysisError).toContain("context exceeded");
});
it("does not repeat a finalized fallback after a later posting pauses",async()=>{
  vi.mocked(collectDiscovery).mockResolvedValue({postings:[posting,{...posting,externalId:"second"}],sources:[]});
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error("invalid"),{code:"schema"}))
    .mockRejectedValueOnce(Object.assign(Error("quota"),{code:"quota"})).mockResolvedValue(result);
  await enqueueScan();
  await discoveryTick();await discoveryTick();
  expect(analyzePosting).toHaveBeenCalledTimes(3);
  const scan=await prisma().discoveryScan.findFirstOrThrow();
  await retryScan(scan.id);
  await discoveryTick();
  expect(analyzePosting).toHaveBeenCalledTimes(4);
  expect(await prisma().discoveryPosting.count({where:{analysisState:"ANALYZED"}})).toBe(2);
});

it("clears obsolete derived data on failed reanalysis while retaining captured fields",async()=>{
  const original={...posting,company:"",url:"https://example.org/1"};
  vi.mocked(resolveIntake).mockResolvedValue(original);
  vi.mocked(analyzePosting).mockResolvedValueOnce(result).mockRejectedValueOnce(Object.assign(Error("malformed"),{code:"schema"}));
  const intake={url:original.url,jd:original.jd,company:"",role:original.role};
  await enqueueScan(intake);await discoveryTick();
  expect((await prisma().discoveryPosting.findFirstOrThrow()).company).toBe("Example");
  await prisma().skill.create({data:{name:"SQL"}});
  await enqueueScan(intake);await discoveryTick();
  const saved=await prisma().discoveryPosting.findFirstOrThrow();
  expect(saved).toMatchObject({company:"",role:original.role,coverage:null,extracted:null,analysisState:"FALLBACK",jd:original.jd,url:original.url});
  await selectForTailoring([saved.id]);
  expect((await prisma().tailoringSelection.findFirstOrThrow()).selectedPosting).toMatchObject({company:"",role:original.role,source:original.source,url:original.url,jd:original.jd});
});
it("queues a complete plain JD atomically when the minimum is zero",async()=>{
  await saveDiscoveryConfig({...DEFAULT_DISCOVERY_CONFIG,autoQueueMinimum:0});
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockRejectedValueOnce(Object.assign(Error("failed"),{code:"evidence"}));
  await enqueueScan({url:"",jd:posting.jd,company:"",role:""});await discoveryTick();
  expect(await prisma().tailoringSelection.findFirstOrThrow()).toMatchObject({status:"QUEUED",admissionReason:expect.stringContaining("unscored")});
  expect(await prisma().application.count()).toBe(0);
});

it("releases a held scan and resumes its unfinished posting exactly once",async()=>{
  const key="workflow-manager.subscription.v1";
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockImplementationOnce(async()=>{
    await prisma().setting.create({data:{key,value:'{"reason":"quota"}'}});
    throw Object.assign(Error("limit"),{code:"quota"});
  }).mockResolvedValue(result);
  await enqueueScan({url:"",jd:posting.jd,role:posting.role,company:posting.company});
  await discoveryTick();
  await discoveryTick();
  const held=await prisma().discoveryScan.findFirstOrThrow();
  expect(held).toMatchObject({status:"QUEUED",owner:null,leaseUntil:null,stage:"Waiting for usage reset"});
  expect(analyzePosting).toHaveBeenCalledTimes(1);
  const available=await prisma().discoveryPosting.findFirstOrThrow();
  expect(available).toMatchObject({analysisState:"HELD",coverage:null});
  await selectForTailoring([available.id]);
  expect((await prisma().tailoringSelection.findFirstOrThrow()).status).toBe("QUEUED");
  await prisma().setting.update({where:{key},data:{value:'{"reason":"ready"}'}});
  await discoveryTick();
  expect(await prisma().discoveryScan.findFirstOrThrow()).toMatchObject({status:"COMPLETED",id:held.id,kbSnapshotId:held.kbSnapshotId});
  expect(resolveIntake).toHaveBeenCalledTimes(1);
  expect(analyzePosting).toHaveBeenCalledTimes(2);
  expect(await prisma().discoveryPosting.count()).toBe(1);
});

it("stopping aborts an in-flight model request and cannot publish a late result", async () => {
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  let receivedSignal: AbortSignal | undefined;
  vi.mocked(analyzePosting).mockImplementation(async (_posting, _kb, _config, signal) => {
    receivedSignal = signal;
    entered();
    await new Promise<void>(resolve => signal!.addEventListener("abort", () => resolve(), { once: true }));
    return result;
  });
  await enqueueScan({ url: "", jd: posting.jd, role: posting.role, company: posting.company });
  const running = discoveryTick();
  await started;
  await stopDiscovery();
  await running;
  expect(receivedSignal?.aborted).toBe(true);
  expect(await prisma().discoveryScan.findFirstOrThrow()).toMatchObject({ status: "CANCELLED", owner: null });
  expect(await prisma().discoveryPosting.findFirstOrThrow()).toMatchObject({ coverage: null });
  expect(await prisma().tailoringSelection.count()).toBe(0);
});

it("recollects failed sources and finishes when a later source succeeds despite a sibling failure", async () => {
  vi.mocked(collectDiscovery)
    .mockResolvedValueOnce({ postings: [], sources: [{ source: "YC", found: 0, error: "Unavailable" }] })
    .mockResolvedValueOnce({ postings: [posting], sources: [{ source: "YC", found: 0, error: "Unavailable" }, { source: "HN", found: 1, error: null }] });
  vi.mocked(analyzePosting).mockResolvedValue(result);
  await enqueueScan();
  await discoveryTick();
  const failed = await prisma().discoveryScan.findFirstOrThrow();
  expect(failed).toMatchObject({ status: "FAILED", checkpoint: null, sourceResults: [{ source: "YC", found: 0, error: "Unavailable" }] });
  await retryScan(failed.id);
  await discoveryTick();
  expect(collectDiscovery).toHaveBeenCalledTimes(2);
  expect(await prisma().discoveryScan.findUniqueOrThrow({ where: { id: failed.id } })).toMatchObject({ status: "COMPLETED", kbSnapshotId: failed.kbSnapshotId });
  expect(await prisma().discoveryPosting.count()).toBe(1);
});

it("retries an unsuccessful analysis with the original snapshot and reuses successful coverage on later sightings", async () => {
  vi.mocked(resolveIntake).mockResolvedValue(posting);
  vi.mocked(analyzePosting).mockRejectedValueOnce(new Error("Fixture model unavailable")).mockResolvedValue(result);
  const intake = { url: "", jd: posting.jd, role: posting.role, company: posting.company };
  await enqueueScan(intake);
  await discoveryTick();
  const failed = await prisma().discoveryScan.findFirstOrThrow();
  expect(failed.status).toBe("FAILED");
  expect(await prisma().discoveryPosting.findFirstOrThrow()).toMatchObject({ sightings: 1, coverage: null, analysisError: expect.any(String) });
  await prisma().skill.create({ data: { name: "SQL" } });
  await retryScan(failed.id);
  await discoveryTick();
  expect(resolveIntake).toHaveBeenCalledTimes(1);
  expect(vi.mocked(analyzePosting).mock.calls[1][1]).toEqual(vi.mocked(analyzePosting).mock.calls[0][1]);
  expect(await prisma().discoveryPosting.findFirstOrThrow()).toMatchObject({ sightings: 1, coverage: { score: 0 }, kbSnapshotId: failed.kbSnapshotId, analysisError: null });
  await enqueueScan(intake);
  await discoveryTick();
  expect(analyzePosting).toHaveBeenCalledTimes(3);
  await enqueueScan(intake);
  await discoveryTick();
  expect(analyzePosting).toHaveBeenCalledTimes(3);
  expect(await prisma().discoveryPosting.findFirstOrThrow()).toMatchObject({ sightings: 3 });
  expect(await prisma().application.count()).toBe(0);
  expect(await prisma().document.count()).toBe(0);
  expect(await prisma().tailoringSelection.count()).toBe(0);
});

it("reapplies tightened preferences to cached findings without another model call", async () => {
  vi.mocked(collectDiscovery).mockResolvedValue({postings:[{...posting, role:"Senior Software Engineer"}],sources:[{source:"WEB",found:1,error:null}]});
  vi.mocked(analyzePosting).mockResolvedValue({...result,extracted:{...result.extracted,role:"Senior Software Engineer"}});
  await enqueueScan(); await discoveryTick();
  expect((await prisma().discoveryPosting.findFirstOrThrow()).state).toBe("NEW");
  await prisma().setting.create({data:{key:"workflow.discovery",value:JSON.stringify({roles:[],locations:[],workArrangements:[],excludedCompanies:[],minimumSalary:null,salaryCurrency:"USD",constraints:"",experienceLevel:"early-career"})}});
  await enqueueScan(); await discoveryTick();
  expect(analyzePosting).toHaveBeenCalledTimes(1);
  expect((await prisma().discoveryPosting.findFirstOrThrow()).state).toBe("DISMISSED");
});
