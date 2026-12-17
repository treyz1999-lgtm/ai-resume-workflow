ALTER TABLE "EvidencePreparationJob" ADD COLUMN "effort" TEXT;
CREATE TABLE "WorkflowModel" (
 "runKey" TEXT PRIMARY KEY, "requestedModel" TEXT, "requestedEffort" TEXT,
 "model" TEXT NOT NULL, "effort" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "WorkflowModelTurn" (
 "id" TEXT PRIMARY KEY, "runKey" TEXT NOT NULL REFERENCES "WorkflowModel"("runKey") ON DELETE CASCADE ON UPDATE CASCADE,
 "threadId" TEXT NOT NULL, "turnId" TEXT NOT NULL,
 "reportedModel" TEXT, "reportedEffort" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkflowModelTurn_runKey_idx" ON "WorkflowModelTurn"("runKey");
