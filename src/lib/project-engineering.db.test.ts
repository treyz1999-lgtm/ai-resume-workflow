import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { createTestClient } from "@/test/db";
import { resetDatabase } from "@/test/db";
import { captureKnowledgeSnapshot } from "./knowledge";
import { captureProjectEngineeringSnapshot, loadProjectEngineeringEditor, saveProjectEngineeringContext } from "./project-engineering";

const state = vi.hoisted(() => ({ db: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  state.db = createTestClient();
  return { prisma: state.db };
});
const db = () => state.db!;
beforeEach(() => resetDatabase(db()));
afterAll(() => db().$disconnect());
const notes = { projectId: "aurora", problemsAndConstraints: "Reject partial stock updates.", decisionsAndReasoning: "The transaction groups order and inventory changes; alternatives were not documented." };

it("saves and reads separate notes while preserving the V5 KB payload and digest", async () => {
  await db().project.create({ data: { id: notes.projectId, name: "Aurora", bullets: "Implemented a fictional order API." } });
  await db().knowledgeDetail.create({ data: { kind: "project", entryId: notes.projectId, context: "Verified original context." } });
  const before = await captureKnowledgeSnapshot();
  const supplemental = await saveProjectEngineeringContext(notes);
  const after = await captureKnowledgeSnapshot();
  expect(after.id).toBe(before.id);
  expect(after.digest).toBe(before.digest);
  expect(after.payload).toEqual(before.payload);
  expect(JSON.stringify(after.payload)).not.toContain(notes.problemsAndConstraints);
  expect((await db().knowledgeDetail.findFirstOrThrow()).context).toBe("Verified original context.");
  const editor = await loadProjectEngineeringEditor();
  expect(editor.contexts).toEqual([expect.objectContaining(notes)]);
  expect(editor.snapshots[0].id).toBe(supplemental.id);
});

it("keeps immutable supplemental history and reuses identical and timestamp-only saves", async () => {
  await db().project.create({ data: { id: notes.projectId, name: "Aurora" } });
  const first = await saveProjectEngineeringContext(notes);
  expect((await saveProjectEngineeringContext(notes)).id).toBe(first.id);
  await db().projectEngineeringContext.update({ where: { projectId: notes.projectId }, data: { updatedAt: new Date("2030-01-01") } });
  expect((await captureProjectEngineeringSnapshot()).id).toBe(first.id);
  const second = await saveProjectEngineeringContext({ ...notes, decisionsAndReasoning: "Revised supplemental explanation." });
  expect(second.id).not.toBe(first.id);
  expect((await db().projectEngineeringSnapshot.findUniqueOrThrow({ where: { id: first.id } })).payload).toEqual(first.payload);
  expect(await db().projectEngineeringSnapshot.count()).toBe(2);
});

it("serializes captures and preserves historical notes when a project is deleted", async () => {
  await db().project.create({ data: { id: notes.projectId, name: "Aurora" } });
  const first = await saveProjectEngineeringContext(notes);
  const captured = await Promise.all([captureProjectEngineeringSnapshot(), captureProjectEngineeringSnapshot()]);
  expect(captured.map(row => row.id)).toEqual([first.id, first.id]);
  await db().project.delete({ where: { id: notes.projectId } });
  expect((await loadProjectEngineeringEditor()).contexts).toEqual([]);
  const empty = await captureProjectEngineeringSnapshot();
  expect(empty.payload).toEqual({ schemaVersion: 1, projects: [] });
  expect((await db().projectEngineeringSnapshot.findUniqueOrThrow({ where: { id: first.id } })).payload).toEqual(first.payload);
  await expect(saveProjectEngineeringContext(notes)).rejects.toThrow("no longer exists");
});

it("accepts clearing notes without promoting planned narrative into base evidence", async () => {
  await db().project.create({ data: { id: notes.projectId, name: "Aurora" } });
  await saveProjectEngineeringContext({ ...notes, decisionsAndReasoning: "Planned concurrency test, not implemented." });
  const cleared = await saveProjectEngineeringContext({ projectId: notes.projectId, problemsAndConstraints: "", decisionsAndReasoning: "" });
  expect(cleared.payload).toEqual({ schemaVersion: 1, projects: [] });
  expect(JSON.stringify((await captureKnowledgeSnapshot()).payload)).not.toContain("Planned concurrency test");
});
