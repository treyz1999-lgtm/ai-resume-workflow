import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ActionError } from "@/lib/action";
import { getAiProvider } from "@/lib/ai";
import { captureKnowledgeSnapshot } from "./knowledge";
import { captureProjectEngineeringSnapshot } from "./project-engineering";
import { configFrom } from "./discovery/store";
import { MATRIX_POLICY_VERSION, matrixInputSchema, projectMatrixSchema, type MatrixInput, type MatrixView } from "./project-matrix-contracts";
import { buildMatrixInput, extractPortfolioMatrix, matrixPrompt, MATRIX_INSTRUCTIONS, validateProjectMatrix } from "./project-matrix-task";

const json = (value: unknown) => value as Prisma.InputJsonValue;
export const matrixInputDigest = (input: MatrixInput) => createHash("sha256").update(JSON.stringify(input)).digest("hex");

/** Capture both source histories atomically; inference never holds this transaction. */
export async function freezeProjectMatrixInput() {
  return prisma.$transaction(async tx => {
    const kb = await captureKnowledgeSnapshot(tx);
    const engineering = await captureProjectEngineeringSnapshot(tx);
    const input = buildMatrixInput(kb.payload, engineering.payload);
    return { kbSnapshotId: kb.id, engineeringSnapshotId: engineering.id, input, inputDigest: matrixInputDigest(input) };
  }, { timeout: 20_000 });
}

export async function loadProjectMatrixView(): Promise<MatrixView> {
  let frozen: Awaited<ReturnType<typeof freezeProjectMatrixInput>>;
  try { frozen = await freezeProjectMatrixInput(); }
  catch {
    return { snapshotId: null, version: null, createdAt: null, stale: true, matrix: null, sources: [], projects: [],
      error: "The project context could not be prepared for a matrix. Your knowledge entries remain editable; review their size and structure before rebuilding." };
  }
  const latest = await prisma.projectMatrixSnapshot.findFirst({ orderBy: { version: "desc" }, include: { kbSnapshot: true, engineeringSnapshot: true } });
  const empty: MatrixView = { snapshotId: null, version: null, createdAt: null, stale: false, error: null,
    matrix: null, sources: [], projects: frozen.input.projects };
  if (!latest) return empty;
  try {
    const input = matrixInputSchema.parse(latest.input);
    const parentInput = buildMatrixInput(latest.kbSnapshot.payload, latest.engineeringSnapshot.payload);
    if (matrixInputDigest(input) !== latest.inputDigest || matrixInputDigest(parentInput) !== latest.inputDigest || latest.policyVersion !== MATRIX_POLICY_VERSION || input.policyVersion !== latest.policyVersion) throw new Error("Saved matrix input changed.");
    const matrix = validateProjectMatrix(latest.payload, input);
    return { snapshotId: latest.id, version: latest.version, createdAt: latest.createdAt.toISOString(),
      stale: latest.inputDigest !== frozen.inputDigest, error: null, matrix, sources: input.sources, projects: input.projects };
  } catch {
    return { ...empty, snapshotId: latest.id, version: latest.version, createdAt: latest.createdAt.toISOString(), stale: true,
      error: "The saved matrix no longer passes source checks. Rebuild it from the current project context." };
  }
}

async function workerMatrix(input: MatrixInput, model: string, signal: AbortSignal) {
  const token = process.env.DOSSIER_SECRET;
  if (!token) throw new ActionError("The execution worker is not configured. Check Connections before building the matrix.");
  const response = await fetch((process.env.WORKER_URL ?? "http://worker:4310").replace(/\/$/, "") + "/project-matrix/extract", {
    method: "POST", redirect: "error", headers: { "content-type": "application/json", "x-worker-token": token },
    body: JSON.stringify({ input, model }), signal,
  });
  const reader = response.body?.getReader();
  if (!reader) throw new ActionError("The execution worker returned no matrix. Retry after checking Connections.");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new ActionError("The matrix result exceeded its response limit. No result was saved."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!response.ok || (result && typeof result === "object" && typeof result.code === "string")) {
    const errors: Record<string, string> = {
      auth: "Sign in with ChatGPT in Connections before building the matrix.",
      quota: "The Codex usage limit was reached. The previous matrix is unchanged; retry after reset.",
      cancelled: "Matrix generation was cancelled. No result was saved.",
      context: "The complete matrix context exceeds the transport limit. Nothing was omitted.",
      transport: "Matrix generation timed out or disconnected. Your complete sources remain saved; retry after checking Connections.",
      "invalid-result": "The generated matrix did not pass structure or source checks. Your complete sources remain saved; retry or review the project context.",
    };
    throw new ActionError(errors[result.code] ?? "The worker could not produce a source-linked matrix. The previous matrix is unchanged; check the connection/model and retry.");
  }
  return validateProjectMatrix(result, input);
}

/** Explicit user action only. Never falls back from subscription to API billing. */
export async function generateProjectMatrix() {
  const frozen = await freezeProjectMatrixInput();
  if (!frozen.input.projects.length) throw new ActionError("Add a project before building an engineering matrix.");
  try { matrixPrompt(frozen.input); } catch { throw new ActionError("The complete matrix context exceeds the transport limit. Nothing was omitted. Your project context remains editable."); }
  const config = configFrom((await prisma.discoveryControl.findUnique({ where: { id: "discovery" } }))?.config);
  // Allow two bounded attempts per project at concurrency two, plus transport
  // margin; the one-hour ceiling also bounds unusually large portfolios.
  const budget = Math.min(3_600_000, Math.max(780_000, Math.ceil(frozen.input.projects.length / 2) * 240_000 + 60_000));
  const signal = AbortSignal.timeout(budget);
  // A blank setting selects the available coding model for engineering extraction;
  // record the explicit choice on the matrix without changing resume settings.
  let payload; let model = config.model || (config.provider === "codex" ? "gpt-6.1-sol" : "");
  try {
    if (config.provider === "configured") {
      const provider = await getAiProvider();
      model = provider.model ?? "";
      payload = await extractPortfolioMatrix(frozen.input, (prompt, projectSignal) => provider.complete({
        system: MATRIX_INSTRUCTIONS, messages: [{ role: "user", content: prompt }], schema: projectMatrixSchema,
        schemaName: "project_engineering_matrix", maxTokens: 16000, signal: projectSignal,
      }), signal);
    } else {
      payload = await workerMatrix(frozen.input, model, signal);
    }
  } catch (error) {
    if (error instanceof ActionError) throw error;
    throw new ActionError("The matrix could not pass generation and source checks. No result was saved and the previous matrix is unchanged. Check the connection/model or project context and retry.");
  }
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2802026)`;
    const [kb, notes] = await Promise.all([
      tx.knowledgeSnapshot.findUnique({ where: { id: frozen.kbSnapshotId }, select: { id: true } }),
      tx.projectEngineeringSnapshot.findUnique({ where: { id: frozen.engineeringSnapshotId }, select: { id: true } }),
    ]);
    if (!kb || !notes) throw new ActionError("Source history changed while building the matrix. Rebuild it from the current projects.");
    return tx.projectMatrixSnapshot.create({ data: { ...frozen, input: json(frozen.input), payload: json(payload),
      policyVersion: MATRIX_POLICY_VERSION, provider: config.provider, model } });
  });
}
