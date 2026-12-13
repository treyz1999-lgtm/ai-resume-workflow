import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildExport } from "@/lib/data-export";
import { importExport, parseExport } from "@/lib/data-import";
import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../../prisma/seed/built-ins";
import { seedDemo } from "../../../../prisma/seed/demo";

import { deleteEverything } from "./actions";
import {requestPreparedSources} from "@/lib/evidence-packets/storage";
import { scanLock } from "@/lib/discovery/store";
import { captureKnowledgeSnapshot } from "@/lib/knowledge";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const redirected = vi.hoisted(() => ({ to: "" }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    redirected.to = to;
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  },
  unstable_rethrow: (error: unknown) => {
    if ((error as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw error;
  },
}));
const dataDir = vi.hoisted(() => ({ path: "" }));
vi.mock("@/lib/env", () => ({ env: { get DOSSIER_DATA_DIR() { return dataDir.path; }, DOSSIER_SECRET: "s".repeat(32) } }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 28, 12);
const snapshot = async () => JSON.stringify({ ...(await buildExport(prisma(), { now })), exportedAt: null });

beforeEach(async () => {
  dataDir.path = await mkdtemp(path.join(tmpdir(), "dossier-delete-"));
  await mkdir(path.join(dataDir.path, "backups"));
  await writeFile(path.join(dataDir.path, "backups", "dossier-backup-nightly-2026-09-27-030000.json"), "{}");
  redirected.to = "";
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  await prisma().theme.create({ data: { id: "mine", name: "Mine", headFont: "GEIST", bodyFont: "GEIST", accent: "#224466" } });
  await prisma().setting.create({ data: { key: "paper", value: "LETTER" } });
  await prisma().job.create({ data: { type: "refine", key: "refine:x", status: "DONE", input: {} } });
});
afterAll(async () => {
  await rm(dataDir.path, { recursive: true, force: true });
  await prisma().$disconnect();
});

describe("deleteEverything (E10-8)", () => {
  it("waits behind queue recovery before taking the KB lock instead of deadlocking on its run row", async () => {
    const posting = await prisma().discoveryPosting.create({ data: {
      identityKey: "stage-b-locked-run", occurrenceKey: "stage-b-locked-run", source: "TEXT",
      externalId: "fixture", jd: "Fictional JD", postingEvidence: {},
    } });
    const run = await prisma().tailoringSelection.create({ data: {
      postingId: posting.id, status: "RUNNING", owner: "expired-owner", leaseUntil: new Date(0),
    } });
    let releaseQueue!: () => void;
    const resumeQueue = new Promise<void>(resolve => { releaseQueue = resolve; });
    let locked!: () => void;
    const rowHeld = new Promise<void>(resolve => { locked = resolve; });
    const recovery = prisma().$transaction(async tx => {
      await scanLock(tx);
      await tx.tailoringSelection.update({ where: { id: run.id }, data: { status: "QUEUED", owner: null } });
      locked();
      await resumeQueue;
      return captureKnowledgeSnapshot(tx);
    }, { timeout: 10_000 });
    await rowHeld;
    const deleting = deleteEverything({ confirm: "DELETE" }).then(() => null, error => error as Error);
    try {
      await vi.waitFor(async () => {
        const [row] = await prisma().$queryRaw<{ count: number }[]>`
          SELECT count(*)::int AS count FROM pg_locks
          WHERE locktype='advisory' AND objid=3112026::oid AND NOT granted
          AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`;
        expect(row.count).toBe(1);
      }, { timeout: 3_000, interval: 25 });
      releaseQueue();
      await recovery;
      expect((await deleting)?.message).toBe("NEXT_REDIRECT");
      expect(await prisma().tailoringSelection.count()).toBe(0);
    } finally {
      releaseQueue();
      await Promise.allSettled([recovery, deleting]);
    }
  }, 15_000);

  it("wipes all user data and the backups, keeps the built-in themes, and lands on the dashboard", async () => {
    const project = await prisma().project.create({ data: { name: "Fictional supplement owner" } });
    await prisma().projectEngineeringContext.create({ data: { projectId: project.id, problemsAndConstraints: "Fictional constraint" } });
    const engineering = await prisma().projectEngineeringSnapshot.create({ data: { digest: "fictional-engineering", payload: { projects: [] } } });
    const kb = await prisma().knowledgeSnapshot.create({ data: { digest: "fictional-kb", payload: { projects: [] } } });
    await prisma().projectMatrixSnapshot.create({ data: {
      kbSnapshotId: kb.id, engineeringSnapshotId: engineering.id, inputDigest: "fictional-input", policyVersion: "fixture@1",
      provider: "fixture", model: "fixture", input: {}, payload: {},
    } });
    await prisma().discoveryControl.create({ data: { config: {} } });
    await prisma().discoveryScan.create({ data: { status: "COMPLETED", input: { jd: "Fictional role" } } });
    const discovered = await prisma().discoveryPosting.create({ data: {
      identityKey: "fictional", occurrenceKey: "fictional:1", source: "TEXT", externalId: "fixture",
      jd: "Fictional role", postingEvidence: {},
    } });
    const run = await prisma().tailoringSelection.create({ data: { postingId: discovered.id, status: "SUBMITTED" } });
    const revision = await prisma().tailoringRevision.create({ data: {
      runId: run.id, kind: "resume", format: "latex", source: "fixture", pdf: new Uint8Array(),
      preview: new Uint8Array(), text: "", verification: {}, evidence: [],
    } });
    const tracked = await prisma().application.create({ data: { company: "Fictional" } });
    await prisma().tailoringSubmission.create({ data: {
      runId: run.id, applicationId: tracked.id, resumeRevisionId: revision.id,
      submittedAt: new Date(), score: 75, scoringMethod: "v5-evidence@1",
    } });
    await prisma().emailStatusFinding.create({ data: {
      messageId: "fictional-mail", threadId: "fictional-thread", emailDate: new Date(),
      company: "Fictional", role: "Engineer", summary: "Interview", kind: "INTERVIEW", evidence: {}, candidates: [],
    } });
    // A saved posting from Find jobs goes too (E14-9).
    await prisma().posting.create({ data: { source: "JSEARCH", externalId: "job-1", savedAt: new Date() } });
    await prisma().postingSearch.create({ data: { source: "JSEARCH", query: {}, postings: [] } });
    // And what the job agent found (E16).
    await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "job-1", dedupeKey: "key-1" } });
    await prisma().postingScore.create({ data: { source: "JSEARCH", externalId: "job-1", score: 80, reasons: [], redFlags: [], scoredWith: "score-posting@1" } });
    // And Startups, with the fingerprints of ones removed for good (#222).
    await prisma().startup.create({ data: { source: "HN", externalId: "1", company: "Acme", roles: [], emails: [], links: [], reasons: [] } });
    await prisma().startupBlock.create({ data: { hash: "a".repeat(64) } });
    // A posting pasted for Claude chat, and the connector, which goes off (#221).
    await prisma().claudePaste.create({ data: { text: "A posting", expiresAt: new Date(Date.now() + 60_000) } });
    await prisma().setting.create({ data: { key: "connectorEnabledAt", value: "2026-10-23T09:00:00.000Z" } });
    await requestPreparedSources(prisma());
    expect(await prisma().evidenceSourceSet.count()).toBeGreaterThan(0);
    await expect(deleteEverything({ confirm: "DELETE" })).rejects.toThrow("NEXT_REDIRECT");
    expect(redirected.to).toBe("/");
    expect(await prisma().projectEngineeringContext.count()).toBe(0);
    expect(await prisma().projectEngineeringSnapshot.count()).toBe(0);
    expect(await prisma().projectMatrixSnapshot.count()).toBe(0);
    expect(await prisma().evidenceSourceSet.count()).toBe(0);
    expect(await prisma().evidenceEntrySource.count()).toBe(0);
    expect(await prisma().evidencePublication.count()).toBe(0);
    expect(await prisma().emailStatusFinding.count()).toBe(0);
    expect(await prisma().tailoringSubmission.count()).toBe(0);
    expect(await Promise.all([prisma().discoveryControl.count(), prisma().discoveryScan.count(), prisma().discoveryPosting.count(), prisma().tailoringSelection.count()])).toEqual([0, 0, 0, 0]);
    const counts = await Promise.all([
      prisma().posting.count(),
      prisma().postingSearch.count(),
      prisma().agentCandidate.count(),
      prisma().postingScore.count(),
      prisma().startup.count(),
      prisma().startupBlock.count(),
      prisma().claudePaste.count(),
      prisma().application.count(),
      prisma().document.count(),
      prisma().skill.count(),
      prisma().experience.count(),
      prisma().project.count(),
      prisma().publication.count(),
      prisma().profileField.count(),
      prisma().setting.count(),
      prisma().job.count(),
      prisma().theme.count({ where: { builtIn: false } }),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(await prisma().theme.count({ where: { builtIn: true } })).toBe(12);
    expect(await readdir(dataDir.path)).toEqual(["backups"]);
    expect(await readdir(path.join(dataDir.path, "backups"))).toEqual([]);
  });

  it("does nothing without DELETE typed exactly", async () => {
    expect(await deleteEverything({ confirm: "delete" as "DELETE" })).toMatchObject({ ok: false });
    expect(await prisma().application.count()).toBeGreaterThan(0);
  });

  it("comes back whole from an export (the epic's round trip)", async () => {
    const before = await snapshot();
    const file = parseExport(JSON.stringify(await buildExport(prisma(), { now })));
    await deleteEverything({ confirm: "DELETE" }).catch(() => {});
    expect(await prisma().application.count()).toBe(0);

    if (!file.ok) throw new Error(file.error);
    await importExport(prisma(), file.data);
    expect(await snapshot()).toBe(before);
  });
});
