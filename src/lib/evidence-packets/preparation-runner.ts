import "server-only";
import {claimPreparation, executePreparation, publishPreparedIfComplete, schedulePreparation, type PreparationExecutor} from "./preparation";
import {tokenConsumption} from "../tailoring/metrics";

const execute: PreparationExecutor = async (call, signal) => {
  const response = await fetch((process.env.WORKER_URL ?? "http://worker:4310").replace(/\/$/, "") + "/evidence/prepare", {
    method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(240_000)]),
    headers: {"content-type": "application/json", "x-worker-token": process.env.DOSSIER_SECRET ?? ""},
    body: JSON.stringify(call),
  });
  const result = await response.json();
  const tokens = tokenConsumption(result.tokens);
  if (!response.ok) throw Object.assign(Error("Preparation worker failed."), {code: result.code, tokens});
  return {structured: result.structured, tokens};
};

const runtime = globalThis as typeof globalThis & {evidencePreparationTimer?: ReturnType<typeof setInterval>};
export function startEvidencePreparation() {
  if (runtime.evidencePreparationTimer) return;
  let busy = false;
  runtime.evidencePreparationTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await schedulePreparation();
      const job = await claimPreparation();
      if (job) await executePreparation(job, execute);
      await publishPreparedIfComplete();
    } catch {
      console.error("[evidence preparation] Queue check failed.");
    } finally {
      busy = false;
    }
  }, 5000);
  runtime.evidencePreparationTimer.unref();
}
