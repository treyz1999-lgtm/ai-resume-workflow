import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexAdapter } from "../../../worker/codex";
import type { Notification, RpcClient } from "../../../worker/rpc";
import { ExecutionError } from "../../../worker/rpc";
import { DIAGNOSTIC_PROMPT, type ExecutionProgress } from "./contracts";

class FakeRpc implements RpcClient {
  listeners = new Set<(event: Notification) => void>();
  disconnects = new Set<() => void>();
  calls: { method: string; params: Record<string, unknown> }[] = [];
  account: unknown = { type: "chatgpt", planType: "plus" };
  limits: unknown = { rateLimits: { primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 1234 } } };
  failure?: unknown;
  turn: (client: FakeRpc) => Promise<unknown> = async client => {
    queueMicrotask(() => { client.delta('{"status":"ok","message":"Aurora received"}'); client.complete("completed"); });
    return { turn: { id: "turn-1", status: "inProgress" } };
  };
  async request<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ method, params });
    if (this.failure) throw this.failure;
    switch (method) {
      case "account/read": return { account: this.account } as T;
      case "model/list": return { data: [{ id: "choice", model: "available-model", displayName: "Available model", isDefault: true }] } as T;
      case "account/rateLimits/read": return this.limits as T;
      case "account/login/start": return { type: "chatgptDeviceCode", loginId: "login-1", verificationUrl: "https://auth.openai.com/codex/device", userCode: "TEST-ONLY" } as T;
      case "thread/start": case "thread/resume": return { thread: { id: "thread-1" } } as T;
      case "turn/start": return await this.turn(this) as T;
      default: return {} as T;
    }
  }
  notify(method: string) { this.calls.push({ method, params: {} }); }
  subscribe(listener: (event: Notification) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  onDisconnect(listener: () => void) { this.disconnects.add(listener); return () => { this.disconnects.delete(listener); }; }
  close() { for (const listener of this.disconnects) listener(); }
  event(method: string, params: Record<string, unknown>) { for (const listener of this.listeners) listener({ method, params }); }
  delta(delta: string) { this.event("item/agentMessage/delta", { threadId: "thread-1", turnId: "turn-1", delta }); }
  complete(status: string, error?: unknown) { this.event("turn/completed", { threadId: "thread-1", turn: { id: "turn-1", status, error } }); }
}
const roots: string[] = [];
const adapters: CodexAdapter[] = [];
async function fixture(timeout?: number) {
  const root = await mkdtemp(join(tmpdir(), "execution-fixture-")); roots.push(root);
  const rpc = new FakeRpc(); const adapter = new CodexAdapter(() => rpc, root, timeout); adapters.push(adapter);
  return { rpc, adapter };
}
afterEach(async () => { adapters.splice(0).forEach(adapter => adapter.close()); await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
const task = { id: "test-run", prompt: DIAGNOSTIC_PROMPT };

describe("subscription adapter", () => {
  it("reads every page and validates the effort before starting a turn",async()=>{
    const {adapter,rpc}=await fixture();
    const original=rpc.request.bind(rpc);
    rpc.request=async<T,>(method:string,params:Record<string,unknown>={})=>{
      if(method!=="model/list")return original<T>(method,params);
      return (params.cursor?{data:[{id:"second",supportedReasoningEfforts:[{reasoningEffort:"high"}]}]}:
        {nextCursor:"page2",data:[{id:"first",isDefault:true},{id:"hidden",hidden:true}]}) as T;
    };
    expect((await adapter.connection()).models.map(item=>item.id)).toEqual(["first","second"]);
    const run=(model:string,effort:string)=>adapter.execute({...task,model,effort},new AbortController().signal,()=>{});
    await expect(run("missing","high")).rejects.toMatchObject({code:"model-unavailable"});
    await expect(run("second","low")).rejects.toMatchObject({code:"model-unavailable"});
    expect(rpc.calls.some(c=>c.method==="thread/start")).toBe(false);
    await run("second","high");
    expect(rpc.calls.find(c=>c.method==="turn/start")?.params).toMatchObject({model:"second",effort:"high"});
    rpc.turn=async()=>({turn:{id:"turn-1",status:"completed",model:"other"}});
    await expect(run("second","high")).rejects.toMatchObject({code:"model-unavailable"});
  });
  it("checks every turn and shares a reserve hold with settings refreshes", async () => {
    const { adapter, rpc } = await fixture();
    const run = () => adapter.execute(task,new AbortController().signal,()=>{});
    await run();
    rpc.limits = {rateLimits:{primary:{usedPercent:90,windowDurationMins:300}}};
    await expect(run()).rejects.toMatchObject({code:"quota"});
    await expect(run()).rejects.toMatchObject({code:"quota"});
    expect((await adapter.connection()).limits[0].usedPercent).toBe(90);
    expect(rpc.calls.filter(c=>c.method==="account/rateLimits/read")).toHaveLength(2);
    expect(rpc.calls.filter(c=>c.method==="turn/start")).toHaveLength(1);
  });
  it("retains a provider hold even with HTTP-like digits in the reset timestamp",async()=>{
    const {adapter,rpc}=await fixture();
    rpc.turn=async()=>({turn:{id:"turn-1",status:"failed",error:{message:"usage limit reached",resetsAt:1701401000}}});
    for (let i=0;i<2;i++) await expect(adapter.execute(task,new AbortController().signal,()=>{})).rejects.toMatchObject({code:"quota"});
    expect(rpc.calls.filter(c=>c.method==="turn/start")).toHaveLength(1);
  });
  it("preserves already reported usage on invalid structured output", async () => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async client => {
      queueMicrotask(() => {
        client.event("thread/tokenUsage/updated", { threadId: "thread-1", turnId: "turn-1", tokenUsage: { last: { inputTokens: 10, outputTokens: 5, cachedInputTokens: 0, reasoningOutputTokens: 0, totalTokens: 15 } } });
        client.delta("invalid JSON"); client.complete("completed");
      }); return { turn: { id: "turn-1", status: "inProgress" } };
    };
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "invalid-result", tokenConsumption: { totalTokens: 15 } });
  });
  it("retains reported last-turn token consumption without substituting cumulative thread totals", async () => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async client => {
      queueMicrotask(() => {
        client.event("thread/tokenUsage/updated", { threadId: "thread-1", turnId: "turn-1", tokenUsage: {
          last: { inputTokens: 120, outputTokens: 30, cachedInputTokens: 40, reasoningOutputTokens: 10, totalTokens: 150 },
          total: { inputTokens: 9999, outputTokens: 9999, cachedInputTokens: 0, reasoningOutputTokens: 0, totalTokens: 19998 },
        } });
        const unrelatedUsage = { last: { inputTokens: 10, outputTokens: 5, cachedInputTokens: 0, reasoningOutputTokens: 0, totalTokens: 15 } };
        client.event("thread/tokenUsage/updated", { threadId: "thread-1", turnId: "previous-turn", tokenUsage: unrelatedUsage });
        client.event("thread/tokenUsage/updated", { threadId: "thread-1", tokenUsage: unrelatedUsage });
        client.delta('{"status":"ok","message":"Usage fixture"}'); client.complete("completed");
      });
      return { turn: { id: "turn-1", status: "inProgress" } };
    };
    expect((await adapter.execute(task, new AbortController().signal, () => {})).tokenConsumption).toEqual({ inputTokens: 120, outputTokens: 30, cachedInputTokens: 40, reasoningOutputTokens: 10, totalTokens: 150 });
  });
  it("handshakes once, exposes models/limits without email, and uses device login", async () => {
    const { adapter, rpc } = await fixture();
    const view = await adapter.connection();
    expect(view).toMatchObject({ connected: true, authType: "chatgpt", plan: "plus", models: [{ id: "available-model" }], limits: [{ usedPercent: 12 }] });
    expect(await adapter.login()).toMatchObject({ loginId: "login-1", userCode: "TEST-ONLY" });
    await adapter.cancelLogin("login-1");
    expect(rpc.calls.filter(call => call.method === "initialize")).toHaveLength(1);
    expect(rpc.calls.find(call => call.method === "account/login/start")?.params).toEqual({ type: "chatgptDeviceCode" });
    expect(rpc.calls.find(call => call.method === "account/login/cancel")?.params).toEqual({ loginId: "login-1" });
    await adapter.logout();
    expect(rpc.calls.some(call => call.method === "account/logout")).toBe(true);
  });
  it("rejects API-authenticated accounts without starting a task or billing fallback", async () => {
    const { adapter, rpc } = await fixture(); rpc.account = { type: "apiKey" };
    expect((await adapter.connection()).connected).toBe(false);
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "auth" });
    expect(rpc.calls.some(call => call.method === "thread/start")).toBe(false);
  });
  it("handles events arriving before the turn RPC resolves and records checkpoints", async () => {
    const { adapter, rpc } = await fixture(); const progress: ExecutionProgress[] = [];
    const result = await adapter.execute(task, new AbortController().signal, event => { progress.push(event); });
    expect(result.structured).toEqual({ status: "ok", message: "Aurora received" });
    expect(progress).toContainEqual({ type: "checkpoint", threadId: "thread-1" });
    expect(progress).toContainEqual({ type: "checkpoint", threadId: "thread-1", turnId: "turn-1" });
    expect(progress.some(event => event.type === "delta")).toBe(true);
    expect(rpc.calls.find(call => call.method === "turn/start")?.params).toMatchObject({ approvalPolicy: "never", sandboxPolicy: { type: "readOnly", networkAccess: false } });
    expect(rpc.listeners.size).toBe(0);
  });
  it("resumes the stored thread and validates completed output", async () => {
    const { adapter, rpc } = await fixture();
    await adapter.execute({ ...task, threadId: "thread-1" }, new AbortController().signal, () => {});
    expect(rpc.calls.some(call => call.method === "thread/resume")).toBe(true);
    expect(rpc.calls.some(call => call.method === "thread/start")).toBe(false);
    rpc.turn = async client => { queueMicrotask(() => { client.delta('{"status":"wrong"}'); client.complete("completed"); }); return { turn: { id: "turn-1", status: "inProgress" } }; };
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "invalid-result" });
  });
  it("uses the final message item rather than combining commentary into JSON", async () => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async client => {
      queueMicrotask(() => {
        client.delta("Checking the fictional project.");
        client.event("item/completed", { threadId: "thread-1", turnId: "turn-1", item: { type: "agentMessage", text: '{"status":"ok","message":"Aurora received"}' } });
        client.complete("completed");
      });
      return { turn: { id: "turn-1", status: "inProgress" } };
    };
    expect((await adapter.execute(task, new AbortController().signal, () => {})).structured).toMatchObject({ status: "ok" });
  });
  it("resumes without hydrating large history and reuses an already loaded role thread", async () => {
    const {adapter,rpc}=await fixture();
    const resumed={...task,threadId:"thread-1"};
    await adapter.execute(resumed,new AbortController().signal,()=>{});
    await adapter.execute(resumed,new AbortController().signal,()=>{});
    const resumes=rpc.calls.filter(call=>call.method==="thread/resume");
    expect(resumes).toHaveLength(1);
    expect(resumes[0].params).toMatchObject({threadId:"thread-1",excludeTurns:true});
    expect(rpc.calls.filter(call=>call.method==="turn/start")).toHaveLength(2);
  });
  it("waits for durable thread checkpoint before beginning inference", async () => {
    const { adapter, rpc } = await fixture();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const progress = vi.fn(async (event: ExecutionProgress) => {
      if (event.type === "checkpoint" && !event.turnId) await gate;
    });
    const run = adapter.execute(task, new AbortController().signal, progress);
    await vi.waitFor(() => expect(progress).toHaveBeenCalledWith({ type: "checkpoint", threadId: "thread-1" }));
    expect(rpc.calls.some(call => call.method === "turn/start")).toBe(false);
    release(); await run;
    expect(rpc.calls.some(call => call.method === "turn/start")).toBe(true);
  });
  it.each([["quota exceeded", "quota"], ["401 expired token", "auth"], ["context window limit reached", "context"], ["context_length_exceeded", "context"], ["unknown provider detail with secret", "provider"],["socket disconnected","transport"]])("classifies %s without exposing provider details", async (message, code) => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async client => { queueMicrotask(() => client.complete("failed", { message })); return { turn: { id: "turn-1", status: "inProgress" } }; };
    const error = await adapter.execute(task, new AbortController().signal, () => {}).catch(error => error);
    expect(error).toMatchObject({ code }); expect(error.message).not.toContain("secret");
  });
  it("does not start inference when the durable thread checkpoint fails", async () => {
    const { adapter, rpc } = await fixture();
    await expect(adapter.execute(task, new AbortController().signal, async event => {
      if (event.type === "checkpoint") throw new Error("storage unavailable");
    })).rejects.toMatchObject({ code: "provider" });
    expect(rpc.calls.some(call => call.method === "turn/start")).toBe(false);
  });
  it.each([undefined, { id: "turn-1", status: "completed", items: {} }])("rejects malformed completed turns safely", async turn => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async client => {
      queueMicrotask(() => client.event("turn/completed", { threadId: "thread-1", turn }));
      return { turn: { id: "turn-1", status: "inProgress" } };
    };
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "invalid-result" });
  });
  it("interrupts cancellation and terminates the transport before another run can begin", async () => {
    const { adapter, rpc } = await fixture();
    rpc.turn = async () => ({ turn: { id: "turn-1", status: "inProgress" } });
    const controller = new AbortController(); const progress = vi.fn();
    const run = adapter.execute(task, controller.signal, progress);
    const assertion = expect(run).rejects.toMatchObject({ code: "cancelled" });
    await vi.waitFor(() => expect(progress).toHaveBeenCalledWith({ type: "checkpoint", threadId: "thread-1", turnId: "turn-1" }));
    controller.abort(); await assertion;
    expect(rpc.calls.some(call => call.method === "turn/interrupt")).toBe(true);
    expect(rpc.listeners.size).toBe(0);
  });
  it("handles disconnects and turn timeout without hanging", async () => {
    const { adapter, rpc } = await fixture(30);
    rpc.turn = async () => ({ turn: { id: "turn-1", status: "inProgress" } });
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toBeInstanceOf(ExecutionError);
    rpc.turn = async client => { queueMicrotask(() => client.close()); return { turn: { id: "turn-1", status: "inProgress" } }; };
    await expect(adapter.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "transport" });
  });
});

it("validates a registered task result without weakening the default diagnostic", async () => {
 const root = await mkdtemp(join(tmpdir(), "discovery-fixture-")); roots.push(root);
 const rpc = new FakeRpc();
 const adapter = new CodexAdapter(() => rpc, root, 1000, value => {
   if (!value || typeof value !== "object" || !("requirements" in value)) throw new Error("invalid");
   return value;
 }); adapters.push(adapter);
 rpc.turn = async client => { queueMicrotask(() => { client.delta('{"requirements":[]}'); client.complete("completed"); }); return { turn: { id: "turn-1", status: "inProgress" } }; };
 const result = await adapter.execute({ ...task, outputSchema: { type: "object" } }, new AbortController().signal, () => {});
 expect(result.structured).toEqual({ requirements: [] });
});

it("keeps the default output bound and permits an explicitly bounded portfolio result", async () => {
 const root = await mkdtemp(join(tmpdir(), "matrix-size-fixture-")); roots.push(root);
 const rpc = new FakeRpc();
 const text = JSON.stringify({ message: "x".repeat(65_000) });
 rpc.turn = async client => {
   queueMicrotask(() => { client.delta(text); client.complete("completed"); });
   return { turn: { id: "turn-1", status: "inProgress" } };
 };
 const standard = new CodexAdapter(() => rpc, root, 1000, value => value); adapters.push(standard);
 await expect(standard.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "invalid-result" });
 const portfolio = new CodexAdapter(() => rpc, root, 1000, value => value, false, 70_000); adapters.push(portfolio);
 expect((await portfolio.execute(task, new AbortController().signal, () => {})).text).toBe(text);
 rpc.turn = async client => {
   queueMicrotask(() => client.event("turn/completed", { threadId: "thread-1", turn: { id: "turn-1", status: "completed", items: [{type:"agentMessage",text:JSON.stringify({message:"x".repeat(71_000)})}] } }));
   return { turn: { id: "turn-1", status: "inProgress" } };
 };
 await expect(portfolio.execute(task, new AbortController().signal, () => {})).rejects.toMatchObject({ code: "invalid-result" });
});
