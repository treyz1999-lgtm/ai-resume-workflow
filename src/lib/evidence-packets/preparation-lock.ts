import type { Prisma } from "@/generated/prisma/client";

export function lockPreparationQueue(tx: Prisma.TransactionClient) {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(3112026)`;
}
