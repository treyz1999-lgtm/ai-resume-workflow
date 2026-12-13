import { expect, it } from "vitest";
import { projectEngineeringContextSchema } from "./project-engineering-contracts";

it("accepts optional empty narrative and rejects metadata or oversized fields", () => {
  const notes = { projectId: "aurora", problemsAndConstraints: "", decisionsAndReasoning: "" };
  expect(projectEngineeringContextSchema.parse(notes)).toEqual(notes);
  expect(projectEngineeringContextSchema.safeParse({ ...notes, kind: "experience" }).success).toBe(false);
  expect(projectEngineeringContextSchema.safeParse({ ...notes, projectId: " " }).success).toBe(false);
  expect(projectEngineeringContextSchema.safeParse({ ...notes, problemsAndConstraints: "x".repeat(50_001) }).success).toBe(false);
  expect(projectEngineeringContextSchema.safeParse({ ...notes, decisionsAndReasoning: "x".repeat(50_001) }).success).toBe(false);
});
