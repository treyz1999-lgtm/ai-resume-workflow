import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { quotaKey } from "./execution/recovery";
import { scanLock } from "@/lib/discovery/store";
import {validateEvidenceStorage} from "./evidence-packets/storage";
import { lockPreparationQueue } from "./evidence-packets/preparation-lock";

// Dependency order. Runtime jobs and authentication tables belong to the install.
export const ARCHIVE_V1_TABLES = [
  "Theme", "ProfileField", "Skill", "Language", "Experience", "Project", "Education",
  "Publication", "Reference", "Application", "ExperienceSkill", "ProjectSkill", "Fact",
  "KnowledgeDetail", "KnowledgeSnapshot", "ResumeAsset", "DiscoveryControl", "DiscoveryPosting",
  "TailoringControl", "TailoringSelection", "TailoringRevision", "TailoringSubmission",
  "BackupPreparation", "StatusEvent", "Document", "DocumentVersion", "ChatMessage", "Note", "Posting", "AgentCandidate",
  "PostingScore", "PostingSearch", "Startup", "StartupBlock", "EmailMessage", "EmailStatusFinding", "Setting",
] as const;
// Project exists before its context on import; reverse deletion removes the
// dependent context first. Supplemental history remains outside V5 KB payloads.
export const ARCHIVE_V2_TABLES = [...ARCHIVE_V1_TABLES, "ProjectEngineeringContext", "ProjectEngineeringSnapshot"] as const;
// Matrix rows reference both snapshot parents, which precede them on restore.
export const ARCHIVE_V3_TABLES = [...ARCHIVE_V2_TABLES, "ProjectMatrixSnapshot"] as const;
export const ARCHIVE_TABLES = [...ARCHIVE_V3_TABLES,"EvidenceEntrySource","EvidenceSourceSet","EvidencePacketRevision","EvidenceBundle","EvidenceBundleItem","EvidencePublication"] as const;
const tableRows = z.array(z.record(z.string(), z.unknown()));
const archiveSchema = z.object({
  format: z.literal("ai-resume-workflow"), version: z.union([z.literal(1), z.literal(2), z.literal(3),z.literal(4)]),
  createdAt: z.iso.datetime(), payload: z.record(z.string(), tableRows), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  templateSource: z.string().min(1),
}).strict().superRefine((archive, ctx) => {
  const tables = archive.version === 1 ? ARCHIVE_V1_TABLES : archive.version === 2 ? ARCHIVE_V2_TABLES : archive.version === 3 ? ARCHIVE_V3_TABLES : ARCHIVE_TABLES;
  if (Object.keys(archive.payload).length !== tables.length ||
    tables.some(table => !Object.hasOwn(archive.payload, table))) {
    ctx.addIssue({ code: "custom", message: "The archive has missing or unknown tables." });
  }
});
export type WorkflowArchive = z.infer<typeof archiveSchema>;
const checksum = (payload: unknown) => createHash("sha256").update(JSON.stringify(payload)).digest("hex");
function safeSetting(row: Record<string, unknown>) {
  if (typeof row.key !== "string" || /(api|key|token|secret|password|credential|cookie|oauth|connector|googleClient)/i.test(row.key)) return false;
  if (row.key === "baseUrl") {
    try {
      const url = new URL(String(row.value));
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
    } catch { return false; }
  }
  return true;
}

export function validateWorkflowArchive(value: unknown): WorkflowArchive {
  const archive = archiveSchema.parse(value);
  if (checksum({ payload: archive.payload, templateSource: archive.templateSource }) !== archive.sha256) throw new Error("Archive checksum does not match.");
  if (archive.payload.Setting.some(row => !safeSetting(row))) throw new Error("Archive contains authentication settings.");
  return archive;
}

export async function exportWorkflowArchive(db: PrismaClient = prisma): Promise<WorkflowArchive> {
  const templateSource = await installedTemplate();
  return db.$transaction(async tx => {
    const payload: WorkflowArchive["payload"] = {};
    for (const table of ARCHIVE_TABLES) {
      const rows = await tx.$queryRawUnsafe<{ row: Record<string, unknown> }[]>(`SELECT row_to_json(t) AS row FROM "${table}" t`);
      payload[table] = rows.map(entry => entry.row);
    }
    payload.Setting = payload.Setting.filter(row => row.key !== quotaKey && safeSetting(row));
    return { format: "ai-resume-workflow", version: 4, createdAt: new Date().toISOString(), payload, templateSource, sha256: checksum({ payload, templateSource }) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
}

async function installedTemplate() {
  return readFile(path.join(process.cwd(), "templates/v5/master.ts"), "utf8")
    .catch(() => readFile(path.join(process.cwd(), "src/lib/templates/v5.ts"), "utf8"));
}

export function archiveSummary(archive: WorkflowArchive) {
  return { applications: archive.payload.Application.length, roles: archive.payload.Experience.length,
    skills: archive.payload.Skill.length, themes: archive.payload.Theme.length, notes: archive.payload.Note.length };
}

export async function restoreWorkflowArchive(value: unknown, db: PrismaClient = prisma) {
  const archive = validateWorkflowArchive(value);
  // Verify the ORIGINAL v1/v2 inventory and checksum before adding empty tables.
  // Validation itself returns the unchanged object for preview -> restore calls.
  const payload: WorkflowArchive["payload"] = {
    ProjectEngineeringContext: [], ProjectEngineeringSnapshot: [], ProjectMatrixSnapshot: [],
    EvidenceEntrySource:[],EvidenceSourceSet:[],EvidencePacketRevision:[],EvidenceBundle:[],EvidenceBundleItem:[],EvidencePublication:[],...archive.payload,
  };
  // Subscription windows belong to the destination connection, even for older archives.
  payload.Setting = payload.Setting.filter(row => row.key !== quotaKey);
  // json_populate_recordset supplies NULL for absent columns, bypassing SQL defaults.
  // Upgrade pre-2.1 rows only after checking the checksum. Keep existing snapshots intact.
  payload.DiscoveryPosting = payload.DiscoveryPosting.map(row => {
    if (Object.hasOwn(row, "analysisState")) return row;
    const failed = row.analysisError != null;
    return { ...row, capturedCompany: row.company, capturedRole: row.role,
      analysisState: failed ? "FALLBACK" : row.coverage != null ? "ANALYZED" : "PENDING",
      autoDecision: row.complete ? { outcome: "historical" } : null,
      ...(failed ? { coverage: null, extracted: null } : {}) };
  });
  const postings = new Map(payload.DiscoveryPosting.map(row => [row.id, row]));
  payload.TailoringSelection = payload.TailoringSelection.map(row => {
    const posting = postings.get(row.postingId);
    if (!posting || Object.hasOwn(row, "selectedPosting")) return { disconnects: 0, ...row };
    const { company, role, jd, url, source, extracted } = posting;
    return { disconnects: 0, ...row, selectedPosting: { company, role, jd, url, source, extracted } };
  });
  if (archive.templateSource.replace(/\r\n/g, "\n") !== (await installedTemplate()).replace(/\r\n/g, "\n")) {
    throw new Error("This archive uses different template masters. Restore with its compatible application version.");
  }
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7710001)`;
    await scanLock(tx);
    await lockPreparationQueue(tx);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2801029)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(2802026)`;
    const [jobs, runs, scans, executions, preparation] = await Promise.all([
      tx.job.count({ where: { status: { in: ["QUEUED", "RUNNING"] } } }),
      tx.tailoringSelection.count({ where: { status: "RUNNING" } }),
      tx.discoveryScan.count({ where: { status: "RUNNING" } }),
      tx.executionRun.count({ where: { status: "RUNNING" } }),
      tx.evidencePreparationJob.count({ where: { status: "RUNNING", leaseUntil: { gt: new Date() } } }),
    ]);
    if (jobs + runs + scans + executions + preparation) throw new Error("Pause or cancel active work before restoring.");
    // Reject unknown columns before modifying data. PostgreSQL validates field types and references atomically.
    for (const table of ARCHIVE_TABLES) {
      const columns = await tx.$queryRaw<{ column_name: string }[]>`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=${table}`;
      const allowed = new Set(columns.map(column => column.column_name));
      if (payload[table].some(row => Object.keys(row).some(key => !allowed.has(key)))) throw new Error("Archive contains an unknown field in " + table);
    }
    await tx.job.deleteMany();
    await tx.executionRun.deleteMany();
    await tx.evidencePreparationJob.deleteMany();
    await tx.evidencePreparationControl.deleteMany();
    await tx.discoveryScan.deleteMany();
    await tx.claudePaste.deleteMany();
    await tx.googleAccount.deleteMany();
    for (const table of [...ARCHIVE_TABLES].reverse()) {
      if (table === "BackupPreparation") continue;
      if (table === "Setting") {
        await tx.setting.deleteMany({ where: { key: { not: quotaKey } } });
        continue;
      }
      await tx.$executeRawUnsafe(`DELETE FROM "${table}"${table === "Theme" ? ' WHERE "builtIn" = false' : ""}`);
    }
    // Deleting submissions updates their runs and can fire the ready counter.
    // Clear the ledger after those triggers, before restoring its snapshot.
    await tx.backupPreparation.deleteMany();
    for (const table of ARCHIVE_TABLES) {
      if (!payload[table].length) continue;
      let rows = payload[table];
      if (table === "Theme") {
        const existing = await tx.$queryRaw<{ row: Record<string, unknown> }[]>`SELECT row_to_json(t) AS row FROM "Theme" t WHERE "builtIn" = true`;
        const compare = (row: Record<string, unknown>) => JSON.stringify(Object.keys(row).sort().filter(key => !["createdAt", "updatedAt"].includes(key)).map(key => [key, row[key]]));
        for (const { row } of existing) {
          const incoming = rows.find(theme => theme.id === row.id);
          if (incoming && compare(incoming) !== compare(row)) throw new Error("Archive built-in themes differ from this application version.");
        }
        rows = rows.filter(row => !existing.some(theme => theme.row.id === row.id));
      }
      await tx.$executeRawUnsafe(
        `INSERT INTO "${table}" SELECT * FROM json_populate_recordset(NULL::"${table}", $1::json)`,
        JSON.stringify(rows),
      );
    }
    await validateEvidenceStorage(tx);
    await tx.tailoringSelection.updateMany({ where: { status: "RUNNING" }, data: { status: "QUEUED", owner: null, leaseUntil: null } });
    await tx.tailoringControl.upsert({ where: { id: "queue" }, create: { paused: true }, update: { paused: true } });
    await tx.discoveryControl.updateMany({ data: { sessionUntil: null, nextTickAt: null } });
    await tx.setting.deleteMany({ where: { key: { in: ["nightlyBackup", "gmailRead", "calendarEnabled"] } } });
    // Restored schedules require an explicit restart after reconnection.
    const control = await tx.discoveryControl.findUnique({ where: { id: "discovery" } });
    if (control && typeof control.config === "object" && control.config !== null && !Array.isArray(control.config)) {
      await tx.discoveryControl.update({ where: { id: "discovery" }, data: { config: { ...control.config, enabled: false } } });
    }
    const count = await tx.backupPreparation.count();
    await tx.setting.upsert({ where: { key: "backup.completedCount" }, create: { key: "backup.completedCount", value: String(count) }, update: { value: String(count) } });
    // RESTART rolls back with the restore transaction; setval does not.
    for (const [table, column] of [["TailoringSelection", "position"], ["BackupPreparation", "id"], ["KnowledgeSnapshot", "version"], ["ProjectEngineeringSnapshot", "version"], ["ProjectMatrixSnapshot", "version"],["EvidenceSourceSet","version"]] as const) {
      const [row] = await tx.$queryRawUnsafe<{ next: number }[]>(`SELECT COALESCE(MAX("${column}"), 0) + 1 AS next FROM "${table}"`);
      await tx.$executeRawUnsafe(`ALTER SEQUENCE "${table}_${column}_seq" RESTART WITH ${row.next}`);
    }
    return archiveSummary(archive);
  }, { timeout: 120_000 });
}
