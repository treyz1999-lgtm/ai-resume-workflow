import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { createTestClient } from "@/test/db";
import { resetDatabase } from "@/test/db";
import { captureKnowledgeSnapshot } from "./knowledge";
import { saveProjectEngineeringContext } from "./project-engineering";
import { freezeProjectMatrixInput, generateProjectMatrix, loadProjectMatrixView, matrixInputDigest } from "./project-matrix";
import type { MatrixInput, ProjectMatrix } from "./project-matrix-contracts";

const state = vi.hoisted(() => ({ db: undefined as ReturnType<typeof createTestClient> | undefined, complete: vi.fn() }));
vi.mock("@/lib/prisma", async () => { const { createTestClient } = await import("@/test/db"); state.db = createTestClient(); return { prisma: state.db }; });
vi.mock("@/lib/ai", () => ({ getAiProvider: async () => ({ model: "fictional-model", complete: state.complete }) }));
const db = () => state.db!;
beforeEach(async () => { await resetDatabase(db()); state.complete.mockReset(); });
afterAll(() => db().$disconnect());

function matrix(input: MatrixInput): ProjectMatrix {
  return { projects: input.projects.map(project => {
    const source = input.sources.find(source => source.projectId === project.id && source.field === "bullets");
    return { projectId: project.id, gaps: [], accomplishments: source ? [{ id: "order", title: "Order workflow", problem: null, constraints: [],
      implementation: { text: source.text, basis: "source_statement", references: [{ sourceId: source.id, quote: source.text }] },
      reasoning: null, outcome: null, metrics: [], competencies: [], lifecycle: [], limitations: [], relevantRoles: ["backend"], gaps: [] }] : [] };
  }) };
}
async function seed() {
  await db().project.create({ data: { id: "aurora", name: "Aurora", bullets: "Grouped stock updates in a transaction.", link: "https://example.com/aurora" } });
  await db().discoveryControl.create({ data: { config: { paused: true, enabled: false, intervalMinutes: 10, timeZone: "UTC", days: [], startTime: "00:00", endTime: "23:59", sources: [], country: "us", provider: "configured", model: "ignored-discovery-model" } } });
}

it("builds immutable source-linked history without changing base KB or calling a model on read", async () => {
  await seed();
  const before = await captureKnowledgeSnapshot();
  const input = await freezeProjectMatrixInput();
  state.complete.mockResolvedValue(matrix(input.input));
  const first = await generateProjectMatrix();
  expect(first.model).toBe("fictional-model");
  const view = await loadProjectMatrixView();
  expect(view.matrix).toEqual(matrix(input.input));
  expect(view.stale).toBe(false);
  expect(view.sources).toEqual(input.input.sources);
  expect(state.complete).toHaveBeenCalledOnce();
  expect((await captureKnowledgeSnapshot()).id).toBe(before.id);
  await saveProjectEngineeringContext({ projectId: "aurora", problemsAndConstraints: "No partial orders.", decisionsAndReasoning: "Shared transaction." });
  const stale = await loadProjectMatrixView();
  expect(stale.stale).toBe(true);
  expect(stale.sources).toEqual(input.input.sources);
  expect((await db().projectMatrixSnapshot.findUniqueOrThrow({ where: { id: first.id } })).payload).toEqual(first.payload);
});

it("retains the last accepted matrix after bad quotes and an unsuccessful correction", async () => {
  await seed();
  const input = await freezeProjectMatrixInput();
  state.complete.mockResolvedValue(matrix(input.input));
  const saved = await generateProjectMatrix();
  const bad = matrix(input.input); bad.projects[0].accomplishments[0].implementation!.references[0].quote = "Invented quote";
  state.complete.mockResolvedValue(bad);
  await expect(generateProjectMatrix()).rejects.toThrow("No result was saved");
  expect(await db().projectMatrixSnapshot.count()).toBe(1);
  expect((await loadProjectMatrixView()).snapshotId).toBe(saved.id);
});

it("keeps earlier matrix versions and detects damaged imported/source payloads", async () => {
  await seed();
  const frozen = await freezeProjectMatrixInput(); state.complete.mockResolvedValue(matrix(frozen.input));
  const first = await generateProjectMatrix();
  const second = await generateProjectMatrix();
  expect(second.version).toBeGreaterThan(first.version);
  expect((await db().projectMatrixSnapshot.findUniqueOrThrow({ where: { id: first.id } })).payload).toEqual(first.payload);
  await db().projectMatrixSnapshot.update({ where: { id: second.id }, data: { inputDigest: "damaged" } });
  const view = await loadProjectMatrixView();
  expect(view.matrix).toBeNull(); expect(view.error).toContain("source checks");
});

it("stops without changing history if source snapshots were reset during generation", async () => {
  await seed();
  const frozen = await freezeProjectMatrixInput();
  state.complete.mockImplementation(async () => { await db().knowledgeSnapshot.deleteMany(); return matrix(frozen.input); });
  await expect(generateProjectMatrix()).rejects.toThrow("Source history changed");
  expect(await db().projectMatrixSnapshot.count()).toBe(0);
});

it("rejects self-consistent matrix sources that do not match their frozen parent snapshots", async () => {
  await seed();
  const frozen = await freezeProjectMatrixInput(); state.complete.mockResolvedValue(matrix(frozen.input));
  const saved = await generateProjectMatrix();
  const foreign = structuredClone(frozen.input);
  foreign.sources.find(source => source.field === "bullets")!.text = "Built an unrelated message broker.";
  await db().projectMatrixSnapshot.update({ where: { id: saved.id }, data: {
    input: foreign, inputDigest: matrixInputDigest(foreign), payload: matrix(foreign),
  } });
  expect((await loadProjectMatrixView()).matrix).toBeNull();
});

it("keeps knowledge-page reads usable when source context cannot fit the matrix schema", async () => {
  await seed();
  await db().project.update({ where: { id: "aurora" }, data: { bullets: "x".repeat(200001) } });
  const view = await loadProjectMatrixView();
  expect(view.error).toContain("remain editable");
  expect(state.complete).not.toHaveBeenCalled();
});

it.each([503, 200])("does not fall back after a subscription failure, including heartbeat HTTP %s", async status => {
  await seed();
  const control = await db().discoveryControl.findFirstOrThrow();
  await db().discoveryControl.update({ where: { id: control.id }, data: { config: { ...(control.config as object), provider: "codex" } } });
  vi.stubEnv("DOSSIER_SECRET", "fictional-secret-for-matrix-connection");
  const fetch = vi.fn().mockResolvedValue(new Response("\n" + JSON.stringify({ code: "quota" }), { status }));
  vi.stubGlobal("fetch", fetch);
  try {
    await expect(generateProjectMatrix()).rejects.toThrow("usage limit");
    expect(state.complete).not.toHaveBeenCalled(); expect(await db().projectMatrixSnapshot.count()).toBe(0);
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});
