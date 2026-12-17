import "server-only";
import {connectionStage,loadHold,queueLabel} from "../execution/status";
import {postingLabel} from "./posting-label";
import {subscriptionHeld,waitStage,resumeStage} from "../execution/recovery";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ActionError } from "@/lib/action";
import { captureKnowledgeSnapshot } from "@/lib/knowledge";
import { DEFAULT_TAILORING_PREFERENCES, tailoringPreferencesSchema } from "@/lib/knowledge-contracts";
import { configFrom, scanLock } from "@/lib/discovery/store";
import type { FrozenInput, QueueStatus, QueueView } from "./contracts";
import { freezeFaang } from "./faang-freeze";
import {isCorrectableFitFailure} from "./recovery";
import {freezeTailoringEvidenceInTransaction,PacketPublicationUnavailableError} from "../evidence-packets/storage";
import {PACKET_GUIDANCE_DIGEST,PACKET_TAILORING_POLICY} from "./packet-tasks";
import { lockPreparationQueue } from "../evidence-packets/preparation-lock";

export const LEASE_MS = 90_000;
export const asJson = (value: unknown) => value as Prisma.InputJsonValue;
type Tx = Prisma.TransactionClient;
// Discovery and queue changes share this short lock so selection, removal,
// reordering and claiming cannot interleave. No inference occurs under lock.
const transaction = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(async tx => {
  await scanLock(tx);
  return fn(tx);
}, { timeout: 25_000 });

function conflictSummary(conflicts:{generation:number;state:string;findings:unknown;decision:unknown}[]){
  const labels:Record<string,string>={
    WAITING:"Manager waiting for capacity",RESERVED:"Manager reviewing evidence conflict",
    DECIDED:"Manager decision awaiting validation",RESOLVED:"Manager advised using only supported wording",
    REVIEW:"Manager requested human review of conflicting evidence"
  };
  // Only expose the question and validated rationale. Never copy raw worker payloads or source references.
  return conflicts.map(item=>{
    const questions=(item.findings as {findings?:unknown}|null)?.findings;
    const question=Array.isArray(questions)&&typeof questions[0]==="string"?questions[0].slice(0,250):"";
    const rationale=(item.decision as {rationale?:unknown}|null)?.rationale;
    const explanation=item.state==="RESOLVED"&&typeof rationale==="string"?rationale.slice(0,400):"";
    return ["Revision "+item.generation,labels[item.state]??"Review needed",question,explanation].filter(Boolean).join(" · ");
  }).join("\n")||null;
}

export async function loadQueue(): Promise<QueueView> {
  const [hold,settings,control, rows] = await Promise.all([
    loadHold(prisma),
    prisma.discoveryControl.findUnique({where:{id:"discovery"},select:{config:true}}),
    prisma.tailoringControl.findUnique({ where: { id: "queue" } }),
    prisma.tailoringSelection.findMany({ orderBy: { position: "asc" }, select: {
      id: true, retryAt:true,disconnects:true, kbSnapshotId:true,
      conflicts:{select:{state:true,generation:true,findings:true,decision:true},orderBy:{updatedAt:"desc"}},
      selectedPosting:true, admissionReason:true, position: true, status: true, stage: true, error: true, score: true, generation: true, matchReport:true,
      posting: { select: { company: true, role: true } }, revisions: { select: { id: true, kind: true, format: true, generation: true } },
    } }),
  ]);
  // Avoid loading entire evidence snapshots just to identify the execution provider.
  const configured=new Set(hold?(await prisma.tailoringSelection.findMany({where:{status:"QUEUED",
    frozen:{path:["provider"],equals:"configured"}},select:{id:true}})).map(row=>row.id):[]);
  const isCodex=(row:typeof rows[number])=>row.kbSnapshotId?!configured.has(row.id):configFrom(settings?.config).provider==="codex";
  return { hold:rows.some(row=>row.status==="QUEUED"&&isCodex(row))?hold:null,paused: control?.paused ?? false, rows: rows.map(row => ({ id: row.id,
    label:queueLabel(row,!!control?.paused,isCodex(row)?hold:null),retryAt:row.retryAt?.toISOString()??null,
    managerDecision:conflictSummary(row.conflicts), admissionReason:row.admissionReason, ...postingLabel(row), position: row.position,
    status: row.status as QueueStatus, stage: row.stage, error: row.error, score: row.score,
    ...((row.matchReport as {report?:{method?:string}}|null)?.report?.method===PACKET_TAILORING_POLICY ? {scoreKind:"simulated" as const} : {}),
    documents: row.status === "PENDING" ? row.revisions.filter(doc => doc.generation === row.generation) : [] })) };
}
export async function pauseQueue(paused: boolean) {
  await transaction(tx => tx.tailoringControl.upsert({ where: { id: "queue" }, create: { paused }, update: { paused } }));
}
export async function moveRun(id: string, direction: -1 | 1) {
  await transaction(async tx => {
    const row = await tx.tailoringSelection.findFirst({ where: { id, status: "QUEUED" } });
    if (!row) throw new ActionError("Only waiting roles can be reordered.");
    const neighbor = await tx.tailoringSelection.findFirst({ where: { status: "QUEUED", position: direction < 0 ? { lt: row.position } : { gt: row.position } }, orderBy: { position: direction < 0 ? "desc" : "asc" } });
    if (!neighbor) return;
    await tx.tailoringSelection.update({ where: { id }, data: { position: -1 } });
    await tx.tailoringSelection.update({ where: { id: neighbor.id }, data: { position: row.position } });
    await tx.tailoringSelection.update({ where: { id }, data: { position: neighbor.position } });
  });
}
export async function removeRun(id: string) {
  const count = await transaction(tx => removeWaiting(tx, { id }));
  if (!count) throw new ActionError("This role is no longer waiting.");
}
/** Called under the queue/discovery lock by every deselection entry point. */
export async function removeWaiting(tx: Tx, filter: Prisma.TailoringSelectionWhereInput) {
  const where = { ...filter, status: "QUEUED" };
  const fresh = await tx.tailoringSelection.deleteMany({ where: {
    ...where, generation: 1, kbSnapshotId: null, revisions: { none: {} }, submission: { is: null },
  } });
  const retained = await tx.tailoringSelection.updateMany({ where, data: { status: "CANCELLED", stage: "Cancelled" } });
  return fresh.count + retained.count;
}
export async function cancelRun(id: string) {
  await transaction(async tx => {
    const queued = await tx.tailoringSelection.updateMany({ where: { id, status: "QUEUED" }, data: { status: "CANCELLED", stage: "Cancelled" } });
    if (queued.count) return;
    const active = await tx.tailoringSelection.updateMany({ where: { id, status: "RUNNING" }, data: { cancelRequested: true, stage: "Cancelling" } });
    if (!active.count) throw new ActionError("Only waiting or running preparations can be cancelled.");
  });
}
export async function retryRun(id: string) {
  await transaction(async tx => {
    const row = await tx.tailoringSelection.findFirst({ where: { id, status: { in: ["FAILED", "CANCELLED"] } } });
    if (!row) throw new ActionError("Only failed or cancelled preparations can be retried.");
    const restartPlan = row.stage === "Update project library" || row.stage === "Build context matrix" || row.stage === "Publish portfolio packets";
    const rewrite = row.stage === "Verification failed" || row.stage === "Revise document";
    const data: Prisma.TailoringSelectionUpdateInput = { status: "QUEUED", retryAt:null,disconnects:0,stage: "Waiting to retry", owner: null, leaseUntil: null, error: null, cancelRequested: false };
    if(row.stage==="Model unavailable" && row.frozen){
      const config=configFrom((await tx.discoveryControl.findUnique({where:{id:"discovery"}}))?.config);
      if(config.provider!=="codex")throw new ActionError("Reconnect Codex to retry this subscription run.");
      const frozen=row.frozen as unknown as FrozenInput;
      data.frozen=asJson({...frozen,model:config.tailoring?.model??config.model,effort:config.tailoring?.effort,
        bookkeeper:config.bookkeeper,modelRevision:randomUUID()});
    }
    if (restartPlan || rewrite) {
      const prior = Array.isArray(row.history) ? row.history : [];
      const isV6=(row.frozen as {options?:{mode?:string}}|null)?.options?.mode==="faang";
      const resume=rewrite&&isV6?await tx.tailoringRevision.findFirst({where:{runId:row.id,generation:row.generation,kind:"resume"},select:{text:true,verification:true}}):null;
      const renderFeedback=resume?{text:resume.text,verification:resume.verification}:rewrite&&isV6&&row.error&&isCorrectableFitFailure(new Error(row.error))?{text:"",verification:{fitFailure:row.error}}:undefined;
      data.history = asJson([...prior, { generation: row.generation, kbSnapshotId: row.kbSnapshotId, frozen: row.frozen, plan: row.plan, content: row.content, reason: row.error, report: row.matchReport,...(renderFeedback?{renderFeedback}:{}) }]);
      data.generation = { increment: 1 };
      data.content = Prisma.DbNull;
      const previousReport=row.matchReport as {workflowMetrics?:unknown}|null;
      // Reports are archived below, but cumulative usage must survive retries.
      data.matchReport = previousReport?.workflowMetrics ? asJson({workflowMetrics:previousReport.workflowMetrics}) : Prisma.DbNull;
      if (restartPlan) {
        data.kbSnapshotId = null;
        data.frozen = Prisma.DbNull;
        data.plan = Prisma.DbNull;
      }
    }
    await tx.tailoringSelection.update({ where: { id }, data });
  });
}
export async function claimRun(now = new Date()) {
  return transaction(async tx => {
    await lockPreparationQueue(tx);
    const stale = { status: "RUNNING", leaseUntil: { lte: now } };
    await tx.tailoringSelection.updateMany({ where: { ...stale, cancelRequested: true }, data: { status: "CANCELLED", stage: "Cancelled", owner: null, leaseUntil: null } });
    await tx.tailoringSelection.updateMany({ where: stale, data: { status: "QUEUED", stage: "Recovering preparation", owner: null, leaseUntil: null } });
    if ((await tx.tailoringControl.findUnique({ where: { id: "queue" } }))?.paused) return null;
    if (await tx.tailoringSelection.count({ where: { status: "RUNNING" } })) return null;
    if (await tx.evidencePreparationJob.count({where:{status:"RUNNING",leaseUntil:{gt:now}}})) return null;
    const row = await tx.tailoringSelection.findFirst({ where: { status: "QUEUED",stage:{in:[waitStage,resumeStage,connectionStage]} }, orderBy: { position: "asc" }, include: { posting: true } })
      ?? await tx.tailoringSelection.findFirst({ where: { status: "QUEUED" }, orderBy: { position: "asc" }, include: { posting: true } });
    if (!row || (row.retryAt && row.retryAt>now) || (row.startAfter && row.startAfter>now)) return null;
    const config = configFrom((await tx.discoveryControl.findUnique({ where: { id: "discovery" } }))?.config);
    const provider = (row.frozen as {provider?:string}|null)?.provider ?? config.provider;
    if (provider==="codex" && await subscriptionHeld(tx)) return null;
    const owner = randomUUID();
    const state = { status: "RUNNING", retryAt:null,stage: [waitStage,resumeStage,connectionStage].includes(row.stage)?"Resuming":"Preparing", owner, leaseUntil: new Date(now.getTime() + LEASE_MS) };
    if (row.kbSnapshotId && row.frozen) return tx.tailoringSelection.update({ where: { id: row.id }, data: state });
    const preference = await tx.setting.findUnique({ where: { key: "workflow.tailoring" } });
    let options = DEFAULT_TAILORING_PREFERENCES;
    if (preference) {
      try { options = tailoringPreferencesSchema.safeParse(JSON.parse(preference.value)).data ?? options; } catch { /* Same default as the Knowledge editor for malformed legacy settings. */ }
    }
    const selected=(row.selectedPosting??row.posting) as Pick<typeof row.posting,"jd"|"role"|"company"|"url"|"source"|"extracted">;
    const frozen: Omit<FrozenInput,"kb"> = { jd:selected.jd,role:selected.role,company:selected.company,url:selected.url,source:selected.source,extracted:selected.extracted, preparedAt: now.toISOString(), provider: config.provider, model: config.tailoring?.model ?? config.model, effort:config.tailoring?.effort, bookkeeper:config.bookkeeper, options };
    if(options.mode==="faang"&&options.track==="swe"&&process.env.DOSSIER_PACKET_TAILORING==="1") {
      let packetEvidence;
      try{packetEvidence=await freezeTailoringEvidenceInTransaction("swe",tx);}
      catch(error){
        if(!(error instanceof PacketPublicationUnavailableError))throw error;
        await tx.tailoringSelection.update({where:{id:row.id},data:{status:"FAILED",stage:"Publish portfolio packets",error:error.message}});
        return null;
      }
      frozen.packetEvidence=packetEvidence;
      frozen.packetPolicy={version:PACKET_TAILORING_POLICY,guidanceDigest:PACKET_GUIDANCE_DIGEST,evidenceScope:"shortlist-and-roles"};
      frozen.educationLayout="v5-graduation-year";
      return tx.tailoringSelection.update({where:{id:row.id},
        data:{...state,frozen:asJson(frozen),kbSnapshotId:packetEvidence.profileSnapshotId}});
    }
    const snapshot = await captureKnowledgeSnapshot(tx);
    if (options.mode === "faang") {
      frozen.faang = await freezeFaang(tx, snapshot);
      frozen.educationLayout = "v5-graduation-year";
    }
    return tx.tailoringSelection.update({ where: { id: row.id }, data: { ...state, frozen: asJson(frozen), kbSnapshotId: snapshot.id } });
  });
}
export async function ownedWrite<T>(id: string, owner: string, fn: (tx: Tx) => Promise<T>) {
  return transaction(async tx => {
    const row = await tx.tailoringSelection.findFirst({ where: { id, status: "RUNNING", owner, leaseUntil: { gt: new Date() }, cancelRequested: false }, select: { id: true } });
    if (!row) throw new Error("The preparation was cancelled or its lease expired.");
    return fn(tx);
  });
}
