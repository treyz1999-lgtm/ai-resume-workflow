import { z } from "zod";

export const MATRIX_POLICY_VERSION = "v6-project-matrix@1";
export const MATRIX_MAX_BYTES = 8 * 1024 * 1024;
const text = z.string().trim().min(1).max(3000);
export const matrixClaimSchema = z.object({
  text,
  basis: z.enum(["source_statement", "technical_interpretation", "unverified", "planned"]),
  references: z.array(z.object({ sourceId: text, quote: z.string().trim().min(1).max(8000) }).strict()).min(1).max(8),
}).strict();
export const projectMatrixSchema = z.object({
  projects: z.array(z.object({
    projectId: text,
    accomplishments: z.array(z.object({
      id: z.string().trim().min(1).max(200), title: z.string().trim().min(1).max(200),
      problem: matrixClaimSchema.nullable(), constraints: z.array(matrixClaimSchema).max(12),
      implementation: matrixClaimSchema.nullable(), reasoning: matrixClaimSchema.nullable(), outcome: matrixClaimSchema.nullable(),
      metrics: z.array(matrixClaimSchema).max(12),
      competencies: z.array(z.object({ name: z.enum(["algorithms", "api", "persistence", "transactions", "oop", "resources", "concurrency", "networking", "testing", "reliability", "performance", "deployment", "observability", "maintenance", "data-processing", "frontend", "security"]), evidence: matrixClaimSchema }).strict()).max(17),
      lifecycle: z.array(z.object({ stage: z.enum(["requirements", "design", "implementation", "testing", "delivery", "deployment", "monitoring", "maintenance", "optimization"]), evidence: matrixClaimSchema }).strict()).max(9),
      limitations: z.array(matrixClaimSchema).max(12),
      relevantRoles: z.array(z.enum(["general-swe", "backend", "systems", "full-stack", "data-engineering"])).max(5),
      gaps: z.array(text).max(12),
    }).strict()).max(20),
    gaps: z.array(text).max(12),
  }).strict()).max(500),
}).strict();
export type MatrixClaim = z.infer<typeof matrixClaimSchema>;
export type ProjectMatrix = z.infer<typeof projectMatrixSchema>;
export type MatrixSource = { id: string; projectId: string; field: string; text: string; origin: "kb" | "supplement" };
export type MatrixInput = { policyVersion: typeof MATRIX_POLICY_VERSION; projects: { id: string; name: string; link: string; skills: string[] }[]; sources: MatrixSource[] };
export const matrixInputSchema = z.object({
  policyVersion: z.literal(MATRIX_POLICY_VERSION),
  projects: z.array(z.object({ id: text, name: z.string().max(3000), link: z.string().max(4000), skills: z.array(text).max(500) }).strict()).max(500),
  sources: z.array(z.object({ id: text, projectId: text, field: text, text: z.string().min(1).max(200_000), origin: z.enum(["kb", "supplement"]) }).strict()).max(3000),
}).strict();
export type MatrixView = {
  snapshotId: string | null; version: number | null; createdAt: string | null;
  stale: boolean; error: string | null; matrix: ProjectMatrix | null; sources: MatrixSource[];
  projects: MatrixInput["projects"];
};
