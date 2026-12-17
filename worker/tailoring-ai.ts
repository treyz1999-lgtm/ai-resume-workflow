import { selectionFields } from "./models";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { CodexAdapter } from "./codex";
import { ExecutionError } from "./rpc";
import { schemaFor, taskPrompt, type Task } from "../src/lib/tailoring/tasks";
import {
  packetGuidanceFor, packetSchemaFor, type PacketTask,
} from "../src/lib/tailoring/packet-tasks";

const adapter = new CodexAdapter(undefined,undefined,180000,value=>value);
const faangAdapter = new CodexAdapter(undefined,undefined,180000,value=>value,false,128_000);
const bodySchema=z.object({...selectionFields,model:z.string().max(160),data:z.record(z.string(),z.unknown()),mode:z.enum(["v5","faang","faang-packets"]).default("v5"),executionId:z.uuid().optional()}).strict();
const runtimeSchema = z.object({
  runKey: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/),
  sourceKey: z.string().min(1).max(256),
  role: z.enum(["planner", "editor", "reviewer", "bookkeeper", "bookkeeper-reviewer"]),
}).strict();
const checkpointSchema = runtimeSchema.extend({
  model: z.string().max(160), threadId: z.string().min(1).max(256),
  turnId: z.string().max(256).optional(), updatedAt: z.string(),
}).strict();
/** App run identity, not applicant text, chooses the checkpoint location. */
export async function loadAgentCheckpoint(task: Task|PacketTask, data: Record<string, unknown>, model: string) {
  const runtime = runtimeSchema.parse(data._runtime);
  const expected = task === "edit" ? "editor" : task === "review" ? "reviewer" :
    task === "clarify" ? "bookkeeper" : task === "clarify-review" ? "bookkeeper-reviewer" : "planner";
  if (runtime.role !== expected) throw new Error("The runtime agent role does not match the task.");
  const directory = join(process.env.EXECUTION_ROOT ?? "/work", "tailoring-agents", createHash("sha256").update(runtime.runKey).digest("hex"));
  const path = join(directory, runtime.role + ".json");
  let checkpoint: z.infer<typeof checkpointSchema> | undefined;
  try {
    checkpoint = checkpointSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (checkpoint && (checkpoint.runKey !== runtime.runKey || checkpoint.role !== runtime.role || checkpoint.sourceKey !== runtime.sourceKey || checkpoint.model !== model)) {
    throw new Error("The runtime agent checkpoint does not match the frozen run.");
  }
  const save = async (threadId: string, turnId?: string) => {
    if (checkpoint && checkpoint.threadId !== threadId) throw new Error("The runtime agent thread changed unexpectedly.");
    const next = checkpointSchema.parse({ ...runtime, model, threadId, ...(turnId || checkpoint?.turnId ? { turnId: turnId ?? checkpoint?.turnId } : {}), updatedAt: new Date().toISOString() });
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = path + "." + randomUUID() + ".tmp";
    await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
    await rename(temporary, path);
    checkpoint = next;
  };
  return { runtime, checkpoint, save };
}
export async function handleTailoringAI(request:IncomingMessage,response:ServerResponse):Promise<boolean>{
  const match=/^\/tailoring\/ai\/(plan|compose|edit|review|space|clarify|clarify-review)$/.exec(request.url??"");
  if(!match||request.method!=="POST")return false;
  const task=match[1] as Task|PacketTask;
  const send=(status:number,value:unknown)=>{response.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});response.end(JSON.stringify(value));};
  const controller=new AbortController();
  let failureStage="request";
  const abort=()=>{if(!response.writableEnded)controller.abort();};
  response.on("close",abort);
  try{
    const chunks:Buffer[]=[];let bytes=0;
    for await(const chunk of request){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>8*1024*1024){send(413,{code:"context"});return true;}chunks.push(b);}
    const {data,model,mode,executionId,effort,runKey}=bodySchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    const clarification=task==="clarify"||task==="clarify-review";
    if(clarification&&mode!=="faang-packets")throw Error("Bookkeeper tasks require packet tailoring.");
    if (mode === "v5" && (task === "compose" || task === "space")) throw new Error("This task is V6-only.");
    const packetTask = mode === "faang-packets" && task !== "space" ? task : null;
    const packetInstructions = packetGuidanceFor(data.policy,data.guidanceDigest);
    if(mode==="faang-packets"&&(!packetTask||!packetInstructions||"kb" in data||"faang" in data)) {
      throw Error("Invalid packet tailoring task payload.");
    }
    failureStage="checkpoint";
    const agent = mode !== "v5" ? await loadAgentCheckpoint(task, data, model) : null;
    const resumed = Boolean(agent?.checkpoint);
    const skillIds=mode==="faang"&&(task==="compose"||task==="edit")?z.object({skills:z.array(z.object({id:z.string().min(1)}))}).parse(data.kb).skills.map(skill=>skill.id):undefined;
    const taskSchema = packetTask ? packetSchemaFor(packetTask,data.guidanceDigest) : schemaFor(task as Task,mode==="v5"?"v5":"faang",skillIds);
    const prompt=packetTask && packetInstructions
      ? packetInstructions[packetTask]+"\n\n"+JSON.stringify(Object.fromEntries(Object.entries(data).filter(([key])=>key!=="_runtime")))
      : taskPrompt(task as Task,data,mode==="v5"?"v5":"faang");
    failureStage="execution";
    const result=await (mode !== "v5" ? faangAdapter : adapter).execute({id:executionId??randomUUID(),effort,runKey,prompt,model:model||undefined,...(agent?.checkpoint ? { threadId: agent.checkpoint.threadId } : {}),outputSchema:z.toJSONSchema(taskSchema)},controller.signal,async event=>{
      if (agent && event.type === "checkpoint" && event.threadId) await agent.save(event.threadId, event.turnId);
    });
    if (agent && result.threadId) {
      await agent.save(result.threadId, result.turnId);
      response.setHeader("x-tailoring-agent-thread", JSON.stringify({role:agent.runtime.role,threadId:result.threadId,turnId:result.turnId,resumed}));
    }
    if (result.tokenConsumption) response.setHeader("x-tailoring-token-consumption", JSON.stringify(result.tokenConsumption));
    send(200,taskSchema.parse(result.structured));
  } catch(error){
    if (error instanceof ExecutionError && error.tokenConsumption) response.setHeader("x-tailoring-token-consumption", JSON.stringify(error.tokenConsumption));
    console.error("[tailoring] Stage failed:", task, failureStage, error instanceof ExecutionError ? error.code : "invalid-result");
    send(503,{code:error instanceof ExecutionError?error.code:"invalid-result"});
  }
  finally{response.off("close",abort);}
  return true;
}
