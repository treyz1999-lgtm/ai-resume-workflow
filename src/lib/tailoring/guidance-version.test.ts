import { expect, it } from "vitest";
import { FAANG_GUIDANCE_V06 } from "./faang-guidance-v06";
import { FAANG_GUIDANCE, FAANG_GUIDANCE_V67, FAANG_GUIDANCE_V67_DIGEST, FAANG_GUIDANCE_V67_MINOR, FAANG_GUIDANCE_V67_MINOR_DIGEST, FAANG_GUIDANCE_V06_DIGEST, guidanceForDigest } from "./faang-guidance";
import { FAANG_GUIDANCE_DIGEST, FAANG_POLICY_VERSION, faangDigest, validateFrozenFaang } from "./faang-contracts";
import { instructions, taskInstructions, taskPrompt, type Task } from "./tasks";

const input = { policyVersion: "v6-project-matrix@1", projects: [], sources: [] };
const frozen = (guidanceDigest: string) => ({
  policyVersion: FAANG_POLICY_VERSION, guidanceDigest,
  kbSnapshotId: "fictional-kb", engineeringSnapshotId: "fictional-engineering",
  input, inputDigest: faangDigest(input), matrixStatus: "missing", matrixSnapshotId: null, matrix: null,
});

it("keeps the bundled v0.6 policy available while new snapshots use the current guide", () => {
  expect(FAANG_GUIDANCE_DIGEST).not.toBe(FAANG_GUIDANCE_V06_DIGEST);
  expect(validateFrozenFaang(frozen(FAANG_GUIDANCE_V06_DIGEST)).guidanceDigest).toBe(FAANG_GUIDANCE_V06_DIGEST);
  expect(validateFrozenFaang(frozen(FAANG_GUIDANCE_DIGEST)).guidanceDigest).toBe(FAANG_GUIDANCE_DIGEST);
  expect(guidanceForDigest(FAANG_GUIDANCE_V06_DIGEST)).toBe(FAANG_GUIDANCE_V06);
  expect(guidanceForDigest(FAANG_GUIDANCE_DIGEST)).toBe(FAANG_GUIDANCE);
  expect(validateFrozenFaang(frozen(FAANG_GUIDANCE_V67_DIGEST)).guidanceDigest).toBe(FAANG_GUIDANCE_V67_DIGEST);
  expect(guidanceForDigest(FAANG_GUIDANCE_V67_DIGEST)).toBe(FAANG_GUIDANCE_V67);
  expect(validateFrozenFaang(frozen(FAANG_GUIDANCE_V67_MINOR_DIGEST)).guidanceDigest).toBe(FAANG_GUIDANCE_V67_MINOR_DIGEST);
  expect(guidanceForDigest(FAANG_GUIDANCE_V67_MINOR_DIGEST)).toBe(FAANG_GUIDANCE_V67_MINOR);
});

it("selects the frozen policy for every runtime role rather than silently upgrading retries", () => {
  for (const task of ["plan", "compose", "edit", "space", "review"] as Task[]) {
    const oldData = { faang: frozen(FAANG_GUIDANCE_V06_DIGEST) };
    const oldPrompt = taskPrompt(task, oldData, "faang");
    const oldInstructions = taskInstructions(task, "faang", FAANG_GUIDANCE_V06);
    expect(oldPrompt.startsWith(oldInstructions + "\n\n")).toBe(true);
    expect(oldPrompt.startsWith(taskInstructions(task, "faang") + "\n\n")).toBe(false);
    expect(taskPrompt(task, { faang: frozen(FAANG_GUIDANCE_DIGEST) }, "faang").startsWith(taskInstructions(task, "faang") + "\n\n")).toBe(true);
  }
});

it("rejects unregistered or malformed explicit frozen policies at validation and prompt boundaries", () => {
  expect(() => validateFrozenFaang(frozen("0".repeat(64)))).toThrow();
  for (const faang of [{ guidanceDigest: "0".repeat(64) }, {}, null]) {
    expect(() => taskPrompt("compose", { faang }, "faang")).toThrow("not registered");
  }
  expect(() => taskPrompt("compose", {}, "faang")).not.toThrow();
});

it("leaves V5 prompt bytes unchanged even with unrelated guidance-shaped applicant data", () => {
  const data = { faang: { guidanceDigest: "unregistered-applicant-text" } };
  expect(taskPrompt("plan", data, "v5")).toBe(instructions.plan + "\n\n" + JSON.stringify(data));
});
