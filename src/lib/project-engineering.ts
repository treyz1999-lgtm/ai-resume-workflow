import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ActionError } from "@/lib/action";
import { projectEngineeringContextSchema, type ProjectEngineeringContextInput } from "./project-engineering-contracts";

type Db = Prisma.TransactionClient;

async function lockSources(tx: Db) {
  // Match the base-KB lock ordering. No inference or external work holds this lock.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(2802026)`;
  await tx.$executeRaw`LOCK TABLE "Project", "ProjectEngineeringContext" IN SHARE MODE`;
}

async function capture(tx: Db) {
  const contexts = await tx.projectEngineeringContext.findMany({
    orderBy: { projectId: "asc" },
    select: { projectId: true, problemsAndConstraints: true, decisionsAndReasoning: true },
  });
  // Empty notes carry no new narrative; timestamp-only saves do not create history.
  const payload = { schemaVersion: 1, projects: contexts.filter(row => row.problemsAndConstraints || row.decisionsAndReasoning) };
  const digest = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const previous = await tx.projectEngineeringSnapshot.findFirst({ orderBy: { version: "desc" } });
  if (previous?.digest === digest) return previous;
  return tx.projectEngineeringSnapshot.create({ data: { digest, payload } });
}

/** Separate capture: never adds notes to V5 KnowledgeSnapshot or discovery inputs. */
export async function captureProjectEngineeringSnapshot(tx?: Db) {
  if (tx) { await lockSources(tx); return capture(tx); }
  return prisma.$transaction(async transaction => { await lockSources(transaction); return capture(transaction); }, { timeout: 20_000 });
}

export async function saveProjectEngineeringContext(input: ProjectEngineeringContextInput) {
  const data = projectEngineeringContextSchema.parse(input);
  return prisma.$transaction(async tx => {
    await lockSources(tx);
    if (!await tx.project.findUnique({ where: { id: data.projectId }, select: { id: true } })) {
      throw new ActionError("The project no longer exists. Refresh and select an existing project.");
    }
    await tx.projectEngineeringContext.upsert({ where: { projectId: data.projectId }, create: data, update: data });
    return capture(tx);
  }, { timeout: 20_000 });
}

export async function loadProjectEngineeringEditor() {
  const [contexts, snapshots] = await Promise.all([
    prisma.projectEngineeringContext.findMany({ orderBy: { projectId: "asc" } }),
    prisma.projectEngineeringSnapshot.findMany({
      select: { id: true, version: true, digest: true, createdAt: true }, orderBy: { version: "desc" },
    }),
  ]);
  return { contexts, snapshots };
}
