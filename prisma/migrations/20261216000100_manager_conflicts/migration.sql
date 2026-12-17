CREATE TABLE "WorkflowConflict" (
  id TEXT PRIMARY KEY,
  "runId" TEXT NOT NULL REFERENCES "TailoringSelection"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  generation INTEGER NOT NULL,
  checkpoint TEXT NOT NULL,
  findings JSONB NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'WAITING',
  decision JSONB,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "WorkflowConflict_runId_generation_idx" ON "WorkflowConflict"("runId",generation);
