import { z } from "zod";
import type { Pool } from "pg";
import type { ConnectionView, TaskContext } from "../src/lib/execution/contracts";
import { ExecutionError, type RpcClient } from "./rpc";

export const selectionFields = {
  effort: z.string().regex(/^[a-z0-9_-]{1,32}$/).optional(),
  runKey: z.string().min(1).max(256).optional()
};
type Catalog = ConnectionView["models"];
const pageSchema = z.object({
  nextCursor: z.string().nullish(),
  data: z.array(z.object({
    id:z.string(), model:z.string().nullish(), displayName:z.string().nullish(), isDefault:z.boolean().optional(),
    hidden:z.boolean().optional(), defaultReasoningEffort:z.string().nullish(),
    supportedReasoningEfforts:z.array(z.object({reasoningEffort:z.string()})).optional()
  }))
});

export async function catalog(client:RpcClient):Promise<Catalog> {
  const models = new Map<string,Catalog[number]>();
  const seen = new Set<string>();
  let cursor:string|undefined;
  do {
    const page = pageSchema.parse(await client.request("model/list",{limit:100,...(cursor?{cursor}:{})}));
    for (const item of page.data) {
      const id = item.model || item.id;
      if (!item.hidden && id) models.set(id,{id,name:item.displayName || id,isDefault:item.isDefault,
        efforts:item.supportedReasoningEfforts?.map(e=>e.reasoningEffort) ?? [],
        defaultEffort:item.defaultReasoningEffort ?? undefined});
    }
    cursor = page.nextCursor || undefined;
    if (cursor && (seen.has(cursor) || seen.size>=99)) throw new ExecutionError("transport");
    if(cursor)seen.add(cursor);
  } while(cursor);
  return [...models.values()];
}

type Choice = {model:string;effort:string|null};
export function resolveChoice(models:Catalog, model?:string, effort?:string|null):Choice {
  const entry=models.find(item=>model ? item.id===model : item.isDefault);
  if(!entry || (effort && !entry.efforts?.includes(effort))) throw new ExecutionError("model-unavailable");
  return {model:entry.id,effort:effort || entry.defaultEffort || null};
}

export function modelStore(pool:Pool) {
  return {
    async pin(context:TaskContext, models:Catalog):Promise<Choice>{
      const {runKey,model,effort}=context;
      if(!runKey)return resolveChoice(models,model,effort);
      const read=async()=> (await pool.query<Choice & {requestedModel:string|null;requestedEffort:string|null}>(
        'SELECT * FROM "WorkflowModel" WHERE "runKey"=$1',[runKey])).rows[0];
      let saved=await read();
      if(!saved){
        const selected=resolveChoice(models,model,effort);
        await pool.query('INSERT INTO "WorkflowModel" ("runKey","requestedModel","requestedEffort","model","effort") VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
          [runKey,model||null,effort??null,selected.model,selected.effort]);
        saved=await read();
      }
      if(!saved || saved.requestedModel!==(model||null) || saved.requestedEffort!==(effort??null))throw new ExecutionError("model-unavailable");
      resolveChoice(models,saved.model,saved.effort);
      return {model:saved.model,effort:saved.effort};
    },
    async record(runKey:string,thread:string,turn:string,model?:string,effort?:string,metadata?:{model?:string;reasoningEffort?:string}){
      const id=crypto.randomUUID();
      await pool.query('INSERT INTO "WorkflowModelTurn" ("id","runKey","threadId","turnId","reportedModel","reportedEffort","threadModel","threadEffort") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [id,runKey,thread,turn,model??null,effort??null,metadata?.model??null,metadata?.reasoningEffort??null]);
      return id;
    },
    async completed(id:string,model?:string|null,effort?:string|null){
      await pool.query('UPDATE "WorkflowModelTurn" SET "reportedModel"=COALESCE($2,"reportedModel"),"reportedEffort"=COALESCE($3,"reportedEffort") WHERE "id"=$1',[id,model??null,effort??null]);
    }
  };
}
