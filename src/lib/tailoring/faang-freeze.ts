import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { captureProjectEngineeringSnapshot } from "../project-engineering";
import { buildMatrixInput, validateProjectMatrix } from "../project-matrix-task";
import { matrixInputSchema, MATRIX_POLICY_VERSION } from "../project-matrix-contracts";
import { FAANG_POLICY_VERSION, FAANG_GUIDANCE_DIGEST, faangDigest, type FrozenFaang } from "./faang-contracts";
import { validateFrozenFaang } from "./faang-contracts";
import { prisma } from "../prisma";
import type { FrozenInput } from "./contracts";

export async function checkFrozenFaangParents(input: FrozenInput, kbSnapshotId: string) {
  if (input.options.mode !== "faang") return;
  const frozen = validateFrozenFaang(input.faang);
  if (frozen.matrixStatus !== "current") throw new Error("V6 requires a current context matrix. Build the matrix from the latest project evidence before retrying.");
  if (frozen.kbSnapshotId !== kbSnapshotId) throw new Error("FAANG run references a different knowledge snapshot.");
  const engineering = await prisma.projectEngineeringSnapshot.findUniqueOrThrow({ where: { id: frozen.engineeringSnapshotId } });
  if (faangDigest(buildMatrixInput(input.kb, engineering.payload)) !== frozen.inputDigest) throw new Error("Frozen FAANG parent evidence changed.");
  if (frozen.matrixStatus === "current") {
    const row = await prisma.projectMatrixSnapshot.findUniqueOrThrow({ where: { id: frozen.matrixSnapshotId! }, include: { kbSnapshot: true, engineeringSnapshot: true } });
    const saved = matrixInputSchema.parse(row.input);
    if (row.policyVersion !== MATRIX_POLICY_VERSION || row.inputDigest !== frozen.inputDigest || faangDigest(saved) !== row.inputDigest ||
      faangDigest(buildMatrixInput(row.kbSnapshot.payload, row.engineeringSnapshot.payload)) !== row.inputDigest ||
      JSON.stringify(validateProjectMatrix(row.payload, saved)) !== JSON.stringify(frozen.matrix)) throw new Error("Frozen FAANG matrix provenance changed.");
  }
}

/** Called under the queue transaction after the full KB snapshot is captured. */
export async function freezeFaang(tx: Prisma.TransactionClient, kb: { id: string; payload: unknown }): Promise<FrozenFaang> {
  const engineering = await captureProjectEngineeringSnapshot(tx);
  const input = buildMatrixInput(kb.payload, engineering.payload);
  const frozen: FrozenFaang = { policyVersion: FAANG_POLICY_VERSION, guidanceDigest: FAANG_GUIDANCE_DIGEST, kbSnapshotId: kb.id,
    engineeringSnapshotId: engineering.id, input, inputDigest: faangDigest(input),
    matrixStatus: "missing", matrixSnapshotId: null, matrix: null };
  const row = await tx.projectMatrixSnapshot.findFirst({ orderBy: { version: "desc" }, include: { kbSnapshot: true, engineeringSnapshot: true } });
  if (!row) return frozen;
  try {
    const saved = matrixInputSchema.parse(row.input);
    if (row.policyVersion !== MATRIX_POLICY_VERSION || saved.policyVersion !== row.policyVersion ||
      faangDigest(saved) !== row.inputDigest || faangDigest(buildMatrixInput(row.kbSnapshot.payload, row.engineeringSnapshot.payload)) !== row.inputDigest) throw new Error("Matrix parent mismatch.");
    const matrix = validateProjectMatrix(row.payload, saved);
    if (row.inputDigest !== frozen.inputDigest) return { ...frozen, matrixStatus: "stale" };
    return { ...frozen, matrixStatus: "current", matrixSnapshotId: row.id, matrix };
  } catch { return { ...frozen, matrixStatus: "invalid" }; }
}
