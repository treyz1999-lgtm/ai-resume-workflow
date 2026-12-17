import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { createTestClient, resetDatabase, testDatabaseUrl } from "@/test/db";
import { seedBuiltIns } from "../../prisma/seed/built-ins";
import { seedDemo } from "../../prisma/seed/demo";
import { ARCHIVE_V1_TABLES, ARCHIVE_V2_TABLES, exportWorkflowArchive, restoreWorkflowArchive, validateWorkflowArchive, type WorkflowArchive } from "./workflow-archive";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));
const db = createTestClient();
beforeEach(async () => {
  await resetDatabase(db);
  await seedBuiltIns(db);
  await seedDemo(db, { now: new Date("2026-11-01T12:00:00Z") });
});
afterAll(() => db.$disconnect());
function checksum(archive: WorkflowArchive) {
  archive.sha256 = createHash("sha256").update(JSON.stringify({ payload: archive.payload, templateSource: archive.templateSource })).digest("hex");
  return archive;
}
async function prepared() {
  const posting = await db.discoveryPosting.create({ data: {
    identityKey: "fictional", occurrenceKey: "fictional:1", source: "TEXT", externalId: "fixture",
    jd: "SQL engineer", postingEvidence: { date: "2026-11-01" },
  } });
  const snapshot = await db.knowledgeSnapshot.create({ data: { version: 7, digest: "fictional", payload: { projects: [{ name: "Example project" }] } } });
  const run = await db.tailoringSelection.create({ data: { postingId: posting.id, kbSnapshotId: snapshot.id, frozen: { jd: "SQL engineer" } } });
  const revision = await db.tailoringRevision.create({ data: {
    runId: run.id, kind: "resume", format: "latex", source: "\\documentclass{article}",
    pdf: new Uint8Array([37, 80, 68, 70, 0, 255]), preview: new Uint8Array([137, 80, 78, 71]), text: "Fictional PDF",
    verification: { passed: true }, evidence: [{ text: "Built SQL reports", quote: "Built SQL reports", sourceId: "project" }],
    matchReport: { verified: true, score: 73 },
  } });
  const application = await db.application.create({ data: { company: "Fictional Labs", role: "Engineer", status: "SENT", trackerCsv: { experience_band: "0-2" } } });
  await db.tailoringSelection.update({ where: { id: run.id }, data: { status: "SUBMITTED" } });
  await db.tailoringSubmission.create({ data: {
    applicationId: application.id, runId: run.id, resumeRevisionId: revision.id, submittedAt: new Date("2026-11-02"),
    score: 73, scoringMethod: "v5-evidence@1",
  } });
  await db.resumeAsset.create({ data: { name: "fictional.pdf", mimeType: "application/pdf", size: 6, sha256: "fixture", data: revision.pdf, preview: revision.preview } });
  await db.knowledgeDetail.create({ data: { kind: "project", entryId: "fictional-project", architecture: "graph TD; A-->B", architectureImage: "data:image/png;base64,aGVsbG8=" } });
  await db.emailStatusFinding.create({ data: { messageId: "fixture-mail", threadId: "fixture-thread", emailDate: new Date("2026-11-03"),
    company: "Fictional Labs", role: "Engineer", summary: "Interview", kind: "INTERVIEW", candidates: [], evidence: { quote: "Interview" }, applicationId: application.id } });
  return { run, revision, application };
}

it("keeps subscription holds local across export and restore", async () => {
  const key = "workflow-manager.subscription.v1";
  const value = JSON.stringify({reason:"reserve",remaining:10});
  await db.setting.create({data:{key,value}});
  const archive = await exportWorkflowArchive(db);
  expect(archive.payload.Setting.some(row => row.key === key)).toBe(false);
  archive.payload.Setting.push({key,value:JSON.stringify({reason:"ready"})});
  await restoreWorkflowArchive(checksum(archive),db);
  expect((await db.setting.findUniqueOrThrow({where:{key}})).value).toBe(value);
});

it("upgrades pre-2.1 archives with historical postings and frozen submissions", async () => {
  const {run} = await prepared();
  const archive = await exportWorkflowArchive(db);
  const posting = archive.payload.DiscoveryPosting.find(row => row.id === run.postingId)!;
  Object.assign(posting, { complete: true, coverage: { score: 81 }, analysisError: "invalid", url: "https://example.org/old" });
  for (const row of archive.payload.DiscoveryPosting)
    for (const key of ["analysisState","autoDecision","capturedCompany","capturedRole"]) delete row[key];
  for (const row of archive.payload.TailoringSelection)
    for (const key of ["disconnects","retryAt","selectedPosting","admissionReason","startAfter","recovery"]) delete row[key];
  await restoreWorkflowArchive(checksum(archive), db);
  expect(await db.discoveryPosting.findUniqueOrThrow({where:{id:run.postingId}})).toMatchObject({
    analysisState:"FALLBACK", coverage:null, autoDecision:{outcome:"historical"}
  });
  expect(await db.tailoringSelection.findUniqueOrThrow({where:{id:run.id}})).toMatchObject({
    status:"SUBMITTED",disconnects:0,selectedPosting:{url:"https://example.org/old",jd:"SQL engineer"},frozen:run.frozen
  });
});

it("restores binary documents, frozen submissions, KB architecture and tracker links into an empty database", async () => {
  const fixture = await prepared();
  const archive = await exportWorkflowArchive(db);
  await resetDatabase(db);
  await restoreWorkflowArchive(JSON.parse(JSON.stringify(archive)), db);
  expect(await db.tailoringRevision.findUniqueOrThrow({ where: { id: fixture.revision.id } })).toMatchObject({
    pdf: fixture.revision.pdf, preview: fixture.revision.preview, source: fixture.revision.source, evidence: fixture.revision.evidence,
  });
  expect(await db.tailoringSubmission.findUniqueOrThrow({ where: { runId: fixture.run.id } })).toMatchObject({
    applicationId: fixture.application.id, resumeRevisionId: fixture.revision.id, score: 73,
  });
  expect((await db.resumeAsset.findFirstOrThrow()).data).toEqual(fixture.revision.pdf);
  expect((await db.knowledgeDetail.findFirstOrThrow()).architecture).toContain("A-->B");
  expect((await db.emailStatusFinding.findFirstOrThrow()).applicationId).toBe(fixture.application.id);
  expect((await db.tailoringControl.findUniqueOrThrow({ where: { id: "queue" } })).paused).toBe(true);
  expect((await db.knowledgeSnapshot.create({ data: { digest: "next", payload: {} } })).version).toBeGreaterThan(7);
  expect((await db.tailoringSelection.findUniqueOrThrow({ where: { id: fixture.run.id } })).status).toBe("SUBMITTED");
});

it("rejects checksum damage and rolls back the entire restore when a rechecksummed reference is invalid", async () => {
  await prepared();
  const archive = await exportWorkflowArchive(db);
  const count = await db.application.count();
  const broken = structuredClone(archive);
  broken.payload.Application[0].company = "Tampered";
  expect(() => validateWorkflowArchive(broken)).toThrow("checksum");
  broken.payload.TailoringSubmission[0].resumeRevisionId = "missing-revision";
  await expect(restoreWorkflowArchive(checksum(broken), db)).rejects.toThrow();
  expect(await db.application.count()).toBe(count);
  expect((await db.tailoringSubmission.findFirstOrThrow()).resumeRevisionId).not.toBe("missing-revision");
  const unknown = structuredClone(archive);
  unknown.payload.Application[0].inventedColumn = true;
  await expect(restoreWorkflowArchive(checksum(unknown), db)).rejects.toThrow("unknown field");
});

it("rolls back sequence restarts if the restore transaction fails before commit", async () => {
  await prepared();
  await matrixFixture();
  const archive = await exportWorkflowArchive(db);
  await db.$executeRaw`ALTER SEQUENCE "KnowledgeSnapshot_version_seq" RESTART WITH 100`;
  await db.knowledgeSnapshot.create({ data: { digest: "newer", payload: {} } });
  await db.$executeRaw`ALTER SEQUENCE "ProjectEngineeringSnapshot_version_seq" RESTART WITH 100`;
  await db.projectEngineeringSnapshot.create({ data: { digest: "newer-engineering", payload: {} } });
  await db.$executeRaw`ALTER SEQUENCE "ProjectMatrixSnapshot_version_seq" RESTART WITH 100`;
  const matrix = await db.projectMatrixSnapshot.findFirstOrThrow();
  await db.projectMatrixSnapshot.create({ data: {
    kbSnapshotId: matrix.kbSnapshotId, engineeringSnapshotId: matrix.engineeringSnapshotId,
    inputDigest: "newer-matrix", policyVersion: "fixture@1", provider: "fixture", model: "fixture",
    input: {}, payload: {},
  } });
  const failingDb = new Proxy(db, {
    get(target, key, receiver) {
      if (key === "$transaction") return (callback: (tx: unknown) => Promise<unknown>) => target.$transaction(async tx => {
        await callback(tx);
        throw new Error("Simulated failure before commit");
      }, { timeout: 120_000 });
      return Reflect.get(target, key, receiver);
    },
  });
  await expect(restoreWorkflowArchive(archive, failingDb)).rejects.toThrow("Simulated failure");
  expect((await db.knowledgeSnapshot.create({ data: { digest: "after-rollback", payload: {} } })).version).toBe(101);
  expect((await db.projectEngineeringSnapshot.create({ data: { digest: "after-rollback-engineering", payload: {} } })).version).toBe(101);
  expect((await db.projectMatrixSnapshot.create({ data: {
    kbSnapshotId: matrix.kbSnapshotId, engineeringSnapshotId: matrix.engineeringSnapshotId,
    inputDigest: "after-rollback-matrix", policyVersion: "fixture@1", provider: "fixture", model: "fixture", input: {}, payload: {},
  } })).version).toBe(101);
  expect(await db.knowledgeSnapshot.count({ where: { digest: "newer" } })).toBe(1);
  await restoreWorkflowArchive(archive, db);
  expect(await db.backupPreparation.count()).toBe(archive.payload.BackupPreparation.length);
  expect(await db.tailoringSubmission.count()).toBe(1);
});

it("excludes connection secrets and runtime prompts while retaining non-secret settings", async () => {
  await db.setting.createMany({ data: [
    { key: "apiKeyEnc", value: "secret-api" }, { key: "googleClientSecretEnc", value: "secret-google" },
    { key: "baseUrl", value: "https://user:password@example.com" }, { key: "model", value: "local-example" },
  ] });
  await db.googleAccount.create({ data: { email: "fictional@example.com", refreshTokenEnc: "secret-oauth" } });
  await db.executionRun.create({ data: { id: "fixture-execution", prompt: "private-runtime-prompt" } });
  const archive = await exportWorkflowArchive(db);
  const serialized = JSON.stringify(archive);
  for (const secret of ["secret-api", "secret-google", "secret-oauth", "private-runtime-prompt", "user:password"]) expect(serialized).not.toContain(secret);
  expect(archive.payload.Setting).toContainEqual(expect.objectContaining({ key: "model", value: "local-example" }));
  const unsafe = structuredClone(archive);
  unsafe.payload.Setting.push({ key: "apiKeyEnc", value: "injected" });
  expect(() => validateWorkflowArchive(checksum(unsafe))).toThrow("authentication");
  await restoreWorkflowArchive(archive, db);
  expect(await db.googleAccount.count()).toBe(0);
  expect(await db.executionRun.count()).toBe(0);
});

async function engineeringFixture() {
  const project = await db.project.create({ data: { name: "Fictional worker project", bullets: "Original V5 evidence." } });
  const context = await db.projectEngineeringContext.create({ data: {
    projectId: project.id, problemsAndConstraints: "A fictional expired worker must not write.",
    decisionsAndReasoning: "Lease-checked writes fence the expired fictional owner.",
  } });
  const first = await db.projectEngineeringSnapshot.create({ data: {
    version: 9, digest: "fictional-first", payload: { projects: [{ projectId: project.id, problemsAndConstraints: "Earlier fictional context" }] },
  } });
  const second = await db.projectEngineeringSnapshot.create({ data: {
    version: 10, digest: "fictional-second", payload: { projects: [{ projectId: project.id, problemsAndConstraints: context.problemsAndConstraints }] },
  } });
  return { project, context, first, second };
}

async function matrixFixture() {
  const fixture = await engineeringFixture();
  const kb = await db.knowledgeSnapshot.create({ data: {
    digest: "fictional-matrix-kb", payload: { projects: [{ id: fixture.project.id, name: "Fictional worker project" }] },
  } });
  const matrix = await db.projectMatrixSnapshot.create({ data: {
    version: 41, kbSnapshotId: kb.id, engineeringSnapshotId: fixture.second.id,
    inputDigest: "fictional-input-digest", policyVersion: "fixture@1", provider: "fixture", model: "fixture-model",
    input: {
      kbSnapshotId: kb.id, engineeringSnapshotId: fixture.second.id,
      sources: [{ id: "fictional-source", projectId: fixture.project.id, text: fixture.context.problemsAndConstraints }],
    },
    payload: { projects: [{ id: fixture.project.id, accomplishments: [{ sourceId: "fictional-source", quote: fixture.context.problemsAndConstraints }] }] },
  } });
  return { ...fixture, kb, matrix };
}

it("round-trips supplemental context and immutable history without rewriting V5 evidence", async () => {
  const fixture = await engineeringFixture();
  const archive = await exportWorkflowArchive(db);
  expect(archive.version).toBe(4);
  expect(archive.payload.ProjectEngineeringContext).toHaveLength(1);
  expect(archive.payload.ProjectEngineeringSnapshot).toHaveLength(2);
  await resetDatabase(db);
  await restoreWorkflowArchive(JSON.parse(JSON.stringify(archive)), db);
  expect(await db.projectEngineeringContext.findUniqueOrThrow({ where: { projectId: fixture.project.id } })).toEqual(fixture.context);
  expect(await db.projectEngineeringSnapshot.findMany({ orderBy: { version: "asc" } })).toEqual([fixture.first, fixture.second]);
  expect((await db.project.findUniqueOrThrow({ where: { id: fixture.project.id } })).bullets).toBe("Original V5 evidence.");
  expect((await db.projectEngineeringSnapshot.create({ data: { digest: "after-restore", payload: {} } })).version).toBe(11);
});

it("restores version-1 archives with empty supplemental state instead of retaining unrelated newer context", async () => {
  await prepared();
  const full = await exportWorkflowArchive(db);
  const legacy: WorkflowArchive = checksum({ ...full, version: 1,
    payload: Object.fromEntries(ARCHIVE_V1_TABLES.map(table => [table, full.payload[table]])) });
  const fixture = await matrixFixture();
  await restoreWorkflowArchive(validateWorkflowArchive(legacy), db);
  expect(await db.projectEngineeringContext.count()).toBe(0);
  expect(await db.projectEngineeringSnapshot.count()).toBe(0);
  expect(await db.projectMatrixSnapshot.count()).toBe(0);
  expect(await db.project.findUnique({ where: { id: fixture.project.id } })).toBeNull();
  expect(await db.tailoringSubmission.count()).toBe(1);
  expect((await db.projectEngineeringSnapshot.create({ data: { digest: "new-start", payload: {} } })).version).toBe(1);
});

it("restores original version-2 context/history and clears only newer matrix state", async () => {
  const fixture = await matrixFixture();
  const full = await exportWorkflowArchive(db);
  const legacy: WorkflowArchive = checksum({ ...full, version: 2,
    payload: Object.fromEntries(ARCHIVE_V2_TABLES.map(table => [table, full.payload[table]])) });
  await db.projectEngineeringContext.update({ where: { projectId: fixture.project.id }, data: { decisionsAndReasoning: "Later fictional edit" } });
  await restoreWorkflowArchive(validateWorkflowArchive(legacy), db);
  expect(await db.projectEngineeringContext.findUniqueOrThrow({ where: { projectId: fixture.project.id } })).toEqual(fixture.context);
  expect(await db.projectEngineeringSnapshot.findMany({ orderBy: { version: "asc" } })).toEqual([fixture.first, fixture.second]);
  expect(await db.knowledgeSnapshot.findUniqueOrThrow({ where: { id: fixture.kb.id } })).toEqual(fixture.kb);
  expect(await db.projectMatrixSnapshot.count()).toBe(0);
  expect((await db.projectMatrixSnapshot.create({ data: {
    kbSnapshotId: fixture.kb.id, engineeringSnapshotId: fixture.second.id, inputDigest: "fresh-matrix", policyVersion: "fixture@1",
    provider: "fixture", model: "fixture", input: {}, payload: {},
  } })).version).toBe(1);
});

it("round-trips v3 matrix inputs, source links and parent snapshots without editing V5 payloads", async () => {
  const fixture = await matrixFixture();
  const archive = await exportWorkflowArchive(db);
  expect(archive.version).toBe(4);
  expect(archive.payload.ProjectMatrixSnapshot).toHaveLength(1);
  await resetDatabase(db);
  await restoreWorkflowArchive(JSON.parse(JSON.stringify(archive)), db);
  expect(await db.projectMatrixSnapshot.findUniqueOrThrow({ where: { id: fixture.matrix.id } })).toEqual(fixture.matrix);
  expect(await db.knowledgeSnapshot.findUniqueOrThrow({ where: { id: fixture.kb.id } })).toEqual(fixture.kb);
  expect(await db.projectEngineeringSnapshot.findUniqueOrThrow({ where: { id: fixture.second.id } })).toEqual(fixture.second);
  expect((await db.projectMatrixSnapshot.create({ data: {
    kbSnapshotId: fixture.kb.id, engineeringSnapshotId: fixture.second.id, inputDigest: "next-matrix", policyVersion: "fixture@1",
    provider: "fixture", model: "fixture", input: {}, payload: {},
  } })).version).toBe(42);
});

it.each(["kbSnapshotId", "engineeringSnapshotId"])("rolls back all data if a v3 matrix references a missing %s parent", async field => {
  const fixture = await matrixFixture();
  const archive = await exportWorkflowArchive(db);
  archive.payload.ProjectMatrixSnapshot[0][field] = "missing-fictional-snapshot";
  await expect(restoreWorkflowArchive(checksum(archive), db)).rejects.toThrow();
  expect(await db.projectMatrixSnapshot.findUniqueOrThrow({ where: { id: fixture.matrix.id } })).toEqual(fixture.matrix);
  expect(await db.knowledgeSnapshot.findUniqueOrThrow({ where: { id: fixture.kb.id } })).toEqual(fixture.kb);
  expect(await db.projectEngineeringSnapshot.findUniqueOrThrow({ where: { id: fixture.second.id } })).toEqual(fixture.second);
});

it("rolls back supplemental data, history and V5 records together when a context references a missing project", async () => {
  const fixture = await engineeringFixture();
  const archive = await exportWorkflowArchive(db);
  archive.payload.ProjectEngineeringContext[0].projectId = "missing-fictional-project";
  await expect(restoreWorkflowArchive(checksum(archive), db)).rejects.toThrow();
  expect(await db.projectEngineeringContext.findUniqueOrThrow({ where: { projectId: fixture.project.id } })).toEqual(fixture.context);
  expect(await db.projectEngineeringSnapshot.findMany({ orderBy: { version: "asc" } })).toEqual([fixture.first, fixture.second]);
  expect((await db.project.findUniqueOrThrow({ where: { id: fixture.project.id } })).bullets).toBe("Original V5 evidence.");
});

it("restores a fictional archive into a separate fresh migrated test database", async () => {
  const fixture = await matrixFixture();
  const archive = await exportWorkflowArchive(db);
  const targetName = `stage_c_archive_${randomUUID().replaceAll("-", "")}_test`;
  const targetUrl = new URL(testDatabaseUrl());
  targetUrl.pathname = `/${targetName}`;
  const admin = new Client({ connectionString: testDatabaseUrl() });
  await admin.connect();
  let target: PrismaClient | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${targetName}"`);
    created = true;
    execFileSync("yarn", ["prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: targetUrl.toString() }, stdio: "pipe",
    });
    target = new PrismaClient({ adapter: new PrismaPg({ connectionString: targetUrl.toString() }) });
    expect(await target.project.count()).toBe(0);
    await restoreWorkflowArchive(JSON.parse(JSON.stringify(archive)), target);
    expect(await target.projectEngineeringContext.findUniqueOrThrow({ where: { projectId: fixture.project.id } })).toEqual(fixture.context);
    expect(await target.projectEngineeringSnapshot.findMany({ orderBy: { version: "asc" } })).toEqual([fixture.first, fixture.second]);
    expect(await target.projectMatrixSnapshot.findUniqueOrThrow({ where: { id: fixture.matrix.id } })).toEqual(fixture.matrix);
    expect(await target.knowledgeSnapshot.findUniqueOrThrow({ where: { id: fixture.kb.id } })).toEqual(fixture.kb);
    expect(await db.projectEngineeringContext.findUniqueOrThrow({ where: { projectId: fixture.project.id } })).toEqual(fixture.context);
  } finally {
    await target?.$disconnect();
    // Only this generated, fictional test database is eligible for cleanup.
    if (created && /^stage_c_archive_[a-f0-9]{32}_test$/.test(targetName)) {
      await admin.query(`DROP DATABASE "${targetName}" WITH (FORCE)`);
    }
    await admin.end();
  }
}, 120_000);
