import { createHash } from "node:crypto";
import { z } from "zod";
import { matrixInputSchema, projectMatrixSchema } from "../project-matrix-contracts";
import { validateProjectMatrix } from "../project-matrix-task";
import { FAANG_GUIDANCE_CURRENT_DIGEST, REGISTERED_FAANG_GUIDANCE_DIGESTS } from "./faang-guidance";

export const FAANG_POLICY_VERSION = "v6-faang@1" as const;
export const FAANG_GUIDANCE_DIGEST = FAANG_GUIDANCE_CURRENT_DIGEST;
export const frozenFaangSchema = z.object({
  policyVersion: z.literal(FAANG_POLICY_VERSION),
  guidanceDigest: z.enum(REGISTERED_FAANG_GUIDANCE_DIGESTS),
  kbSnapshotId: z.string().min(1), engineeringSnapshotId: z.string().min(1),
  input: matrixInputSchema, inputDigest: z.string(),
  matrixStatus: z.enum(["current", "missing", "stale", "invalid"]),
  matrixSnapshotId: z.string().nullable(), matrix: projectMatrixSchema.nullable(),
}).strict();
export type FrozenFaang = z.infer<typeof frozenFaangSchema>;
export const faangDigest = (input: unknown) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
export function validateFrozenFaang(value: unknown): FrozenFaang {
  const frozen = frozenFaangSchema.parse(value);
  if (faangDigest(frozen.input) !== frozen.inputDigest) throw new Error("Frozen FAANG source digest changed.");
  if (frozen.matrixStatus === "current") {
    if (!frozen.matrix || !frozen.matrixSnapshotId) throw new Error("Frozen FAANG matrix is missing.");
    validateProjectMatrix(frozen.matrix, frozen.input);
  } else if (frozen.matrix || frozen.matrixSnapshotId) throw new Error("An unavailable FAANG matrix cannot supply claims.");
  return frozen;
}
