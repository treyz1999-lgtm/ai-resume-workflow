import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FAANG_GUIDANCE_V06 } from "./faang-guidance-v06";
import { V67_REFINEMENTS } from "./faang-guidance-v67";
import { V67_MINOR_REFINEMENTS } from "./faang-guidance-v67-minor";
import { V6_ALLOCATION_REFINEMENTS } from "./faang-guidance-allocation";

/** Executable guidance is bundled, never loaded from mutable runtime files.
 * Keep historical strings immutable so retries retain their frozen policy. */
export const FAANG_GUIDANCE_V67 = FAANG_GUIDANCE_V06 + "\n\n" + V67_REFINEMENTS;
export const FAANG_GUIDANCE_V67_MINOR = FAANG_GUIDANCE_V67 + "\n\n" + V67_MINOR_REFINEMENTS;
export const FAANG_GUIDANCE_ALLOCATION = FAANG_GUIDANCE_V67_MINOR + "\n\n" + V6_ALLOCATION_REFINEMENTS;
export const FAANG_GUIDANCE = FAANG_GUIDANCE_ALLOCATION;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const FAANG_GUIDANCE_V06_DIGEST = digest(FAANG_GUIDANCE_V06);
export const FAANG_GUIDANCE_V67_DIGEST = digest(FAANG_GUIDANCE_V67);
export const FAANG_GUIDANCE_V67_MINOR_DIGEST = digest(FAANG_GUIDANCE_V67_MINOR);
export const FAANG_GUIDANCE_ALLOCATION_DIGEST = digest(FAANG_GUIDANCE_ALLOCATION);
export const FAANG_GUIDANCE_CURRENT_DIGEST = digest(FAANG_GUIDANCE);
const PRIVATE_LEGACY_DIGESTS = [
  "39a27ebcd2ec5f08c86c71b4823dc98897688accc681b73567463c064171e9ff",
  "9d0ffd2bdc158c76bdf5420bffb2ab098365108f50bbc93fcb16f68a724d0def",
  "9278f59e1623a5b17a0e038c733877095668e7552e0f6b158f4ff36e975a2547",
  "59b2764c781d21533a92a82bf6979587ed06ef7c73d798f0f1fb6836e0172b90",
] as const;
export const REGISTERED_FAANG_GUIDANCE_DIGESTS = [FAANG_GUIDANCE_V06_DIGEST, FAANG_GUIDANCE_V67_DIGEST, FAANG_GUIDANCE_V67_MINOR_DIGEST, FAANG_GUIDANCE_CURRENT_DIGEST, ...PRIVATE_LEGACY_DIGESTS] as const;

export const supportsWholePageAllocation = (value: unknown) => value === FAANG_GUIDANCE_ALLOCATION_DIGEST || value === PRIVATE_LEGACY_DIGESTS[3];

export function guidanceForDigest(value: unknown): string {
  if (value === FAANG_GUIDANCE_V06_DIGEST) return FAANG_GUIDANCE_V06;
  if (value === FAANG_GUIDANCE_V67_DIGEST) return FAANG_GUIDANCE_V67;
  if (value === FAANG_GUIDANCE_V67_MINOR_DIGEST) return FAANG_GUIDANCE_V67_MINOR;
  if (value === FAANG_GUIDANCE_CURRENT_DIGEST) return FAANG_GUIDANCE;
  const historical = PRIVATE_LEGACY_DIGESTS.find(key => key === value);
  if (historical) {
    const directory = process.env.DOSSIER_LEGACY_GUIDANCE_DIR;
    if (directory) {
      try {
        const guide = readFileSync(join(directory, historical + ".txt"), "utf8");
        if (digest(guide) === historical) return guide;
      } catch { /* Report the same recoverable error for a missing or unreadable file. */ }
    }
    throw new Error("The frozen private guidance is unavailable. Restore the matching local guidance before retrying this run.");
  }
  throw new Error("Frozen FAANG guidance version is not registered.");
}
