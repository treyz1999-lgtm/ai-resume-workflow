import type { Pool } from "pg";
import { z } from "zod";
import { executionError, ExecutionError } from "./rpc";
import { semanticGate } from "./semantic-gate";

export const intervalMs = 15 * 60_000;
import {quotaKey} from "../src/lib/execution/recovery";
export {quotaKey};
const windowSchema = z.object({
  usedPercent: z.number().min(0).max(100),
  resetsAt: z.number().int().nonnegative().nullish(),
  windowDurationMins: z.number().positive().nullish(),
});
const limitsSchema = z.object({primary: windowSchema.nullish(), secondary: windowSchema.nullish()});
const responseSchema = z.object({
  rateLimits: limitsSchema.nullish(),
  rateLimitsByLimitId: z.record(z.string(), z.unknown()).nullish(),
});
const names = ["primary","secondary"] as const;
const statusSchema = z.object({
  reason: z.enum(["ready","reserve","quota","unknown","auth"]),
  remaining: z.number().min(0).max(100).nullable(),
  window: z.enum(names).nullable(),
  required: z.array(z.enum(names)),
  resetAt: z.number().nullable(),
  checkedAt: z.number(),
  nextCheck: z.number().nullable(),
  display: z.array(z.object({name:z.string(),usedPercent:z.number(),windowMinutes:z.number(),resetsAt:z.number().nullable()})).default([]),
});
export type UsageStatus = z.infer<typeof statusSchema>;
type Read = () => Promise<unknown>;
type Change = (previous: UsageStatus | null) => Promise<UsageStatus | null>;
export type Store = (change: Change) => Promise<UsageStatus | null>;

// One subscription per installation. Serialize only metadata checks, never model turns.
export function postgresStore(pool: Pool): Store {
  return async change => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [quotaKey]);
      const {rows} = await client.query('SELECT value FROM "Setting" WHERE key=$1', [quotaKey]);
      const previous = rows.length ? statusSchema.parse(JSON.parse(rows[0].value)) : null;
      const next = await change(previous);
      if (next && next !== previous) {
        await client.query(`INSERT INTO "Setting" (key,value,"updatedAt") VALUES ($1,$2,NOW())
          ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,"updatedAt"=NOW()`, [quotaKey, JSON.stringify(next)]);
      }
      await client.query("COMMIT");
      return next;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  };
}

function hold(reason: "auth"|"unknown"|"quota", now: number, previous: UsageStatus|null): UsageStatus {
  return {reason, display:[], remaining:null, window:previous?.window ?? null, required:previous?.required ?? [],
    resetAt:previous?.reason === "ready" ? null : previous?.resetAt ?? null, checkedAt:now, nextCheck:now+intervalMs};
}

export function assessUsage(raw: unknown, now: number, previous: UsageStatus|null): UsageStatus {
  const response = responseSchema.safeParse(raw);
  const unknown = hold("unknown", now, previous);
  if (!response.success) return unknown;
  // Only the shared Codex subscription applies. Do not gate on unrelated product pools.
  const keyed = limitsSchema.nullish().safeParse(response.data.rateLimitsByLimitId?.codex);
  if (!keyed.success) return unknown;
  const windows = [response.data.rateLimits, keyed.data].flatMap(limit =>
    names.flatMap(name => limit?.[name] ? [{name,...limit[name]}] : []));
  const required = Array.from(new Set([...(previous?.required ?? []), ...windows.map(w=>w.name)]));
  const worst = windows.sort((a,b)=>b.usedPercent-a.usedPercent)[0];
  if (!worst || (worst.usedPercent < 90 && required.some(name=>!windows.some(w=>w.name===name)))) {
    return {...unknown, required};
  }
  const reserve = worst.usedPercent >= 90;
  const display = names.flatMap(name=>{
    const w=windows.find(item=>item.name===name);
    return w?.windowDurationMins ? [{name:"Codex "+name,usedPercent:w.usedPercent,
      windowMinutes:w.windowDurationMins,resetsAt:w.resetsAt ?? null}] : [];
  });
  return {reason:reserve ? "reserve":"ready", remaining:100-worst.usedPercent, window:worst.name,
    resetAt:worst.resetsAt == null ? null : worst.resetsAt * 1000, required, display,
    checkedAt:now, nextCheck:reserve ? now+intervalMs : null};
}

export class WorkflowManager {
  constructor(private store:Store, private now:()=>number = Date.now) {}

  async dispatch<T>(signal:AbortSignal, work:()=>Promise<T>) {
    const release = await semanticGate.acquire(signal);
    try {
      signal.throwIfAborted();
      return await work();
    } finally { release(); }
  }

  async check(read:Read, timer=false) {
    return this.store(async previous => {
      if (timer && (!previous || previous.reason==="ready")) return previous;
      if (previous?.nextCheck != null && previous.nextCheck > this.now() &&
          (timer || previous.reason !== "auth")) return previous;
      try { return assessUsage(await read(), this.now(), previous); }
      catch (error) {
        const {code} = executionError(error);
        return hold(code==="auth" || code==="quota" ? code : "unknown",this.now(),previous);
      }
    });
  }

  async admit(read:Read) {
    const status = await this.check(read,false);
    if (status?.reason==="ready") return;
    if (status?.reason==="auth") throw new ExecutionError("auth");
    if (status?.reason==="reserve" || status?.reason==="quota") throw new ExecutionError("quota");
    throw new ExecutionError("usage-unavailable");
  }

  async providerStop() {
    await this.store(async previous=>hold("quota",this.now(),previous));
  }

  async signedOut() {
    // Forget the old plan's window set. Preserve any quota deadline and require a fresh read.
    await this.store(async previous=>{
      if (!previous) return null;
      if (previous.reason==="quota" || previous.reason==="reserve") {
        return {...hold("quota",this.now(),null), nextCheck:previous.nextCheck};
      }
      return hold("auth",this.now(),null);
    });
  }

  async poll(read:Read) { return this.check(read,true); }
}
