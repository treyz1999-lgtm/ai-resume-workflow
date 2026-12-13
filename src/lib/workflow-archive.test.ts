import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { ARCHIVE_TABLES, ARCHIVE_V1_TABLES, ARCHIVE_V2_TABLES, ARCHIVE_V3_TABLES, validateWorkflowArchive, type WorkflowArchive } from "./workflow-archive";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/discovery/store", () => ({ scanLock: vi.fn() }));

function fixture(version: 1 | 2 | 3 | 4): WorkflowArchive {
  const tables = version === 1 ? ARCHIVE_V1_TABLES : version === 2 ? ARCHIVE_V2_TABLES : version === 3 ? ARCHIVE_V3_TABLES : ARCHIVE_TABLES;
  const payload = Object.fromEntries(tables.map(table => [table, []]));
  const templateSource = "fictional formatting source";
  return { format: "ai-resume-workflow", version, createdAt: "2026-11-25T12:00:00Z", payload, templateSource,
    sha256: createHash("sha256").update(JSON.stringify({ payload, templateSource })).digest("hex") };
}

it("validates the original v1 checksum without adding tables or changing preview identity", () => {
  const archive = fixture(1);
  archive.payload.Project = [{ id: "fictional", name: "Fictional project" }];
  archive.sha256 = createHash("sha256").update(JSON.stringify({ payload: archive.payload, templateSource: archive.templateSource })).digest("hex");
  const original = JSON.stringify(archive);
  expect(validateWorkflowArchive(archive)).toEqual(archive);
  expect(validateWorkflowArchive(validateWorkflowArchive(archive))).toEqual(archive);
  expect(JSON.stringify(archive)).toBe(original);
  expect(validateWorkflowArchive(archive).payload).not.toHaveProperty("ProjectEngineeringContext");
});

it("requires the precise table inventory for each version", () => {
  expect(validateWorkflowArchive(fixture(2)).version).toBe(2);
  expect(validateWorkflowArchive(fixture(3)).version).toBe(3);
  expect(validateWorkflowArchive(fixture(4)).version).toBe(4);
  const oldWithNewTable = fixture(1);
  oldWithNewTable.payload.ProjectEngineeringContext = [];
  expect(() => validateWorkflowArchive(oldWithNewTable)).toThrow("missing or unknown tables");
  const v2WithNewTable = fixture(2);
  v2WithNewTable.payload.ProjectMatrixSnapshot = [];
  expect(() => validateWorkflowArchive(v2WithNewTable)).toThrow("missing or unknown tables");
  const v2WithMissingTable = fixture(2);
  delete v2WithMissingTable.payload.ProjectEngineeringSnapshot;
  expect(() => validateWorkflowArchive(v2WithMissingTable)).toThrow("missing or unknown tables");
  const newWithMissingTable = fixture(3);
  delete newWithMissingTable.payload.ProjectMatrixSnapshot;
  expect(() => validateWorkflowArchive(newWithMissingTable)).toThrow("missing or unknown tables");
  const unknownTable = fixture(3);
  unknownTable.payload.Unknown = [];
  expect(() => validateWorkflowArchive(unknownTable)).toThrow("missing or unknown tables");
  expect(() => validateWorkflowArchive({ ...fixture(4), version: 5 })).toThrow();
});

it("preserves original v2 checksum and preview identity before restore normalization", () => {
  const archive = fixture(2);
  archive.payload.ProjectEngineeringSnapshot = [{ id: "fictional-source", payload: { projects: [] } }];
  archive.sha256 = createHash("sha256").update(JSON.stringify({ payload: archive.payload, templateSource: archive.templateSource })).digest("hex");
  expect(validateWorkflowArchive(validateWorkflowArchive(archive))).toEqual(archive);
  expect(validateWorkflowArchive(archive).payload).not.toHaveProperty("ProjectMatrixSnapshot");
  const damaged = structuredClone(archive);
  damaged.payload.ProjectEngineeringSnapshot[0].payload = { projects: [{ id: "tampered" }] };
  expect(() => validateWorkflowArchive(damaged)).toThrow("checksum");
});

it("rejects damaged legacy bytes before any normalization", () => {
  const archive = fixture(1);
  archive.payload.Project.push({ id: "tampered" });
  expect(() => validateWorkflowArchive(archive)).toThrow("checksum");
});
