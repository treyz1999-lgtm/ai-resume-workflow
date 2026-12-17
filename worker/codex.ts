import { catalog, resolveChoice, type modelStore } from "./models";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { DIAGNOSTIC_SCHEMA, type ConnectionView, type ExecutionAdapter, type ExecutionProgress, type ExecutionResult, type LoginView, type TaskContext } from "../src/lib/execution/contracts";
import { ExecutionError, executionError, startCodex, type RpcClient } from "./rpc";
import { tokenConsumption } from "../src/lib/tailoring/metrics";
import { WorkflowManager, type UsageStatus } from "./workflow-manager";

export { ExecutionError } from "./rpc";
const diagnostic = z.object({ status: z.literal("ok"), message: z.string().min(1).max(4000) }).strict();
type Account = { account: { type: string; planType?: string | null } | null };
type Turn = { model?:string|null; reasoningEffort?:string|null; id: string; status: string; error?: unknown; items?: { type: string; text?: string }[] };
const turnSchema = z.object({ model:z.string().nullish(), reasoningEffort:z.string().nullish(), id: z.string().min(1), status: z.string(), error: z.unknown().optional(), items: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional() });

export class CodexAdapter implements ExecutionAdapter {
  // Some route adapters are constructed at module load, before server initialization.
  static models:ReturnType<typeof modelStore>|undefined;
  static manager: WorkflowManager | undefined;
  private isolatedStatus: UsageStatus | null = null;
  private isolated = new WorkflowManager(async change => this.isolatedStatus = await change(this.isolatedStatus));
  private get manager() {
    if (CodexAdapter.manager) return CodexAdapter.manager;
    if (this.factory === startCodex) throw new ExecutionError("transport");
    return this.isolated;
  }
  async pollUsage() {
    return this.manager.poll(async () => {
      const client = await this.connect();
      const {account} = await client.request<Account>("account/read", {refreshToken:false});
      if (account?.type !== "chatgpt") throw new ExecutionError("auth");
      return client.request("account/rateLimits/read");
    });
  }
  readonly capabilities = { structured: true, streaming: true, cancellation: true, resume: true };
  private client?: RpcClient;
  private ready?: Promise<RpcClient>;
  private active = false;
  private abortActive?: () => void;
  private loadedThreads = new Map<string,{model?:string;reasoningEffort?:string}>();
  constructor(private factory: (cwd: string) => RpcClient = startCodex,
    private root = process.env.EXECUTION_ROOT ?? "/work", private turnTimeoutMs = 180_000,
    private validateResult: (value: unknown) => unknown = value => diagnostic.parse(value),
    private webSearch = false, private maxResultCharacters = 64_000, private timeoutCode:"transport"|"section-timeout"="transport") {}
  private connect(): Promise<RpcClient> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const cwd = join(this.root, "diagnostic");
      await mkdir(cwd, { recursive: true, mode: 0o700 });
      const client = this.factory(cwd); this.client = client;
      client.onDisconnect(() => { if (this.client === client) { this.client = undefined; this.ready = undefined; this.loadedThreads.clear(); } });
      await client.request("initialize", { clientInfo: { name: "ai_resume_workflow", title: "AI Resume Workflow", version: "0.1.0" }, capabilities: { experimentalApi: false } });
      client.notify("initialized");
      return client;
    })().catch((error) => { this.close(); throw executionError(error); });
    return this.ready;
  }
  async connection(): Promise<ConnectionView> {
    const disconnected: ConnectionView = { connected: false, authType: null, plan: null, models: [], limits: [] };
    try {
      const client = await this.connect();
      const { account } = await client.request<Account>("account/read", { refreshToken: false });
      if (account?.type !== "chatgpt") return { ...disconnected, authType: account?.type ?? null,
        ...(account ? { error: "This connection requires ChatGPT sign-in. API billing is not used." } : {}) };
      const view: ConnectionView = { ...disconnected, connected: true, authType: "chatgpt", plan: account.planType ?? null };
      try { view.models=await catalog(client); }
      catch { view.error="Model list unavailable. Refresh the connection to retry."; }
      try {
        const status = await this.manager.check(()=>client.request("account/rateLimits/read"));
        view.limits = status?.display ?? [];
        if (!view.limits.length) view.error = "Usage limits are currently unavailable.";
      } catch { view.error = "Usage limits are currently unavailable."; }
      return view;
    } catch (error) { return { ...disconnected, error: executionError(error).message }; }
  }
  async login(): Promise<LoginView> {
    if (this.active) throw new ExecutionError("transport");
    const client = await this.connect();
    const result = await client.request<LoginView & { type: string }>("account/login/start", { type: "chatgptDeviceCode" });
    if (result.type !== "chatgptDeviceCode" || !result.loginId || !result.userCode || result.verificationUrl !== "https://auth.openai.com/codex/device") throw new ExecutionError("auth");
    return { loginId: result.loginId, verificationUrl: result.verificationUrl, userCode: result.userCode };
  }
  async cancelLogin(loginId: string): Promise<void> { await (await this.connect()).request("account/login/cancel", { loginId }); }
  async logout(): Promise<void> {
    this.abortActive?.();
    await (await this.connect()).request("account/logout");
    this.close();
    await this.manager.signedOut();
  }
  close() { this.abortActive?.(); this.client?.close(); this.client = undefined; this.ready = undefined; this.loadedThreads.clear(); }

  async execute(context: TaskContext, signal: AbortSignal, progress: (event: ExecutionProgress) => void | Promise<void>): Promise<ExecutionResult> {
    return this.manager.dispatch(signal, () => this.executeExclusive(context,signal,progress));
  }
  private async executeExclusive(context: TaskContext, signal: AbortSignal, progress: (event: ExecutionProgress) => void | Promise<void>): Promise<ExecutionResult> {
    if (this.active) throw new ExecutionError("transport");
    if (signal.aborted) throw new ExecutionError("cancelled");
    this.active = true;
    let failureStage="connect";
    try {
      const client = await this.connect();
      const account = await client.request<Account>("account/read", { refreshToken: true });
      if (account.account?.type !== "chatgpt") throw new ExecutionError("auth");
      failureStage="usage";
      await this.manager.admit(() => client.request("account/rateLimits/read"));
      if (signal.aborted) throw new ExecutionError("cancelled");
      progress({ type: "stage", message: "Starting subscription-authenticated Codex task" });
      const cwd = join(this.root, "diagnostic");
      if(context.runKey || context.effort || context.model){
        failureStage="model";
        const models=await catalog(client);
        const pinned=CodexAdapter.models ? await CodexAdapter.models.pin(context,models) : resolveChoice(models,context.model,context.effort);
        context={...context,model:pinned.model,effort:pinned.effort??undefined};
      }
      const params = { ...(context.model ? { model: context.model } : {}), cwd, approvalPolicy: "never", sandbox: "read-only",
        config: { ...(context.effort?{model_reasoning_effort:context.effort}:{}), "features.shell_tool": false, "features.unified_exec": false, "features.multi_agent": false, "web_search": this.webSearch ? "live" : "disabled" } };
      failureStage="thread";
      const response = context.threadId && this.loadedThreads.has(context.threadId)
        ? {thread:{id:context.threadId}, ...this.loadedThreads.get(context.threadId)}
        : await client.request<{ thread: { id: string };model?:string;reasoningEffort?:string }>(context.threadId ? "thread/resume" : "thread/start",
          { ...params, ...(context.threadId ? { threadId: context.threadId, excludeTurns:true } : {}) });
      const threadId = response.thread.id;
      this.loadedThreads.set(threadId,{model:response.model,reasoningEffort:response.reasoningEffort});
      if((context.model && response.model && response.model!==context.model) ||
         (context.effort && response.reasoningEffort && response.reasoningEffort!==context.effort))throw new ExecutionError("model-unavailable");
      failureStage="checkpoint";
      await progress({ type: "checkpoint", threadId });
      if (signal.aborted) throw new ExecutionError("cancelled");
      failureStage="turn";
      return await this.runTurn(client, threadId, context, signal, progress);
    } catch (error) {
      const failure = executionError(error);
      if(failure.code==="auth")await this.manager.signedOut();
      if (failure.code === "quota" && failureStage !== "usage") await this.manager.providerStop();
      console.error("[codex] Execution failed at", failureStage);
      throw failure;
    }
    finally { this.active = false; this.abortActive = undefined; }
  }
  private async runTurn(client: RpcClient, threadId: string, context: TaskContext, signal: AbortSignal,
    progress: (event: ExecutionProgress) => void | Promise<void>): Promise<ExecutionResult> {
    return new Promise<ExecutionResult>((resolve, reject) => {
      let settled = false;
      let receipt:string|undefined;
      let reported:Promise<void>|undefined;
      let turnId: string | undefined;
      let checkpointed = false;
      let output = "";
      let finalMessage = "";
      let aborted = false;
      let searched = false;
      let usage: import("../src/lib/tailoring/metrics").TokenConsumption | null = null;
      const earlyUsage = new Map<string, NonNullable<ReturnType<typeof tokenConsumption>>>();
      const early: Turn[] = [];
      const finish = (error?: Error, result?: ExecutionResult) => {
        if (settled) return;
        settled = true; clearTimeout(timer); unsubscribe(); disconnect(); signal.removeEventListener("abort", cancel);
        const done=()=>{ if (error) reject(error instanceof ExecutionError && usage ? new ExecutionError(error.code, usage) : error); else resolve(result!); };
        if(reported)void reported.then(done,()=>reject(error??new ExecutionError("transport")));
        else done();
      };
      const interrupt = () => {
        if (turnId) void client.request("turn/interrupt", { threadId, turnId }).catch(() => client.close());
      };
      const cancel = () => { aborted = true; interrupt(); finish(new ExecutionError("cancelled")); client.close(); };
      const complete = (value: unknown) => {
        const parsed = turnSchema.safeParse(value);
        if (!parsed.success) { interrupt(); finish(new ExecutionError("invalid-result")); client.close(); return; }
        const turn = parsed.data;
        if (!turnId || !checkpointed) { early.push(turn); return; }
        if (turn.id !== turnId) return;
        if(settled)return;
        if(receipt && (turn.model || turn.reasoningEffort))reported=CodexAdapter.models?.completed(receipt,turn.model,turn.reasoningEffort);
        if((context.model && turn.model && context.model!==turn.model) ||
           (context.effort && turn.reasoningEffort && context.effort!==turn.reasoningEffort))return finish(new ExecutionError("model-unavailable"));
        if (turn.status === "interrupted") return finish(new ExecutionError("cancelled"));
        if (turn.status !== "completed") return finish(executionError(turn.error));
        if (this.webSearch && !searched && !turn.items?.some(item => item.type === "webSearch")) return finish(new ExecutionError("invalid-result"));
        const final = turn.items?.filter(item => item.type === "agentMessage" && item.text).at(-1)?.text;
        const text = final || finalMessage || output;
        if (text.length > this.maxResultCharacters) return finish(new ExecutionError("invalid-result"));
        try {
          const structured = this.validateResult(JSON.parse(text));
          finish(undefined, { text, structured, threadId, turnId, ...(usage ? { tokenConsumption: usage } : {}) });
        } catch { finish(new ExecutionError("invalid-result")); }
      };
      const unsubscribe = client.subscribe(event => {
        const data = event.params;
        if (data.threadId !== threadId) return;
        if (turnId && data.turnId && data.turnId !== turnId) return;
        if (event.method === "thread/tokenUsage/updated") {
          if (typeof data.turnId !== "string") return;
          const candidate = (data.tokenUsage as { last?: unknown } | undefined)?.last;
          const measured = tokenConsumption(candidate);
          if (!measured) return;
          if (turnId) usage = measured;
          else earlyUsage.set(data.turnId, measured);
        } else if (event.method === "item/agentMessage/delta" && typeof data.delta === "string") {
          output += data.delta;
          if (output.length > this.maxResultCharacters) { interrupt(); finish(new ExecutionError("invalid-result")); client.close(); return; }
          progress({ type: "delta", message: data.delta });
        } else if (event.method === "item/completed") {
          const item = data.item as { type?: string; text?: string } | undefined;
          if (item?.type === "webSearch") searched = true;
          if (item?.type === "agentMessage" && typeof item.text === "string") {
            if (item.text.length > this.maxResultCharacters) { interrupt(); finish(new ExecutionError("invalid-result")); client.close(); return; }
            finalMessage = item.text;
          }
        } else if (event.method === "turn/completed") complete(data.turn);
      });
      const disconnect = client.onDisconnect(() => finish(new ExecutionError("transport")));
      const timer = setTimeout(() => { interrupt(); finish(new ExecutionError(this.timeoutCode)); client.close(); }, this.turnTimeoutMs);
      signal.addEventListener("abort", cancel, { once: true });
      this.abortActive = cancel;
      if (signal.aborted) { cancel(); return; }
      void client.request<{ turn: Turn }>("turn/start", { threadId, ...(context.model?{model:context.model}:{}), ...(context.effort?{effort:context.effort}:{}), input: [{ type: "text", text: context.prompt }],
        approvalPolicy: "never", sandboxPolicy: { type: "readOnly", networkAccess: false }, outputSchema: context.outputSchema ?? DIAGNOSTIC_SCHEMA,
      }).then(async result => {
        turnId = result.turn.id;
        const metadata=this.loadedThreads.get(threadId);
        const actualModel=result.turn.model ?? undefined;
        const actualEffort=result.turn.reasoningEffort ?? undefined;
        if(context.runKey && CodexAdapter.models)receipt=await CodexAdapter.models.record(context.runKey,threadId,turnId,actualModel,actualEffort,metadata);
        if((context.model && actualModel && context.model!==actualModel) ||
          (context.effort && result.turn.reasoningEffort && context.effort!==actualEffort)){
          interrupt();finish(new ExecutionError("model-unavailable"));return;
        }
        usage = earlyUsage.get(turnId) ?? null;
        earlyUsage.clear();
        await progress({ type: "checkpoint", threadId, turnId });
        checkpointed = true;
        if (aborted) { interrupt(); return; }
        for (const turn of early) complete(turn);
        if (result.turn.status !== "inProgress") complete(result.turn);
      }).catch(error => { interrupt(); finish(executionError(error)); client.close(); });
    });
  }
}
