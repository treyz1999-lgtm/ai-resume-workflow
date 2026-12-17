import type { Prisma } from "@/generated/prisma/client";

export const quotaKey = "workflow-manager.subscription.v1";
export const waitStage = "Waiting for usage reset";
export const resumeStage = "Recovering preparation";

export async function subscriptionHeld(tx: Prisma.TransactionClient) {
  const row = await tx.setting.findUnique({where:{key:quotaKey}});
  if (!row) return false;
  try { return JSON.parse(row.value)?.reason !== "ready"; }
  catch { return true; }
}

export function interrupted(error:unknown): boolean {
  for (let depth=0;depth<5 && error instanceof Error;depth++,error=error.cause) {
    if ("code" in error && (error.code==="quota" || error.code==="usage-unavailable")) return true;
  }
  return false;
}
