import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleProjectMatrix } from "../../worker/project-matrix";
import { ExecutionError, type FailureCode } from "../../worker/rpc";
import { MATRIX_MAX_BYTES, MATRIX_POLICY_VERSION, type MatrixInput, type ProjectMatrix } from "./project-matrix-contracts";

const execute = vi.hoisted(() => vi.fn());
vi.mock("../../worker/codex", () => ({ CodexAdapter: class { execute = execute; close() {} } }));
vi.mock("../../worker/project-matrix-cache", () => ({ matrixPartCache: () => ({load:async()=>null,save:async()=>{}}) }));

const input: MatrixInput = {
  policyVersion: MATRIX_POLICY_VERSION,
  projects: [{ id: "fictional-project", name: "Fictional worker", link: "https://example.com/project", skills: [] }],
  sources: [{ id: "fictional-source", projectId: "fictional-project", origin: "kb", field: "context", text: "Implemented lease-checked writes." }],
};
const matrix: ProjectMatrix = { projects: [{ projectId: "fictional-project", gaps: [], accomplishments: [{
  id: "lease-fencing", title: "Lease-checked writes", problem: null, constraints: [],
  implementation: { text: "Implemented lease-checked writes.", basis: "source_statement", references: [{ sourceId: "fictional-source", quote: "Implemented lease-checked writes." }] },
  reasoning: null, outcome: null, metrics: [], competencies: [], lifecycle: [], limitations: [], relevantRoles: ["backend"], gaps: [],
}] }] };

const servers = new Set<Server>();
beforeEach(() => { execute.mockReset(); });
afterEach(async () => {
  await Promise.all([...servers].map(server => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  })));
  servers.clear();
});

async function serve(heartbeatMs?: number) {
  const server = createServer(async (incoming, response) => {
    const handled = await handleProjectMatrix(incoming, response, heartbeatMs);
    if (!handled) { response.writeHead(404); response.end(); }
  });
  servers.add(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const body = () => JSON.stringify({ input, model: "fixture-model" });

it("keeps long responses alive with JSON whitespace and preserves a sanitized error envelope", async () => {
  execute.mockImplementationOnce(async () => { await new Promise(resolve => setTimeout(resolve, 30)); return {structured: matrix}; });
  const response = await fetch(`${await serve(5)}/project-matrix/extract`, {method:"POST",body:body()});
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text.startsWith("\n")).toBe(true);
  expect(JSON.parse(text)).toEqual(matrix);
  execute.mockImplementationOnce(async () => { await new Promise(resolve => setTimeout(resolve, 30)); throw new ExecutionError("auth"); });
  const failed = await fetch(`${await serve(5)}/project-matrix/extract`, {method:"POST",body:body()});
  expect(failed.status).toBe(200);
  expect(await failed.json()).toEqual({code:"auth"});
});

it("serves a validated matrix over HTTP using the complete indexed sources and requested model", async () => {
  execute.mockResolvedValue({ structured: matrix });
  const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: body() });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual(matrix);
  expect(execute).toHaveBeenCalledOnce();
  expect(execute.mock.calls[0][0]).toMatchObject({ model: "fixture-model", outputSchema: expect.any(Object) });
  const prompt = execute.mock.calls[0][0].prompt as string;
  expect(JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)).input).toEqual(input);
  expect(execute.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
});

it("corrects an invalid structured result once with retained input and validation feedback", async () => {
  const rejected = { projects: [] };
  execute.mockResolvedValueOnce({ structured: rejected }).mockResolvedValueOnce({ structured: matrix });
  const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: body() });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(matrix);
  expect(execute).toHaveBeenCalledTimes(2);
  const retry = execute.mock.calls[1][0].prompt;
  const retriedData = JSON.parse(retry.slice(retry.lastIndexOf("\n\n") + 2));
  expect(retriedData.input).toEqual(input);
  expect(retriedData.correction.rejected).toEqual(rejected);
  expect(retry).toContain('"rejected":{"projects":[]}');
  expect(retry).toContain("every supplied project exactly once");
});

it("returns a sanitized failure after a second invalid result instead of a third generation or raw model output", async () => {
  execute.mockResolvedValue({ structured: { privateModelText: "fictional-private-output" } });
  const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: body() });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ code: "invalid-result" });
  expect(execute).toHaveBeenCalledTimes(2);
});

it.each(["{", JSON.stringify({ input: {}, model: "" }), JSON.stringify({ input, model: "", extra: "not allowed" })])(
  "rejects malformed JSON/schema input without starting generation (%s)", async payload => {
    const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: payload });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "invalid-result" });
    expect(execute).not.toHaveBeenCalled();
  },
);

it("refuses oversized transport context without truncating it into a model request", async () => {
  const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: "x".repeat(MATRIX_MAX_BYTES + 1) });
  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ code: "context" });
  expect(execute).not.toHaveBeenCalled();
});

it.each<FailureCode>(["auth", "quota", "transport", "cancelled"])("propagates adapter %s failure without correction, fallback or detail leakage", async code => {
  execute.mockRejectedValue(new ExecutionError(code));
  const response = await fetch(`${await serve()}/project-matrix/extract`, { method: "POST", body: body() });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ code });
  expect(execute).toHaveBeenCalledOnce();
});

it("does not dispatch unmatched methods or paths", async () => {
  const origin = await serve();
  expect((await fetch(`${origin}/project-matrix/extract`)).status).toBe(404);
  expect((await fetch(`${origin}/other`, { method: "POST", body: body() })).status).toBe(404);
  expect(execute).not.toHaveBeenCalled();
});

it("aborts generation when its HTTP client disconnects and does not start a correction", async () => {
  let started!: (signal: AbortSignal) => void;
  const signalReady = new Promise<AbortSignal>(resolve => { started = resolve; });
  execute.mockImplementation((_task, signal: AbortSignal) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new ExecutionError("cancelled")), { once: true });
    started(signal);
  }));
  const origin = await serve();
  const outgoing = request(`${origin}/project-matrix/extract`, { method: "POST" });
  outgoing.on("error", () => {}); // Destroying this intentional test request resets its socket.
  outgoing.end(body());
  const signal = await signalReady;
  expect(signal.aborted).toBe(false);
  outgoing.destroy();
  await vi.waitFor(() => expect(signal.aborted).toBe(true));
  expect(execute).toHaveBeenCalledOnce();
});
