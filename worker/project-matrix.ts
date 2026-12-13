import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { CodexAdapter } from "./codex";
import { ExecutionError } from "./rpc";
import { matrixInputSchema, projectMatrixSchema, MATRIX_MAX_BYTES } from "../src/lib/project-matrix-contracts";
import { extractPortfolioMatrix } from "../src/lib/project-matrix-task";
import { matrixPartCache } from "./project-matrix-cache";

const requestSchema = z.object({ input: matrixInputSchema, model: z.string().max(160) }).strict();

/** The outer worker server authenticates this endpoint before dispatch. */
export async function handleProjectMatrix(request: IncomingMessage, response: ServerResponse, heartbeatMs = 15_000): Promise<boolean> {
  if (request.method !== "POST" || request.url !== "/project-matrix/extract") return false;
  const controller = new AbortController();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const abort = () => { if (!response.writableEnded) controller.abort(); };
  const send = (status: number, value: unknown) => {
    if (response.destroyed || response.writableEnded) return;
    if (!response.headersSent) response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(value));
  };
  response.on("close", abort);
  try {
    const chunks: Buffer[] = []; let size = 0;
    for await (const chunk of request) {
      const bytes = Buffer.from(chunk); size += bytes.length;
      if (size > MATRIX_MAX_BYTES) { send(413, { code: "context" }); return true; }
      chunks.push(bytes);
    }
    const { input, model } = requestSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    // JSON whitespace keeps response headers/body flowing while the complete
    // portfolio is processed. After headers are sent, failures use {code}; the
    // caller checks that envelope independently of HTTP status.
    heartbeat = setInterval(() => {
      if (response.destroyed || response.writableEnded) return;
      if (!response.headersSent) response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.write("\n");
    }, heartbeatMs);
    heartbeat.unref();
    const result = await extractPortfolioMatrix(input, async (prompt, signal) => {
      const adapter = new CodexAdapter(undefined, undefined, 120_000, value => value, false, 512_000);
      try {
        const output = await adapter.execute({ id: randomUUID(), prompt, model: model || undefined,
          outputSchema: z.toJSONSchema(projectMatrixSchema, { reused: "ref" }) }, signal, () => {});
        return output.structured;
      } finally { adapter.close(); }
    }, controller.signal, matrixPartCache(model));
    send(200, result);
  } catch (error) {
    send(503, { code: error instanceof ExecutionError ? error.code : "invalid-result" });
  } finally { clearInterval(heartbeat); response.off("close", abort); }
  return true;
}
