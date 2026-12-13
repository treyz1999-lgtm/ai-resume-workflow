import { z } from "zod";

/** Narrative context is not automatically a verified accomplishment. */
export const projectEngineeringContextSchema = z.object({
  projectId: z.string().trim().min(1).max(200),
  problemsAndConstraints: z.string().max(50_000),
  decisionsAndReasoning: z.string().max(50_000),
}).strict();
export type ProjectEngineeringContextInput = z.infer<typeof projectEngineeringContextSchema>;
