import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadAgentCheckpoint } from "./tailoring-ai";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "v6-agent-checkpoint-"));
  vi.stubEnv("EXECUTION_ROOT", root);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});
const data = (role = "planner", sourceKey = "frozen-source-1") => ({
  _runtime: { runKey: "run-1", sourceKey, role },
});

describe("V6 runtime role checkpoints", () => {
  it("resumes the same planner for planning and composition while separating editor and reviewer", async () => {
    const first = await loadAgentCheckpoint("plan", data(), "model-1");
    expect(first.checkpoint).toBeUndefined();
    await first.save("planner-thread", "plan-turn");
    const compose = await loadAgentCheckpoint("compose", data(), "model-1");
    expect(compose.checkpoint?.threadId).toBe("planner-thread");
    await compose.save("planner-thread", "compose-turn");
    const editor = await loadAgentCheckpoint("edit", data("editor"), "model-1");
    const reviewer = await loadAgentCheckpoint("review", data("reviewer"), "model-1");
    expect(editor.checkpoint).toBeUndefined();
    expect(reviewer.checkpoint).toBeUndefined();
    await editor.save("editor-thread");
    await reviewer.save("reviewer-thread");
    expect((await loadAgentCheckpoint("compose", data(), "model-1")).checkpoint?.turnId).toBe("compose-turn");
    expect((await loadAgentCheckpoint("edit", data("editor"), "model-1")).checkpoint?.threadId).toBe("editor-thread");
    expect((await loadAgentCheckpoint("review", data("reviewer"), "model-1")).checkpoint?.threadId).toBe("reviewer-thread");
  });

  it("rejects cross-role requests, source/model changes and thread replacement", async () => {
    await expect(loadAgentCheckpoint("edit", data(), "model-1")).rejects.toThrow("role");
    const first = await loadAgentCheckpoint("plan", data(), "model-1");
    await first.save("thread-1");
    await expect(loadAgentCheckpoint("plan", data("planner", "other-source"), "model-1")).rejects.toThrow("frozen run");
    await expect(loadAgentCheckpoint("plan", data(), "other-model")).rejects.toThrow("frozen run");
    await expect(first.save("thread-2")).rejects.toThrow("thread changed");
  });

  it("rejects unsafe run keys and corrupted checkpoints instead of silently starting over", async () => {
    await expect(loadAgentCheckpoint("plan", { _runtime: { ...data()._runtime, runKey: "../escape" } }, "model-1")).rejects.toThrow();
    const first = await loadAgentCheckpoint("plan", data(), "model-1");
    await first.save("thread-1");
    const [directory] = await readdir(join(root, "tailoring-agents"));
    await writeFile(join(root, "tailoring-agents", directory, "planner.json"), "not-json");
    await expect(loadAgentCheckpoint("plan", data(), "model-1")).rejects.toThrow();
  });
});
