import "server-only";
import type {PreparationExecutor} from "./preparation";
import {tokenConsumption} from "../tailoring/metrics";

export const executePacketCall: PreparationExecutor = async (call, signal) => {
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
